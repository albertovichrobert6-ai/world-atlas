import { sourceJson, type OfficialObservation, type OfficialProvider } from './officialObservation.ts'

export type PxDefinition = {
  id: string; name: string; countryCode: string; criterionId: string; url: string
  selections: Record<string, string>; unit: string; license: string
  compatibility?: 'canonical' | 'context'; definitionNote?: string; unitLabel?: string
}

// Every non-time dimension is explicitly selected. A new dimension or a changed
// code fails the refresh instead of silently accepting a different population.
export function pxWebProvider(definition: PxDefinition): OfficialProvider {
  return {
    id: definition.id, name: definition.name, url: definition.url,
    countries: [definition.countryCode], criteria: [definition.criterionId], license: definition.license,
    async fetch(fetcher, currentYear) {
      const { body: metadata } = await sourceJson(definition.url, fetcher)
      if (!Array.isArray(metadata.variables)) throw new Error(`${definition.id}: missing PXWeb metadata`)
      if (definition.unitLabel) {
        const unit = metadata.variables.find((variable: any) => variable.code === 'unit')
        const index = unit?.values.indexOf(definition.selections.unit)
        if (unit?.valueTexts?.[index] !== definition.unitLabel) throw new Error(`${definition.id}: changed unit definition`)
      }
      const time = metadata.variables.find((variable: any) => variable.time)
      if (!time) throw new Error(`${definition.id}: table has no annual observations`)
      if (Object.keys(definition.selections).some(code => !metadata.variables.some((variable: any) => variable.code === code))) throw new Error(`${definition.id}: missing population or unit dimension`)
      const years = time.values.filter((value: string) => /^\d{4}$/.test(value) && Number(value) >= 1900 && Number(value) <= currentYear)
      if (!years.length) throw new Error(`${definition.id}: no completed calendar years`)
      const query = metadata.variables.map((variable: any) => {
        if (variable === time) return { code: variable.code, selection: { filter: 'item', values: years } }
        const value = definition.selections[variable.code]
        if (!value || !variable.values.includes(value)) throw new Error(`${definition.id}: changed dimension ${variable.code}`)
        return { code: variable.code, selection: { filter: 'item', values: [value] } }
      })
      const { body, updatedAt } = await sourceJson(definition.url, fetcher, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, response: { format: 'json-stat2' } }),
      })
      if (!body.id?.includes(time.code) || body.size?.reduce((product: number, size: number) => product * size, 1) !== years.length) throw new Error(`${definition.id}: incomplete or disaggregated response`)
      for (const [dimension, selected] of Object.entries(definition.selections)) {
        const index = body.dimension?.[dimension]?.category?.index
        const codes = Array.isArray(index) ? index : Object.keys(index || {})
        if (!body.id.includes(dimension) || codes.length !== 1 || codes[0] !== selected) throw new Error(`${definition.id}: wrong response dimension ${dimension}`)
      }
      const index = body.dimension?.[time.code]?.category?.index
      if (!index || Object.keys(index).length !== years.length) throw new Error(`${definition.id}: missing time dimension`)
      const observations: OfficialObservation[] = []
      for (const year of years) {
        const offset = Array.isArray(index) ? index.indexOf(year) : index[year]
        if (!Number.isInteger(offset) || offset < 0 || offset >= years.length) throw new Error(`${definition.id}: unexpected response year`)
        const value = body.value?.[offset]
        if (value === null || value === undefined) continue
        if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${definition.id}: non-numeric observation`)
        observations.push({
          countryCode: definition.countryCode, criterionId: definition.criterionId, value, year: Number(year),
          provider: definition.id.split(':')[0], datasetId: definition.id, indicatorId: definition.id,
          name: definition.name, url: definition.url, unit: definition.unit, license: definition.license,
          sourceUpdatedAt: body.updated || updatedAt, priority: 3, observationType: 'reported',
          compatibility: definition.compatibility || 'canonical', definitionNote: definition.definitionNote,
        })
      }
      return observations
    },
  }
}
