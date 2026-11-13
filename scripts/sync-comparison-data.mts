import { fileURLToPath } from 'node:url'
import { createComparisonDataService } from '../server/comparisonCache.ts'
import { comparisonProviders } from '../server/comparisonProviders.ts'

const cachePath = process.env.WORLD_ATLAS_COMPARISON_CACHE_FILE || fileURLToPath(new URL('../data/comparison-cache.json', import.meta.url))
const service = createComparisonDataService({ cachePath, providers: comparisonProviders })
await service.refreshComparisonData(true)
const meta = service.comparisonMeta()
console.log(JSON.stringify({ status: meta.status, sources: meta.sources.length, ready: meta.sources.filter(source => source.status === 'ready').length, cached: meta.sources.filter(source => source.status === 'cached').length, unavailable: meta.sources.filter(source => source.status === 'unavailable').map(source => ({ id: source.id, error: source.error })), archivedRevisions: meta.archivedRevisions }))
if (meta.sources.some(source => source.status === 'unavailable') || meta.cacheError) process.exitCode = 1
