import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { useWorkspace } from './WorkspaceContext'

type Mode = 'mini' | 'compact' | 'full'
type Size = { width: number; height: number }
type Layout = { x: number; y: number; sizes: Partial<Record<Mode, Size>> }
type Gesture = { pointer: number; x: number; y: number; start: Layout & Size; kind: 'move' | 'resize' }

const modeKey = 'world-atlas-country-card-mode'
const layoutKey = 'world-atlas-country-sheet-layout'
const modes = ['mini', 'compact', 'full'] as const
const minWidth = 260
const defaultMinHeight = 140
const edge = 8
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

function readLayout(storage: Pick<Storage, 'getItem'>): Layout {
  const defaults: Layout = { x: 14, y: 70, sizes: {} }
  try {
    const value = JSON.parse(storage.getItem(layoutKey) || 'null')
    for (const mode of modes) {
      const size = value?.sizes?.[mode]
      if (isFiniteNumber(size?.width) && isFiniteNumber(size?.height) && size.width > 0 && size.height > 0) {
        defaults.sizes[mode] = { width: size.width, height: size.height }
      }
    }
    if (isFiniteNumber(value?.x)) defaults.x = value.x
    if (isFiniteNumber(value?.y)) defaults.y = value.y
  } catch { /* Keep the default layout when preferences are unavailable. */ }
  return defaults
}

export function useCountrySheetLayout(sheetRef: RefObject<HTMLElement | null>) {
  const { storage } = useWorkspace()
  const [mode, setMode] = useState<Mode>(() => {
    try {
      const value = storage.getItem(modeKey)
      if (value === 'mini' || value === 'compact' || value === 'full') return value
    } catch { /* Keep the default mode when preferences are unavailable. */ }
    return 'compact'
  })
  const [saved, setSaved] = useState(() => readLayout(storage))
  const [draft, setDraft] = useState<Layout | null>(null)
  const draftRef = useRef<Layout | null>(null)
  const gesture = useRef<Gesture | null>(null)
  const [bounds, setBounds] = useState({ width: window.innerWidth, height: window.innerHeight, sheetHeight: defaultMinHeight })
  const layout = draft ?? saved
  const minHeight = mode === 'mini' ? 108 : defaultMinHeight

  useLayoutEffect(() => {
    const sheet = sheetRef.current
    const map = sheet?.closest('.app')?.querySelector('.map')
    if (!sheet || !map) return
    const measure = () => {
      const { width, height } = map.getBoundingClientRect()
      const sheetHeight = sheet.offsetHeight
      setBounds(old => old.width === width && old.height === height && old.sheetHeight === sheetHeight
        ? old
        : { width, height, sheetHeight })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(map)
    observer.observe(sheet)
    measure()
    return () => observer.disconnect()
  }, [sheetRef])

  const size = layout.sizes[mode]
  const defaultWidth = mode === 'mini' ? 414 : 570
  const width = Math.min(Math.max(minWidth, size?.width ?? defaultWidth), Math.max(1, bounds.width - edge * 2))
  const visibleHeight = Math.max(0, bounds.height - edge)
  const desiredHeight = Math.max(minHeight, size?.height ?? bounds.sheetHeight)
  const left = clamp(layout.x, 0, bounds.width - width - edge)
  const top = clamp(layout.y, 0, visibleHeight - desiredHeight)
  const maxHeight = Math.max(0, visibleHeight - top)
  const style = { left, top, width, minHeight: Math.min(minHeight, maxHeight), height: size ? Math.min(desiredHeight, maxHeight) : undefined, maxHeight }

  function persist(next: Layout) {
    try {
      storage.setItem(layoutKey, JSON.stringify(next))
    } catch { return false }
    setSaved(next)
    return true
  }

  function changeMode(next: Mode) {
    try {
      storage.setItem(modeKey, next)
    } catch { return false }
    setMode(next)
    return true
  }

  function resize(start: Layout & Size, width: number, height: number) {
    const maxWidth = Math.max(1, bounds.width - start.x - edge)
    const maxHeight = Math.max(1, bounds.height - start.y - edge)
    return {
      x: start.x, y: start.y,
      sizes: {
        ...start.sizes,
        [mode]: {
          width: clamp(width, Math.min(minWidth, maxWidth), maxWidth),
          height: clamp(height, Math.min(minHeight, maxHeight), maxHeight),
        },
      },
    }
  }

  function currentBox(): Layout & Size {
    return { x: left, y: top, width, height: sheetRef.current?.offsetHeight ?? minHeight, sizes: layout.sizes }
  }

  function start(kind: Gesture['kind'], event: PointerEvent<HTMLElement>) {
    if (event.button !== 0 || gesture.current) return
    if (kind === 'move' && (event.target as Element).closest('button, a, input, textarea')) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    gesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, start: currentBox(), kind }
  }

  function move(event: PointerEvent<HTMLElement>) {
    const current = gesture.current
    if (!current || current.pointer !== event.pointerId) return
    const { start, kind } = current
    const dx = event.clientX - current.x
    const dy = event.clientY - current.y
    if (!dx && !dy && !draftRef.current) return
    const next = kind === 'resize'
      ? resize(start, start.width + dx, start.height + dy)
      : {
          ...layout,
          x: clamp(start.x + dx, 0, bounds.width - start.width - edge),
          y: clamp(start.y + dy, 0, bounds.height - start.height - edge),
        }
    draftRef.current = next
    setDraft(next)
  }

  function stop(event: PointerEvent<HTMLElement>, commit: boolean) {
    if (gesture.current?.pointer !== event.pointerId) return true
    if (commit) move(event)
    gesture.current = null
    const success = !commit || draftRef.current === null || persist(draftRef.current)
    draftRef.current = null
    setDraft(null)
    return success
  }

  function resizeWithKeys(event: KeyboardEvent<HTMLButtonElement>) {
    const step = event.shiftKey ? 20 : 10
    const box = currentBox()
    let { width, height } = box
    switch (event.key) {
      case 'ArrowLeft': width -= step; break
      case 'ArrowRight': width += step; break
      case 'ArrowUp': height -= step; break
      case 'ArrowDown': height += step; break
      default: return true
    }
    event.preventDefault()
    event.stopPropagation()
    return persist(resize(box, width, height))
  }

  return { mode, changeMode, style, start, move, stop, resizeWithKeys }
}
