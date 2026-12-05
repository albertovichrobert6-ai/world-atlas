import assert from 'node:assert/strict'
import test from 'node:test'
import countryCodes from '../country-data/country-codes.json'
import { getCountryFacts, reviewedCountryFacts, type ReviewedCountry } from '../src/countryFacts.ts'
import { languages } from '../src/language.ts'

const fields = ['capitals', 'languages', 'currencies', 'population'] as const satisfies readonly (keyof ReviewedCountry)[]

test('the reviewed snapshot covers all countries and records sources and gaps', () => {
  assert.deepEqual(Object.keys(reviewedCountryFacts.countries).sort(), [...countryCodes].sort())
  for (const [code, country] of Object.entries(reviewedCountryFacts.countries)) {
    const facts = getCountryFacts(code, 'en')!
    assert.ok(facts.profile.areaKm2 && facts.profile.areaKm2 > 0, code)
    assert.equal(facts.profile.factsRevision, reviewedCountryFacts.revision, code)
    assert.match(facts.reviewedOn, /^\d{4}-\d{2}-\d{2}$/)
    for (const field of fields) {
      const fact = country[field]
      const key = `${code} ${field}`
      if (fact.status === 'verified') {
        assert.ok(fact.sources.length > 0, key)
        if (Array.isArray(fact.value)) assert.ok(fact.value.length > 0, key)
      } else {
        assert.ok(fact.note.trim(), key)
        assert.equal('value' in fact, false, key)
      }
      for (const source of facts.sources[field]) {
        assert.ok(source.name, key)
        assert.equal(new URL(source.url).protocol, 'https:', key)
      }
    }
    if (country.population.status === 'verified') {
      assert.ok(Number.isInteger(country.population.value.value) && country.population.value.value > 0, code)
      assert.ok(country.population.value.year <= Number(facts.reviewedOn.slice(0, 4)), code)
    }
  }
})

test('localized languages have readable names and unique entries', () => {
  for (const code of countryCodes) {
    const fact = reviewedCountryFacts.countries[code].languages
    const entries = fact.status === 'verified' ? fact.value : []
    for (const { code: language } of languages) {
      const { languages: details } = getCountryFacts(code, language)!
      const codes = details.map(item => item.code)
      assert.deepEqual(codes, entries.map(item => item.code), code)
      assert.equal(new Set(codes).size, codes.length, code)
      for (const item of details) {
        assert.doesNotThrow(() => Intl.getCanonicalLocales(item.code), item.code)
        const label = reviewedCountryFacts.languageLabels[item.code]?.[language]
        assert.ok(label?.trim(), `${code} ${language} ${item.code}`)
        assert.notEqual(label.toLowerCase(), item.code.toLowerCase())
        assert.equal(item.name, entries.find(entry => entry.code === item.code)?.labels?.[language] ?? label)
        assert.notEqual(item.name.toLowerCase(), item.code.toLowerCase(), `${code} ${language}`)
      }
    }
  }
})

test('reviewed profiles distinguish language status and preserve exceptions', () => {
  const mali = getCountryFacts('ML', 'en')!
  assert.equal(mali.languages.filter(item => item.status === 'official').length, 13)
  assert.deepEqual(mali.languages.at(-1), { code: 'fr', name: 'French', status: 'working' })
  assert.equal(mali.profile.languages.length, 13)
  assert.equal(getCountryFacts('BO', 'es')?.profile.languages.length, 37)
  assert.deepEqual(getCountryFacts('ZA', 'en')?.capitals.map(({ role }) => role), ['administrative', 'legislative', 'judicial'])
  assert.ok(getCountryFacts('NZ', 'en')?.languages.every(item => item.status === 'official'))
  assert.equal(getCountryFacts('GQ', 'en')?.profile.capitals[0], 'Ciudad de la Paz')
  assert.deepEqual(getCountryFacts('BG', 'en')?.profile.currencies, ['Euro'])
  assert.deepEqual(getCountryFacts('CW', 'en')?.profile.currencies, ['Caribbean guilder'])
  assert.equal(getCountryFacts('AQ', 'en')?.profile.population, undefined)
  assert.equal(getCountryFacts('EH', 'en')?.profile.capitals.length, 0)
  assert.equal(getCountryFacts('ZZ', 'en'), null)
})
