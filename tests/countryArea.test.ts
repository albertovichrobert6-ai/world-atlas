import assert from 'node:assert/strict'
import test from 'node:test'
import countryCodes from '../country-data/country-codes.json'
import areaData from '../country-data/country-areas.json'
import { countryArea, countryAreaLabel, formatCountryArea, withCountryArea } from '../src/countryArea.ts'

test('every country has a sourced positive area or a recorded gap', () => {
  const unavailable = []
  for (const code of countryCodes) {
    const area = countryArea(code)
    if (!area) {
      unavailable.push(code)
      continue
    }
    assert.ok(Number.isFinite(area.km2) && area.km2 > 0, code)
    assert.equal(new URL(area.source).protocol, 'https:', code)
  }
  assert.deepEqual(unavailable, areaData.unavailable)
})

test('area keeps small fractions in both languages and overrides older profile values', () => {
  const area = countryArea('VA')
  assert.equal(formatCountryArea(area, 'en', true), '0.44 km²')
  assert.equal(formatCountryArea(area, 'ru', true), '0,44 км²')
  assert.equal(countryAreaLabel(countryArea('BQ'), 'en'), 'Area')
  assert.equal(countryAreaLabel(countryArea('SH'), 'en'), 'Land area')
  const saved = { code: 'VA', areaKm2: 0, summary: 'Cached information', partial: true, capitals: [], languages: [], currencies: [] }
  assert.equal(withCountryArea(saved).areaKm2, 0.44)
  assert.equal(withCountryArea(saved).summary, saved.summary)
  assert.equal(withCountryArea({ ...saved, code: 'ZZ' }).areaKm2, undefined)
  assert.equal(countryArea(' zz '), undefined)
})

test('area uses the correct units for Kyrgyzstan and a dated land-area estimate for the US outlying islands', () => {
  assert.equal(countryArea('KG')?.km2, 199949)
  assert.equal(countryArea('UM')?.km2, 41.4)
  assert.equal(countryArea('UM')?.year, 2000)
  assert.equal(countryAreaLabel(countryArea('UM'), 'en'), 'Land area')
})
