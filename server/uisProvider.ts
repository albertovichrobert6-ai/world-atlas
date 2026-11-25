import iso3Codes from '../country-data/country-iso3.json' with { type: 'json' }
import { sourceJson, type OfficialObservation, type OfficialProvider } from './officialObservation.ts'

const definitions = [
  { code: 'AIR.1.GLAST', criterionId: 'primary_completion', name: 'Gross intake ratio to the last grade of primary education · UNESCO UIS' },
  { code: 'AIR.2.GPV.GLAST', criterionId: 'education', name: 'Gross intake ratio to the last grade of lower secondary education · UNESCO UIS' },
  { code: 'ROFST.1.CP', criterionId: 'children_out_school', name: 'Primary-school-age children out of school · UNESCO UIS' },
]

export function parseUisObservation(row: any, definition: typeof definitions[number]): OfficialObservation | null {
  const countryCode = (iso3Codes as Record<string, string>)[row.geoUnit]
  if (!countryCode || row.indicatorId !== definition.code || typeof row.value !== 'number' || !Number.isInteger(row.year) || ['SUPP', 'INCLUDED'].includes(row.magnitude)) return null
  const context = ['LOWREL', 'INCLUDES'].includes(row.magnitude)
  return { countryCode, criterionId: definition.criterionId, year: row.year, value: row.value,
    provider: 'uis', datasetId: `UIS:${definition.code}`, indicatorId: definition.code, priority: 0,
    name: definition.name, unit: '%', url: 'https://databrowser.uis.unesco.org/',
    license: 'https://databrowser.uis.unesco.org/terms-and-conditions',
    observationType: row.qualifier ? 'modelled' : 'reported', compatibility: context ? 'context' : 'canonical',
    ...(row.magnitude === 'NA' ? { publicationStatus: 'not_applicable' as const } : {}),
    definitionNote: [row.qualifier, context ? `Publication magnitude ${row.magnitude}; excluded from the index.` : '', ...(row.footnotes || []).map((note: any) => note.text || note.note || note.value || '')].filter(Boolean).join(' ') || undefined,
  }
}

export const uisProviders: OfficialProvider[] = definitions.map(definition => ({
  id: `uis:${definition.code}`, name: definition.name, url: 'https://api.uis.unesco.org/api/public/documentation', criteria: [definition.criterionId],
  license: 'https://databrowser.uis.unesco.org/terms-and-conditions',
  async fetch(fetcher, currentYear) {
    const { body: version } = await sourceJson('https://api.uis.unesco.org/api/public/versions/default', fetcher)
    if (!version.version || !version.publicationDate) throw new Error('UNESCO UIS: missing release metadata')
    const url = new URL('https://api.uis.unesco.org/api/public/data/indicators')
    for (const [key, value] of Object.entries({ indicator: definition.code, geoUnitType: 'NATIONAL', start: '2000', end: String(currentYear), footnotes: 'true', version: version.version })) url.searchParams.set(key, value)
    const { body } = await sourceJson(url.href, fetcher)
    if (!Array.isArray(body.records) || body.hints?.length) throw new Error(`UNESCO UIS: incomplete ${definition.code} release`)
    return body.records.flatMap((row: any) => {
      const observation = parseUisObservation(row, definition)
      return observation ? [{ ...observation, sourceUpdatedAt: version.publicationDate }] : []
    })
  },
}))
