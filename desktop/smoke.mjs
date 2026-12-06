import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readdir } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const [executable = 'node_modules/electron/dist/electron.exe', ...appArgs] = process.argv.slice(2)
const profile = await mkdtemp(join(tmpdir(), 'world-atlas-qa-'))
const url = 'world-atlas://app/'
const savedCountry = 'Canada'
const savedCountryRow = `[...document.querySelectorAll('.table-scroll tbody tr')].some(row => row.textContent.includes(${JSON.stringify(savedCountry)}))`

async function waitFor(read, label) {
  const limit = Date.now() + 45_000
  let cause
  while (Date.now() < limit) {
    try { const current = await read(); if (current) return current } catch (error) { cause = error }
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  throw new Error('Timed out: ' + label, { cause })
}
async function allocatePort() {
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const port = server.address().port
  await new Promise(resolve => server.close(resolve))
  return port
}
async function launch(restore) {
  const port = await allocatePort()
  const child = spawn(resolve(executable), [...appArgs, '--user-data-dir=' + profile,
    '--remote-debugging-port=' + port, '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost',
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--disable-backgrounding-occluded-windows',
  ], { cwd: appArgs.length ? process.cwd() : profile, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  const closed = once(child, 'close')
  let output = ''
  child.stdout.on('data', data => { output += data })
  child.stderr.on('data', data => { output += data })
  let socket
  let send
  const rendererErrors = []
  try {
    const base = 'http://127.0.0.1:' + port
    const target = await waitFor(async () => {
      const pages = await (await fetch(base + '/json/list')).json()
      return pages.find(page => page.url === url)
    }, 'app window')
    socket = new WebSocket(target.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
    let sequence = 0
    const waiting = new Map()
    socket.onmessage = ({data}) => {
      const response = JSON.parse(data)
      const message = response.method === 'Runtime.exceptionThrown'
        ? response.params.exceptionDetails.exception?.description || response.params.exceptionDetails.text
        : response.method === 'Log.entryAdded' && response.params.entry.level === 'error'
          ? response.params.entry.text : null
      if (message) {
        rendererErrors.push(message)
        if (rendererErrors.length > 10) rendererErrors.shift()
      }
      const handler = waiting.get(response.id)
      if (handler) { waiting.delete(response.id); handler(response) }
    }
    send = (method, params) => new Promise((resolve,reject) => {
      const id = ++sequence
      const timer = setTimeout(() => {
        waiting.delete(id)
        reject(new Error('DevTools did not respond to ' + method))
      }, 10_000)
      waiting.set(id, response => {
        clearTimeout(timer)
        if (response.error) reject(new Error(JSON.stringify(response.error)))
        else resolve(response)
      })
      socket.send(JSON.stringify({ id, method, params }))
    })
    const evaluate = async expression => {
      const response = await send('Runtime.evaluate', { expression, awaitPromise:true, returnByValue:true })
      if (response.result?.exceptionDetails) throw Error(JSON.stringify(response.result.exceptionDetails))
      return response.result?.result.value
    }
    await send('Page.enable')
    await send('Runtime.enable')
    await send('Log.enable')
    const uiReady = () => evaluate("!!document.querySelector('.maplibregl-canvas') && !!document.querySelector('.dock-actions')")
    const rendererState = () => evaluate(`({
      ready: document.readyState,
      map: !!document.querySelector('.maplibregl-canvas'),
      toolbar: !!document.querySelector('.dock-actions'),
      text: document.querySelector('#root')?.innerText.slice(0, 180)
    })`).catch(error => ({ error: error.message }))
    try {
      await waitFor(uiReady, 'map and atlas UI')
    } catch (error) {
      // Reload the initial renderer once if the VM missed its first graphics startup.
      // All UI and persistence checks still have to pass after the reload.
      console.warn('Desktop smoke startup retry:', error.message, await rendererState(), rendererErrors)
      await send('Page.reload', { ignoreCache: true })
      await waitFor(uiReady, 'map and atlas UI after reload').catch(async retryError => {
        throw new Error(retryError.message + ' ' + JSON.stringify(await rendererState()), { cause: retryError })
      })
    }
    const speech = await evaluate("fetch('/api/speech/status').then(response=>response.json())")
    assert.equal(speech.ready, false)
    assert.equal(await evaluate("fetch('/api/compare?countries=CA,US&format=snapshot').then(response=>response.status)"), 200)
    assert.equal(await evaluate("typeof require"), 'undefined')
    const apiPort = /API listening on http:\/\/127\.0\.0\.1:(\d+)/.exec(output)?.[1]
    if (apiPort) assert.equal((await fetch('http://127.0.0.1:'+apiPort+'/api/speech/status')).status,403)
    if (!restore) {
      assert.equal(await evaluate("JSON.parse(localStorage.getItem('world-atlas-v1') || '{}').places?.length || 0"),0)
      await evaluate(`new Promise((resolve,reject)=>{ const request=indexedDB.open('desktop-smoke',1);request.onupgradeneeded=()=>request.result.createObjectStore('scores');request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result;const tx=db.transaction('scores','readwrite');tx.objectStore('scores').put(9,'CA');tx.oncomplete=()=>{db.close();resolve(true)};tx.onerror=()=>reject(tx.error)} })`)
      await send('Page.addScriptToEvaluateOnNewDocument', {source:`
        localStorage.setItem('world-atlas-v1',JSON.stringify({places:[{id:'qa-atlas',name:${JSON.stringify(savedCountry)},country:${JSON.stringify(savedCountry)},lon:-100,lat:52,category:'Рассматриваю',note:'Saved note',score:9}],dockTab:'Таблица',language:'en'}));
        localStorage.setItem('world-atlas-comparison-v1',JSON.stringify({countries:[{code:'CA',name:'Canada',category:'',experience:'never'}],users:{CA:{qa:8}}}));
      `})
      await send('Page.reload')
      await waitFor(() => evaluate(savedCountryRow), 'saved country shown after reload').catch(async error=>{
        const state = await evaluate("({url: location.href, data: localStorage.getItem('world-atlas-v1'), view: document.querySelector('.dock-body')?.innerText.slice(0,250)})")
        throw new Error(error.message + ' ' + JSON.stringify(state))
      })
    } else {
      await waitFor(() => evaluate(savedCountryRow), 'saved country after restart')
      const result = await evaluate("JSON.parse(localStorage.getItem('world-atlas-v1')).places[0]")
      assert.equal(result.score,9)
      assert.equal(result.note,'Saved note')
      assert.equal(await evaluate("JSON.parse(localStorage.getItem('world-atlas-comparison-v1')).users.CA.qa"),8)
      assert.equal(await evaluate("new Promise(resolve=>{const r=indexedDB.open('desktop-smoke',1);r.onsuccess=()=>{const db=r.result;const q=db.transaction('scores').objectStore('scores').get('CA');q.onsuccess=()=>{resolve(q.result);db.close()}}})"),9)
      assert.ok((await readdir(join(profile,'Backups'))).some(path => path.startsWith('atlas-')))
    }
    const browser = await (await fetch(base + '/json/version')).json()
    const exitSocket = new WebSocket(browser.webSocketDebuggerUrl)
    await new Promise((resolve,reject) => { exitSocket.onopen=resolve; exitSocket.onerror=reject })
    exitSocket.send(JSON.stringify({id:1,method:'Browser.close'}))
    await waitFor(() => child.exitCode !== null, 'application shutdown')
    exitSocket.close()
    await closed
  } catch(error) {
    throw new Error([error.message, ...rendererErrors, output].join('\n'), {cause:error})
  } finally {
    socket?.close()
    if (child.exitCode === null) child.kill()
  }
}
await launch(false)
if (process.env.ATLAS_QA_INSTALLER && process.env.ATLAS_QA_INSTALL_DIR) {
  const child = spawn(process.env.ATLAS_QA_INSTALLER, ['/S', '/D=' + process.env.ATLAS_QA_INSTALL_DIR], {
    windowsHide:true, windowsVerbatimArguments:true, stdio:'inherit',
  })
  const [code] = await once(child, 'exit')
  assert.equal(code, 0, 'same-version reinstall')
}
await launch(true)
console.log('Desktop smoke passed: local window, API, map, restart, scores, notes, IndexedDB and profile backup.')
