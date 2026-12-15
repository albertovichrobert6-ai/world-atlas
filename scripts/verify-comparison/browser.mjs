// Exercise the built desktop browser UI against the real built API in a disposable profile.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { preview } from 'vite'

const [directory, chromePath] = process.argv.slice(2)
if (!directory || !chromePath) throw new Error('Pass the verification directory and a desktop Chromium executable.')
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.ATLAS_AUDIT_PLAYWRIGHT || 'playwright-core')
const catalog = JSON.parse(await readFile(join(directory, 'catalog.json'), 'utf8'))
const groups = JSON.parse(await readFile(join(directory, 'groups.json'), 'utf8'))
process.env.PORT = '0'
process.env.ATLAS_SINGLE_USER_SYNC = '0'
delete process.env.ATLAS_DESKTOP_TOKEN
const status = JSON.parse(await readFile(join(directory,'source-status.json'),'utf8'))
const cutoff = Math.max(...[status.checkedAt,status.lastAttemptAt,...status.sources.map(s=>s.loadedAt)].filter(Boolean).map(Date.parse))
const RealDate = Date
globalThis.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [cutoff])) }
  static now() { return cutoff }
}
const realFetch = globalThis.fetch
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input)
  if (url.hostname === '127.0.0.1') return realFetch(input, init)
  return Promise.reject(new Error('The browser audit uses captured publisher responses'))
}
process.env.WORLD_ATLAS_COMPARISON_CACHE_FILE = resolve(directory, 'browser-cache.json')
await copyFile(join(directory,'after.json'),process.env.WORLD_ATLAS_COMPARISON_CACHE_FILE)
const { server } = await import('../../desktop/generated/api.mjs')
if (!server.listening) await once(server, 'listening')
const web = await preview({ configFile: false, root: process.cwd(), preview: {host:'127.0.0.1', port:0, proxy:{'/api':'http://127.0.0.1:' + server.address().port}} })
const browser = await chromium.launch({executablePath: chromePath, headless:true,
  args:['--disable-background-networking','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
const report = []
const limitedCoverageCountries = ['CN','BR','FJ','KZ','SD','IL']
try {
  for (const [language, dark, width, codes] of [
    ['en',true,1540,['ET','CN','IN','AU','NZ','UA']],
    ['ru',false,1240,['ET','CN','IN','AU','NZ','UA']],
    ['en',true,1540,['AF','AO','AI','AG','AW']],
    ['ru',false,1240,['AF','AO','AI','AG','AW']],
    ['en',true,1540,limitedCoverageCountries],
    ['ru',false,1240,limitedCoverageCountries],
    ['en',false,1240,['FO','JE','AQ']],
    ['ru',true,1540,['FO','JE','AQ']],
  ]) {
    const context = await browser.newContext({viewport:{width,height:920},locale:language})
    await context.addInitScript(({language, dark, codes, catalog}) => {
      localStorage.setItem('world-atlas-v1', JSON.stringify({language,dark,dockOpen:true,dockTab:'Сравнение',dockHeight:790,places:[]}))
      localStorage.setItem('world-atlas-comparison-v1', JSON.stringify({catalogVersion:2,trust:1,groups:catalog,
        users:Object.fromEntries(codes.map(code => [code,{crime:7}])),
        openGroups:Object.fromEntries(catalog.map(g => [g.id,true])),
        countries:codes.map(code=>({code,name:code,category:'',experience:'never'}))}))
    },{language,dark,codes,catalog})
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(String(e)))
    await page.clock.setFixedTime(new RealDate(cutoff))
    await page.goto('http://127.0.0.1:' + web.httpServer.address().port, {waitUntil:'domcontentloaded'})
    try {
      await page.waitForFunction(() => [...document.querySelectorAll('.compare-final-result strong')].some(el => /\d/.test(el.textContent)), undefined, {timeout:35000})
    } catch (cause) {
      throw new Error(`Comparison failed to load for ${codes.join(', ')} in ${language}. ${errors.join(' ')}`,{cause})
    }
    const headers = page.locator('.compare-country-heading .compare-header-score b')
    const finals = page.locator('.compare-final-result strong')
    const headData = await headers.allTextContents()
    assert.equal(headData.length,codes.length)
    assert.deepEqual(headData, await finals.allTextContents())
    assert.deepEqual(headData, await page.locator('.is-data-summary .compare-summary-value strong').allTextContents())
    const places = async (selector) => page.locator(selector).evaluateAll(nodes => nodes.map(el => el.querySelector('.compare-place-values')?.textContent || ''))
    const positions = async () => (await places('.compare-final-score')).map(text => text.match(/\d+/g)?.map(Number))
    const medals = () => page.locator('.compare-final-score').evaluateAll(nodes =>
      nodes.map(node => node.querySelector('.compare-rank-badge[data-medal] svg')?.closest('.compare-rank-badge').dataset.medal ?? null))
    const finalRow = page.locator('.compare-final-row')
    const oldLegend = finalRow.getByText(/Two places show the position|Два места показывают позицию/)
    const sharedNotice = page.locator('.compare-shared-coverage-link')
    const inScore = page.locator('.compare-data-in-score')
    const screenshotCase = codes === limitedCoverageCountries
    assert.deepEqual(await places('.compare-country-heading'), await places('.compare-final-score'))
    assert.ok((await page.locator('.compare-country-heading').allTextContents()).every(text => !/Limited shared data|Мало общих данных/i.test(text)))
    assert.equal(await oldLegend.count(),0)
    if (screenshotCase) {
      assert.deepEqual(headData.map(text => text.replace(',','.')), ['8.0','7.63','7.61','7.8','4.3','8.3'])
      assert.deepEqual(await positions(), [[6],[3],[4],[2],[5],[1]])
      assert.deepEqual(await medals(), [null,'bronze',null,'silver',null,'gold'])
      assert.match(await page.locator('.compare-final-score [data-medal="gold"]').getAttribute('title'), /Provisional position|Предварительное место/)
      assert.equal(await page.locator('.compare-final-score[data-rank]').count(),0)
      assert.deepEqual((await inScore.locator('b').allTextContents()).map(Number), [22,26,27,26,23,27])
      assert.equal(await page.locator('[data-limited-data],.compare-coverage-warning').count(),0)
      assert.equal(await sharedNotice.count(),1)
      assert.match(await sharedNotice.innerText(), /16\/28.*4\/7/)
      await sharedNotice.click()
      await page.waitForFunction(() => document.activeElement?.matches('.compare-shared-coverage-details'))
      assert.match(await page.locator('.compare-shared-coverage-details').innerText(),/17.*6/)

      const countryBasis = language === 'ru' ? 'Доступные критерии страны' : 'Available criteria for this country'
      const chinaCoverage = page.locator('.compare-completion.is-data').first()
      await chinaCoverage.hover()
      await page.getByRole('tooltip').filter({hasText:countryBasis}).waitFor()
      assert.equal(await inScore.first().getAttribute('title'),countryBasis)
      await inScore.first().press('Enter')
      await page.waitForFunction(() => document.activeElement?.matches('.compare-coverage-details'))
      const details = await page.locator('.compare-coverage-details').innerText()
      assert.match(details, /22 (of|из) 28.*5 (of|из) 7/)
      assert.match(details, /least 6 sections|не менее 6 разделов/)
      assert.doesNotMatch(details, /least 17 current criteria|не менее 17 актуальных критериев/)
    } else if (codes.includes('CN')) {
      const results = await positions()
      assert.deepEqual(results[codes.indexOf('CN')],[6])
      assert.ok(results.every(result => result?.length === 1))
      const sample = groups.find(g => g.selected.join() === codes.join())
      for (const [i, text] of headData.entries()) {
        const score = sample.data[i].dataTotal
        const precision = text.split(/[.,]/)[1]?.length || 0
        assert.ok(Math.abs(Number(text.replace(',','.')) - score) <= .5 * 10 ** -precision)
      }
      assert.equal(await page.locator('.compare-final-score [data-medal="gold"] svg').count(),1)
      assert.equal(await sharedNotice.count(),0)
      assert.equal(await page.locator('.compare-coverage-warning').count(),0)
    } else if (codes.includes('AF')) {
      const expected = [[3],[2],[2,5],[1],[1,4]]
      assert.deepEqual(await positions(),expected)
      const visiblePlaces = await page.locator('.compare-country-heading .compare-place-values').evaluateAll(nodes =>
        nodes.every(node => {
          const box = node.getBoundingClientRect()
          const heading = node.closest('.compare-country-heading').getBoundingClientRect()
          return box.width > 0 && box.right <= heading.right + 1
        }))
      assert.equal(visiblePlaces,true)
      assert.equal(await page.locator('.compare-country-heading .compare-coverage-warning,.compare-country-heading .compare-header-warning').count(),0)
      const warnings = await page.locator('.compare-final-score > .compare-coverage-warning').evaluateAll(nodes =>
        nodes.map(button => ({
          code: button.closest('.compare-final-score').dataset.country,
          top: button.getBoundingClientRect().top,
          scoreBottom: button.previousElementSibling.getBoundingClientRect().bottom,
        })))
      assert.deepEqual(warnings.map(warning => warning.code),['AI','AW'])
      assert.ok(warnings.every(({top,scoreBottom}) => top >= scoreBottom && top === warnings[0].top))
      assert.equal(await sharedNotice.count(),1)
      assert.match(await sharedNotice.innerText(), /19\/28.*5\/7/)
      assert.deepEqual(await medals(), ['bronze','silver',null,'gold',null])
      await page.locator('.compare-trust-options button').nth(1).click()
      assert.deepEqual(await positions(),expected)
      await page.locator('.compare-trust-options button').nth(2).click()
    } else {
      const cell = (code, criterion) => page.locator('.compare-cell[data-country="' + code + '"][data-criterion="' + criterion + '"]')
      const verify = async (code, criterion, number, year) => {
        assert.match(await cell(code,criterion).locator('.compare-raw-observation strong').innerText(), number)
        assert.equal(await cell(code,criterion).locator('time').innerText(), year)
      }
      await verify('FO','child_mortality',/8[.,]4/,'2024')
      await verify('JE','prospects',/[-−]2/,'2025')
      await verify('JE','life_expectancy',/83[.,]7/,'2025')
      assert.match(await cell('JE','life_expectancy').locator('.compare-observation-meta').innerText(),/Context|Справочно/)
      assert.equal(await cell('AQ','life_expectancy').locator('time,.compare-raw-observation').count(),0)
      const antarctica = page.locator('.compare-final-score[data-country="AQ"]')
      assert.equal(await antarctica.locator('strong').innerText(),'—')
      assert.equal(await antarctica.locator('.compare-coverage-warning').count(),0)
      await inScore.nth(codes.indexOf('AQ')).click()
      await page.waitForFunction(() => document.activeElement?.matches('.compare-coverage-details'))
      assert.match(await page.locator('.compare-coverage-details').innerText(), /no usable current indicators|Пригодных актуальных показателей/)
    }
    const buttons = page.locator('.compare-trust-options button')
    await buttons.nth(1).click()
    assert.deepEqual(await headers.allTextContents(), headData)
    assert.notDeepEqual(await finals.allTextContents(), headData)
    assert.equal(await oldLegend.count(),0)
    if (screenshotCase) assert.equal(await sharedNotice.count(),1)
    await buttons.nth(0).click()
    assert.ok((await finals.allTextContents()).every(v => /^7([.,]0)?$/.test(v)))
    assert.deepEqual(await positions(),codes.map(()=>[1]))
    assert.equal(await page.locator('.compare-final-row :is(.compare-shared-coverage-link,.compare-coverage-warning,.compare-place-legend)').count(),0)
    await buttons.nth(2).click()
    assert.deepEqual(await finals.allTextContents(), headData)
    const testedTheme = await page.locator('main.app').getAttribute('class')
    assert.ok(testedTheme.split(' ').includes(dark ? 'dark' : 'light'))
    report.push({language,dark,width,codes,headData,places:await places('.compare-final-score'),themeClasses:testedTheme})
    if (screenshotCase) {
      await page.locator('.compare-remove-country').nth(codes.indexOf('SD')).click()
      await page.waitForFunction(() => document.querySelectorAll('.compare-final-score[data-rank]').length === 4)
      assert.equal(await sharedNotice.count(),0)
      assert.equal(await inScore.nth(1).getAttribute('title'),language === 'ru' ? 'Общие критерии' : 'Shared criteria')

      await page.getByRole('button',{name:language === 'ru' ? 'Добавить страну' : 'Add country',exact:true}).click()
      const picker = page.locator('.compare-country-picker')
      await picker.getByRole('searchbox').fill('SD')
      await picker.getByRole('button').filter({has:page.getByText(language === 'ru' ? 'Судан' : 'Sudan',{exact:true})}).click()
      await sharedNotice.waitFor()
      assert.match(await sharedNotice.innerText(), /16\/28.*4\/7/)
      await page.setViewportSize({width:1100,height:920})
      assert.equal(await sharedNotice.count(),1)
      assert.ok(await sharedNotice.evaluate(button => {
        const bounds = button.getBoundingClientRect()
        const final = button.closest('.compare-final-row').getBoundingClientRect()
        return bounds.width > 0 && bounds.right <= final.right && bounds.bottom <= final.bottom
      }))
    }
    assert.deepEqual(errors,[])
    await context.close()
  }
  await writeFile(join(directory,'browser.json'),JSON.stringify(report,null,2))
  console.log(report.length,'desktop scenarios passed')
} finally {
  await browser.close()
  await web.close()
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
  globalThis.fetch = realFetch
  globalThis.Date = RealDate
}
