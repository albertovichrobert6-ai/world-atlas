import iso3Codes from '../country-data/country-iso3.json' with { type: 'json' }
import { sourceJson, type OfficialObservation, type OfficialProvider } from './officialObservation.ts'

export const whoLifeProvider: OfficialProvider = {
  id: 'who:life-expectancy', name: 'WHO Global Health Observatory · life expectancy',
  url: 'https://www.who.int/data/gho/info/gho-odata-api', criteria: ['life_expectancy'],
  license: 'https://www.who.int/about/policies/publishing/copyright',
  async fetch(fetcher, currentYear) {
    const url = new URL('https://ghoapi.azureedge.net/api/WHOSIS_000001')
    url.searchParams.set('$filter', `Dim1 eq 'SEX_BTSX' and TimeDim le ${currentYear}`)
    let next: string | undefined = url.href
    const observations: OfficialObservation[] = []
    let pages = 0
    while (next) {
      if (++pages > 25 || new URL(next).origin !== url.origin) throw new Error('Unexpected WHO pagination')
      const { body } = await sourceJson(next, fetcher)
      if (!Array.isArray(body.value)) throw new Error('Incomplete WHO response')
      for (const row of body.value) {
        const countryCode = (iso3Codes as Record<string, string>)[row.SpatialDim]
        if (!countryCode || row.SpatialDimType !== 'COUNTRY' || row.Dim1 !== 'SEX_BTSX' || row.Dim2 || row.Dim3 || row.TimeDimType !== 'YEAR' || typeof row.NumericValue !== 'number') continue
        observations.push({
          countryCode, criterionId: 'life_expectancy', year: row.TimeDim, value: row.NumericValue,
          provider: 'who', datasetId: 'WHO:WHOSIS_000001', indicatorId: 'WHOSIS_000001', priority: 0,
          name: 'Life expectancy at birth, both sexes · WHO', unit: 'years', url: url.href,
          license: this.license, sourceUpdatedAt: row.Date || undefined,
          observationType: 'modelled', compatibility: 'canonical',
          definitionNote: 'WHO period life expectancy at birth, both sexes. WHO and UN population estimates can differ between releases.',
        })
      }
      next = body['@odata.nextLink']
    }
    return observations
  },
}
