import { sourceJson, type OfficialObservation, type OfficialProvider } from './officialObservation.ts'

const base = 'https://opendata.gov.je/api/3/action/'
const license = 'Open Government Licence – Jersey v1.0 · https://opendata.gov.je/'
const economyBulletin = 'https://stats.je/statistic/national-accounts/'
const healthIndex = 'https://www.gov.je/Health/PublicHealth/Pages/StatesReports.aspx'

async function publicDocument(url: string, fetcher: typeof fetch) {
  const response = await fetcher(url, { signal: AbortSignal.timeout(30_000) })
  if (!response.ok) throw new Error('Jersey publication HTTP ' + response.status)
  return response
}

export function jerseyGrowthSummary(html: string, currentYear: number) {
  const section = html.match(/<h2\b[^>]*>\s*GDP per capita\s*<\/h2>([\s\S]*?)(?:<h2\b|$)/i)?.[1] || ''
  const text = section.replace(/<[^>]+>/g, ' ').replace(/(?:&nbsp;|&#160;|\s)+/g, ' ')
  const match = text.match(/In (\d{4}), GDP per head of population:\s*(increased|decreased) by ([\d.]+)% in real terms/i)
  if (!match || +match[1] >= currentYear || !Number.isFinite(+match[3])) throw new Error('Missing annual real GDP per head growth in the Jersey bulletin')
  return { year: +match[1], value: (match[2].toLowerCase() === 'decreased' ? -1 : 1) * +match[3] }
}

export function jerseyLifeSummary(text: string, start: number, end: number) {
  const match = text.replace(/\s+/g, ' ').match(/the average life expectancy at birth in Jersey for (\d{4})\s*[-–]\s*(\d{4}) was ([\d.]+) years/i)
  if (!match || +match[1] !== start || +match[2] !== end || end - start !== 2 || !(+match[3] > 0 && +match[3] < 130)) throw new Error('Missing all-person three-year life expectancy at birth in the Jersey bulletin')
  return +match[3]
}

async function latestLifeBulletin(fetcher: typeof fetch, currentYear: number) {
  const index = await (await publicDocument(healthIndex, fetcher)).text()
  const releases = [...index.matchAll(/href="(\/Government\/Pages\/StatesReports\.aspx\?ReportID=\d+)">\s*Life Expectancy and Healthy Life Expectancy (\d{4}) to (\d{4})\s*<\/a>[\s\S]*?Date published<\/dt><dd>([^<]+)<\/dd>/gi)]
    .filter(match => +match[3] <= currentYear && +match[3] - +match[2] === 2)
    .sort((a, b) => +b[3] - +a[3])
  if (!releases.length) throw new Error('Missing dated Jersey life expectancy publication')
  const [, path, start, end, released] = releases[0]
  const page = await (await publicDocument(new URL(path, healthIndex).href, fetcher)).text()
  const files = [...page.matchAll(/href="(\/SiteCollectionDocuments\/[^"]+\.pdf)"/gi)]
    .map(match => new URL(match[1], healthIndex))
    .filter(url => decodeURIComponent(url.pathname).toLowerCase().includes('life expectancy') && decodeURIComponent(url.pathname).includes(start + '-' + end))
  if (files.length !== 1 || !Number.isFinite(Date.parse(released))) throw new Error('Ambiguous Jersey life table')
  const response = await publicDocument(files[0].href, fetcher)
  if (Number(response.headers.get('content-length')) > 8_000_000) throw new Error('Jersey report exceeds size limit')
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.length > 8_000_000) throw new Error('Jersey report exceeds size limit')
  const { getDocumentProxy, extractText } = await import('unpdf')
  const pdf = await getDocumentProxy(bytes, { verbosity: 0 })
  try {
    if (pdf.numPages > 100) throw new Error('Unexpected Jersey report length')
    const { text } = await extractText(pdf, { mergePages: true })
    return { value: jerseyLifeSummary(text, +start, +end), year: +end, url: files[0].href, sourceUpdatedAt: new Date(released + ' 00:00:00 GMT').toISOString() }
  } finally { await pdf.loadingTask.destroy() }
}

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
  async fetchLatest(fetcher, currentYear) {
    const response = await publicDocument(economyBulletin, fetcher)
    return [{ ...jerseyGrowthSummary(await response.text(), currentYear), countryCode: 'JE', criterionId: 'prospects',
      name: this.name, url: economyBulletin, unit: '%', license, provider: 'jersey', datasetId: 'JERSEY:national-accounts-bulletin',
      indicatorId: 'real-gdp-per-head-growth', priority: 2, observationType: 'reported', compatibility: 'canonical',
      definitionNote: 'Annual real GDP growth per head as published by Statistics Jersey.' }]
  },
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
  async fetchLatest(fetcher, currentYear) {
    const row = await latestLifeBulletin(fetcher, currentYear)
    return [{ ...row, countryCode: 'JE', criterionId: 'life_expectancy', name: 'Life expectancy at birth · Jersey Public Health Intelligence',
      unit: 'years', license, provider: 'jersey', datasetId: 'JERSEY:public-health-life-table', indicatorId: 'life-expectancy-at-birth',
      priority: 2, observationType: 'reported', compatibility: 'context',
      definitionNote: `All residents, both sexes at birth, ${row.year - 2}–${row.year}. Three-year period; context only.` }]
  },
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
