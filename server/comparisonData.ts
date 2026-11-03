import type { CompareScore } from '../src/comparisonModel.ts'

type IndicatorConfig = {
  id: string
  name: string
  url: string
  good: (value: number) => number
}
type WorldBankEntry = {
  country?: { id?: string; region?: { value?: string } }
  indicator?: { id?: string }
  date?: string
  value?: number | null
}
type IndicatorSeries = { id: string; name: string; url: string; values: Map<string, { value: number; year: number }> }

const clamp = (value: number) => Math.max(0, Math.min(10, value))
const linear = (value: number, min: number, max: number) => clamp((value - min) / (max - min) * 10)
const inverse = (value: number, max: number) => clamp((1 - value / max) * 10)
const logIncome = (value: number) => clamp((Math.log10(Math.max(1000, value)) - 3) / (Math.log10(150_000) - 3) * 10)

const INDICATORS: Record<string, IndicatorConfig> = {
  homicide: { id: 'VC.IHR.PSRC.P5', name: 'Intentional homicides · UNODC', url: 'https://data.worldbank.org/indicator/VC.IHR.PSRC.P5', good: value => inverse(value, 50) },
  unemployment: { id: 'SL.UEM.TOTL.ZS', name: 'Unemployment · ILO modelled estimate', url: 'https://data.worldbank.org/indicator/SL.UEM.TOTL.ZS', good: value => inverse(value, 30) },
  gdpGrowth: { id: 'NY.GDP.MKTP.KD.ZG', name: 'GDP growth · World Bank', url: 'https://data.worldbank.org/indicator/NY.GDP.MKTP.KD.ZG', good: value => linear(value, -10, 10) },
  income: { id: 'NY.GNP.PCAP.PP.CD', name: 'GNI per capita, PPP · World Bank', url: 'https://data.worldbank.org/indicator/NY.GNP.PCAP.PP.CD', good: logIncome },
  education: { id: 'SE.SEC.CMPT.LO.ZS', name: 'Lower secondary completion rate · UNESCO UIS', url: 'https://data.worldbank.org/indicator/SE.SEC.CMPT.LO.ZS', good: value => linear(value, 0, 100) },
  pm25: { id: 'EN.ATM.PM25.MC.M3', name: 'PM2.5 exposure · World Bank', url: 'https://data.worldbank.org/indicator/EN.ATM.PM25.MC.M3', good: value => inverse(value, 50) },
  electricity: { id: 'EG.ELC.ACCS.ZS', name: 'Access to electricity · World Bank', url: 'https://data.worldbank.org/indicator/EG.ELC.ACCS.ZS', good: value => linear(value, 0, 100) },
  internet: { id: 'IT.NET.USER.ZS', name: 'Individuals using the Internet · ITU', url: 'https://data.worldbank.org/indicator/IT.NET.USER.ZS', good: value => linear(value, 0, 100) },
  incomeGrowth: { id: 'NY.GDP.PCAP.KD.ZG', name: 'GDP per capita growth · World Bank', url: 'https://data.worldbank.org/indicator/NY.GDP.PCAP.KD.ZG', good: value => linear(value, -10, 10) },
}

const CRITERION_SOURCES: Record<string, string[]> = {
  crime: ['homicide'],
  work: ['unemployment', 'gdpGrowth'],
  salary: ['income'],
  education: ['education'],
  ecology: ['pm25'],
  infrastructure: ['electricity', 'internet'],
  prospects: ['incomeGrowth'],
}

const seriesCache = new Map<string, IndicatorSeries>()
const validCountryCodes = new Set<string>()
let checkedAt: string | null = null
let refreshPromise: Promise<void> | null = null
const REFRESH_INTERVAL = 24 * 60 * 60_000

async function fetchIndicator(config: IndicatorConfig): Promise<IndicatorSeries> {
  const url = new URL(`https://api.worldbank.org/v2/country/all/indicator/${config.id}`)
  url.searchParams.set('format', 'json')
  url.searchParams.set('per_page', '20000')
  url.searchParams.set('date', `${new Date().getUTCFullYear() - 8}:${new Date().getUTCFullYear()}`)
  const response = await fetch(url, { signal: AbortSignal.timeout(45_000), headers: { 'User-Agent': 'WorldAtlas/1.0 (country comparison data)' } })
  if (!response.ok) throw new Error(`${config.id}: World Bank API HTTP ${response.status}`)
  const payload = await response.json() as [ { pages?: number; lastupdated?: string }, WorldBankEntry[] ] | [{ message?: Array<{ value?: string }> }]
  const meta = payload[0]
  if ('message' in meta) throw new Error(meta.message?.[0]?.value || `World Bank indicator ${config.id} unavailable`)
  const entries = Array.isArray(payload[1]) ? payload[1] : []
  const values = new Map<string, { value: number; year: number }>()
  for (const entry of entries) {
    const code = entry.country?.id?.toUpperCase()
    const value = entry.value
    const year = Number(entry.date)
    if (!code || !/^[A-Z]{2}$/.test(code) || (validCountryCodes.size ? !validCountryCodes.has(code) : entry.country?.region?.value === 'Aggregates') || value == null || !Number.isFinite(value) || !Number.isFinite(year)) continue
    const existing = values.get(code)
    if (!existing || year > existing.year) values.set(code, { value, year })
  }
  return { id: config.id, name: config.name, url: config.url, values }
}

async function fetchCountryCodes() {
  const response = await fetch('https://api.worldbank.org/v2/country?format=json&per_page=400', { signal: AbortSignal.timeout(20_000) })
  if (!response.ok) throw new Error(`World Bank country list HTTP ${response.status}`)
  const payload = await response.json() as [unknown, Array<{ iso2Code?: string; region?: { value?: string } }>]
  return (payload[1] || []).flatMap(country => country.region?.value === 'Aggregates' || !country.iso2Code ? [] : [country.iso2Code.toUpperCase()])
}

export function refreshComparisonData(force = false): Promise<void> {
  if (refreshPromise) return refreshPromise
  if (!force && checkedAt && Date.now() - Date.parse(checkedAt) < REFRESH_INTERVAL) return Promise.resolve()
  refreshPromise = fetchCountryCodes().then(countries => { validCountryCodes.clear(); countries.forEach(code => validCountryCodes.add(code)) }).catch(error => { console.warn('World Bank country list refresh failed:', String(error)) }).then(() => Promise.allSettled(Object.entries(INDICATORS).map(async ([key, config]) => [key, await fetchIndicator(config)] as const))).then(results => {
    let updated = 0
    for (const result of results) {
      if (result.status === 'fulfilled') { seriesCache.set(result.value[0], result.value[1]); updated++ }
      else console.warn('Comparison source refresh failed:', String(result.reason))
    }
    if (updated) checkedAt = new Date().toISOString()
  }).finally(() => { refreshPromise = null })
  return refreshPromise
}

export async function comparisonScores(codes: string[]): Promise<CompareScore[]> {
  if (!seriesCache.size) await refreshComparisonData()
  const output: CompareScore[] = []
  for (const countryCode of codes) for (const [criterionId, sourceKeys] of Object.entries(CRITERION_SOURCES)) {
    const found = sourceKeys.flatMap(key => {
      const config = INDICATORS[key], data = seriesCache.get(key)?.values.get(countryCode)
      return config && data ? [{ config, score: config.good(data.value), ...data }] : []
    })
    if (!found.length) continue
    const score = found.reduce((sum, item) => sum + item.score, 0) / found.length
    const year = Math.min(...found.map(item => item.year))
    output.push({ countryCode, criterionId, data: { value: Math.round(score * 10) / 10, year, sources: found.map(item => ({ name: item.config.name, value: item.value, year: item.year, url: item.config.url })) } })
  }
  return output
}

export function comparisonMeta() {
  return {
    checkedAt,
    mode: 'world-bank-live',
    refreshHours: 24,
    sources: Object.values(INDICATORS).map(source => ({ name: source.name, url: source.url })),
    unavailableCriteria: ['safety', 'law', 'tolerance', 'social', 'medicine', 'happiness', 'diaspora', 'circle', 'language', 'culture', 'entertainment', 'sport'],
  }
}

const refreshTimer = setInterval(() => { void refreshComparisonData(true) }, REFRESH_INTERVAL)
refreshTimer.unref?.()
void refreshComparisonData().catch(error => console.warn('Comparison data refresh failed:', String(error)))
