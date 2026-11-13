import { validateComparisonSnapshot, type ComparisonSnapshot } from './comparisonSnapshot'

const DATABASE = 'world-atlas-statistics-v1'
const STORE = 'comparison-countries'
let database: Promise<IDBDatabase> | null = null

function openDatabase(): Promise<IDBDatabase> {
  if (database) return database
  database = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    let failed = false
    const timer = window.setTimeout(() => { failed = true; reject(new Error('Statistics cache timed out')) }, 4000)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onerror = () => { window.clearTimeout(timer); reject(request.error) }
    request.onblocked = () => { failed = true; window.clearTimeout(timer); reject(new Error('Statistics cache blocked')) }
    request.onsuccess = () => {
      window.clearTimeout(timer)
      const db = request.result
      if (failed) { db.close(); return }
      db.onversionchange = () => { db.close(); database = null }
      resolve(db)
    }
  }).catch(error => { database = null; throw error })
  return database
}

export async function readComparisonCache(countries: readonly string[]): Promise<ComparisonSnapshot[]> {
  if (!countries.length) return []
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readonly')
    const timer = window.setTimeout(() => transaction.abort(), 4000)
    const results: ComparisonSnapshot[] = []
    for (const code of countries) {
      const request = transaction.objectStore(STORE).get(code)
      request.onsuccess = () => {
        if (!request.result) return
        try { results.push(validateComparisonSnapshot(request.result, [code])) } catch { /* Fetch a clean snapshot when the saved record is corrupt or obsolete. */ }
      }
    }
    transaction.oncomplete = () => { window.clearTimeout(timer); resolve(results) }
    transaction.onerror = transaction.onabort = () => { window.clearTimeout(timer); reject(transaction.error || new Error('Statistics cache read failed')) }
  })
}

export async function writeComparisonCache(snapshot: ComparisonSnapshot): Promise<void> {
  validateComparisonSnapshot(snapshot, snapshot.countries)
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite')
    const timer = window.setTimeout(() => transaction.abort(), 4000)
    for (const code of snapshot.countries) {
      const store = transaction.objectStore(STORE)
      const request = store.get(code)
      request.onsuccess = () => {
        // Another tab may already have saved a newer release.
        if (request.result?.generatedAt > snapshot.generatedAt) return
        store.put({ ...snapshot, countries: [code], scores: snapshot.scores.filter(row => row.countryCode === code) }, code)
      }
    }
    transaction.oncomplete = () => { window.clearTimeout(timer); resolve() }
    transaction.onerror = transaction.onabort = () => { window.clearTimeout(timer); reject(transaction.error || new Error('Statistics cache write failed')) }
  })
}

export async function fetchComparisonSnapshot(countries: readonly string[], signal: AbortSignal, transport: typeof fetch = fetch): Promise<ComparisonSnapshot> {
  const params = new URLSearchParams({ countries: countries.join(','), format: 'snapshot' })
  const response = await transport(`/api/compare?${params}`, { cache: 'no-store', signal })
  if (!response.ok) throw new Error(`Comparison HTTP ${response.status}`)
  return validateComparisonSnapshot(await response.json(), countries)
}
