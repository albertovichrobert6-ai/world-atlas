import { FALLBACK_PRIORITY, type OfficialProvider } from './officialObservation.ts'

const url = 'https://www.abs.gov.au/census/find-census-data/quickstats/2021/'
const name = '2021 Census QuickStats · Australian Bureau of Statistics'
const license = 'CC BY 4.0 · Australian Bureau of Statistics'
const territories = [
  { countryCode: 'NF', geography: '90104', name: 'Norfolk Island' },
  { countryCode: 'CC', geography: '90102', name: 'Cocos (Keeling) Islands' },
  { countryCode: 'CX', geography: '90101', name: 'Christmas Island' },
]

export const absCensusProvider: OfficialProvider = {
  id: 'abs:2021-territory-census-work', name, url: 'https://www.abs.gov.au/census/guide-census-data/about-census-tools/quickstats',
  license, criteria: ['work'], countries: territories.map(row => row.countryCode),
  async fetch(fetcher) {
    return Promise.all(territories.map(async territory => {
      const { countryCode, geography } = territory
      const report = url + geography
      const response = await fetcher(report, { signal: AbortSignal.timeout(30_000) })
      if (!response.ok || response.status === 206) throw new Error(`ABS census ${geography}: HTTP ${response.status}`)
      const html = await response.text()
      const rows = [...html.matchAll(/<th\b[^>]*>\s*Unemployed\s*<\/th>\s*<td[^>]*>[\d,]+<\/td>\s*<td[^>]*>\s*(\d+(?:\.\d+)?)\s*<\/td>/gi)]
      const value = Number(rows[0]?.[1])
      if (rows.length !== 1 || !(value >= 0 && value <= 100) || !html.includes(territory.name) ||
        !html.includes('2021 Census') || !/people aged 15 and over who reported being in the labour force/i.test(html)) {
        throw new Error(`ABS census ${geography}: incomplete or unexpected unemployment table`)
      }
      return {
        countryCode, criterionId: 'work', year: 2021, value, unit: '%', name, url: report, license,
        datasetId: `ABS:Census2021:QuickStats:${geography}`, indicatorId: 'Labour force status / Unemployed',
        provider: 'abs', priority: FALLBACK_PRIORITY, observationType: 'reported', compatibility: 'context',
        definitionNote: 'Published census reference-week share of the labour force aged 15 and over. Historical context only.',
      }
    }))
  },
}
