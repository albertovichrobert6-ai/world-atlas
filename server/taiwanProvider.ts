import { sourceJson, type OfficialObservation, type OfficialProvider } from './officialObservation.ts'

const endpoint = 'https://nstatdb.dgbas.gov.tw/dgbasAll/webMain.aspx'
const license = 'https://eng.stat.gov.tw/News.aspx?n=4004&sms=11714'

export function parseDgbasSeries(body: any, expected: string[]): Map<number, number> {
  const structure = body?.data?.structure
  const dimensions = structure?.dimensions?.series
  const time = structure?.dimensions?.observation
  if (body.meta?.sender?.id !== 'dgbas' || !Array.isArray(dimensions) || dimensions.length !== expected.length || time?.length !== 1) throw new Error('Changed DGBAS structure')
  for (const [index, dimension] of dimensions.entries()) {
    if (dimension.values?.length !== 1 || dimension.values[0].id !== expected[index]) throw new Error('Unexpected DGBAS population or indicator')
  }
  const datasets = body.data.dataSets
  if (datasets?.length !== 1 || Object.keys(datasets[0].series || {}).length !== 1) throw new Error('Incomplete DGBAS series')
  const observations: any = Object.values(datasets[0].series)[0]
  const values = new Map<number, number>()
  for (const [offset, cells] of Object.entries(observations.observations) as [string, unknown[]][]) {
    const period = time[0].values[Number(offset)]?.id
    if (!/^\d{4}$/.test(period) || typeof cells[0] !== 'number' || !Number.isFinite(cells[0])) continue
    values.set(Number(period), cells[0])
  }
  return values
}

async function annual(fetcher: typeof fetch, table: string, fields: string[], currentYear: number) {
  const url = `${endpoint}?sdmx/${table}/${[...fields, ...Array(3 - fields.length).fill('1'), 'A'].join('.')}&startTime=2000&endTime=${currentYear - 1}`
  const { body } = await sourceJson(url, fetcher)
  return { values: parseDgbasSeries(body, fields), url }
}

const definitions = [
  { criterionId: 'work', table: 'A040108010', fields: ['2', '1', '1'], name: 'Annual unemployment rate · DGBAS Taiwan', unit: '%', note: 'Labour force survey, civilian population aged 15+, both sexes and all education levels.' },
  { criterionId: 'life_expectancy', table: 'A130215010', fields: ['1', '1'], name: 'Life expectancy at birth · Taiwan Ministry of the Interior / DGBAS', unit: 'years', note: 'Annual period life expectancy, both sexes at age zero.' },
  { criterionId: 'inflation', table: 'A030101015', fields: ['1'], name: 'Annual mean consumer price inflation · DGBAS Taiwan', unit: '%', note: 'Calculated from successive annual mean all-items consumer price indices of the same release. Context only.' },
]

export const taiwanProviders: OfficialProvider[] = definitions.map(definition => ({
  id: `dgbas:${definition.criterionId}`, name: definition.name, url: `${endpoint}?sdmx/${definition.table}/all`, countries: ['TW'], criteria: [definition.criterionId], license,
  async fetch(fetcher, currentYear) {
    const { values, url } = await annual(fetcher, definition.table, definition.fields, currentYear)
    return [...values].flatMap(([year, raw]): OfficialObservation[] => {
      const previous = values.get(year - 1)
      if (definition.criterionId === 'inflation' && (!previous || raw <= 0)) return []
      return [{ countryCode: 'TW', criterionId: definition.criterionId, year,
        value: definition.criterionId === 'inflation' ? (raw / previous! - 1) * 100 : raw,
        name: definition.name, unit: definition.unit, url, license, provider: 'dgbas', datasetId: `DGBAS:${definition.table}`, indicatorId: definition.table,
        priority: 3, observationType: 'reported', compatibility: 'canonical', definitionNote: definition.note }]
    })
  },
}))

taiwanProviders.push({
  id: 'dgbas:real-gdp-per-capita-growth', name: 'Real GDP per capita growth · DGBAS Taiwan',
  url: `${endpoint}?sdmx/A018101010/all`, countries: ['TW'], criteria: ['prospects'], license,
  async fetch(fetcher, currentYear) {
    const growth = await annual(fetcher, 'A018101010', ['3'], currentYear)
    const population = await annual(fetcher, 'A018101010', ['1'], currentYear)
    return [...growth.values].flatMap(([year, value]): OfficialObservation[] => {
      const current = population.values.get(year), previous = population.values.get(year - 1)
      if (!current || !previous) return []
      return [{ countryCode: 'TW', criterionId: 'prospects', year, value: ((1 + value / 100) * previous / current - 1) * 100,
        name: this.name, unit: '%', url: growth.url, license, provider: 'dgbas', datasetId: 'DGBAS:A018101010:real-per-capita', indicatorId: 'A018101010:3+1',
        priority: 3, observationType: 'reported', compatibility: 'canonical',
        definitionNote: 'Derived from annual real GDP growth and mid-year population of the same DGBAS national-accounts release: 100 × ((1 + GDP growth/100) × previous population/current population − 1). Current-year estimates and forecasts excluded.' }]
    })
  },
})
