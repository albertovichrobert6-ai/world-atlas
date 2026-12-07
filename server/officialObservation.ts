import type { DataSource } from '../src/comparisonModel.ts'

export const FALLBACK_PRIORITY = 10

export type OfficialObservation = DataSource & {
  countryCode: string
  criterionId: string
  year: number
  provider: string
  datasetId: string
  priority: number
  observationType: 'reported' | 'modelled' | 'forecast'
  compatibility: 'canonical' | 'context'
  definitionNote?: string
}

export type OfficialProvider = {
  id: string
  name: string
  url: string
  countries?: readonly string[]
  criteria: readonly string[]
  license: string
  fetch: (fetcher: typeof fetch, currentYear: number) => Promise<OfficialObservation[]>
  /** Latest bulletin from the same publisher when its historical data portal is unavailable. */
  fetchLatest?: OfficialProvider['fetch']
}

export async function sourceJson(url: string, fetcher: typeof fetch, init?: RequestInit) {
  const response = await fetcher(url, { ...init, signal: AbortSignal.timeout(45000), headers: { Accept: 'application/json', 'User-Agent': 'WorldAtlas/1.0 (public country statistics)', ...init?.headers } })
  if (!response.ok || response.status === 206) throw new Error(`${new URL(url).hostname}: HTTP ${response.status}`)
  return { body: await response.json(), updatedAt: response.headers.get('last-modified') || undefined }
}
