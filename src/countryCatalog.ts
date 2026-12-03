import { languages, type Language } from './language'
import countryCodes from '../country-data/country-codes.json'
import countryFlagAliases from '../country-data/country-flag-aliases.json'

export type CountryName = { code: string } & Record<Language, string>
export type CountryCandidate = { code: string; name: string; category: string; favorite?: boolean }

// ISO 3166-1 countries and territories, plus XK used by the atlas for Kosovo.
// DisplayNames also recognises pseudo-locales, unions and retired codes; it is
// used for labels only, never to decide which countries exist in the picker.
const supportedCodes = new Set(countryCodes)
// UN member states plus the Holy See and Palestine. Other ISO entries are territories,
// disputed or special-status areas, and are still available throughout the atlas.
const nonUNStateCodes = new Set('AS AI AQ AW AX BM BL BQ BV CC CK CW CX FK FO GF GG GI GL GP GS GU HK HM IM IO JE KY MF MO MP MQ MS NC NF NU PF PM PN PR RE SH SJ SX TC TF TK TW UM VG VI WF XK YT EH'.split(' '))
export const UN_STATE_CODES = new Set(countryCodes.filter(code=>!nonUNStateCodes.has(code)))

const aliases: Record<string, string> = { UK: 'GB', EL: 'GR' }

export function normalizeCountryCode(value: string): string {
  const code = value.trim().toUpperCase()
  const canonical = aliases[code] || code
  return supportedCodes.has(canonical) ? canonical : ''
}

let countryNames: CountryName[] | undefined
export function getCountryNames(): CountryName[] {
  if (!countryNames) {
    const displayNames = languages.map(({ code }) => [code, new Intl.DisplayNames(code, { type: 'region' })] as const)
    countryNames = countryCodes.map(code => ({
      code, ...Object.fromEntries(displayNames.map(([lang, names]) => [lang, names.of(code) || code])),
    }) as CountryName)
  }
  return countryNames
}

let countryLookup: Map<string, ReturnType<typeof getCountryNames>[number]> | undefined
export function lookupCountry(value: string) {
  if (!countryLookup) {
    countryLookup = new Map()
    for (const country of getCountryNames()) for (const name of [country.code, country.ru, country.en]) countryLookup.set(normalizeSearchText(name), country)
    for (const country of getCountryNames()) for (const { code } of languages.slice(2)) {
      const name = normalizeSearchText(country[code])
      if (!countryLookup.has(name)) countryLookup.set(name, country)
    }
  }
  return countryLookup.get(normalizeSearchText(value))
}
export function normalizeSearchText(value: string) { return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\u0451/g,'\u0435').toLocaleLowerCase().trim() }
export function countryCodeFromName(value: string) {
  const normalized=normalizeSearchText(value)
  if(/^[a-z]{2}$/i.test(value.trim()))return value.trim().toUpperCase()
  const aliases:Record<string,string>={'китайская народная республика':'CN','people\'s republic of china':'CN'}
  if(aliases[normalized])return aliases[normalized]
  const alias=countryFlagAliases[normalized as keyof typeof countryFlagAliases]
  if(alias)return alias
  return lookupCountry(value)?.code||''
}
export function placeNameLabel(place: {name:string;country:string}) {
  if(!place.name)return ''
  if(normalizeSearchText(place.name)===normalizeSearchText(place.country||''))return ''
  const nameCode=countryCodeFromName(place.name),countryCode=countryCodeFromName(place.country||'')
  return nameCode&&(!countryCode||nameCode===countryCode)?'':place.name
}

export function isCountryPlace(place: unknown): place is { name: string; country: string } {
  if (!place || typeof place !== 'object') return false
  const { name = '', country } = place as { name?: unknown; country?: unknown }
  return typeof name === 'string' && typeof country === 'string' &&
    Boolean(normalizeCountryCode(countryCodeFromName(country))) && !placeNameLabel({ name, country })
}

export function buildCountryCandidates(candidates: CountryCandidate[], language: Language): CountryCandidate[] {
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
