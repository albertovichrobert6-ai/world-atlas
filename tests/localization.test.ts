import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCountryCandidates, lookupCountry } from '../src/countryCatalog.ts'
import { localizedCategory } from '../src/categorySettings.ts'
import { isLanguage, languages, localeFor } from '../src/language.ts'
import { translate } from '../src/translate.ts'
import messages from '../src/translations.json'

test('every interface language follows the requested order and can name and search countries', () => {
  assert.deepEqual(languages.map(({ name }) => name), ['Русский','English','Français','Español','Português','Deutsch'])
  const germany = lookupCountry('DE')!
  assert.deepEqual(languages.map(({ code }) => germany[code]), ['Германия','Germany','Allemagne','Alemania','Alemanha','Deutschland'])
  for (const { code, locale } of languages) {
    assert.equal(isLanguage(code), true)
    assert.equal(localeFor(code), locale)
    assert.equal(lookupCountry(germany[code])?.code, 'DE')
    assert.equal(buildCountryCandidates([], code).find(country => country.code === 'DE')?.name, germany[code])
  }
  assert.equal(isLanguage('fr-FR'), false)
})

test('translated messages retain their values and user-created categories keep their text', () => {
  const placeholders = (message: string) => (message.match(/\{\d+\}/g) ?? []).sort()
  for (const [english, translations] of Object.entries(messages)) {
    assert.deepEqual(Object.keys(translations), ['fr','es','pt','de'], english)
    for (const message of Object.values(translations)) assert.deepEqual(placeholders(message), placeholders(english), english)
  }
  assert.equal(translate('fr', 'Пространство {0}', 'Workspace {0}', 2), 'Espace de travail 2')
  assert.equal(localizedCategory('Рассматриваю', 'es'), 'En consideración')
  assert.equal(localizedCategory('Сам придумал', 'de'), 'Сам придумал')
})
