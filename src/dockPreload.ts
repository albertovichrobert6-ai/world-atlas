export function createPanelLoader<T>(importPanel: () => Promise<T>) {
  let request: Promise<T> | undefined
  return {
    load: () => request ??= importPanel().catch(error => {
      request = undefined
      throw error
    }),
    hasStarted: () => request !== undefined,
  }
}

type PanelLoader = ReturnType<typeof createPanelLoader<unknown>>
type IdleWindow = Pick<Window, 'setTimeout' | 'clearTimeout'> & Partial<Pick<Window, 'requestIdleCallback' | 'cancelIdleCallback'>>

export function scheduleDockPreload(loaders: readonly PanelLoader[], host: IdleWindow = window) {
  const queue = [...loaders]
  let started = false
  let stopped = false
  let idle: number | undefined
  let timer: number | undefined

  function next() {
    idle = timer = undefined
    if (stopped) return
    let panel = queue.shift()
    while (panel?.hasStarted()) panel = queue.shift()
    if (panel) void panel.load().catch(() => {}).finally(schedule)
  }

  function schedule() {
    if (stopped || !queue.length) return
    if (typeof host.requestIdleCallback === 'function') idle = host.requestIdleCallback(next, { timeout: 1200 })
    else timer = host.setTimeout(next, 500)
  }

  function start() {
    if (started || stopped) return
    started = true
    host.clearTimeout(deadline)
    schedule()
  }

  const deadline = host.setTimeout(start, 2500)
  return {
    get started() { return started },
    start,
    stop() {
      stopped = true
      host.clearTimeout(deadline)
      host.clearTimeout(timer)
      if (idle !== undefined) host.cancelIdleCallback?.(idle)
    },
  }
}
