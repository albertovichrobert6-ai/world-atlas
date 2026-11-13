import { useEffect, useRef, useState } from 'react'
import type { CompareScore } from './comparisonModel'
import { fetchComparisonSnapshot, readComparisonCache, writeComparisonCache } from './comparisonClient'
import { mergeComparisonSnapshot } from './comparisonSnapshot'

export function useComparisonData(countries: readonly string[], workspaceId: string) {
  const key = [...countries].sort().join(',')
  const lastScores = useRef<CompareScore[]>([])
  const [state, setState] = useState({ scores: [] as CompareScore[], checkedAt: null as string | null, sourceStatus: null as string | null, restoring: true, loading: false, cacheError: false })
  useEffect(() => {
    const codes = key ? key.split(',') : []
    let live = true
    let current = lastScores.current.filter(row => codes.includes(row.countryCode))
    let request: Promise<void> | null = null
    let controller: AbortController | null = null
    const patch = (value: Partial<typeof state>) => {
      if (!live) return
      if (value.scores) lastScores.current = value.scores
      setState(previous => ({ ...previous, ...value }))
    }
    patch({ scores: current, checkedAt: null, sourceStatus: null, restoring: Boolean(codes.length), loading: false, cacheError: false })
    const refresh = () => {
      if (!live || !codes.length || request) return request
      controller = new AbortController()
      const signal = controller.signal
      const timeout = window.setTimeout(() => controller?.abort(), 30_000)
      patch({ loading: true })
      request = (async () => {
        try {
          const snapshot = await fetchComparisonSnapshot(codes, signal)
          if (!live || signal.aborted) return
          const merged = mergeComparisonSnapshot(current, snapshot)
          current = merged.scores
          patch({ scores: current, checkedAt: merged.meta.checkedAt, sourceStatus: merged.meta.status })
          try { await writeComparisonCache(merged); patch({ cacheError: false }) }
          catch { patch({ cacheError: true }) }
        } catch { patch({ sourceStatus: 'offline' }) }
        finally { window.clearTimeout(timeout); patch({ loading: false }); request = null }
      })()
      return request
    }
    const restore = (async () => {
      if (!codes.length) { patch({ restoring: false }); return }
      try {
        const snapshots = await readComparisonCache(codes)
        if (!live) return
        current = [...new Map([...snapshots.flatMap(snapshot => snapshot.scores), ...current].map(row => [`${row.countryCode}:${row.criterionId}`, row])).values()]
        const dates = snapshots.flatMap(snapshot => snapshot.meta.checkedAt ? [snapshot.meta.checkedAt] : []).sort()
        patch({ scores: current, checkedAt: dates[0] || null, sourceStatus: current.length ? 'cached' : null })
      } catch { patch({ cacheError: true }) }
      patch({ restoring: false })
      if (live) await refresh()
    })()
    const refreshWhenVisible = () => { if (document.visibilityState === 'visible') void restore.then(() => { if (live) void refresh() }) }
    const timer = window.setInterval(refreshWhenVisible, 5 * 60_000)
    window.addEventListener('focus', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      live = false
      controller?.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [key, workspaceId])
  return state
}
