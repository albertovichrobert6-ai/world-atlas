import assert from 'node:assert/strict'
import test from 'node:test'
import { installMapPanGestures, mouseGlide, trackpadCoast, trackpadStep, wheelGesture } from '../src/mapPanGestures.ts'

test('a quick diagonal release continues the drag, but holding still cancels it', () => {
  const samples = [{ x: 10, y: 50, time: 0 }, { x: 120, y: 20, time: 40 }]
  const glide = mouseGlide(samples, 43)
  assert.ok(glide)
  assert.ok(glide.offset[0] < 0 && glide.offset[1] > 0)
  assert.ok(glide.duration <= 420 && Math.hypot(...glide.offset) <= 240)
  assert.equal(mouseGlide(samples, 145), undefined)
})

test('glide is faster and carries farther at overview zoom and with a stronger flick', () => {
  const samples = [{ x: 0, y: 0, time: 0 }, { x: 54, y: 0, time: 40 }]
  const overview = mouseGlide(samples, 45, 2)
  const detail = mouseGlide(samples, 45, 12)
  const stronger = mouseGlide([{ ...samples[0] }, { ...samples[1], x: 80 }], 45, 2)
  assert.ok(overview && detail && stronger)
  const distance = (glide: typeof overview) => Math.hypot(...glide.offset)
  assert.ok(distance(overview) > distance(detail))
  assert.ok(distance(overview) / overview.duration > distance(detail) / detail.duration)
  assert.ok(distance(stronger) > distance(overview))
})

test('plain trackpad scroll pans and pinch or a mouse detent stays on the zoom path', () => {
  const wheel = { ctrlKey: false, deltaMode: 0, deltaX: 0, deltaY: 120 }
  assert.equal(wheelGesture(wheel), 'ambiguous')
  assert.equal(wheelGesture({ ...wheel, deltaY: 100, wheelDeltaY: -120 }), 'wheel')
  assert.equal(wheelGesture({ ...wheel, deltaY: 100, wheelDeltaY: -100 }), 'ambiguous')
  assert.equal(wheelGesture({ ...wheel, deltaMode: 1, deltaY: 3 }), 'wheel')
  assert.equal(wheelGesture({ ...wheel, deltaY: 13.5 }), 'pan')
  assert.equal(wheelGesture({ ...wheel, deltaX: 6 }), 'pan')
  assert.equal(wheelGesture({ ...wheel, ctrlKey: true, deltaY: 13.5 }), 'pinch')
})

test('fast diagonal swipes accelerate both axes without changing direction', () => {
  const slow = trackpadStep('pan', 16, -24, 30, 5)
  const fast = trackpadStep('pan', 16, -24, 9, 5)
  assert.ok(fast[0] > slow[0] && fast[1] < slow[1])
  assert.ok(Math.abs(fast[1] / fast[0] + 1.5) < 1e-9)
  const tail = trackpadCoast([fast[0] / 9, fast[1] / 9, 0])
  assert.ok(tail[0] > 0 && tail[1] < 0)
  assert.ok(Math.abs(tail[1] / tail[0] + 1.5) < 1e-9)
})

test('pinches zoom in either direction and use a bounded zoom-only coast', () => {
  const outward = trackpadStep('pinch', 14, -18, 12, 5)
  const inward = trackpadStep('pinch', 14, 18, 12, 5)
  assert.ok(outward[2] > .25 && inward[2] === -outward[2])
  assert.deepEqual(outward.slice(0, 2), [0, 0])
  assert.deepEqual(trackpadCoast([0, 0, outward[2] / 12]), [0, 0, .75])
  assert.equal(trackpadCoast([0, 0, -.0005])[2], 0)
})

test('a quick pinch coasts and a vertical swipe keeps its ambiguous first packet', () => {
  const container = new EventTarget()
  const browser = new EventTarget()
  Object.assign(browser, { matchMedia: () => ({ matches: false }), setTimeout, clearTimeout })
  const frames = new Map<number, FrameRequestCallback>()
  let frameId = 0, zoom = 5, saves = 0, inertia = true, panY = 0
  const globals = {
    window: browser,
    requestAnimationFrame: (callback: FrameRequestCallback) => { frames.set(++frameId, callback); return frameId },
    cancelAnimationFrame: (id: number) => { frames.delete(id) },
  }
  Object.assign(globalThis, globals)
  const map = {
    getCanvasContainer: () => container,
    getCanvas: () => ({ getBoundingClientRect: () => ({ left: 0, top: 0 }) }),
    dragPan: { isActive: () => false, isEnabled: () => true }, scrollZoom: { isEnabled: () => true },
    getZoom: () => zoom, getMinZoom: () => 0, getMaxZoom: () => 22,
    unproject: (point: [number, number]) => point,
    getCenter: () => [0, 0], project: () => ({ x: 0, y: 0 }),
    calculateAnchoredCameraOptions: (options: { zoom?: number; anchorScreenPoint: number[] }) => {
      if (options.zoom !== undefined) assert.deepEqual(options.anchorScreenPoint, [420, 260])
      return options
    },
    jumpTo: (camera: { zoom?: number; anchorScreenPoint: number[] }) => {
      if (camera.zoom !== undefined) zoom = camera.zoom
      else panY -= camera.anchorScreenPoint[1]
    },
    on: () => {}, off: () => {},
  }
  const dispose = installMapPanGestures(map as unknown as Parameters<typeof installMapPanGestures>[0], () => inertia, () => {}, () => saves++)
  const sendWheel = (deltaY: number, ctrlKey: boolean) => {
    const event = Object.assign(new Event('wheel', { cancelable: true }), {
      ctrlKey, deltaMode: 0, deltaX: 0, deltaY, clientX: 420, clientY: 260,
    })
    container.dispatchEvent(event)
    assert.ok(event.defaultPrevented)
  }
  const flushFrames = () => {
    const start = performance.now()
    for (let elapsed = 16; elapsed <= 640 && frames.size; elapsed += 16) {
      const callbacks = [...frames.values()]
      frames.clear()
      callbacks.forEach(callback => callback(start + elapsed))
    }
    assert.equal(frames.size, 0)
  }
  try {
    sendWheel(-18, true)
    flushFrames()
    const withInertia = zoom - 5
    inertia = false
    zoom = 5
    sendWheel(-18, true)
    flushFrames()
    const direct = zoom - 5
    assert.ok(withInertia > direct + .4)
    assert.equal(saves, 2)
    sendWheel(120, false)
    assert.equal(frames.size, 0)
    sendWheel(15, false)
    flushFrames()
    assert.ok(panY > 150, 'the movement must include the initial 120px packet')
    assert.equal(zoom, 5 + direct)
  } finally {
    dispose()
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key)
  }
})
