import { app, BrowserWindow, desktopCapturer, dialog, net, protocol, session, shell, Menu } from 'electron'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { access, mkdir } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { saveProfileBackup } from './profile-backup.mjs'
import { setupSpeech } from '../scripts/setup-speech.mjs'

const scheme = 'world-atlas'
const startUrl = `${scheme}://app/`
const appId = 'org.worldatlas.desktop'
const profileOverride = app.commandLine.getSwitchValue('user-data-dir')
const profile = isAbsolute(profileOverride) ? profileOverride : join(app.getPath('appData'), 'WorldAtlas')
mkdirSync(profile, { recursive: true })
app.setPath('userData', profile)
app.setName('World Atlas')
app.setAppUserModelId(appId)
protocol.registerSchemesAsPrivileged([{ scheme, privileges: {
  standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true,
} }])

let server
let stopSpeech
let window
let speechInstall
const local = (url) => {
  try {
    const parsed = new URL(url)
    return parsed.protocol === `${scheme}:` && parsed.host === 'app' && !parsed.username && !parsed.password
  } catch { return false }
}

function permissions(allowedPage, permission, requestingUrl, mediaTypes) {
  if (!allowedPage || !local(requestingUrl)) return false
  if (permission === 'media') return mediaTypes.length > 0 && mediaTypes.every(type => type === 'audio')
  return ['clipboard-sanitized-write', 'fullscreen', 'display-capture'].includes(permission)
}

const policy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https:",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https:",
  "connect-src 'self' https:",
  "media-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

async function installSpeech() {
  if (speechInstall || !window || window.isDestroyed()) return
  const owner = window
  const choice = await dialog.showMessageBox(owner, {
    type: 'question', title: 'World Atlas',
    message: 'Установить локальную диктовку? / Install local dictation?',
    detail: 'Модель и движок будут загружены из интернета. / The model and engine will be downloaded.',
    buttons: ['Установить / Install', 'Отмена / Cancel'], defaultId: 1, cancelId: 1,
  })
  if (choice.response !== 0 || speechInstall || owner.isDestroyed()) return
  const controller = new AbortController()
  speechInstall = controller
  const progress = (value) => { if (!owner.isDestroyed()) owner.setProgressBar(value) }
  progress(2)
  try {
    await setupSpeech(join(profile, 'speech'), {
      signal: controller.signal,
      onProgress: (_file, fraction) => progress(fraction ?? 2),
    })
    if (!owner.isDestroyed()) await dialog.showMessageBox(owner, { message: 'Диктовка установлена / Dictation installed' })
  } catch (error) {
    if (!controller.signal.aborted) dialog.showErrorBox('World Atlas', `Не удалось установить диктовку / Dictation setup failed.\n\n${error.message}`)
  } finally {
    speechInstall = undefined
    progress(-1)
  }
}

async function initialize() {
  await mkdir(profile, { recursive: true })
  const dist = join(app.getAppPath(), 'dist')
  await access(join(dist, 'index.html'))
  const token = randomBytes(32).toString('hex')
  const speech = join(profile, 'speech')
  const cache = join(profile, 'data')
  Object.assign(process.env, {
    PORT: '0',
    ATLAS_SINGLE_USER_SYNC: '0',
    ATLAS_DESKTOP_TOKEN: token,
    WORLD_ATLAS_COUNTRY_CACHE_FILE: join(cache, 'country-profiles.json'),
    WORLD_ATLAS_COMPARISON_CACHE_FILE: join(cache, 'comparison-cache.json'),
    ATLAS_WHISPER_BIN: join(speech, 'bin', 'Release', 'whisper-cli.exe'),
    ATLAS_WHISPER_MODEL: join(speech, 'ggml-small-q5_1.bin'),
  })
  const backend = await import('./generated/api.mjs')
  server = backend.server
  stopSpeech = backend.stopNoteSpeech
  if (!server.listening) await once(server, 'listening')
  const api = `http://127.0.0.1:${server.address().port}`
  const browser = session.defaultSession
  browser.setPermissionRequestHandler((contents, permission, callback, details) => {
    callback(permissions(local(contents?.getURL()), permission, details.requestingUrl ?? contents?.getURL(), details.mediaTypes ?? []))
  })
  browser.setPermissionCheckHandler((contents, permission, url, details) =>
    permissions(local(contents?.getURL()), permission, url, details.mediaType ? [details.mediaType] : []))
  browser.setDisplayMediaRequestHandler(async (request, callback) => {
    if (!window || window.isDestroyed() || !request.userGesture || !request.audioRequested
        || !local(request.securityOrigin) || !local(request.frame?.url) || request.frame !== window.webContents.mainFrame) {
      callback({})
      return
    }
    try {
      const screens = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
      if (!screens.length || window.isDestroyed()) { callback({}); return }
      const answer = await dialog.showMessageBox(window, {
        message: 'Выберите экран для системного звука / Choose a screen for system audio',
        detail: 'Звук используется для анимации диаграммы. / System audio animates the chart.',
        buttons: [...screens.map(source => source.name), 'Отмена / Cancel'],
        defaultId: screens.length, cancelId: screens.length,
      })
      const source = screens[answer.response]
      callback(source ? { video: source, audio: 'loopback' } : {})
    } catch { callback({}) }
  })

  protocol.handle(scheme, async request => {
    if (!local(request.url)) return new Response(null, { status: 404 })
    try {
      const url = new URL(request.url)
      if (url.pathname.startsWith('/api/')) {
        const headers = new Headers({ 'X-Atlas-Desktop-Token': token })
        for (const key of ['Content-Type', 'Range', 'Accept-Language']) {
          const value = request.headers.get(key)
          if (value) headers.set(key, value)
        }
        return await fetch(api + url.pathname + url.search, {
          method: request.method, headers, body: request.body,
          duplex: 'half', redirect: 'error', signal: request.signal,
        })
      }
      if (request.method !== 'GET') return new Response(null, { status: 405 })
      const file = resolve(dist, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname))
      const rel = relative(dist, file)
      if (!rel || isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep)) return new Response(null, { status: 404 })
      const range = request.headers.get('Range')
      const response = await net.fetch(pathToFileURL(file).href, {
        headers: range ? { Range: range } : undefined,
        signal: request.signal,
      })
      const headers = new Headers(response.headers)
      headers.set('Content-Security-Policy', policy)
      headers.set('X-Content-Type-Options', 'nosniff')
      return new Response(response.body, { status: response.status, headers })
    } catch {
      return new Response(null, { status: 404 })
    }
  })

  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'World Atlas', submenu: [
      { label: 'Открыть папку данных / Open data folder', click: () => void shell.openPath(profile) },
      { label: 'Установить диктовку / Install dictation', click: () => void installSpeech() },
      { label: 'Отменить загрузку диктовки / Cancel dictation download', click: () => speechInstall?.abort() },
      { type: 'separator' },
      { role: 'quit' },
    ] },
    { role: 'editMenu' },
    { role: 'viewMenu', submenu: [{ role: 'reload' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
  ]))
  window = new BrowserWindow({
    width: 1440, height: 920, minWidth: 815, minHeight: 660,
    backgroundColor: '#11151b', title: 'World Atlas', show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true },
  })
  window.webContents.on('will-navigate', (event, url) => { if (!local(url)) event.preventDefault() })
  window.webContents.on('will-redirect', (event, url) => { if (!local(url)) event.preventDefault() })
  window.webContents.on('will-attach-webview', event => event.preventDefault())
  window.webContents.setWindowOpenHandler(({ url }) => {
    try { if (new URL(url).protocol === 'https:') void shell.openExternal(url).catch(() => {}) } catch {}
    return { action: 'deny' }
  })
  window.once('ready-to-show', () => window.show())
  await window.loadURL(startUrl)
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => {
    speechInstall?.abort()
    stopSpeech?.()
    server?.close()
    server?.closeAllConnections()
  })
  app.whenReady().then(async () => {
    await saveProfileBackup(profile).catch(error => console.warn('World Atlas backup:', error.message))
    await initialize()
  }).catch(error => {
    dialog.showErrorBox('World Atlas', `Не удалось запустить приложение / Could not start the app.\n\n${error.message}`)
    app.quit()
  })
}
