import { getCountryNames, normalizeCountryCode } from '../src/countryCatalog.ts'
import type { CountryProfile } from '../src/countryProfile.ts'

type Claim = { rank?: string; mainsnak?: { datavalue?: { value?: any } }; qualifiers?: Record<string, { datavalue?: { value?: any } }[]> }
type Entity = { claims?: Record<string, Claim[]>; labels?: Record<string, { value: string }>; descriptions?: Record<string, { value: string }>; sitelinks?: Record<string, { title: string }> }
type Fetcher = typeof fetch
const cache = new Map<string, { at: number; value: CountryProfile }>()
const requests = new Map<string, Promise<CountryProfile>>()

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
  const response = await fetcher(url, { signal: AbortSignal.timeout(9000), headers: { 'User-Agent': 'WorldAtlas/0.1 (country information; local application)', Accept: 'application/json' } })
  if (!response.ok) throw new Error(`Country source HTTP ${response.status}`)
  return response.json()
}
const englishTitles: Record<string, string> = { US: 'United States', GB: 'United Kingdom', RU: 'Russia', CG: 'Republic of the Congo', CD: 'Democratic Republic of the Congo', CI: 'Ivory Coast', PS: 'State of Palestine', VA: 'Vatican City', KP: 'North Korea', KR: 'South Korea', TL: 'East Timor', TR: 'Turkey', SZ: 'Eswatini', CZ: 'Czech Republic' }

export async function fetchCountryProfile(code: string, language: 'ru' | 'en', fetcher: Fetcher = fetch): Promise<CountryProfile> {
  const profile: CountryProfile = { code, capitals: [], languages: [], currencies: [], partial: true }
  const name = getCountryNames().find(country => country.code === code)
  if (!name) return profile
  const population = (async () => {
    const body = await json(`https://api.worldbank.org/v2/country/${code}/indicator/SP.POP.TOTL?format=json&mrnev=1&per_page=1`, fetcher)
    const row = Array.isArray(body?.[1]) ? body[1][0] : undefined
    if (row?.countryiso3code && typeof row.value === 'number' && row.value > 0 && /^\d{4}$/.test(row.date)) profile.population = { value: row.value, year: Number(row.date), url: `https://data.worldbank.org/indicator/SP.POP.TOTL?locations=${code}` }
  })().catch(() => {})
  try {
    let entity: Entity | undefined
    let entityId = ''
    for (const lang of [...new Set([language, 'en'])]) {
      try {
        const title = lang === 'en' ? englishTitles[code] || name.en : name.ru
        const summary = await json(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`, fetcher)
        if (!/^Q\d+$/.test(summary.wikibase_item || '')) continue
        const body = await json(`https://www.wikidata.org/wiki/Special:EntityData/${summary.wikibase_item}.json`, fetcher)
        const candidate = body.entities?.[summary.wikibase_item]
        if (!candidate || !entityMatchesCode(candidate, code)) continue
        entity = candidate; entityId = summary.wikibase_item
        let article = summary, articleLanguage = lang
        const translatedTitle = entity!.sitelinks?.[`${language}wiki`]?.title
        if (lang !== language && translatedTitle) {
          try { article = await json(`https://${language}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(translatedTitle)}`, fetcher); articleLanguage = language } catch { /* Keep the verified original article. */ }
        }
        if (article.wikibase_item === entityId && typeof article.extract === 'string') {
          // A concise introduction; dated population figures are displayed separately with their year.
          const firstSentence = article.extract.match(/^.{100,}?[.!?](?:\s|$)/su)?.[0]?.trim() || article.extract
          profile.summary = firstSentence.length > 420 ? `${firstSentence.slice(0, 417).replace(/\s+\S*$/, '')}…` : firstSentence
          // Avoid repeating population/area figures from prose that may use a different year or definition.
          if (/\d{2,}/u.test(profile.summary || '')) {
            const description = entity!.descriptions?.[language]?.value
            profile.summary = description ? `${description[0].toLocaleUpperCase(language)}${description.slice(1).replace(/[.]$/, '')}.` : undefined
          }
          const url = article.content_urls?.desktop?.page
          if (typeof url === 'string' && /^https:\/\/(ru|en)\.wikipedia\.org\//.test(url)) profile.article = { title: article.title, url, language: articleLanguage }
        }
        break
      } catch { /* Try the alternate article; no guessed facts. */ }
    }
    if (entity) {
      profile.entityUrl = `https://www.wikidata.org/wiki/${entityId}`
      const claims = entity.claims || {}
      const ids = (property: string) => [...new Set(currentClaims(claims[property]).filter(claim => !claim.qualifiers?.P518 && !claim.qualifiers?.P1001).map(claim => claim.mainsnak?.datavalue?.value?.id).filter((id): id is string => /^Q\d+$/.test(id || '')))]
      const groups = { capitals: ids('P36'), languages: ids('P37'), currencies: ids('P38') }
      const all = [...new Set(Object.values(groups).flat())]
      const labels = new Map<string, string>()
      await Promise.allSettled(all.map(async id => {
        const body = await json(`https://www.wikidata.org/wiki/Special:EntityData/${id}.json`, fetcher)
        const value = body.entities?.[id]?.labels
        const label = value?.[language]?.value || value?.en?.value
        if (label) labels.set(id, label)
      }))
      for (const key of ['capitals', 'languages', 'currencies'] as const) profile[key] = groups[key].flatMap(id => labels.has(id) ? [labels.get(id)!] : [])
      const area = currentClaims(claims.P2046).map(claim => claim.mainsnak?.datavalue?.value).find(value => value?.unit === 'http://www.wikidata.org/entity/Q712226' && Number(value.amount) > 0)
      if (area) profile.areaKm2 = Number(area.amount)
      profile.partial = !profile.article || !profile.capitals.length || !profile.languages.length || !profile.currencies.length || !profile.areaKm2
    }
  } finally { await population }
  if (!profile.population) profile.partial = true
  return profile
}

export function countryProfile(rawCode: string, language: 'ru' | 'en') {
  const code = normalizeCountryCode(rawCode)
  if (!code) throw new Error('Unsupported country code')
  const key = `${code}:${language}`, entry = cache.get(key)
  if (entry && Date.now() - entry.at < (entry.value.partial ? 5 * 60_000 : 24 * 60 * 60_000)) return Promise.resolve(entry.value)
  const running = requests.get(key)
  if (running) return running
  const request = fetchCountryProfile(code, language).then(value => { cache.set(key, { at: Date.now(), value }); return value }).finally(() => requests.delete(key))
  requests.set(key, request)
  return request
}
