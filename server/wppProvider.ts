import iso3Codes from '../country-data/country-iso3.json' with { type: 'json' }
import m49Codes from '../country-data/country-m49.json' with { type: 'json' }
import { FALLBACK_PRIORITY, type OfficialObservation, type OfficialProvider } from './officialObservation.ts'
import { csvRecords, fetchSourceCsv } from './sourceCsv.ts'

export const WPP_2024_CSV = 'https://population.un.org/wpp/assets/Excel%20Files/1_Indicator%20(Standard)/CSV_FILES/WPP2024_Demographic_Indicators_Medium.csv.gz'
const name = 'UN DESA · World Population Prospects 2024'
const url = 'https://population.un.org/wpp/'
const license = 'CC BY 3.0 IGO · United Nations, DESA, Population Division'
const firstYear = 2000
const lastEstimateYear = 2023
const countryCount = 237
const definitions = [
  { field: 'LEx', criterionId: 'life_expectancy', unit: 'years', name: 'Life expectancy at birth', valid: (value: number) => value > 0 && value <= 120 },
  { field: 'Q5', criterionId: 'child_mortality', unit: 'per 1,000 live births', name: 'Under-five mortality', valid: (value: number) => value >= 0 && value <= 1000 },
] as const
const columns = ['ISO2_code', 'ISO3_code', 'LocID', 'LocTypeName', 'Variant', 'Time', 'LEx', 'Q5'] as const

export function parseWpp2024(text: string, currentYear: number) {
  const observations: OfficialObservation[] = []
  const countriesByYear = new Map<number, Set<string>>()
  for (const row of csvRecords(text, columns, name)) {
    const year = Number(row.Time)
    if (row.LocTypeName !== 'Country/Area' || !['Estimates', 'Medium'].includes(row.Variant) ||
      !Number.isInteger(year) || year < firstYear || year > Math.min(currentYear, lastEstimateYear)) continue

    const countryCode = (iso3Codes as Record<string, string>)[row.ISO3_code]
    // WPP uses location 412 for XK, which has no M49 entry in the app's crosswalk.
    const m49 = (m49Codes as Record<string, string>)[row.LocID] ?? (row.LocID === '412' ? 'XK' : undefined)
    if (!countryCode || countryCode !== row.ISO2_code || countryCode !== m49) {
      throw new Error(`${name}: unexpected territory mapping for ${row.ISO3_code}/${row.LocID}`)
    }
    const countries = countriesByYear.get(year) ?? new Set<string>()
    if (countries.has(countryCode)) throw new Error(`${name}: duplicate ${countryCode} estimate for ${year}`)
    countries.add(countryCode)
    countriesByYear.set(year, countries)

    for (const definition of definitions) {
      const raw = row[definition.field]
      if (!raw) continue
      const value = Number(raw)
      if (!Number.isFinite(value) || !definition.valid(value)) throw new Error(`${name}: invalid ${definition.field} for ${countryCode}, ${year}`)
      observations.push({
        countryCode, criterionId: definition.criterionId, year, value, unit: definition.unit,
        provider: 'un-wpp', datasetId: `UN-WPP-2024:${definition.field}`, indicatorId: definition.field,
        name: `${definition.name} · ${name}`, url: WPP_2024_CSV, license, sourceUpdatedAt: '2024-07-11',
        priority: FALLBACK_PRIORITY, observationType: 'modelled', compatibility: 'canonical',
        definitionNote: 'Annual historical demographic estimate, both sexes, from the 2024 revision. The estimates end in 2023.',
      })
    }
  }
  return { observations, countriesByYear }
}

export const wppProvider: OfficialProvider = {
  id: 'un-wpp:2024-demographics', name, url, license, criteria: definitions.map(item => item.criterionId),
  async fetch(fetcher, currentYear) {
    const { text } = await fetchSourceCsv(WPP_2024_CSV, fetcher)
    const { observations, countriesByYear } = parseWpp2024(text, currentYear)
    const through = Math.min(currentYear, lastEstimateYear)
    const expected = through - firstYear + 1
    if (expected < 1 || countriesByYear.size !== expected || [...countriesByYear.values()].some(countries => countries.size !== countryCount) ||
      observations.length !== expected * countryCount * definitions.length) {
      throw new Error(`${name}: incomplete release`)
    }
    return observations
  },
}
