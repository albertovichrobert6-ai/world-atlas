// Keep the exact publisher responses for an independent reading and repeatable comparisons.
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { gzipSync, gunzipSync } from 'node:zlib'
import { createComparisonDataService } from '../../server/comparisonCache.ts'
import { comparisonProviders } from '../../server/comparisonProviders.ts'

const directory = process.argv[2]
if (!directory) throw new Error('Pass a separate directory for the source releases and audit cache.')
const replay = process.argv.includes('--replay')
const archive = join(directory, 'releases')
await mkdir(archive, { recursive: true })
const before = join(directory, 'before.json')
const cache = join(directory, 'after.json')
const workingCache = resolve(process.env.WORLD_ATLAS_COMPARISON_CACHE_FILE || 'data/comparison-cache.json')
if ([before, cache].some(path => resolve(path) === workingCache)) throw new Error('Use an isolated audit directory.')
if (!replay) try { await copyFile(workingCache, before, 1) } catch (error: any) { if (error.code !== 'EEXIST') throw error }
const previousStatus = replay ? JSON.parse(await readFile(join(directory,'source-status.json'),'utf8')) : null
const cutoff = previousStatus && new Date(Math.max(...[previousStatus.checkedAt, previousStatus.lastAttemptAt,
  ...previousStatus.sources.map((s:{loadedAt:string|null})=>s.loadedAt)].filter(Boolean).map(Date.parse)))
await copyFile(before, cache)
const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')
const requests = new Map<string, Promise<{ data: Buffer; headers: Record<string,string> }>>()
const recordedFetch: typeof fetch = async (input, init) => {
  const url = String(input)
  const method = init?.method || 'GET', body = String(init?.body || '')
  const id = sha(JSON.stringify([method, url, body]))
  async function record() {
    const metaFile = join(archive, id + '.json'), file = join(archive, id + '.gz')
    try {
      const meta = JSON.parse(await readFile(metaFile, 'utf8'))
      const data = gunzipSync(await readFile(file))
      if (sha(data) !== meta.sha256) throw new Error('Release checksum mismatch for ' + url)
      return { data, headers: meta.headers }
    } catch (error: any) { if (error.code !== 'ENOENT') throw error }
    if (replay) throw new Error('Request absent from the archived release: ' + url)
    const response = await fetch(input, init)
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
    const data = Buffer.from(await response.arrayBuffer())
    const headers = Object.fromEntries(response.headers)
    await writeFile(file, gzipSync(data, { level: 1 }))
    await writeFile(metaFile, JSON.stringify({ method, url, body, headers, sha256: sha(data), fetchedAt: new Date().toISOString() }))
    return { data, headers }
  }
  const pending = requests.get(id) ?? record()
  requests.set(id, pending)
  try {
    const { data, headers } = await pending
    return new Response(new Uint8Array(data), { headers })
  } finally { if (requests.get(id) === pending) requests.delete(id) }
}
const service = createComparisonDataService({ cachePath: cache, providers: comparisonProviders, fetch: recordedFetch, ...(cutoff ? {now:()=>cutoff} : {}) })
await service.refreshComparisonData(true)
const meta = service.comparisonMeta()
await writeFile(join(directory, 'source-status.json'), JSON.stringify(meta, null, 2))
console.log('Publisher series', meta.sources.length, 'ready', meta.sources.filter(s => s.status === 'ready').length)
