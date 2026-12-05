import countryFactsData from '../country-data/country-facts.json'
import { countryArea } from './countryArea'
import { normalizeCountryCode } from './countryCatalog'
import type { CountryProfile } from './countryProfile'
import { localeFor, type Language } from './language'

export type FactStatus = 'verified' | 'not-applicable' | 'unverified'
export type LanguageStatus = 'official' | 'working' | 'main' | 'regional'
export type CapitalRole = 'capital' | 'administrative' | 'legislative' | 'judicial' | 'royal' | 'seat' | 'declared' | 'economic'
type Labels = Partial<Record<Language, string>>
type Capital = { name: string; labels?: Labels; role?: CapitalRole }
type PublishedLanguage = { code: string; status: LanguageStatus; labels?: Labels }
type Fact<T> =
  | { status: 'verified'; value: T; sources: string[]; note?: string }
  | { status: 'not-applicable' | 'unverified'; sources: string[]; note: string }

export type ReviewedCountry = {
  archivePath?: string
  capitals: Fact<Capital[]>
  languages: Fact<PublishedLanguage[]>
  currencies: Fact<string[]>
  population: Fact<{ value: number; year: number }>
}

type FactsSnapshot = {
  revision: string
  reviewedOn: string
  sources: Record<string, { name: string; url: string }>
  countries: Record<string, ReviewedCountry>
  languageLabels: Record<string, Record<Language, string>>
  currencyLabels?: Record<string, Labels>
}

export type CountryFactSource = { name: string; url: string }
export type CountryFactKey = 'area' | Exclude<keyof ReviewedCountry, 'archivePath'>
export type CountryLanguageDetail = { code: string; name: string; status: LanguageStatus }
export type CountryCapitalDetail = { name: string; role: CapitalRole }

export type CountryFactsView = {
  profile: CountryProfile
  language: Language
  languages: CountryLanguageDetail[]
  capitals: CountryCapitalDetail[]
  sources: Record<CountryFactKey, CountryFactSource[]>
  reviewedOn: string
}

export const reviewedCountryFacts: FactsSnapshot = countryFactsData as FactsSnapshot

const currencyNames = new Map<Language, Intl.DisplayNames>()
function currencyName(code: string, language: Language) {
  let names = currencyNames.get(language)
  if (!names) {
    names = new Intl.DisplayNames(localeFor(language), { type: 'currency', fallback: 'none' })
    currencyNames.set(language, names)
  }
  return names.of(code)
}

function valueOf<T>(fact: Fact<T>): T | undefined {
  return fact.status === 'verified' ? fact.value : undefined
}

export function getCountryFactSources(ids: readonly string[], code: string): CountryFactSource[] {
  return ids.map(id => {
    const source = reviewedCountryFacts.sources[id]
    if (id === 'world-bank') return { ...source, url: `${source.url}?locations=${code}` }
    if (id === 'factbook') {
      const archivePath = reviewedCountryFacts.countries[code]?.archivePath
      if (archivePath) return { ...source, url: source.url + archivePath }
    }
    return source
  })
}

export function getCountryFacts(rawCode: string, language: Language): CountryFactsView | null {
  const code = normalizeCountryCode(rawCode)
  const entry = reviewedCountryFacts.countries[code]
  if (!entry) return null

  const area = countryArea(code)
  // Browsers differ in which language names their locale data provides.
  const languages = (valueOf(entry.languages) ?? []).flatMap(item => {
    const labels = reviewedCountryFacts.languageLabels[item.code]
    const name = item.labels?.[language] ?? labels?.[language] ?? item.labels?.en ?? labels?.en
    return name ? [{ code: item.code, status: item.status, name }] : []
  })
  const capitals = (valueOf(entry.capitals) ?? []).map(item => ({
    name: item.labels?.[language] ?? item.name,
    role: item.role ?? 'capital',
  }))
  const currencies = (valueOf(entry.currencies) ?? []).map(currency => {
    const labels = reviewedCountryFacts.currencyLabels?.[currency]
    return labels?.[language] ?? currencyName(currency, language) ?? labels?.en ?? currency
  })
  const sources = {
    area: area ? [{ name: countryAreaSourceName(area.source), url: area.source }] : [],
    capitals: getCountryFactSources(entry.capitals.sources, code),
    languages: getCountryFactSources(entry.languages.sources, code),
    currencies: getCountryFactSources(entry.currencies.sources, code),
    population: getCountryFactSources(entry.population.sources, code),
  }
  const population = valueOf(entry.population)
  const official = languages.filter(item => item.status === 'official')
  const primaryLanguages = official.length ? official : languages.filter(item => item.status !== 'regional')

  return {
    profile: {
      code, factsRevision: reviewedCountryFacts.revision, partial: false,
      areaKm2: area?.km2, areaSource: area?.source,
      capitals: capitals.map(item => item.name),
      languages: primaryLanguages.map(item => item.name),
      currencies,
      population: population && { ...population, url: sources.population[0].url },
    },
    language, languages, capitals, sources, reviewedOn: reviewedCountryFacts.reviewedOn,
  }
}

function countryAreaSourceName(url: string) {
  const match = Object.values(reviewedCountryFacts.sources).find(source => source.url === url)
  return match?.name ?? new URL(url).hostname
}
