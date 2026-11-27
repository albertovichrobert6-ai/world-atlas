import assert from 'node:assert/strict'
import test from 'node:test'
import { createPanelLoader, scheduleDockPreload } from '../src/dockPreload.ts'

function scheduler(withIdle = true) {
  let id = 0
  const timers = new Map<number, { run: () => void; delay: number }>()
  const idle = new Map<number, () => void>()
  return {
    timers, idle,
    host: {
      setTimeout(run: () => void, delay = 0) { timers.set(++id, { run, delay }); return id },
      clearTimeout(handle?: number) { if (handle !== undefined) timers.delete(handle) },
      ...(withIdle ? {
        requestIdleCallback(run: () => void) { idle.set(++id, run); return id },
        cancelIdleCallback(handle: number) { idle.delete(handle) },
      } : {}),
    },
    runTimer(delay: number) {
      const entry = [...timers].find(([, timer]) => timer.delay === delay)
      assert.ok(entry)
      const [handle, timer] = entry
      timers.delete(handle)
      timer.run()
    },
    runIdle() {
      const entry = idle.entries().next().value
      assert.ok(entry)
      const [handle, run] = entry
      idle.delete(handle)
      run()
    },
  }
}

const settle = () => new Promise(resolve => setImmediate(resolve))

test('dock waits for the first map frame while explicit opens load immediately', async () => {
  const time = scheduler()
  const imports: string[] = []
  let finish!: (name: string) => void
  const first = createPanelLoader(async () => { imports.push('overview'); return 'overview' })
  const second = createPanelLoader(() => {
    imports.push('compare')
    return new Promise<string>(resolve => { finish = resolve })
  })
  const third = createPanelLoader(async () => { imports.push('notes'); return 'notes' })
  const preload = scheduleDockPreload([first, second, third], time.host)
  assert.equal(time.idle.size, 0)
  assert.equal(await first.load(), 'overview')
  assert.deepEqual(imports, ['overview'])

  preload.start()
  preload.start()
  assert.equal(time.timers.size, 0)
  assert.equal(time.idle.size, 1)
  time.runIdle()
  assert.equal(time.idle.size, 0)
  assert.equal(second.load(), second.load())
  assert.deepEqual(imports, ['overview', 'compare'])
  finish('compare')
  await settle()
  time.runIdle()
  assert.deepEqual(imports, ['overview', 'compare', 'notes'])
  preload.stop()
})

test('dock still warms up when the map is unavailable and idle callbacks are absent', async () => {
  const time = scheduler(false)
  let imports = 0
  const loader = createPanelLoader(async () => ++imports)
  const preload = scheduleDockPreload([loader], time.host)
  time.runTimer(2500)
  assert.equal(imports, 0)
  time.runTimer(500)
  assert.equal(await loader.load(), 1)
  preload.stop()
})

test('failed preloads can be requested again and disposal stops the remaining background imports', async () => {
  const time = scheduler()
  let tries = 0
  const loader = createPanelLoader(async () => {
    if (++tries === 1) throw new Error('unavailable')
    return 'notes'
  })
  const later = createPanelLoader(async () => 'overview')
  const preload = scheduleDockPreload([loader, later], time.host)
  time.runTimer(2500)
  time.runIdle()
  await assert.rejects(loader.load(), /unavailable/)
  preload.stop()
  await settle()
  assert.equal(later.hasStarted(), false)
  assert.equal(time.idle.size, 0)
  assert.equal(await loader.load(), 'notes')
})
