import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import countryCodes from '../country-data/country-codes.json' with { type: 'json' }
import legacySignatures from './comparisonCacheV2Signatures.json' with { type: 'json' }
import { CRITERION_GROUPS } from '../src/comparisonModel.ts'
import { createComparisonSnapshot } from '../src/comparisonSnapshot.ts'
import { CRITERION_SOURCES, INDICATORS, latestObservations, observationHistory, referenceHistory, scoresFromSeries, type IndicatorConfig, type IndicatorSeries, type WorldBankEntry } from './comparisonIndicators.ts'
import type { OfficialObservation, OfficialProvider } from './officialObservation.ts'
import { fetchUndpEducation } from './undpEducation.ts'

const DAY = 24 * 60 * 60_000
const RETRY_INTERVAL = 15 * 60_000
type SourceState = { lastAttemptAt?: string; error?: string }
type ServiceOptions = {
  cachePath?: string | null
  providers?: OfficialProvider[]
  indicators?: Record<string, IndicatorConfig>
  validCodes?: Set<string>
  fetch?: typeof globalThis.fetch
  fetchEducation?: typeof fetchUndpEducation
  now?: () => Date
  sleep?: (milliseconds: number) => Promise<void>
  warn?: (message: string) => void
  concurrency?: number
  attempts?: number
  autoRefresh?: boolean
}
class SourceError extends Error {
  constructor(message: string, readonly retryable = false) { super(message) }
}
const record = (value: unknown): Record<string, unknown> | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
// Only publisher observations are persisted. Validation and scoring run again on read.
// Bump the revision for a change in raw interpretation that retains the same series ID.
const signature = (config: IndicatorConfig) => JSON.stringify([1, config.provider || 'worldbank', config.id, config.unit, config.url])
const previousSignatures: Record<string, string[]> = legacySignatures

// The factory has no timers or network side effects. Tests use isolated paths,
// clocks and transports; the production wrapper schedules its own refreshes.
export function createComparisonDataService(options: ServiceOptions = {}) {
  const configs = options.indicators || INDICATORS
  const providers = options.providers || []
  const supplemental = new Map<string, { loadedAt: string; observations: OfficialObservation[] }>()
  const revisions: (OfficialObservation & { supersededAt: string })[] = []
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
  let migrationNeeded = false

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
    const history = referenceHistory(raw, config, validCodes, now().getUTCFullYear())
    const values = new Map([...history].map(([code, rows]) => [code, rows[0]]))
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

  const validSupplement = (item: OfficialObservation, provider: OfficialProvider) => {
    const key = CRITERION_SOURCES[item?.criterionId]?.keys[0]
    const config = key && INDICATORS[key]
    return Boolean(config && validCodes.has(item.countryCode) && (!provider.countries || provider.countries.includes(item.countryCode)) &&
      provider.criteria.includes(item.criterionId) && Number.isFinite(item.value) && config.valid(item.value) &&
      Number.isInteger(item.year) && item.year >= 1900 && item.year <= now().getUTCFullYear() &&
      ['reported', 'modelled', 'forecast'].includes(item.observationType) && ['canonical', 'context'].includes(item.compatibility) &&
      (item.compatibility === 'context' || item.unit === config.unit) && item.url?.startsWith('https://') && item.license)
  }

  const ready = (async () => {
    if (!options.cachePath) return
    try {
      if ((await stat(options.cachePath)).size > 160 * 1024 * 1024) throw new Error('Comparison cache exceeds the size limit')
      const payload = record(JSON.parse(await readFile(options.cachePath, 'utf8')))
      const cachedSources = record(payload?.sources)
      if (!payload || ![1, 2].includes(Number(payload.version)) || !cachedSources) throw new Error('Invalid comparison cache format')
      migrationNeeded = payload.version === 1
      for (const [key, config] of entries) {
        const saved = record(cachedSources[key]), stored = record(saved?.series)
        if (!saved || !stored || !validDate(stored.loadedAt)) continue
        const expected = signature(config)
        if (saved.signature !== expected) {
          if (typeof saved.signature !== 'string' || !previousSignatures[expected]?.includes(saved.signature)) continue
          migrationNeeded = true
        }
        const raw = historyEntries(stored.history)
        const history = referenceHistory(raw, config, validCodes, now().getUTCFullYear())
        const values = new Map([...history].map(([code, rows]) => [code, rows[0]]))
        if (!values.size) continue
        series.set(key, { values, history, loadedAt: stored.loadedAt, ...(typeof stored.sourceUpdatedAt === 'string' ? { sourceUpdatedAt: stored.sourceUpdatedAt } : {}) })
        const state = record(saved.state)
        states.set(key, { ...(validDate(state?.lastAttemptAt) ? { lastAttemptAt: state.lastAttemptAt } : {}), ...(typeof state?.error === 'string' ? { error: state.error.slice(0, 500) } : {}) })
      }
      const storedProviders = record(payload.supplemental)
      for (const provider of providers) {
        const stored = record(storedProviders?.[provider.id])
        if (!stored || !validDate(stored.loadedAt) || !Array.isArray(stored.observations)) continue
        const observations = stored.observations.filter((item: OfficialObservation) => validSupplement(item, provider))
        if (observations.length) supplemental.set(provider.id, { loadedAt: stored.loadedAt, observations })
        const state = record(stored.state)
        if (state) states.set(`extra:${provider.id}`, { ...(validDate(state.lastAttemptAt) ? { lastAttemptAt: state.lastAttemptAt } : {}), ...(typeof state.error === 'string' ? { error: state.error } : {}) })
      }
      if (Array.isArray(payload.revisions)) {
        for (const item of payload.revisions) {
          const value = record(item)
          if (value && validCodes.has(String(value.countryCode)) && Number.isFinite(value.value) && validDate(value.supersededAt)) revisions.push(item)
        }
      }
      if (series.size === entries.length && supplemental.size === providers.length && validDate(payload.checkedAt)) checkedAt = payload.checkedAt
      if (validDate(payload.lastAttemptAt)) lastAttemptAt = payload.lastAttemptAt
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        cacheError = 'Saved comparison cache could not be read'
        warn(`${cacheError}: ${String(error)}`)
      }
    }
  })().finally(async () => {
    initializing = false
    if (migrationNeeded) await persist()
  })

  const persist = async () => {
    if (!options.cachePath) return
    const payload = {
      version: 2, checkedAt, lastAttemptAt, revisions,
      supplemental: Object.fromEntries(providers.map(provider => [provider.id, { ...supplemental.get(provider.id), state: states.get(`extra:${provider.id}`) || {} }])),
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
    url.searchParams.set('format', 'json'); url.searchParams.set('per_page', '20000'); url.searchParams.set('date', `1960:${year}`)
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(45_000), headers: { 'User-Agent': 'WorldAtlas/1.0 (country comparison data)' } })
    if (!response.ok) throw new SourceError(`${config.id}: World Bank API HTTP ${response.status}`, response.status === 408 || response.status === 429 || response.status >= 500)
    const payload: unknown = await response.json()
    if (!Array.isArray(payload) || !record(payload[0]) || !Array.isArray(payload[1])) throw new SourceError(`${config.id}: invalid response`)
    const meta = record(payload[0])!
    const pages = Number(meta.pages)
    if (meta.message || !Number.isInteger(pages) || pages < 1 || pages > 10 || (meta.page != null && Number(meta.page) !== 1)) throw new SourceError(`${config.id}: invalid source response`)
    const rows: WorldBankEntry[] = [...payload[1]]
    for (let page = 2; page <= pages; page++) {
      url.searchParams.set('page', String(page))
      const next = await fetchImpl(url, { signal: AbortSignal.timeout(45_000) })
      if (!next.ok) throw new SourceError(`${config.id}: page ${page} HTTP ${next.status}`, true)
      const body = await next.json()
      if (!Array.isArray(body?.[1]) || Number(body[0]?.pages) !== pages || Number(body[0]?.page) !== page
        || body[0]?.lastupdated !== meta.lastupdated || Number(body[0]?.total) !== Number(meta.total)) throw new SourceError(`${config.id}: incomplete pagination or mixed releases`)
      rows.push(...body[1])
    }
    if (meta.total != null && rows.length !== Number(meta.total)) throw new SourceError(`${config.id}: incomplete observation count`)
    const history = referenceHistory(rows, config, validCodes, year)
    const values = new Map([...history].map(([code, observations]) => [code, observations[0]]))
    if (!values.size) throw new SourceError(`${config.id}: no valid observations`)
    return { values, history, loadedAt: now().toISOString(), ...(typeof meta.lastupdated === 'string' ? { sourceUpdatedAt: meta.lastupdated } : {}) }
  }

  const due = (key: string) => {
    const state = states.get(key), current = series.get(key)
    if (state?.error && state.lastAttemptAt) return now().getTime() - Date.parse(state.lastAttemptAt) >= RETRY_INTERVAL
    return !current || now().getTime() - Date.parse(current.loadedAt) >= DAY
  }
  const providerDue = (provider: OfficialProvider) => {
    const current = supplemental.get(provider.id), state = states.get(`extra:${provider.id}`)
    if (state?.error && state.lastAttemptAt) return now().getTime() - Date.parse(state.lastAttemptAt) >= RETRY_INTERVAL
    return !current || now().getTime() - Date.parse(current.loadedAt) >= DAY
  }
  const refreshComparisonData = (force = false, sourceIds?: ReadonlySet<string>): Promise<void> => {
    if (refreshPromise) return refreshPromise
    refreshPromise = (async () => {
      await ready
      pruneAtYearChange()
      const requested = entries.filter(([key, config]) => (!sourceIds || sourceIds.has(config.id)) && (force || due(key)))
      const requestedProviders = providers.filter(provider => (!sourceIds || sourceIds.has(provider.id)) && (force || providerDue(provider)))
      if (!requested.length && !requestedProviders.length) return
      lastAttemptAt = now().toISOString()
      const failed = new Set<string>()
      const success = (key: string, config: IndicatorConfig, value: IndicatorSeries | undefined) => {
        const accepted = value && cleanSeries(config, { ...value, loadedAt: now().toISOString() })
        if (!accepted) throw new SourceError(`${config.id}: no valid observations`)
        const previous = series.get(key)
        const criterionId = Object.entries(CRITERION_SOURCES).find(([, criterion]) => criterion.keys.includes(key as keyof typeof INDICATORS))?.[0]
        if (previous && criterionId) {
          for (const [countryCode, history] of previous.history || []) {
            for (const observation of history) {
              const updated = accepted.history?.get(countryCode)?.find(row => row.year === observation.year)
              if (updated && updated.value !== observation.value) revisions.push({ ...observation, countryCode, criterionId,
                name: config.name, provider: config.provider || 'worldbank', datasetId: config.id, indicatorId: config.id, url: config.url, unit: config.unit, license: config.license,
                loadedAt: previous.loadedAt, sourceUpdatedAt: previous.sourceUpdatedAt, priority: 1, observationType: 'reported', compatibility: 'canonical', supersededAt: accepted.loadedAt })
            }
          }
        }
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
      for (const provider of requestedProviders) jobs.push(async () => {
        const key = `extra:${provider.id}`
        try {
          const load = async (fetchRows: OfficialProvider['fetch']): Promise<OfficialObservation[]> => {
            const rows = await fetchRows.call(provider, fetchImpl, now().getUTCFullYear())
            const valid = rows.filter(item => validSupplement(item, provider))
            if (!valid.length) throw new SourceError(`${provider.id}: no compatible observations`)
            return valid.map(item => ({ ...item, loadedAt: now().toISOString() }))
          }
          const { observations, historyThrough } = await retry(async () => {
            try {
              const history = await load(provider.fetch)
              const historyThrough = new Map<string, number>()
              if (provider.fetchLatest) for (const row of history) {
                const key = row.countryCode + ':' + row.criterionId
                historyThrough.set(key, Math.max(historyThrough.get(key) || 0, row.year))
              }
              if (provider.fetchLatest && history.every(row => row.year < now().getUTCFullYear() - 1)) {
                const latest = await load(provider.fetchLatest).catch(() => [])
                for (const row of latest) {
                  if (!history.some(old => old.countryCode === row.countryCode && old.criterionId === row.criterionId && old.year >= row.year)) history.push(row)
                }
              }
              return { observations: history, historyThrough }
            }
            catch (error) {
              if (!provider.fetchLatest) throw error
              return { observations: await load(provider.fetchLatest), historyThrough: new Map<string, number>() }
            }
          })
          const updatedValues = new Map(observations.map(row => [`${row.countryCode}:${row.criterionId}:${row.datasetId}:${row.year}`, row]))
          for (const previous of supplemental.get(provider.id)?.observations || []) {
            const updated = updatedValues.get(`${previous.countryCode}:${previous.criterionId}:${previous.datasetId}:${previous.year}`)
            if (updated && updated.value !== previous.value) revisions.push({ ...previous, supersededAt: now().toISOString() })
            if (!updated && provider.fetchLatest && previous.year > (historyThrough.get(previous.countryCode + ':' + previous.criterionId) || 0)) observations.push(previous)
          }
          supplemental.set(provider.id, { loadedAt: now().toISOString(), observations })
          states.set(key, { lastAttemptAt: lastAttemptAt! })
        } catch (error) { failure(key, error) }
      })
      let cursor = 0
      await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, async () => { while (cursor < jobs.length) await jobs[cursor++]() }))
      if (requested.length === entries.length && requestedProviders.length === providers.length && !failed.size && series.size === entries.length && supplemental.size === providers.length) checkedAt = now().toISOString()
      await persist()
    })().finally(() => { refreshPromise = null })
    return refreshPromise
  }
  const checkedStatus = (key: string, loaded: boolean) => loaded ? states.get(key)?.error ? 'cached' : 'ready' : 'unavailable'
  const comparisonScores = async (codes: string[], independent = false) => {
    await ready
    pruneAtYearChange()
    if (options.autoRefresh !== false) {
      if (!series.size && !supplemental.size) await refreshComparisonData()
      else if (!refreshPromise && (entries.some(([key]) => due(key)) || providers.some(providerDue))) {
        void refreshComparisonData().catch(error => warn(`Comparison refresh failed: ${String(error)}`))
      }
    }
    return scoresFromSeries(codes.filter(code => validCodes.has(code)), series, {
      observations: [...supplemental.values()].flatMap(snapshot => snapshot.observations), currentYear: now().getUTCFullYear(), includeMissing: true, independent,
      checkedSources: [
        ...entries.map(([key, config]) => ({ id: key, name: config.name, url: config.url, status: checkedStatus(key, series.has(key)), criteria: Object.entries(CRITERION_SOURCES).filter(([, item]) => item.keys.includes(key as keyof typeof INDICATORS)).map(([id]) => id) })),
        ...providers.map(provider => ({ ...provider, status: checkedStatus(`extra:${provider.id}`, supplemental.has(provider.id)) })),
      ],
    })
  }
  const comparisonMeta = () => {
    pruneAtYearChange()
    const sources = entries.map(([key, config]) => {
      const current = series.get(key), state = states.get(key)
      const stale = Boolean(current && now().getTime() - Date.parse(current.loadedAt) >= DAY)
      return { id: config.id, name: config.name, url: config.url, loadedAt: current?.loadedAt || null, checkedAt: current?.loadedAt || null, sourceUpdatedAt: current?.sourceUpdatedAt || null, lastAttemptAt: state?.lastAttemptAt || null, error: state?.error || null, stale, status: current ? state?.error || stale ? 'cached' : 'ready' : refreshPromise || initializing ? 'loading' : 'unavailable' }
    })
    for (const provider of providers) {
      const current = supplemental.get(provider.id), state = states.get(`extra:${provider.id}`)
      const stale = Boolean(current && now().getTime() - Date.parse(current.loadedAt) >= DAY)
      const releases = current?.observations.map(row => row.sourceUpdatedAt).filter((value): value is string => Boolean(value && Number.isFinite(Date.parse(value)))).sort((a, b) => Date.parse(b) - Date.parse(a))
      sources.push({ id: provider.id, name: provider.name, url: provider.url, loadedAt: current?.loadedAt || null, checkedAt: current?.loadedAt || null, sourceUpdatedAt: releases?.[0] || null, lastAttemptAt: state?.lastAttemptAt || null, error: state?.error || null, stale, status: current ? state?.error || stale ? 'cached' : 'ready' : refreshPromise || initializing ? 'loading' : 'unavailable' })
    }
    return {
      checkedAt, lastAttemptAt, mode: 'official-live-cached', refreshHours: 24, retryMinutes: 15,
      status: sources.every(source => source.status === 'ready') ? 'ready' : !series.size ? initializing || refreshPromise ? 'loading' : 'unavailable' : 'partial',
      refreshing: Boolean(refreshPromise), sources, cacheError,
      unavailableCriteria: CRITERION_GROUPS.flatMap(group => group.criteria).filter(criterion => !CRITERION_SOURCES[criterion.id]).map(criterion => criterion.id),
      scoreType: 'app-normalized',
      archivedRevisions: revisions.length,
    }
  }
  const comparisonSnapshot = async (codes: string[]) => {
    const requested = [...new Set(codes.filter(code => validCodes.has(code)))]
    const scores = await comparisonScores(requested, true)
    const meta = comparisonMeta()
    return createComparisonSnapshot(requested, scores, { checkedAt: meta.checkedAt, status: meta.status as 'ready' | 'partial' | 'loading' | 'unavailable', refreshing: meta.refreshing }, now())
  }
  return { ready, refreshComparisonData, comparisonScores, comparisonSnapshot, comparisonMeta }
}
