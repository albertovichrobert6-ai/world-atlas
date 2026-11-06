import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import countryCodes from '../src/data/country-codes.json' with { type: 'json' }
import { CRITERION_GROUPS } from '../src/comparisonModel.ts'
import { CRITERION_SOURCES, INDICATORS, latestObservations, observationHistory, scoresFromSeries, type IndicatorConfig, type IndicatorSeries, type WorldBankEntry } from './comparisonIndicators.ts'
import { fetchUndpEducation } from './undpEducation.ts'

const DAY = 24 * 60 * 60_000
const RETRY_INTERVAL = 15 * 60_000
type SourceState = { lastAttemptAt?: string; error?: string }
type ServiceOptions = {
  cachePath?: string | null
  indicators?: Record<string, IndicatorConfig>
  validCodes?: Set<string>
  fetch?: typeof globalThis.fetch
  fetchEducation?: typeof fetchUndpEducation
  now?: () => Date
  sleep?: (milliseconds: number) => Promise<void>
  warn?: (message: string) => void
  concurrency?: number
  attempts?: number
}
class SourceError extends Error {
  constructor(message: string, readonly retryable = false) { super(message) }
}
const record = (value: unknown): Record<string, unknown> | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
const signature = (config: IndicatorConfig) => createHash('sha256').update(JSON.stringify({ id: config.id, unit: config.unit, url: config.url, validation: String(config.valid), scale: String(config.good), maxAgeYears: config.maxAgeYears })).digest('hex')

// The factory has no timers or network side effects. Tests use isolated paths,
// clocks and transports; the production wrapper schedules its own refreshes.
export function createComparisonDataService(options: ServiceOptions = {}) {
  const configs = options.indicators || INDICATORS
  const entries = Object.entries(configs)
  const validCodes = options.validCodes || new Set(countryCodes)
  const fetchImpl = options.fetch || globalThis.fetch
  const fetchEducation = options.fetchEducation || fetchUndpEducation
  const now = options.now || (() => new Date())
  const sleep = options.sleep || (milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds)))
  const warn = options.warn || ((message: string) => console.warn(message))
  const attempts = Math.max(1, Math.min(3, options.attempts ?? 3))
  const concurrency = Math.max(1, Math.min(8, options.concurrency ?? 4))
  const series = new Map<string, IndicatorSeries>()
  const states = new Map<string, SourceState>()
  let checkedAt: string | null = null
  let lastAttemptAt: string | null = null
  let refreshPromise: Promise<void> | null = null
  let initializing = true
  let acceptedYear = now().getUTCFullYear()
  let cacheError: string | null = null

  const validDate = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value)) && Date.parse(value) <= now().getTime() + 60_000
  const historyEntries = (history: unknown): WorldBankEntry[] => !Array.isArray(history) ? [] : history.flatMap(row => {
    if (!Array.isArray(row) || row.length !== 2 || typeof row[0] !== 'string' || !Array.isArray(row[1])) return []
    return row[1].flatMap(item => {
      const observation = record(item)
      return observation && typeof observation.value === 'number' && typeof observation.year === 'number' ? [{ country: { id: row[0] }, date: String(observation.year), value: observation.value }] : []
    })
  })
  const cleanSeries = (config: IndicatorConfig, input: IndicatorSeries): IndicatorSeries | null => {
    const raw: WorldBankEntry[] = [...(input.history || new Map([...input.values].map(([code, value]) => [code, [value]])))].flatMap(([code, values]) => values.map(value => ({ country: { id: code }, date: String(value.year), value: value.value })))
    const history = observationHistory(raw, config, validCodes, now().getUTCFullYear())
    const values = latestObservations(raw, config, validCodes, now().getUTCFullYear())
    return values.size ? { values, history, loadedAt: input.loadedAt, ...(input.sourceUpdatedAt ? { sourceUpdatedAt: input.sourceUpdatedAt } : {}) } : null
  }
  const pruneAtYearChange = () => {
    const year = now().getUTCFullYear()
    if (year === acceptedYear) return
    acceptedYear = year
    for (const [key, config] of entries) {
      const current = series.get(key)
      if (!current) continue
      const accepted = cleanSeries(config, current)
      if (accepted) series.set(key, accepted)
      else { series.delete(key); checkedAt = null }
    }
  }

  const ready = (async () => {
    if (!options.cachePath) return
    try {
      if ((await stat(options.cachePath)).size > 20 * 1024 * 1024) throw new Error('Comparison cache exceeds the size limit')
      const payload = record(JSON.parse(await readFile(options.cachePath, 'utf8')))
      const cachedSources = record(payload?.sources)
      if (payload?.version !== 1 || !cachedSources) throw new Error('Invalid comparison cache format')
      for (const [key, config] of entries) {
        const saved = record(cachedSources[key]), stored = record(saved?.series)
        if (saved?.signature !== signature(config) || !stored || !validDate(stored.loadedAt)) continue
        const raw = historyEntries(stored.history)
        const history = observationHistory(raw, config, validCodes, now().getUTCFullYear())
        const values = latestObservations(raw, config, validCodes, now().getUTCFullYear())
        if (!values.size) continue
        series.set(key, { values, history, loadedAt: stored.loadedAt, ...(typeof stored.sourceUpdatedAt === 'string' ? { sourceUpdatedAt: stored.sourceUpdatedAt } : {}) })
        const state = record(saved.state)
        states.set(key, { ...(validDate(state?.lastAttemptAt) ? { lastAttemptAt: state.lastAttemptAt } : {}), ...(typeof state?.error === 'string' ? { error: state.error.slice(0, 500) } : {}) })
      }
      if (series.size === entries.length && validDate(payload.checkedAt)) checkedAt = payload.checkedAt
      if (validDate(payload.lastAttemptAt)) lastAttemptAt = payload.lastAttemptAt
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        cacheError = 'Saved comparison cache could not be read'
        warn(`${cacheError}: ${String(error)}`)
      }
    }
  })().finally(() => { initializing = false })

  const persist = async () => {
    if (!options.cachePath) return
    const payload = {
      version: 1, checkedAt, lastAttemptAt,
      sources: Object.fromEntries(entries.map(([key, config]) => {
        const item = series.get(key)
        return [key, { signature: signature(config), state: states.get(key) || {}, series: item ? { loadedAt: item.loadedAt, sourceUpdatedAt: item.sourceUpdatedAt, history: [...(item.history || new Map([...item.values].map(([code, value]) => [code, [value]])))] } : null }]
      })),
    }
    const temporary = `${options.cachePath}.${process.pid}.${randomUUID()}.tmp`
    try {
      await mkdir(dirname(options.cachePath), { recursive: true })
      await writeFile(temporary, JSON.stringify(payload) + '\n', { encoding: 'utf8', flag: 'wx' })
      await rename(temporary, options.cachePath)
      cacheError = null
    } catch (error) {
      cacheError = 'Comparison data is available in memory; its disk cache could not be saved'
      warn(`${cacheError}: ${String(error)}`)
    } finally { await unlink(temporary).catch(() => {}) }
  }
  const retry = async <T>(operation: () => Promise<T>): Promise<T> => {
    for (let attempt = 0; ; attempt++) {
      try { return await operation() }
      catch (error) {
        if (attempt + 1 >= attempts || error instanceof SourceError && !error.retryable) throw error
        await sleep(250 * 2 ** attempt)
      }
    }
  }
  const fetchWorldBank = async (config: IndicatorConfig): Promise<IndicatorSeries> => {
    const year = now().getUTCFullYear()
    const url = new URL(`https://api.worldbank.org/v2/country/all/indicator/${config.id}`)
    url.searchParams.set('format', 'json'); url.searchParams.set('per_page', '20000'); url.searchParams.set('date', `${year - 8}:${year}`)
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(45_000), headers: { 'User-Agent': 'WorldAtlas/1.0 (country comparison data)' } })
    if (!response.ok) throw new SourceError(`${config.id}: World Bank API HTTP ${response.status}`, response.status === 408 || response.status === 429 || response.status >= 500)
    const payload: unknown = await response.json()
    if (!Array.isArray(payload) || !record(payload[0]) || !Array.isArray(payload[1])) throw new SourceError(`${config.id}: invalid response`)
    const meta = record(payload[0])!
    if (meta.message || Number(meta.pages || 1) > 1) throw new SourceError(`${config.id}: incomplete or invalid source response`)
    const history = observationHistory(payload[1], config, validCodes, year)
    const values = latestObservations(payload[1], config, validCodes, year)
    if (!values.size) throw new SourceError(`${config.id}: no valid observations`)
    return { values, history, loadedAt: now().toISOString(), ...(typeof meta.lastupdated === 'string' ? { sourceUpdatedAt: meta.lastupdated } : {}) }
  }
  const due = (key: string) => {
    const state = states.get(key), current = series.get(key)
    if (state?.error && state.lastAttemptAt) return now().getTime() - Date.parse(state.lastAttemptAt) >= RETRY_INTERVAL
    return !current || now().getTime() - Date.parse(current.loadedAt) >= DAY
  }
  const refreshComparisonData = (force = false): Promise<void> => {
    if (refreshPromise) return refreshPromise
    refreshPromise = (async () => {
      await ready
      pruneAtYearChange()
      const requested = entries.filter(([key]) => force || due(key))
      if (!requested.length) return
      lastAttemptAt = now().toISOString()
      const failed = new Set<string>()
      const success = (key: string, config: IndicatorConfig, value: IndicatorSeries | undefined) => {
        const accepted = value && cleanSeries(config, { ...value, loadedAt: now().toISOString() })
        if (!accepted) throw new SourceError(`${config.id}: no valid observations`)
        series.set(key, accepted); states.set(key, { lastAttemptAt: lastAttemptAt! })
      }
      const failure = (key: string, error: unknown) => {
        failed.add(key)
        states.set(key, { lastAttemptAt: lastAttemptAt!, error: String(error).slice(0, 500) })
        warn(`Comparison source refresh failed (${key}): ${String(error)}`)
      }
      const jobs = requested.filter(([, config]) => config.provider !== 'undp').map(([key, config]) => async () => {
        try { success(key, config, await retry(() => fetchWorldBank(config))) }
        catch (error) { failure(key, error) }
      })
      const education = requested.filter(([, config]) => config.provider === 'undp')
      if (education.length) jobs.push(async () => {
        try {
          const result = await retry(() => fetchEducation(fetchImpl, validCodes, now().getUTCFullYear()))
          for (const [key, config] of education) { try { success(key, config, result.get(key)) } catch (error) { failure(key, error) } }
        } catch (error) { for (const [key] of education) failure(key, error) }
      })
      let cursor = 0
      await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, async () => { while (cursor < jobs.length) await jobs[cursor++]() }))
      if (requested.length === entries.length && !failed.size && series.size === entries.length) checkedAt = now().toISOString()
      await persist()
    })().finally(() => { refreshPromise = null })
    return refreshPromise
  }
  const comparisonScores = async (codes: string[]) => {
    await ready
    pruneAtYearChange()
    if (series.size) void refreshComparisonData().catch(error => warn(`Comparison refresh failed: ${String(error)}`))
    else await refreshComparisonData()
    return scoresFromSeries(codes, series)
  }
  const comparisonMeta = () => {
    pruneAtYearChange()
    const sources = entries.map(([key, config]) => {
      const current = series.get(key), state = states.get(key)
      const stale = Boolean(current && now().getTime() - Date.parse(current.loadedAt) >= DAY)
      return { id: config.id, name: config.name, url: config.url, loadedAt: current?.loadedAt || null, checkedAt: current?.loadedAt || null, sourceUpdatedAt: current?.sourceUpdatedAt || null, lastAttemptAt: state?.lastAttemptAt || null, error: state?.error || null, stale, status: current ? state?.error || stale ? 'cached' : 'ready' : refreshPromise || initializing ? 'loading' : 'unavailable' }
    })
    return {
      checkedAt, lastAttemptAt, mode: 'official-live-cached', refreshHours: 24, retryMinutes: 15,
      status: sources.every(source => source.status === 'ready') ? 'ready' : !series.size ? initializing || refreshPromise ? 'loading' : 'unavailable' : 'partial',
      refreshing: Boolean(refreshPromise), sources, cacheError,
      unavailableCriteria: CRITERION_GROUPS.flatMap(group => group.criteria).filter(criterion => !CRITERION_SOURCES[criterion.id]).map(criterion => criterion.id),
      scoreType: 'app-normalized',
    }
  }
  return { ready, refreshComparisonData, comparisonScores, comparisonMeta }
}
