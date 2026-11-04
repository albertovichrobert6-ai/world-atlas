import { CRITERION_GROUPS } from '../src/comparisonModel.ts'
import countryCodes from '../src/data/country-codes.json' with { type: 'json' }
import { CRITERION_SOURCES, INDICATORS, latestObservations, scoresFromSeries, type IndicatorConfig, type IndicatorSeries, type WorldBankEntry } from './comparisonIndicators.ts'

const seriesCache = new Map<string, IndicatorSeries>()
const validCountryCodes = new Set(countryCodes)
const sourceErrors = new Map<string, string>()
let checkedAt: string | null = null
let lastAttemptAt: string | null = null
let refreshPromise: Promise<void> | null = null
const REFRESH_INTERVAL = 24 * 60 * 60_000

async function fetchIndicator(config: IndicatorConfig): Promise<IndicatorSeries> {
  const currentYear = new Date().getUTCFullYear()
  const url = new URL(`https://api.worldbank.org/v2/country/all/indicator/${config.id}`)
  url.searchParams.set('format', 'json')
  url.searchParams.set('per_page', '20000')
  url.searchParams.set('date', `${currentYear - 8}:${currentYear}`)
  const response = await fetch(url, { signal: AbortSignal.timeout(45_000), headers: { 'User-Agent': 'WorldAtlas/1.0 (country comparison data)' } })
  if (!response.ok) throw new Error(`${config.id}: World Bank API HTTP ${response.status}`)
  const payload = await response.json() as [{ pages?: number; lastupdated?: string; message?: Array<{ value?: string }> }, WorldBankEntry[]?]
  const meta = payload[0]
  if (!meta || meta.message || !Array.isArray(payload[1])) throw new Error(meta?.message?.[0]?.value || `${config.id}: invalid response`)
  if ((meta.pages || 1) > 1) throw new Error(`${config.id}: incomplete paginated response`)
  const values = latestObservations(payload[1], config, validCountryCodes, currentYear)
  if (!values.size) throw new Error(`${config.id}: no valid observations`)
  return { values, loadedAt: new Date().toISOString(), sourceUpdatedAt: meta.lastupdated }
}

export function refreshComparisonData(force = false): Promise<void> {
  if (refreshPromise) return refreshPromise
  if (!force && lastAttemptAt && Date.now() - Date.parse(lastAttemptAt) < REFRESH_INTERVAL) return Promise.resolve()
  lastAttemptAt = new Date().toISOString()
  refreshPromise = Promise.allSettled(Object.entries(INDICATORS).map(async ([key, config]) => [key, await fetchIndicator(config)] as const)).then(results => {
    results.forEach((result, index) => {
      const key = Object.keys(INDICATORS)[index]
      if (result.status === 'fulfilled') {
        seriesCache.set(key, result.value[1]); sourceErrors.delete(key)
      } else {
        sourceErrors.set(key, String(result.reason))
        console.warn('Comparison source refresh failed:', String(result.reason))
      }
    })
    if (results.every(result => result.status === 'fulfilled')) checkedAt = new Date().toISOString()
  }).finally(() => { refreshPromise = null })
  return refreshPromise
}

export async function comparisonScores(codes: string[]) {
  if (refreshPromise) await refreshPromise
  else await refreshComparisonData()
  return scoresFromSeries(codes, seriesCache)
}

export function comparisonMeta() {
  return {
    checkedAt, lastAttemptAt,
    mode: 'world-bank-live', refreshHours: 24,
    status: !seriesCache.size ? 'unavailable' : sourceErrors.size ? 'partial' : 'ready',
    sources: Object.entries(INDICATORS).map(([key, source]) => ({
      id: source.id, name: source.name, url: source.url,
      loadedAt: seriesCache.get(key)?.loadedAt || null,
      sourceUpdatedAt: seriesCache.get(key)?.sourceUpdatedAt || null,
      status: sourceErrors.has(key) ? (seriesCache.has(key) ? 'cached' : 'unavailable') : seriesCache.has(key) ? 'ready' : 'loading',
    })),
    unavailableCriteria: CRITERION_GROUPS.flatMap(group => group.criteria).filter(criterion => !CRITERION_SOURCES[criterion.id]).map(criterion => criterion.id),
    scoreType: 'app-normalized',
  }
}

const refreshTimer = setInterval(() => { void refreshComparisonData(true) }, REFRESH_INTERVAL)
refreshTimer.unref?.()
void refreshComparisonData().catch(error => console.warn('Comparison data refresh failed:', String(error)))
