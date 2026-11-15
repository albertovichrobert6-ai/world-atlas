import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildCountryCandidates, getCountryNames, normalizeCountryCode } from '../src/countryCatalog.ts'

test('catalog excludes pseudo-regions, unions and retired codes', () => {
  const countries = getCountryNames()
  assert.equal(countries.length, 250)
  for (const code of ['XA', 'XB', 'ZZ', 'EU', 'EZ', 'UN', 'AN', 'SU']) {
    assert.equal(normalizeCountryCode(code), '', code)
    assert.ok(!countries.some(country => country.code === code), code)
  }
  assert.ok(countries.some(country => country.code === 'XK'))
  assert.ok(countries.some(country => country.code === 'YT'))
})

test('aliases and repeated candidates produce one localized country with saved metadata', () => {
  const countries = buildCountryCandidates([
    { code: ' uk ', name: 'UK', category: 'My category' },
    { code: 'GB', name: 'Britain', category: '', favorite: true },
    { code: 'XA', name: 'Pseudo', category: '' },
  ], 'ru')
  const matches = countries.filter(country => country.code === 'GB')
  assert.equal(matches.length, 1)
  assert.equal(matches[0].name, 'Великобритания')
  assert.equal(matches[0].category, 'My category')
  assert.equal(matches[0].favorite, true)
  assert.equal(countries.length, 250)
})

test('catalog is localized and sorted in each interface language', () => {
  for (const language of ['ru', 'en'] as const) {
    const countries = buildCountryCandidates([], language)
    const collator = new Intl.Collator(language)
    assert.deepEqual(countries.map(country => country.name), countries.map(country => country.name).sort(collator.compare))
    assert.equal(countries.find(country => country.code === 'US')?.name, language === 'ru' ? 'Соединенные Штаты' : 'United States')
    assert.equal(new Set(countries.map(country => country.code)).size, countries.length)
  }
})

test('every selectable country has a valid local flag PNG', () => {
  for (const { code } of getCountryNames()) {
    const image = readFileSync(new URL(`../public/flags/${code.toLowerCase()}.png`, import.meta.url))
    assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', code)
    assert.equal(image.readUInt32BE(16), 320, `${code} high-resolution width`)
    assert.ok(image.readUInt32BE(20) > 0, `${code} height`)
  }
})

test("UN country count excludes territories and includes observer states", async()=>{
  const {UN_STATE_CODES}=await import("../src/countryCatalog.ts")
  assert.equal(UN_STATE_CODES.size,195)
  for(const code of ["VA","PS","FR","US"])assert.ok(UN_STATE_CODES.has(code))
  for(const code of ["AQ","GL","AX","TW","XK"])assert.ok(!UN_STATE_CODES.has(code))
})
