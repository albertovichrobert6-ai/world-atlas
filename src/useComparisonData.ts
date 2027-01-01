import { useEffect, useRef, useState } from 'react'
import type { CompareScore } from './comparisonModel'
import { fetchComparisonSnapshot, readComparisonCache, writeComparisonCache } from './comparisonClient'
import { mergeComparisonSnapshot } from './comparisonSnapshot'

type ComparisonState = {
  scores: CompareScore[]; checkedAt: string | null; sourceStatus: string | null
  restoring: boolean; loading: boolean; cacheError: boolean; refreshedAt?: number
}
const sessions = new Map<string, ComparisonState>()
const emptyState = (restoring: boolean): ComparisonState => ({
  scores: [], checkedAt: null, sourceStatus: null, restoring, loading: false, cacheError: false,
})
function remember(key: string, state: ComparisonState) {
  sessions.delete(key)
  sessions.set(key, state)
  if (sessions.size > 24) sessions.delete(sessions.keys().next().value!)
}

export function useComparisonData(countries: readonly string[], workspaceId: string, active: boolean) {
  const key = [...countries].sort().join(',')
  const sessionKey = JSON.stringify([workspaceId, key])
  const [selection, setSelection] = useState(() => ({
    key: sessionKey, state: sessions.get(sessionKey) ?? emptyState(Boolean(key)),
  }))
  const state = selection.key === sessionKey ? selection.state
    : sessions.get(sessionKey) ?? emptyState(Boolean(key))
  const activeRef = useRef(active)
  const pendingSelection = useRef<typeof selection | null>(null)
  const resumeRefresh = useRef<() => void>(() => {})
  useEffect(() => {
    const codes = key ? key.split(',') : []
    pendingSelection.current = null
    let live = true
    const cached = sessions.get(sessionKey)
    let current = cached?.scores ?? []
    let latest: ComparisonState = cached ?? { scores: current, checkedAt: null, sourceStatus: null, restoring: Boolean(codes.length), loading: false, cacheError: false }
    let request: Promise<void> | null = null
    let controller: AbortController | null = null
    const patch = (value: Partial<typeof state>) => {
      if (!live) return
      latest = { ...latest, ...value }
      remember(sessionKey, latest)
      const next = { key: sessionKey, state: latest }
      if (activeRef.current) setSelection(next)
      else pendingSelection.current = next
    }
    patch({ ...latest, restoring: (!cached || cached.restoring) && Boolean(codes.length), loading: false })
    const refresh = () => {
      if (!live || !codes.length || request) return request
      if (latest.refreshedAt && Date.now() - latest.refreshedAt < 30_000) return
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
          patch({ scores: current, checkedAt: merged.meta.checkedAt, sourceStatus: merged.meta.status, refreshedAt: Date.now(), loading: false })
          try {
            await writeComparisonCache(merged)
            if (latest.cacheError) patch({ cacheError: false })
          }
          catch { patch({ cacheError: true }) }
        } catch { patch({ sourceStatus: 'offline' }) }
        finally {
          window.clearTimeout(timeout)
          if (latest.loading) patch({ loading: false })
          request = null
        }
      })()
      return request
    }
    const restore = (async () => {
      if (!codes.length) { patch({ restoring: false }); return }
      if (!cached || cached.restoring) try {
        const snapshots = await readComparisonCache(codes)
        if (!live) return
        current = [...new Map([...snapshots.flatMap(snapshot => snapshot.scores), ...current].map(row => [`${row.countryCode}:${row.criterionId}`, row])).values()]
        const dates = snapshots.flatMap(snapshot => snapshot.meta.checkedAt ? [snapshot.meta.checkedAt] : []).sort()
        patch({ scores: current, checkedAt: dates[0] || null, sourceStatus: current.length ? 'cached' : null })
      } catch { patch({ cacheError: true }) }
      patch({ restoring: false })
      if (live) await refresh()
    })()
    const refreshWhenVisible = () => {
      if (activeRef.current && document.visibilityState === 'visible') {
        void restore.then(() => { if (live && activeRef.current) void refresh() })
      }
    }
    resumeRefresh.current = refreshWhenVisible
    const timer = window.setInterval(refreshWhenVisible, 5 * 60_000)
    window.addEventListener('focus', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      live = false
      resumeRefresh.current = () => {}
      controller?.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [key, workspaceId, sessionKey])
  useEffect(() => {
    const reopened = active && !activeRef.current
    activeRef.current = active
    if (reopened) {
      if (pendingSelection.current) {
        setSelection(pendingSelection.current)
        pendingSelection.current = null
      }
      resumeRefresh.current()
    }
  }, [active])
  // Show background results immediately, without rendering the hidden matrix.
  return active && pendingSelection.current?.key === sessionKey ? pendingSelection.current.state : state
}
