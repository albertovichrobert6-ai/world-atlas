import iso3Codes from '../country-data/country-iso3.json' with { type: 'json' }
import { FALLBACK_PRIORITY, sourceJson, type OfficialObservation, type OfficialProvider } from './officialObservation.ts'

const reportId = 'hom-victim'
const name = 'Intentional homicide victims · UNODC'
const url = 'https://data.unodc.org/api/dataset/reports/hom-victim'
const license = 'UNODC Data Portal · https://www.un.org/en/about-us/terms-of-use'
const firstYear = 2003
const dimensions = {
  indicator: 'Victims of intentional homicide', dimension: 'Total', category: 'Total',
  age: 'Total', sex: 'Total', unitofmeasurement: 'Rate per 100,000 population',
} as const

export function unodcHomicideUrl(currentYear: number) {
  const endpoint = new URL(`https://data.unodc.org/api/dataset/v1/reports/${reportId}/data`)
  const filters = { ...dimensions, year_start: String(firstYear), year_end: String(currentYear), limit: '10000' }
  for (const [key, value] of Object.entries(filters)) endpoint.searchParams.set(key, value)
  return endpoint.href
}

export function parseUnodcHomicide(row: Record<string, unknown>, currentYear: number): OfficialObservation | null {
  if (!row || Object.entries(dimensions).some(([filter, value]) => row[filter] !== value)) return null
  const countryCode = typeof row.iso3_code === 'string' ? (iso3Codes as Record<string, string>)[row.iso3_code] : undefined
  // Subnational codes (e.g. GBR_E_W or IRQ_KRI) cannot supply a whole-country rate.
  const year = row.year
  if (!countryCode || typeof year !== 'number' || !Number.isInteger(year) || year < firstYear || year > currentYear) return null
  const published = typeof row.value_str === 'string' ? row.value_str.trim() : ''
  const threshold = published.match(/^([<≤])\s*(\d+(?:[.,]\d+)?)$/)
  const value = threshold ? Number(threshold[2].replace(',', '.')) : row.value
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || (published && !threshold && Number(published) !== value)) return null

  return {
    countryCode, criterionId: 'crime', year, value, provider: 'unodc', datasetId: 'UNODC:hom-victim:ICCS0101',
    indicatorId: 'ICCS 0101', name, url, unit: 'per 100,000', license, priority: FALLBACK_PRIORITY,
    observationType: 'reported', compatibility: threshold ? 'context' : 'canonical',
    definitionNote: ['ICCS 0101, total population, all ages and both sexes.', row.source, row.footnote]
      .filter((description): description is string => typeof description === 'string' && Boolean(description)).join(' '),
    ...(threshold ? { qualifier: threshold[1] as '<' | '≤' } : {}),
  }
}

export const unodcProvider: OfficialProvider = {
  id: 'unodc:hom-victim', name, url, license, criteria: ['crime'],
  async fetch(fetcher, currentYear) {
    const { body, updatedAt } = await sourceJson(unodcHomicideUrl(currentYear), fetcher)
    if (body?.report?.id !== reportId || !Array.isArray(body.data) || !body.data.length || body.meta?.offset !== 0 ||
      body.meta?.count !== body.data.length || body.meta?.total !== body.data.length || body.meta?.next !== null) {
      throw new Error('UNODC: incomplete homicide release')
    }
    const rows = new Map<string, OfficialObservation>()
    const conflicts = new Set<string>()
    for (const row of body.data) {
      const observation = parseUnodcHomicide(row, currentYear)
      if (!observation) continue
      const key = `${observation.countryCode}:${observation.year}`
      const previous = rows.get(key)
      if (previous && (previous.value !== observation.value || previous.qualifier !== observation.qualifier)) conflicts.add(key)
      else if (!previous) rows.set(key, { ...observation, sourceUpdatedAt: updatedAt })
    }
    return [...rows].filter(([key]) => !conflicts.has(key)).map(([, row]) => row)
  },
}
