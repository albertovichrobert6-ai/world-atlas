import m49Codes from '../country-data/country-m49.json' with { type: 'json' }
import { sourceJson, type OfficialObservation, type OfficialProvider } from './officialObservation.ts'
import { CRITERION_SOURCES, INDICATORS } from './comparisonIndicators.ts'

type SeriesDefinition = { code: string; criterion: string; dimensions: Record<string, string>; unit: string; context?: boolean }
const series: SeriesDefinition[] = [
  { code: 'VC_IHR_PSRC', criterion: 'crime', dimensions: { Sex: 'BOTHSEX' }, unit: 'PER_100000_POP' },
  { code: 'SL_TLF_UEM', criterion: 'work', dimensions: { Sex: 'BOTHSEX', Age: '15+' }, unit: 'PERCENT' },
  { code: 'NY_GDP_PCAP', criterion: 'prospects', dimensions: {}, unit: 'PERCENT' },
  { code: 'SH_DYN_MORT', criterion: 'child_mortality', dimensions: { Sex: 'BOTHSEX', Age: '<5Y' }, unit: 'PER_1000_LIVE_BIRTHS' },
  { code: 'SH_STA_MORT', criterion: 'maternal_mortality', dimensions: { Sex: 'FEMALE' }, unit: 'PER_100000_LIVE_BIRTHS' },
  { code: 'SH_ACS_DTP3', criterion: 'immunization', dimensions: {}, unit: 'PERCENT' },
  { code: 'SH_ACS_UNHC_25', criterion: 'medicine', dimensions: {}, unit: 'INDEX', context: true },
  { code: 'IT_USE_ii99', criterion: 'internet', dimensions: { Sex: 'BOTHSEX' }, unit: 'PERCENT' },
  { code: 'IT_NET_BBND', criterion: 'broadband', dimensions: { 'Type of speed': 'ANYS' }, unit: 'PER_100_POP' },
  { code: 'EG_ACS_ELEC', criterion: 'electricity', dimensions: { Location: 'ALLAREA' }, unit: 'PERCENT' },
  { code: 'SP_ACS_BSRVH2O', criterion: 'water', dimensions: { Location: 'ALLAREA' }, unit: 'PERCENT' },
  { code: 'SP_ACS_BSRVSAN', criterion: 'sanitation', dimensions: { Location: 'ALLAREA' }, unit: 'PERCENT' },
  { code: 'EG_EGY_CLEAN', criterion: 'cooking', dimensions: { Location: 'ALLAREA' }, unit: 'PERCENT' },
  { code: 'EN_ATM_PM25', criterion: 'ecology', dimensions: { Location: 'CITY' }, unit: 'mgr/m^3', context: true },
  { code: 'SN_ITK_DEFC', criterion: 'undernourishment', dimensions: {}, unit: 'PERCENT' },
  { code: 'SH_STA_STNT', criterion: 'child_nutrition', dimensions: { Sex: 'BOTHSEX', Age: '<5Y' }, unit: 'PER_POP_U5' },
]

export function parseSdgObservation(row: any, definition: SeriesDefinition): OfficialObservation | null {
  const countryCode = (m49Codes as Record<string, string>)[String(Number(row.geoAreaCode))]
  if (!countryCode || row.series !== definition.code || row.dimensions?.['Reporting Type'] !== 'G') return null
  for (const [dimension, value] of Object.entries(definition.dimensions)) if (row.dimensions?.[dimension] !== value) return null
  for (const dimension of Object.keys(row.dimensions || {})) if (dimension !== 'Reporting Type' && !(dimension in definition.dimensions)) return null
  if (row.attributes?.Units !== definition.unit || row.attributes?.Nature === 'N' || row.attributes?.['Observation Status'] === 'F') return null
  const raw = String(row.value).trim()
  const censored = raw.startsWith('<')
  const number = censored ? raw.slice(1).trim() : raw
  const value = Number(number)
  if (!number || !Number.isFinite(value) || !Number.isInteger(row.timePeriodStart)) return null
  const config = INDICATORS[CRITERION_SOURCES[definition.criterion].keys[0]]
  return {
    countryCode, criterionId: definition.criterion, value, year: row.timePeriodStart,
    provider: 'un-sdg', datasetId: `UNSD:${definition.code}`, indicatorId: definition.code,
    name: `${row.source || 'UN SDG Database'} · ${definition.code}`,
    url: `https://unstats.un.org/sdgs/dataportal/database`, unit: config.unit,
    license: 'UNSD data usage policy; original custodian attribution retained', priority: 0,
    observationType: ['E', 'M', 'CA'].includes(row.attributes?.Nature) || ['child_mortality', 'maternal_mortality', 'cooking', 'undernourishment'].includes(definition.criterion) ? 'modelled' : 'reported',
    compatibility: definition.context || row.attributes?.['Observation Status'] === 'U' ? 'context' : 'canonical',
    definitionNote: definition.context ? definition.criterion === 'ecology'
      ? 'WHO urban population-weighted PM2.5 exposure. Urban coverage differs from the national exposure criterion; context only.'
      : 'UHC 2025 methodology; displayed separately from the WDI UHC series until methodological equivalence is verified.' : row.footnotes?.filter(Boolean).join(' '),
    ...(censored ? { qualifier: '<' as const } : {}),
  }
}

export const sdgProviders: OfficialProvider[] = series.map(definition => ({
  id: `un-sdg:${definition.code}`, name: `UN SDG · ${definition.code}`, url: 'https://unstats.un.org/sdgs/dataportal/database',
  criteria: [definition.criterion], license: 'https://unstats.un.org/unsd/website/terms/',
  async fetch(fetcher, currentYear) {
    const url = new URL('https://unstats.un.org/SDGAPI/v1/sdg/Series/Data')
    url.searchParams.set('seriesCode', definition.code)
    // Explicit years avoid the endpoint's start/end range implementation,
    // which currently returns only the first year for some series.
    for (let year = 2000; year <= currentYear; year++) url.searchParams.append('timePeriod', String(year))
    url.searchParams.set('pageSize', '1000')
    // The API rejects certain escaped age filters. Select those dimensions
    // after retrieval and keep each page small enough for reliable responses.
    url.searchParams.set('dimensions', JSON.stringify(Object.entries(definition.dimensions).filter(([, value]) => !value.includes('<')).map(([name, value]) => ({ name, values: [value] }))))
    const observations: OfficialObservation[] = []
    let totalPages = 1
    let expectedRows = 0
    let receivedRows = 0
    for (let page = 1; page <= totalPages; page++) {
      url.searchParams.set('page', String(page))
      const { body } = await sourceJson(url.href, fetcher)
      if (!Array.isArray(body.data) || !Number.isInteger(body.totalPages) || body.totalPages > 50) throw new Error(`${definition.code}: incomplete SDG response`)
      if (body.pageNumber !== page) throw new Error(`${definition.code}: incorrect page returned`)
      if (page > 1 && body.totalPages !== totalPages) throw new Error(`${definition.code}: release changed during pagination`)
      if (page === 1) expectedRows = body.totalElements
      if (!Number.isInteger(body.totalElements) || body.totalElements !== expectedRows) throw new Error(`${definition.code}: inconsistent row count`)
      receivedRows += body.data.length
      totalPages = body.totalPages
      for (const row of body.data) {
        const observation = parseSdgObservation(row, definition)
        if (observation) observations.push(observation)
      }
    }
    if (receivedRows !== expectedRows) throw new Error(`${definition.code}: incomplete observation pages`)
    return observations
  },
}))
