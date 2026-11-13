import { sourceJson, type OfficialObservation, type OfficialProvider } from './officialObservation.ts'

// These NUTS regions match the individual ISO territories. Metropolitan France
// and Finland totals are never used as substitutes for their territories.
const territories = { AX: 'FI20', GP: 'FRY1', MQ: 'FRY2', GF: 'FRY3', RE: 'FRY4', YT: 'FRY5' }
export const eurostatLifeProviders: OfficialProvider[] = Object.entries(territories).map(([countryCode, geo]) => ({
  id: `eurostat:life:${countryCode}`, name: `Eurostat · life expectancy · ${countryCode}`, countries: [countryCode], criteria: ['life_expectancy'],
  url: 'https://ec.europa.eu/eurostat/databrowser/view/demo_r_mlifexp/default/table', license: 'https://ec.europa.eu/eurostat/about-us/policies/copyright',
  async fetch(fetcher, currentYear) {
    const url = `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/demo_r_mlifexp?lang=EN&freq=A&geo=${geo}&sex=T&age=Y_LT1&unit=YR`
    const { body } = await sourceJson(url, fetcher)
    const expected: Record<string, string> = { freq: 'A', unit: 'YR', sex: 'T', age: 'Y_LT1', geo }
    for (const id of body.id || []) {
      if (id === 'time') continue
      const codes = Object.keys(body.dimension?.[id]?.category?.index || {})
      if (codes.length !== 1 || codes[0] !== expected[id]) throw new Error('Unexpected Eurostat territorial or demographic scope')
    }
    const time = body.dimension?.time?.category?.index
    if (!time || !body.id.includes('time')) throw new Error('Incomplete Eurostat response')
    return Object.entries(time).flatMap(([year, offset]): OfficialObservation[] => {
      const value = body.value?.[offset as number]
      const status = String(body.status?.[offset as number] || '')
      if (!/^\d{4}$/.test(year) || Number(year) > currentYear || typeof value !== 'number' || /[fu]/.test(status)) return []
      return [{ countryCode, criterionId: 'life_expectancy', year: Number(year), value, provider: 'eurostat',
        datasetId: `EUROSTAT:demo_r_mlifexp:${geo}`, indicatorId: 'demo_r_mlifexp', priority: 2,
        name: `Life expectancy at birth, both sexes · Eurostat · ${geo}`, url, unit: 'years', license: this.license,
        sourceUpdatedAt: body.updated, observationType: 'reported', compatibility: 'canonical',
        definitionNote: `Annual life expectancy at birth, total sex, territorial code ${geo}. ${status ? `Publication flags: ${status}.` : ''}` }]
    })
  },
}))
