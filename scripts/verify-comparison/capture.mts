// Keep the exact publisher responses for an independent reading and repeatable comparisons.
import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createComparisonDataService } from '../../server/comparisonCache.ts'
import { comparisonProviders } from '../../server/comparisonProviders.ts'
import { publisherArchive } from './archive.mts'

const directory = process.argv[2]
if (!directory) throw new Error('Pass a separate directory for the source releases and audit cache.')
const replay = process.argv.includes('--replay')
const archive = await publisherArchive(join(directory, 'releases'), replay)
const before = join(directory, 'before.json')
const cache = join(directory, 'after.json')
const workingCache = resolve(process.env.WORLD_ATLAS_COMPARISON_CACHE_FILE || 'data/comparison-cache.json')
if ([before, cache].some(path => resolve(path) === workingCache)) throw new Error('Use an isolated audit directory.')
if (!replay) try { await copyFile(workingCache, before, 1) } catch (error: any) { if (error.code !== 'EEXIST') throw error }
const previousStatus = replay ? JSON.parse(await readFile(join(directory,'source-status.json'),'utf8')) : null
const cutoff = previousStatus && new Date(Math.max(...[previousStatus.checkedAt, previousStatus.lastAttemptAt,
  ...previousStatus.sources.map((s:{loadedAt:string|null})=>s.loadedAt)].filter(Boolean).map(Date.parse)))
await copyFile(before, cache)
const service = createComparisonDataService({ cachePath: cache, providers: comparisonProviders, fetch: archive.fetch, ...(cutoff ? {now:()=>cutoff} : {}) })
await service.refreshComparisonData(true)
const meta = service.comparisonMeta()
await writeFile(join(directory, 'source-status.json'), JSON.stringify(meta, null, 2))
console.log('Publisher series', meta.sources.length, 'ready', meta.sources.filter(s => s.status === 'ready').length)
