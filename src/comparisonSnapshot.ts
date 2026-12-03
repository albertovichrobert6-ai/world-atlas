import countryCodes from '../country-data/country-codes.json'
import { COMPARISON_CATALOG_VERSION, CRITERION_GROUPS, type CompareScore, type DataSource, type InternetScore } from './comparisonModel'
import { availabilityLabels } from './comparisonAvailability'

export const COMPARISON_SNAPSHOT_VERSION = 1
export const COMPARISON_METHOD_VERSION = 1
export type ComparisonSnapshot = {
  version: number
  catalogVersion: number
  methodVersion: number
  generatedAt: string
  countries: string[]
  complete: true
  scores: CompareScore[]
  meta: { checkedAt: string | null; status: 'ready' | 'partial' | 'loading' | 'unavailable'; refreshing: boolean }
}

const codes = new Set(countryCodes)
const criteria = new Set(CRITERION_GROUPS.flatMap(group => group.criteria.map(criterion => criterion.id)))
const object = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value))
const scoreNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 10
const validYear = (value: unknown, currentYear: number) => Number.isInteger(value) && Number(value) >= 1900 && Number(value) <= currentYear
const date = (value: unknown, now: Date) => typeof value === 'string' && Number.isFinite(Date.parse(value)) && Date.parse(value) <= now.getTime() + 60_000
function validSource(value: unknown, now: Date): value is DataSource {
  return object(value) && typeof value.name === 'string' && typeof value.value === 'number' && Number.isFinite(value.value)
    && (value.year === undefined || validYear(value.year, now.getUTCFullYear()))
    && (value.qualifier === undefined || value.qualifier === '<' || value.qualifier === '≤')
    && (value.observationType === undefined || ['reported', 'modelled', 'forecast'].includes(String(value.observationType)))
    && ['url', 'unit', 'datasetId', 'provider', 'definitionNote', 'license', 'indicatorId'].every(key => value[key] === undefined || typeof value[key] === 'string')
    && ['loadedAt', 'sourceUpdatedAt'].every(key => value[key] === undefined || date(value[key], now))
}
function validData(value: unknown, now: Date): value is NonNullable<InternetScore> {
  if (!object(value) || !(value.value === null || scoreNumber(value.value)) || !Array.isArray(value.sources) || value.sources.length > 100 || !value.sources.every(source => validSource(source, now))) return false
  if (!(value.year === 0 || validYear(value.year, now.getUTCFullYear())) || value.value != null && value.year === 0) return false
  if (typeof value.availability !== 'string' || !Object.prototype.hasOwnProperty.call(availabilityLabels, value.availability)) return false
  if (value.comparable !== undefined && typeof value.comparable !== 'boolean') return false
  if (value.comparisonBasis !== undefined && !['same-year', 'nearby-years', 'different-years'].includes(String(value.comparisonBasis))) return false
  if (value.exclusionReason !== undefined && typeof value.exclusionReason !== 'string') return false
  if (value.methodology !== undefined && (!object(value.methodology) || typeof value.methodology.ru !== 'string' || typeof value.methodology.en !== 'string')) return false
  if (value.latestObservation !== undefined && !validSource(value.latestObservation, now)) return false
  if (value.contextObservations !== undefined && (!Array.isArray(value.contextObservations) || value.contextObservations.length > 100 || !value.contextObservations.every(source => validSource(source, now)))) return false
  if (value.checkedSources !== undefined && (!Array.isArray(value.checkedSources) || !value.checkedSources.every(source => object(source) && ['name', 'url', 'status'].every(key => typeof source[key] === 'string')))) return false
  if (!Array.isArray(value.yearCandidates) || value.yearCandidates.length > 20) return false
  const years = new Set<number>()
  for (const candidate of value.yearCandidates) {
    if (!object(candidate) || !scoreNumber(candidate.value) || !validYear(candidate.year, now.getUTCFullYear()) || years.has(Number(candidate.year)) || !Array.isArray(candidate.sources) || !candidate.sources.length || !candidate.sources.every(source => validSource(source, now) && source.observationType !== 'forecast' && source.publicationStatus !== 'not_applicable' && source.year === candidate.year)) return false
    years.add(Number(candidate.year))
  }
  if (value.value != null && !value.yearCandidates.some(candidate => candidate.year === value.year && candidate.value === value.value)) return false
  return true
}

// A valid empty cell is explicit and has a reason. A truncated response never
// becomes a successful replacement for the previous complete country matrix.
export function validateComparisonSnapshot(value: unknown, requested: readonly string[], now = new Date()): ComparisonSnapshot {
  if (!object(value) || value.version !== COMPARISON_SNAPSHOT_VERSION || value.catalogVersion !== COMPARISON_CATALOG_VERSION || value.methodVersion !== COMPARISON_METHOD_VERSION || value.complete !== true || !date(value.generatedAt, now)) throw new Error('Unsupported comparison snapshot')
  if (!requested.length || new Set(requested).size !== requested.length || !Array.isArray(value.countries) || value.countries.length !== requested.length || new Set(value.countries).size !== requested.length || !value.countries.every(code => typeof code === 'string' && codes.has(code) && requested.includes(code))) throw new Error('Unexpected comparison countries')
  if (!object(value.meta) || !['ready', 'partial', 'loading', 'unavailable'].includes(String(value.meta.status)) || typeof value.meta.refreshing !== 'boolean' || !(value.meta.checkedAt === null || date(value.meta.checkedAt, now))) throw new Error('Invalid comparison metadata')
  if (!Array.isArray(value.scores) || value.scores.length !== requested.length * criteria.size) throw new Error('Incomplete comparison matrix')
  const keys = new Set<string>()
  for (const row of value.scores) {
    if (!object(row) || typeof row.countryCode !== 'string' || !requested.includes(row.countryCode) || typeof row.criterionId !== 'string' || !criteria.has(row.criterionId) || !validData(row.data, now)) throw new Error('Invalid comparison observation')
    const key = `${row.countryCode}:${row.criterionId}`
    if (keys.has(key)) throw new Error('Duplicate comparison observation')
    keys.add(key)
  }
  return value as unknown as ComparisonSnapshot
}

export function createComparisonSnapshot(countries: string[], scores: CompareScore[], meta: ComparisonSnapshot['meta'], now = new Date()): ComparisonSnapshot {
  return validateComparisonSnapshot({ version: COMPARISON_SNAPSHOT_VERSION, catalogVersion: COMPARISON_CATALOG_VERSION, methodVersion: COMPARISON_METHOD_VERSION, generatedAt: now.toISOString(), countries, complete: true, scores, meta: { checkedAt: meta.checkedAt, status: meta.status, refreshing: meta.refreshing } }, countries, now)
}

export function mergeComparisonSnapshot(previous: readonly CompareScore[], next: ComparisonSnapshot): ComparisonSnapshot {
  const old = new Map(previous.map(row => [`${row.countryCode}:${row.criterionId}`, row]))
  const scores = next.scores.map(row => {
    const cached = old.get(`${row.countryCode}:${row.criterionId}`)
    return row.data?.availability === 'temporarily_unavailable' && cached?.data
      ? { ...row, data: { ...cached.data, checkedSources: row.data.checkedSources, exclusionReason: row.data.exclusionReason } }
      : row
  })
  return { ...next, scores }
}
