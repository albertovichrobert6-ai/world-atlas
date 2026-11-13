import { fileURLToPath } from 'node:url'
import { createComparisonDataService } from './comparisonCache.ts'
import { comparisonProviders } from './comparisonProviders.ts'

const cachePath = process.env.WORLD_ATLAS_COMPARISON_CACHE_FILE || fileURLToPath(new URL('../data/comparison-cache.json', import.meta.url))
const service = createComparisonDataService({ cachePath, providers: comparisonProviders })
export const refreshComparisonData = service.refreshComparisonData
export const comparisonScores = service.comparisonScores
export const comparisonSnapshot = service.comparisonSnapshot
export const comparisonMeta = service.comparisonMeta

// Check per-source due times. Successful sources last 24 hours; failed sources
// retry after 15 minutes without delaying responses backed by existing cache.
const refreshTimer = setInterval(() => { void refreshComparisonData().catch(error => console.warn('Comparison data refresh failed:', String(error))) }, 15 * 60_000)
refreshTimer.unref?.()
void refreshComparisonData().catch(error => console.warn('Comparison data refresh failed:', String(error)))
