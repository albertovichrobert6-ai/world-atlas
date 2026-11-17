import type { Map as AtlasMap } from 'maplibre-gl'

type Sample = { x: number; y: number; time: number }
type Offset = [number, number]
type Motion = [x: number, y: number, zoom: number]
const easeOut = (progress: number) => 1 - (1 - progress) ** 3
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

export function trackpadStep(kind: 'pan' | 'pinch', x: number, y: number, elapsed: number, zoom: number): Motion {
  if (kind === 'pinch') {
    const zoomDelta = -y * .016 * (1 + Math.min(.65, Math.abs(y) / 45))
    return [0, 0, clamp(zoomDelta, -.65, .65)]
  }
  const speed = Math.hypot(x, y) / clamp(elapsed, 6, 32)
  const gain = (1.28 + Math.min(1, speed / 2.4)) * panGainAtZoom(zoom)
  return [x * gain, y * gain, 0]
}

export function trackpadCoast(velocity: Motion): Motion {
  const speed = Math.hypot(velocity[0], velocity[1])
  const distance = clamp((speed - .22) * 105, 0, 290)
  const scale = speed ? distance / speed : 0
  const zoomDistance = clamp((Math.abs(velocity[2]) - .001) * 90, 0, .75)
  const zoom = zoomDistance ? Math.sign(velocity[2]) * zoomDistance : 0
  return [velocity[0] * scale, velocity[1] * scale, zoom]
}

export function panGainAtZoom(zoom: number) {
  // Cover more of the overview with a swipe, but allow finer moves up close.
  return Math.max(.76, Math.min(1.38, 1 + (5 - zoom) * .065))
}

export function mouseGlide(samples: Sample[], releasedAt: number, zoom = 5) {
  const last = samples[samples.length - 1]
  if (!last || releasedAt - last.time > 100) return
  const first = samples.find(sample => sample.time >= last.time - 90 && sample.time < last.time)
  if (!first) return

  const elapsed = Math.max(16, releasedAt - first.time)
  const x = (last.x - first.x) / elapsed
  const y = (last.y - first.y) / elapsed
  const speed = Math.hypot(x, y)
  if (speed < .13) return

  const adjustedSpeed = speed * panGainAtZoom(zoom)
  const duration = Math.min(420, 150 + adjustedSpeed * 95)
  const distance = Math.min(240, adjustedSpeed * duration / 3)
  return { offset: [-x / speed * distance, -y / speed * distance] as Offset, duration }
}

type WheelInput = Pick<WheelEvent, 'ctrlKey' | 'deltaMode' | 'deltaX' | 'deltaY'> & { wheelDeltaY?: number }

export function wheelGesture(event: WheelInput): 'pinch' | 'pan' | 'wheel' | 'ambiguous' {
  if (event.ctrlKey) return 'pinch'
  if (event.deltaX !== 0) return 'pan'
  const delta = Math.abs(event.deltaY)
  const isMultiple = (step: number) => delta >= step && Math.abs(delta / step - Math.round(delta / step)) < .000001
  if (event.deltaMode !== 0 || isMultiple(4.000244140625)) return 'wheel'
  if (!isMultiple(100) && !isMultiple(120)) return 'pan'
  const legacy = Math.abs(event.wheelDeltaY ?? 0)
  // Chromium often reports 100 pixels for a 120-unit physical wheel detent.
  if (legacy && legacy !== delta && legacy % 120 === 0) return 'wheel'
  return 'ambiguous'
}

export function installMapPanGestures(map: AtlasMap, inertiaEnabled: () => boolean, cancelClick: () => void, rememberCamera: () => void) {
  const container = map.getCanvasContainer()
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let samples: Sample[] = []
  let releasedAt: number | undefined
  let glideFrame = 0
  let trackpadFrame = 0
  let pending: Motion = [0, 0, 0]
  let momentum: Motion = [0, 0, 0]
  let velocity: Motion = [0, 0, 0]
  let pinchPoint: Offset = [0, 0]
  let lastFrameAt: number | undefined
  let coasting = false
  let trackpadMoved = false
  let lastInputAt = -Infinity
  let lastWheelAt = -Infinity
  let lastWheelKind: 'pan' | 'pinch' | 'wheel' = 'wheel'
  let firstWheel: WheelEvent | undefined
  let firstWheelAt = -Infinity
  let firstWheelTimer: number | undefined
  const replayed = new WeakSet<WheelEvent>()

  const takeFirstWheel = () => {
    if (!firstWheel) return
    window.clearTimeout(firstWheelTimer)
    const event = firstWheel
    firstWheel = undefined
    return event
  }
  const replayWheel = (event: WheelEvent) => {
    const wheelEvent = new WheelEvent('wheel', event)
    replayed.add(wheelEvent)
    container.dispatchEvent(wheelEvent)
  }

  const cancelGlide = () => { cancelAnimationFrame(glideFrame); glideFrame = 0 }
  const finishTrackpad = () => {
    cancelAnimationFrame(trackpadFrame)
    trackpadFrame = 0
    lastFrameAt = undefined
    pending = [0, 0, 0]
    momentum = [0, 0, 0]
    velocity = [0, 0, 0]
    coasting = false
    lastInputAt = -Infinity
    if (trackpadMoved) rememberCamera()
    trackpadMoved = false
  }
  const onMoveStart = (event: { type: string }) => {
    if (!('atlasTrackpad' in event)) finishTrackpad()
  }
  const record = (event: MouseEvent) => {
    const time = performance.now()
    samples = samples.filter(sample => sample.time >= time - 130)
    samples.push({ x: event.clientX, y: event.clientY, time })
  }
  const down = (event: MouseEvent) => {
    cancelGlide()
    takeFirstWheel()
    finishTrackpad()
    lastWheelAt = -Infinity
    samples = []
    releasedAt = undefined
    if (event.button === 0) record(event)
  }
  const move = (event: MouseEvent) => {
    if (samples.length && event.buttons === 1 && releasedAt === undefined) record(event)
  }
  const up = (event: MouseEvent) => {
    if (event.button === 0 && samples.length) releasedAt = performance.now()
  }
  const dragEnd = () => {
    const glide = releasedAt === undefined ? undefined : mouseGlide(samples, releasedAt, map.getZoom())
    samples = []
    if (!glide || !inertiaEnabled() || reducedMotion.matches) return
    glideFrame = requestAnimationFrame(() => {
      glideFrame = 0
      if (inertiaEnabled() && !map.isMoving()) map.panBy(glide.offset, {
        duration: glide.duration,
        easing: easeOut,
      })
    })
  }
  const frame = (now: number) => {
    trackpadFrame = 0
    if (map.dragPan.isActive() || (lastWheelKind === 'pan' ? !map.dragPan.isEnabled() : !map.scrollZoom.isEnabled())) {
      finishTrackpad()
      return
    }
    const inertia = inertiaEnabled() && !reducedMotion.matches
    const elapsed = clamp(now - (lastFrameAt ?? now - 16), 1, 40)
    lastFrameAt = now
    // Add the tail to the same animation that follows the fingers, so the
    // gesture never has to stop before a second animation starts.
    if (!coasting && inertia && now - lastInputAt >= 38) {
      momentum = trackpadCoast(velocity)
      coasting = true
    } else if (coasting && !inertia) {
      finishTrackpad()
      return
    }
    const directFraction = reducedMotion.matches ? 1 : 1 - Math.exp(-elapsed / 16)
    const coastFraction = 1 - Math.exp(-elapsed / 63)
    const step: Motion = [0, 0, 0]
    for (const axis of [0, 1, 2] as const) {
      const minimum = axis === 2 ? .001 : .35
      const direct = Math.abs(pending[axis]) < minimum ? pending[axis] : pending[axis] * directFraction
      const tail = Math.abs(momentum[axis]) < minimum ? momentum[axis] : momentum[axis] * coastFraction
      step[axis] = direct + tail
      pending[axis] -= direct
      momentum[axis] -= tail
    }

    const zoom = map.getZoom()
    const eventData = { atlasTrackpad: true }
    if (step[2]) {
      const targetZoom = clamp(zoom + step[2], map.getMinZoom(), map.getMaxZoom())
      if (targetZoom !== zoom) {
        const pointer = map.unproject(pinchPoint)
        const camera = map.calculateAnchoredCameraOptions({ anchorLocation: pointer, anchorScreenPoint: pinchPoint, zoom: targetZoom })
        map.jumpTo(camera, eventData)
        trackpadMoved = true
      } else pending[2] = momentum[2] = 0
    } else if (step[0] || step[1]) {
      const center = map.getCenter()
      const screen = map.project(center)
      const camera = map.calculateAnchoredCameraOptions({ anchorLocation: center, anchorScreenPoint: [screen.x - step[0], screen.y - step[1]] })
      map.jumpTo(camera, eventData)
      trackpadMoved = true
    }
    if (pending.some(Boolean) || momentum.some(Boolean) || (inertia && !coasting)) trackpadFrame = requestAnimationFrame(frame)
    else finishTrackpad()
  }
  const handleTrackpad = (event: WheelEvent, kind: 'pinch' | 'pan') => {
    const now = performance.now()
    const elapsed = now - lastWheelAt
    const continuing = kind === lastWheelKind && elapsed < 140
    if (kind !== lastWheelKind) finishTrackpad()
    lastWheelAt = now
    lastWheelKind = kind
    if (map.dragPan.isActive() || (kind === 'pan' ? !map.dragPan.isEnabled() : !map.scrollZoom.isEnabled())) return
    cancelClick()
    if (coasting) {
      momentum = [0, 0, 0]
      velocity = [0, 0, 0]
      coasting = false
    }
    lastInputAt = now
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? container.clientHeight : 1
    const interval = continuing ? clamp(elapsed, 6, 32) : 16
    const step = trackpadStep(kind, event.deltaX * unit, event.deltaY * unit, interval, map.getZoom())
    if (kind === 'pinch') {
      const rect = map.getCanvas().getBoundingClientRect()
      pinchPoint = [event.clientX - rect.left, event.clientY - rect.top]
    }
    for (const axis of [0, 1, 2] as const) {
      pending[axis] += step[axis]
      const speed = step[axis] / interval
      const previous = velocity[axis]
      velocity[axis] = axis === 2 && speed * previous > 0 && Math.abs(speed) < Math.abs(previous)
        ? previous * Math.exp(-interval / 76)
        : speed * .75 + (speed * previous > 0 ? previous * .25 : 0)
    }
    if (!trackpadFrame) trackpadFrame = requestAnimationFrame(frame)
  }
  const wheel = (event: WheelEvent) => {
    if (replayed.has(event) || (!event.deltaX && !event.deltaY)) return
    cancelGlide()
    let kind = wheelGesture(event)
    if (kind === 'ambiguous' && lastWheelKind === 'pan' && performance.now() - lastWheelAt < 180) kind = 'pan'
    const first = takeFirstWheel()
    if (first) {
      if (kind === 'pan' || (kind === 'ambiguous' && (first.deltaY !== event.deltaY || performance.now() - firstWheelAt < 22))) {
        handleTrackpad(first, 'pan')
        kind = 'pan'
      } else if (kind !== 'pinch') replayWheel(first)
    }
    if (kind === 'wheel') {
      finishTrackpad()
      lastWheelKind = 'wheel'
      return
    }
    event.preventDefault()
    event.stopImmediatePropagation()
    if (kind !== 'ambiguous') { handleTrackpad(event, kind); return }

    // A large first vertical packet can be a quick swipe or a wheel tick.
    // Wait briefly for the next packet before letting it reach native zoom.
    firstWheel = event
    firstWheelAt = performance.now()
    firstWheelTimer = window.setTimeout(() => {
      const buffered = takeFirstWheel()
      if (!buffered) return
      finishTrackpad()
      lastWheelKind = 'wheel'
      replayWheel(buffered)
    }, 30)
  }

  container.addEventListener('mousedown', down, true)
  window.addEventListener('mousemove', move, true)
  window.addEventListener('mouseup', up, true)
  container.addEventListener('wheel', wheel, { capture: true, passive: false })
  map.on('dragend', dragEnd)
  map.on('movestart', onMoveStart)
  return () => {
    container.removeEventListener('mousedown', down, true)
    window.removeEventListener('mousemove', move, true)
    window.removeEventListener('mouseup', up, true)
    container.removeEventListener('wheel', wheel, true)
    map.off('dragend', dragEnd)
    map.off('movestart', onMoveStart)
    takeFirstWheel()
    cancelGlide()
    finishTrackpad()
  }
}
