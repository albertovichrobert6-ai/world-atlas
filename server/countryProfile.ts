import { getCountryNames, normalizeCountryCode } from '../src/countryCatalog.ts'
import type { CountryProfile } from '../src/countryProfile.ts'
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

type Claim = { rank?: string; mainsnak?: { datavalue?: { value?: any } }; qualifiers?: Record<string, { datavalue?: { value?: any } }[]> }
type Entity = { claims?: Record<string, Claim[]>; labels?: Record<string, { value: string }>; descriptions?: Record<string, { value: string }>; sitelinks?: Record<string, { title: string }> }
type Fetcher = typeof fetch
const cache = new Map<string, { at: number; value: CountryProfile }>()
const requests = new Map<string, { complete: Promise<CountryProfile>; facts: Promise<CountryProfile> }>()
const labelCache = new Map<string, { at: number; value: string }>()
const labelRequests = new Map<string, Promise<string | undefined>>()
const sourceCooldowns = new Map<string, number>()
let countryIndex: { at: number; value: Map<string, string[]> } | undefined
let countryIndexRequest: Promise<Map<string, string[]>> | undefined
const cacheFile = process.env.WORLD_ATLAS_COUNTRY_CACHE_FILE || fileURLToPath(new URL('../data/country-profiles.json', import.meta.url))
const cacheReady = readFile(cacheFile, 'utf8').then(raw => {
  for (const [key, entry] of Object.entries(JSON.parse(raw)) as [string, { at: number; value: CountryProfile }][]) {
    if (Number.isFinite(entry?.at) && entry.value?.code === key.split(':')[0] && Array.isArray(entry.value.capitals) && Array.isArray(entry.value.languages) && Array.isArray(entry.value.currencies)) cache.set(key, entry)
  }
}).catch(() => {})
let cacheWrite: Promise<void> = Promise.resolve()

function persistProfiles() {
  cacheWrite = cacheWrite.catch(() => {}).then(async () => {
    await mkdir(dirname(cacheFile), { recursive: true })
    const temporary = `${cacheFile}.tmp`
    await writeFile(temporary, JSON.stringify(Object.fromEntries(cache)))
    await rename(temporary, cacheFile)
  }).catch(error => console.warn('Country profile cache could not be saved:', String(error)))
}

// Ended statements include former capitals/currencies. Do not present them as current facts.
export function currentClaims(claims: Claim[] = [], now = new Date()) {
  const current = claims.filter(claim => {
    if (claim.rank === 'deprecated' || !claim.mainsnak?.datavalue) return false
    const end = claim.qualifiers?.P582?.[0]?.datavalue?.value?.time
    const start = claim.qualifiers?.P580?.[0]?.datavalue?.value?.time
    return !(end && Date.parse(end.replace(/^\+/, '')) <= now.getTime()) && !(start && Date.parse(start.replace(/^\+/, '')) > now.getTime())
  })
  return current.some(claim => claim.rank === 'preferred') ? current.filter(claim => claim.rank === 'preferred') : current
}
export function entityMatchesCode(entity: Entity, code: string) {
  return (entity.claims?.P297 || []).some(claim => claim.rank !== 'deprecated' && claim.mainsnak?.datavalue?.value === code)
}
async function json(url: string, fetcher: Fetcher): Promise<any> {
  const origin = new URL(url).origin
  if (fetcher === fetch && (sourceCooldowns.get(origin) || 0) > Date.now()) throw new Error('Country source is cooling down')
  const response = await fetcher(url, { signal: AbortSignal.timeout(9000), headers: { 'User-Agent': 'WorldAtlas/0.1 (country information; local application)', Accept: 'application/json' } })
  if (fetcher === fetch && response.status === 429) {
    const retry = response.headers.get('Retry-After')
    const delay = retry && /^\d+$/.test(retry) ? Number(retry) * 1000 : retry ? Date.parse(retry) - Date.now() : 60_000
    sourceCooldowns.set(origin, Date.now() + Math.max(60_000, Number.isFinite(delay) ? delay : 60_000))
  }
  if (!response.ok) throw new Error(`Country source HTTP ${response.status}`)
  return response.json()
}

async function countryEntityIndex(fetcher: Fetcher) {
  if (fetcher === fetch && countryIndex && Date.now() - countryIndex.at < 24 * 60 * 60_000) return countryIndex.value
  if (fetcher === fetch && countryIndexRequest) return countryIndexRequest
  const request = (async () => {
    const query = new URLSearchParams({ query: 'SELECT ?item ?code WHERE { ?item wdt:P297 ?code }', format: 'json' })
    const body = await json(`https://query.wikidata.org/sparql?${query}`, fetcher)
    const result = new Map<string, string[]>()
    for (const row of body.results?.bindings || []) {
      const code = normalizeCountryCode(row.code?.value || '')
      const id = String(row.item?.value || '').match(/\/entity\/(Q\d+)$/)?.[1]
      if (code && id) result.set(code, [...(result.get(code) || []), id])
    }
    if (fetcher === fetch && result.size) countryIndex = { at: Date.now(), value: result }
    return result
  })().finally(() => { if (fetcher === fetch) countryIndexRequest = undefined })
  if (fetcher === fetch) countryIndexRequest = request
  return request
}
const englishTitles: Record<string, string> = { US: 'United States', GB: 'United Kingdom', RU: 'Russia', CG: 'Republic of the Congo', CD: 'Democratic Republic of the Congo', CI: 'Ivory Coast', PS: 'State of Palestine', VA: 'Vatican City', KP: 'North Korea', KR: 'South Korea', TL: 'East Timor', TR: 'Turkey', SZ: 'Eswatini', CZ: 'Czech Republic' }

export function countryIntroduction(extract: string, language: 'ru' | 'en') {
  let cleaned = extract
  // Remove nested pronunciation/translation brackets before sentence segmentation.
  while (/\([^()]*\)/u.test(cleaned)) cleaned = cleaned.replace(/\([^()]*\)/gu, '')
  cleaned = cleaned.replace(/\s+/gu, ' ').replace(/\s+([,.])/gu, '$1').trim()
  const sentences = [...new Intl.Segmenter(language, { granularity: 'sentence' }).segment(cleaned)]
    .map(part => part.segment.trim())
    .filter(sentence => !(/\d/u.test(sentence) && /населени|площад|км[²2]|population|square (?:kilo|mi)|total area|land area/iu.test(sentence)))
  const introduction = sentences.slice(0, 3).join(' ')
  return introduction.length > 700 ? `${introduction.slice(0, 697).replace(/\s+\S*$/, '')}…` : introduction
}

async function entityLabel(id: string, language: 'ru' | 'en', fetcher: Fetcher) {
  const key = `${id}:${language}`
  const cached = labelCache.get(key)
  if (fetcher === fetch && cached && Date.now() - cached.at < 24 * 60 * 60_000) return cached.value
  const running = fetcher === fetch && labelRequests.get(key)
  if (running) return running
  const request = json(`https://www.wikidata.org/wiki/Special:EntityData/${id}.json`, fetcher).then(body => {
    const labels = body.entities?.[id]?.labels
    const value = labels?.[language]?.value || labels?.en?.value
    if (value && fetcher === fetch) labelCache.set(key, { at: Date.now(), value })
    return value as string | undefined
  }).finally(() => { if (fetcher === fetch) labelRequests.delete(key) })
  if (fetcher === fetch) labelRequests.set(key, request)
  return request
}

async function articleIntroduction(title: string, language: 'ru' | 'en', fetcher: Fetcher) {
  const params = new URLSearchParams({ action: 'query', prop: 'extracts|pageprops', exintro: '1', explaintext: '1', redirects: '1', format: 'json', titles: title })
  const body = await json(`https://${language}.wikipedia.org/w/api.php?${params}`, fetcher)
  const page = Object.values(body.query?.pages || {})[0] as any
  if (!page?.pageprops?.wikibase_item || typeof page.extract !== 'string') throw new Error('Country article unavailable')
  return {
    wikibase_item: page.pageprops.wikibase_item, title: page.title, extract: page.extract,
    content_urls: { desktop: { page: `https://${language}.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}` } },
  }
}

async function countryArticle(title: string, language: 'ru' | 'en', fetcher: Fetcher) {
  try {
    return await json(`https://${language}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`, fetcher)
  } catch {
    return articleIntroduction(title, language, fetcher)
  }
}

export async function fetchCountryProfile(code: string, language: 'ru' | 'en', fetcher: Fetcher = fetch, onFacts?: (facts: CountryProfile) => void): Promise<CountryProfile> {
  const profile: CountryProfile = { code, capitals: [], languages: [], currencies: [], partial: true }
  const name = getCountryNames().find(country => country.code === code)
  if (!name) return profile
  let sourceFailed = false
  const population = (async () => {
    const body = await json(`https://api.worldbank.org/v2/country/${code}/indicator/SP.POP.TOTL?format=json&mrnev=1&per_page=1`, fetcher)
    const row = Array.isArray(body?.[1]) ? body[1][0] : undefined
    if (row?.countryiso3code && typeof row.value === 'number' && row.value > 0 && /^\d{4}$/.test(row.date)) profile.population = { value: row.value, year: Number(row.date), url: `https://data.worldbank.org/indicator/SP.POP.TOTL?locations=${code}` }
  })().catch(() => { sourceFailed = true })
  try {
    let entity: Entity | undefined
    let entityId = ''
    const entities = new Map<string, Promise<Entity | undefined>>()
    const articles = new Map<string, Promise<any>>()
    function loadEntity(id: string) {
      let request = entities.get(id)
      if (!request) {
        request = json(`https://www.wikidata.org/wiki/Special:EntityData/${id}.json`, fetcher)
          .then(body => {
            const candidate = body.entities?.[id]
            return candidate && entityMatchesCode(candidate, code) ? candidate : undefined
          })
        entities.set(id, request)
      }
      return request
    }
    function loadArticle(lang: 'ru' | 'en', title: string) {
      const key = `${lang}:${title}`
      let request = articles.get(key)
      if (!request) {
        request = countryArticle(title, lang, fetcher).catch(() => undefined)
        articles.set(key, request)
      }
      return request
    }
    const guessedTitle = (lang: 'ru' | 'en') => lang === 'en' ? englishTitles[code] || name.en : name.ru
    // Use the first result verified against the requested country code.
    try {
      const byIndex = async () => {
        const index = await countryEntityIndex(fetcher)
        for (const id of index.get(code) || []) {
          const candidate = await loadEntity(id).catch(() => undefined)
          if (candidate) return { entity: candidate, id }
        }
        throw new Error('No entity for country code')
      }
      const byArticle = async () => {
        for (const lang of new Set<'ru' | 'en'>([language, 'en'])) {
          const article = await loadArticle(lang, guessedTitle(lang))
          const id = article?.wikibase_item
          if (!/^Q\d+$/.test(id || '')) continue
          const candidate = await loadEntity(id).catch(() => undefined)
          if (candidate) return { entity: candidate, id }
        }
        throw new Error('No verified country article')
      }
      const match = await Promise.any([byIndex(), byArticle()])
      entity = match.entity
      entityId = match.id
    } catch { /* The independently fetched population may still be available. */ }

    if (entity) {
      const verifiedEntity = entity
      const articleTask = (async () => {
        for (const lang of new Set<'ru' | 'en'>([language, 'en'])) {
          const title = verifiedEntity.sitelinks?.[`${lang}wiki`]?.title || guessedTitle(lang)
          const article = await loadArticle(lang, title)
          if (article?.wikibase_item !== entityId) continue
          return { article, language: lang }
        }
      })()
      profile.entityUrl = `https://www.wikidata.org/wiki/${entityId}`
      const claims = entity.claims || {}
      const ids = (property: string, includeRegional = false) => [...new Set(
        currentClaims(claims[property]?.filter(claim => includeRegional || (!claim.qualifiers?.P518 && !claim.qualifiers?.P1001)))
          .map(claim => claim.mainsnak?.datavalue?.value?.id)
          .filter((id): id is string => /^Q\d+$/.test(id || '')),
      )]
      // A country can have widely used languages without a nationwide official-language statement.
      let languages = ids('P37')
      if (!languages.length && currentClaims(claims.P2936).some(claim => claim.rank === 'preferred')) languages = ids('P2936')
      if (!languages.length) languages = ids('P37', true)
      if (!languages.length) languages = ids('P2936')
      const groups = { capitals: ids('P36'), languages, currencies: ids('P38') }
      const all = [...new Set(Object.values(groups).flat())]
      const labels = new Map<string, string>()
      // Common currencies/languages share cached labels and in-flight requests across countries.
      // EntityData is CDN-backed and remains usable when the Action API is rate-limited.
      await Promise.all(all.map(async id => {
        try {
          const label = await entityLabel(id, language, fetcher)
          if (label) labels.set(id, label)
          else sourceFailed = true
        } catch { sourceFailed = true }
      }))
      for (const key of ['capitals', 'languages', 'currencies'] as const) profile[key] = groups[key].flatMap(id => labels.has(id) ? [labels.get(id)!] : [])
      const area = currentClaims(claims.P2046).map(claim => claim.mainsnak?.datavalue?.value).find(value => value?.unit === 'http://www.wikidata.org/entity/Q712226' && Number(value.amount) > 0)
      if (area) profile.areaKm2 = Number(area.amount)
      if (profile.areaKm2 != null || profile.capitals.length || profile.languages.length || profile.currencies.length || profile.population) {
        onFacts?.({ ...profile })
      }
      const verifiedArticle = await articleTask
      if (verifiedArticle) {
        const { article, language: articleLanguage } = verifiedArticle
        if (typeof article.extract === 'string') profile.summary = countryIntroduction(article.extract, articleLanguage)
        if ((profile.summary?.length || 0) < 160) {
          try {
            const introduction = await articleIntroduction(article.title, articleLanguage, fetcher)
            if (introduction.wikibase_item === entityId) profile.summary = countryIntroduction(introduction.extract, articleLanguage) || profile.summary
          } catch { /* Keep the verified short introduction. */ }
        }
        const url = article.content_urls?.desktop?.page
        if (typeof url === 'string' && /^https:\/\/(ru|en)\.wikipedia\.org\//.test(url)) profile.article = { title: article.title, url, language: articleLanguage }
      }
      if (!profile.summary) {
        const description = entity.descriptions?.[language]?.value || entity.descriptions?.en?.value
        if (description) profile.summary = `${description[0].toLocaleUpperCase(language)}${description.slice(1).replace(/[.]$/, '')}.`
      }
      // An empty field can be legitimate, such as a territory outside World Bank coverage.
      profile.partial = !profile.article || !profile.summary
    }
  } finally { await population }
  if (sourceFailed) profile.partial = true
  return profile
}

export async function countryProfile(rawCode: string, language: 'ru' | 'en', refresh = false, factsOnly = false) {
  const code = normalizeCountryCode(rawCode)
  if (!code) throw new Error('Unsupported country code')
  await cacheReady
  const key = `${code}:${language}`, entry = cache.get(key)
  const lifetime = entry?.value.partial ? 60_000 : 24 * 60 * 60_000
  if (!refresh && entry && Date.now() - entry.at < lifetime) return entry.value
  const running = requests.get(key)
  if (running) return !refresh && entry ? entry.value : factsOnly ? running.facts : running.complete
  const facts = Promise.withResolvers<CountryProfile>()
  const request = fetchCountryProfile(code, language, fetch, facts.resolve).then(value => {
    // Refresh failures never replace facts that have already been verified.
    const previous = entry?.value
    const merged: CountryProfile = previous ? {
      ...previous, ...value,
      summary: value.summary || previous.summary,
      article: value.article || previous.article,
      capitals: value.capitals.length ? value.capitals : previous.capitals,
      languages: value.languages.length ? value.languages : previous.languages,
      currencies: value.currencies.length ? value.currencies : previous.currencies,
      areaKm2: value.areaKm2 ?? previous.areaKm2,
      population: value.population ?? previous.population,
    } : value
    cache.set(key, { at: Date.now(), value: merged })
    if (merged.summary || merged.entityUrl) persistProfiles()
    return merged
  }).finally(() => requests.delete(key))
  void request.then(facts.resolve, facts.reject)
  // Some callers only need the complete profile.
  void facts.promise.catch(() => {})
  requests.set(key, { complete: request, facts: facts.promise })
  if (!refresh && entry) { void request.catch(() => {}); return entry.value }
  return factsOnly ? facts.promise : request
}
