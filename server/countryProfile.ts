import { getCountryNames, normalizeCountryCode } from '../src/countryCatalog.ts'
import { getCountryFacts } from '../src/countryFacts.ts'
import { isLanguage, type Language } from '../src/language.ts'
import type { CountryProfile } from '../src/countryProfile.ts'
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

type Claim = { rank?: string; mainsnak?: { datavalue?: { value?: any } }; qualifiers?: Record<string, { datavalue?: { value?: any } }[]> }
type Entity = { claims?: Record<string, Claim[]>; descriptions?: Record<string, { value: string }>; sitelinks?: Record<string, { title: string }> }
type Fetcher = typeof fetch
const cache = new Map<string, { at: number; value: CountryProfile }>()
const requests = new Map<string, Promise<CountryProfile>>()
const sourceCooldowns = new Map<string, number>()
let countryIndex: { at: number; value: Map<string, string[]> } | undefined
let countryIndexRequest: Promise<Map<string, string[]>> | undefined
const cacheFile = process.env.WORLD_ATLAS_COUNTRY_CACHE_FILE || fileURLToPath(new URL('../data/country-profiles.json', import.meta.url))
const cacheReady = readFile(cacheFile, 'utf8').then(raw => {
  for (const [key, entry] of Object.entries(JSON.parse(raw)) as [string, { at: number; value: CountryProfile }][]) {
    const [code, language] = key.split(':')
    if (!isLanguage(language) || !Number.isFinite(entry?.at) || entry.value?.code !== code) continue
    const facts = getCountryFacts(code, language)
    if (!facts) continue
    const { summary, article, entityUrl } = entry.value
    cache.set(key, { at: entry.at, value: {
      ...facts.profile, summary, article, entityUrl, partial: !article || !summary,
    } })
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

// Ignore expired or deprecated country-code claims when matching an article.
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
  return currentClaims(entity.claims?.P297).some(claim => claim.mainsnak?.datavalue?.value === code)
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

export function countryIntroduction(extract: string, language: Language) {
  let cleaned = extract
  // Remove nested pronunciation/translation brackets before sentence segmentation.
  while (/\([^()]*\)/u.test(cleaned)) cleaned = cleaned.replace(/\([^()]*\)/gu, '')
  cleaned = cleaned.replace(/\s+/gu, ' ').replace(/\s+([,.])/gu, '$1').trim()
  const sentences = [...new Intl.Segmenter(language, { granularity: 'sentence' }).segment(cleaned)]
    .map(part => part.segment.trim())
    .filter(sentence => !(/\d/u.test(sentence) && /населени|площад|(?:км|km)[²2]|population|square (?:kilo|mi)|total area|land area|superf[ií]cie|población|população|[aá]rea (?:total|terrestre)|bevölkerung|einwohner|fläche|quadratkilometer/iu.test(sentence)))
  const introduction = sentences.slice(0, 3).join(' ')
  return introduction.length > 700 ? `${introduction.slice(0, 697).replace(/\s+\S*$/, '')}…` : introduction
}

async function articleIntroduction(title: string, language: Language, fetcher: Fetcher) {
  const params = new URLSearchParams({ action: 'query', prop: 'extracts|pageprops', exintro: '1', explaintext: '1', redirects: '1', format: 'json', titles: title })
  const body = await json(`https://${language}.wikipedia.org/w/api.php?${params}`, fetcher)
  const page = Object.values(body.query?.pages || {})[0] as any
  if (!page?.pageprops?.wikibase_item || typeof page.extract !== 'string') throw new Error('Country article unavailable')
  return {
    wikibase_item: page.pageprops.wikibase_item, title: page.title, extract: page.extract,
    content_urls: { desktop: { page: `https://${language}.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}` } },
  }
}

async function countryArticle(title: string, language: Language, fetcher: Fetcher) {
  try {
    return await json(`https://${language}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`, fetcher)
  } catch {
    return articleIntroduction(title, language, fetcher)
  }
}

export async function fetchCountryProfile(code: string, language: Language, fetcher: Fetcher = fetch, onFacts?: (facts: CountryProfile) => void): Promise<CountryProfile> {
  const facts = getCountryFacts(code, language)
  const profile: CountryProfile = facts ? { ...facts.profile, partial: true } : {
    code, capitals: [], languages: [], currencies: [], partial: true,
  }
  const name = getCountryNames().find(country => country.code === code)
  if (!name || !facts) return profile
  onFacts?.(facts.profile)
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
  function loadArticle(lang: Language, title: string) {
    const key = `${lang}:${title}`
    let request = articles.get(key)
    if (!request) {
      request = countryArticle(title, lang, fetcher).catch(() => undefined)
      articles.set(key, request)
    }
    return request
  }
  const guessedTitle = (lang: Language) => lang === 'en' ? englishTitles[code] || name.en : name[lang]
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
      for (const lang of new Set<Language>([language, 'en'])) {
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
  } catch { /* Local facts are available regardless of the result. */ }

  if (entity) {
    const verifiedEntity = entity
    const verifiedArticle = await (async () => {
      for (const lang of new Set<Language>([language, 'en'])) {
        const title = verifiedEntity.sitelinks?.[`${lang}wiki`]?.title || guessedTitle(lang)
        const article = await loadArticle(lang, title)
        if (article?.wikibase_item !== entityId) continue
        return { article, language: lang }
      }
    })()
    profile.entityUrl = `https://www.wikidata.org/wiki/${entityId}`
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
      if (profile.summary && typeof url === 'string' && url.startsWith(`https://${articleLanguage}.wikipedia.org/`)) {
        profile.article = { title: article.title, url, language: articleLanguage }
      }
    }
    if (!profile.summary) {
      const description = entity.descriptions?.[language]?.value || entity.descriptions?.en?.value
      if (description) profile.summary = `${description[0].toLocaleUpperCase(language)}${description.slice(1).replace(/[.]$/, '')}.`
    }
    profile.partial = !profile.article || !profile.summary
  }
  return profile
}

export async function countryProfile(rawCode: string, language: Language, refresh = false, factsOnly = false) {
  const code = normalizeCountryCode(rawCode)
  const facts = getCountryFacts(code, language)
  if (!facts) throw new Error('Unsupported country code')
  if (factsOnly) return facts.profile
  await cacheReady
  const key = `${code}:${language}`, entry = cache.get(key)
  const lifetime = entry?.value.partial ? 60_000 : 24 * 60 * 60_000
  if (!refresh && entry && Date.now() - entry.at < lifetime) return entry.value
  const running = requests.get(key)
  if (running) return !refresh && entry ? entry.value : running
  const request = fetchCountryProfile(code, language).then(value => {
    // Keep an earlier verified article if its source is temporarily unavailable.
    const previous = entry?.value
    const keepPreviousArticle = value.partial && previous?.summary && (!value.summary || previous.article)
    const merged: CountryProfile = keepPreviousArticle ? {
      ...value,
      summary: previous.summary,
      article: previous.article,
      entityUrl: value.entityUrl || previous.entityUrl,
    } : value
    cache.set(key, { at: Date.now(), value: merged })
    if (merged.summary || merged.entityUrl) persistProfiles()
    return merged
  }).finally(() => requests.delete(key))
  requests.set(key, request)
  if (!refresh && entry) { void request.catch(() => {}); return entry.value }
  return request
}
