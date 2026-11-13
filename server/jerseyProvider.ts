import { sourceJson, type OfficialObservation, type OfficialProvider } from './officialObservation.ts'

const base = 'https://opendata.gov.je/api/3/action/'
const license = 'Open Government Licence – Jersey v1.0 · https://opendata.gov.je/'

async function resourceId(packageId: string, name: RegExp, fetcher: typeof fetch) {
  const { body } = await sourceJson(`${base}package_show?id=${packageId}`, fetcher)
  if (!body.success || !Array.isArray(body.result?.resources)) throw new Error('Missing Jersey package metadata')
  const candidates = body.result.resources.filter((resource: any) => resource.datastore_active && name.test(resource.name || ''))
  if (candidates.length !== 1) throw new Error('Current Jersey statistical resource could not be selected unambiguously')
  return candidates[0].id as string
}

async function records(resource: string, fetcher: typeof fetch) {
  const { body } = await sourceJson(`${base}datastore_search?resource_id=${resource}&limit=1000`, fetcher)
  if (!body.success || !Array.isArray(body.result?.records) || body.result.total > body.result.records.length) throw new Error('Incomplete Jersey datastore response')
  const { body: metadata } = await sourceJson(`${base}resource_show?id=${resource}`, fetcher)
  if (!metadata.success) throw new Error('Missing Jersey resource metadata')
  return { rows: body.result.records, updatedAt: metadata.result.last_modified || undefined, description: metadata.result.description || '' }
}

export const jerseyProviders: OfficialProvider[] = [{
  id: 'jersey:real-gdp-per-capita-growth', name: 'Real GDP per capita growth · Statistics Jersey', countries: ['JE'], criteria: ['prospects'], license,
  url: 'https://opendata.gov.je/dataset/national-accounts',
  async fetch(fetcher, currentYear) {
    const resource = await resourceId('national-accounts', /^GDP per head of population$/i, fetcher)
    const { rows, updatedAt, description } = await records(resource, fetcher)
    if (!/real terms in constant/i.test(description)) throw new Error('Jersey GDP resource definition changed')
    const values = new Map<number, number>(rows.map((row: any) => [Number(row.Year), Number(row['GDP per head of population'])]))
    return [...values].flatMap(([year, value]): OfficialObservation[] => {
      const previous = values.get(year - 1)
      if (!Number.isInteger(year) || year >= currentYear || !previous || !Number.isFinite(value) || value <= 0) return []
      return [{ countryCode: 'JE', criterionId: 'prospects', year, value: (value / previous - 1) * 100,
        name: this.name, url: this.url, unit: '%', license, provider: 'jersey', datasetId: `JERSEY:${resource}`, indicatorId: 'real-gdp-per-head-growth',
        priority: 3, observationType: 'reported', compatibility: 'canonical', sourceUpdatedAt: updatedAt,
        definitionNote: 'Annual real GDP per capita growth calculated from successive constant-price GDP per head observations within the same release; current-year observations excluded.' }]
    })
  },
}, {
  id: 'jersey:life-expectancy', name: 'Life expectancy at birth · Statistics Jersey', countries: ['JE'], criteria: ['life_expectancy'], license,
  url: 'https://opendata.gov.je/dataset/annual-mortality',
  async fetch(fetcher, currentYear) {
    const resource = await resourceId('annual-mortality', /^Life expectancy$/i, fetcher)
    const { rows, updatedAt } = await records(resource, fetcher)
    return rows.flatMap((row: any): OfficialObservation[] => {
      const year = Number(row['End Year']), value = Number(row['All LE at birth'])
      if (row['All LE at birth'] == null || row['All LE at birth'] === '' || !Number.isInteger(year) || year > currentYear || !Number.isFinite(value)) return []
      return [{ countryCode: 'JE', criterionId: 'life_expectancy', year, value, name: this.name, url: this.url, unit: 'years', license,
        provider: 'jersey', datasetId: `JERSEY:${resource}`, indicatorId: 'life-expectancy-at-birth', priority: 3, observationType: 'reported',
        compatibility: 'context', sourceUpdatedAt: updatedAt, definitionNote: `Pooled life table for ${row.Years}, both sexes. Three-year period differs from the annual stock criterion; context only.` }]
    })
  },
}]
