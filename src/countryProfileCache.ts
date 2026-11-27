import type { CountryProfile } from './countryProfile'
import { withCountryArea } from './countryArea'

const profiles = new Map<string, CountryProfile>()
const requests = new Map<string, Promise<CountryProfile>>()
let database: Promise<IDBDatabase | null> | undefined
function openDatabase() {
  return database ??= new Promise<IDBDatabase | null>(resolve => {
    if (typeof indexedDB === 'undefined') { resolve(null); return }
    const request = indexedDB.open('world-atlas-country-profiles', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('profiles')
    request.onsuccess = () => resolve(request.result)
    request.onerror = request.onblocked = () => resolve(null)
  })
}
function validProfile(value: unknown, code: string): value is CountryProfile {
  const p = value as CountryProfile | null
  return !!p && p.code === code && typeof p.partial === 'boolean' &&
    [p.capitals, p.languages, p.currencies].every(items => Array.isArray(items) && items.every(item => typeof item === 'string')) &&
    (p.summary === undefined || typeof p.summary === 'string') &&
    (p.entityUrl === undefined || typeof p.entityUrl === 'string') &&
    (p.areaKm2 === undefined || (Number.isFinite(p.areaKm2) && p.areaKm2 >= 0)) &&
    (p.article === undefined || !!p.article && [p.article.title,p.article.url,p.article.language].every(value => typeof value === 'string')) &&
    (p.population === undefined || !!p.population && Number.isFinite(p.population.value) && p.population.value >= 0 && Number.isInteger(p.population.year) && typeof p.population.url === 'string')
}
export function cachedCountryProfile(code: string, language: string) {
  return profiles.get(`${code}:${language}`) ?? null
}
export async function restoreCountryProfile(code: string, language: string) {
  const key = `${code}:${language}`
  if (profiles.has(key)) return profiles.get(key)!
  const db = await openDatabase()
  if (!db) return null
  return new Promise<CountryProfile | null>(resolve => {
    const request = db.transaction('profiles').objectStore('profiles').get(key)
    request.onsuccess = () => {
      const entry = request.result
      if (entry?.version === 1 && validProfile(entry.profile, code)) {
        if (!profiles.has(key)) profiles.set(key, withCountryArea(entry.profile))
        resolve(profiles.get(key)!)
      } else resolve(null)
    }
    request.onerror = () => resolve(null)
  })
}

async function requestProfile(url: string, code: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Profile unavailable')
  const value: unknown = await response.json()
  if (!validProfile(value, code)) throw new Error('Invalid country profile')
  return withCountryArea(value)
}

export function fetchCountryFacts(code: string, language: string) {
  const key = `${code}:${language}:facts`
  const running = requests.get(key)
  if (running) return running
  const request = requestProfile(`/api/country/${code}?lang=${language}&stage=facts`, code)
    .finally(() => requests.delete(key))
  requests.set(key, request)
  return request
}

export function refreshCountryProfile(code: string, language: string, refresh = false) {
  const key = `${code}:${language}`
  const running = requests.get(key)
  if (running) return running
  const request = requestProfile(`/api/country/${code}?lang=${language}${refresh ? '&refresh=1' : ''}`, code)
    .then(async value => {
      const previous = cachedCountryProfile(code, language) ?? (value.partial ? await restoreCountryProfile(code, language) : null)
      const profile: CountryProfile = previous && value.partial ? {
        ...previous, ...value,
        summary: value.summary || previous.summary,
        article: value.article || previous.article,
        entityUrl: value.entityUrl || previous.entityUrl,
        capitals: value.capitals.length ? value.capitals : previous.capitals,
        languages: value.languages.length ? value.languages : previous.languages,
        currencies: value.currencies.length ? value.currencies : previous.currencies,
        population: value.population ?? previous.population,
      } : value
      profiles.set(key, profile)
      void openDatabase().then(db => {
        if (!db) return
        const transaction = db.transaction('profiles', 'readwrite')
        transaction.objectStore('profiles').put({ version: 1, receivedAt: Date.now(), profile }, key)
      }).catch(() => {})
      return profile
    }).finally(() => requests.delete(key))
  requests.set(key, request)
  return request
}
