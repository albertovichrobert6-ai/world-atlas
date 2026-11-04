import countryCodes from './data/country-codes.json'

export type CountryName = { code: string; ru: string; en: string }
export type CountryCandidate = { code: string; name: string; category: string; favorite?: boolean }

// ISO 3166-1 countries and territories, plus XK used by the atlas for Kosovo.
// DisplayNames also recognises pseudo-locales, unions and retired codes; it is
// used for labels only, never to decide which countries exist in the picker.
const supportedCodes = new Set(countryCodes)
const aliases: Record<string, string> = { UK: 'GB', EL: 'GR' }

export function normalizeCountryCode(value: string): string {
  const code = value.trim().toUpperCase()
  const canonical = aliases[code] || code
  return supportedCodes.has(canonical) ? canonical : ''
}

let countryNames: CountryName[] | undefined
export function getCountryNames(): CountryName[] {
  if (!countryNames) {
    const ru = new Intl.DisplayNames(['ru'], { type: 'region' })
    const en = new Intl.DisplayNames(['en'], { type: 'region' })
    countryNames = countryCodes.map(code => ({ code, ru: ru.of(code) || code, en: en.of(code) || code }))
  }
  return countryNames
}

export function buildCountryCandidates(candidates: CountryCandidate[], language: 'ru' | 'en'): CountryCandidate[] {
  const metadata = new Map<string, CountryCandidate>()
  for (const candidate of candidates) {
    const code = normalizeCountryCode(candidate.code)
    if (!code) continue
    const previous = metadata.get(code)
    metadata.set(code, {
      ...candidate, code,
      category: previous?.category || candidate.category,
      favorite: Boolean(previous?.favorite || candidate.favorite),
    })
  }
  const collator = new Intl.Collator(language)
  return getCountryNames().map(country => ({
    ...metadata.get(country.code), code: country.code, name: country[language],
    category: metadata.get(country.code)?.category || '',
  })).sort((a, b) => collator.compare(a.name, b.name))
}
