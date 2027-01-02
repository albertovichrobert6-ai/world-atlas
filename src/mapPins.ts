import type { GeoJSONFeatureDiff, GeoJSONSource, GeoJSONSourceDiff, Map as AtlasMap } from 'maplibre-gl'
import type { Feature, Point } from 'geojson'
import type { Place } from './App'
import { savedPlaceRating } from './favoritePlaces'
import { languages, type Language } from './language'
import { mapMarkImage, mapRatingMarkImage } from './MarkIcon'

type Pin = { id: string; lon: number; lat: number; category: string; color: string; favorite: boolean; ratingLabel: string | null; transitioning?: boolean }
type ColorPreview = { category: string; color: string }
type PinProperties = { id: string; color: string; favorite: boolean; rated: boolean; markIcon: string; selectedMarkIcon: string; transitioning: boolean; alternateIcon?: string; alternateSelectedIcon?: string }
type Pins = Map<string, Pin>
type PinFade = { pin: Pin; to: 0 | 1; from: number; opacity: number; started?: number }
type FavoriteFade = { to: 0 | 1; from: number; mix: number; started?: number }
type SourceState = {
  desired: Pins; visible: Pins; applied?: Pins; running: boolean
  fades: Map<string, PinFade>; favorites: Map<string, FavoriteFade>; fadeFrame?: number
  nextPreview?: ColorPreview; shownPreview?: ColorPreview; previewFrame?: number
}
const states = new WeakMap<GeoJSONSource, SourceState>()
const pinSource = 'atlas-pins'
export const pinLayers = ['atlas-pin-dots', 'atlas-pin-selected', 'atlas-pin-favorites', 'atlas-pin-alternate', 'atlas-pin-alternate-selected'] as const
const fadeInMs = 260
const fadeOutMs = 220
const maxAnimatedChanges = 24
const ratingFormats = Object.fromEntries(languages.map(({ code, locale }) => [
  code, new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }),
]))

const point = (pin: Pin): Point => ({ type: 'Point', coordinates: [pin.lon, pin.lat] })

function pinIcon(map: AtlasMap, pin: Pin, color: string, selected: boolean) {
  return pin.ratingLabel === null
    ? mapMarkImage(map, pin.category, color, selected, pin.favorite)
    : mapRatingMarkImage(map, pin.category, color, pin.ratingLabel, selected)
}

function properties(map: AtlasMap, pin: Pin, preview?: ColorPreview): PinProperties {
  const color = preview?.category === pin.category ? preview.color : pin.color
  return {
    id: pin.id, color: pin.color, favorite: pin.favorite, rated: pin.ratingLabel !== null, transitioning: Boolean(pin.transitioning),
    markIcon: pinIcon(map, pin, color, false), selectedMarkIcon: pinIcon(map, pin, color, true),
    ...(pin.transitioning ? {
      alternateIcon: mapMarkImage(map, pin.category, color, false, !pin.favorite),
      alternateSelectedIcon: mapMarkImage(map, pin.category, color, true, !pin.favorite),
    } : {}),
  }
}

function feature(map: AtlasMap, pin: Pin, preview?: ColorPreview): Feature<Point, PinProperties> {
  return { type: 'Feature', id: pin.id, geometry: point(pin), properties: properties(map, pin, preview) }
}

async function flush(map: AtlasMap, source: GeoJSONSource, state: SourceState) {
  if (state.running) return
  state.running = true
  try {
    while (state.applied !== state.visible && map.getSource(pinSource) === source) {
      const { applied, visible: desired } = state
      const replace = () => source.setData({ type: 'FeatureCollection', features: [...desired.values()].map(pin => feature(map, pin, state.shownPreview)) })
      if (!applied) await replace()
      else {
        const remove: string[] = [], add: Feature<Point, PinProperties>[] = [], update: GeoJSONFeatureDiff[] = []
        for (const id of applied.keys()) if (!desired.has(id)) remove.push(id)
        for (const [id, pin] of desired) {
          const old = applied.get(id)
          if (!old) { add.push(feature(map, pin, state.shownPreview)); continue }
          const changed: GeoJSONFeatureDiff = { id }
          if (old.lon !== pin.lon || old.lat !== pin.lat) changed.newGeometry = point(pin)
          if (old.category !== pin.category || old.color !== pin.color || old.favorite !== pin.favorite || old.ratingLabel !== pin.ratingLabel || old.transitioning !== pin.transitioning) {
            const next = properties(map, pin, state.shownPreview)
            changed.addOrUpdateProperties = Object.entries(next).map(([key, value]) => ({ key, value }))
          }
          if (changed.newGeometry || changed.addOrUpdateProperties) update.push(changed)
        }
        if (remove.length || add.length || update.length) {
          const diff: GeoJSONSourceDiff = { remove, add, update }
          try { await source.updateData(diff) }
          catch {
            if (map.getSource(pinSource) !== source) return
            await replace()
          }
        }
      }
      state.applied = desired
    }
  } catch {
    // Leave the source eligible for a full load on its next update.
    state.applied = undefined
  } finally {
    state.running = false
    scheduleFades(map, source, state)
  }
}

function updateVisible(state: SourceState) {
  const exits = [...state.fades.values()].filter(fade => fade.to === 0)
  if (!exits.length && !state.favorites.size) {
    state.visible = state.desired
    return
  }
  const visible = new Map([...state.desired, ...exits.map(({ pin }) => [pin.id, pin] as const)])
  for (const id of state.favorites.keys()) {
    const pin = visible.get(id)
    if (pin) visible.set(id, { ...pin, transitioning: true })
  }
  state.visible = visible
}

function scheduleFades(map: AtlasMap, source: GeoJSONSource, state: SourceState) {
  const canFadeFavorite = (id: string, fade: FavoriteFade) => {
    const applied = state.applied?.get(id)
    return applied?.transitioning && Number(applied.favorite) === fade.to
  }
  if (state.fadeFrame !== undefined || !(
    [...state.fades.keys()].some(id => state.applied?.has(id)) ||
    [...state.favorites].some(([id, fade]) => canFadeFavorite(id, fade))
  )) return
  state.fadeFrame = requestAnimationFrame(now => {
    state.fadeFrame = undefined
    if (map.getSource(pinSource) !== source) return
    let update = false
    for (const [id, fade] of state.fades) {
      if (!state.applied?.has(id)) continue
      fade.started ??= now
      const progress = Math.min(1, (now - fade.started) / (fade.to === 1 ? fadeInMs : fadeOutMs))
      const eased = fade.to === 1 ? 1 - (1 - progress) ** 3 : progress ** 2
      fade.opacity = fade.from + (fade.to - fade.from) * eased
      map.setFeatureState({ source: pinSource, id }, { pinOpacity: fade.opacity })
      if (progress === 1) {
        state.fades.delete(id)
        // Keep a finished exit transparent while the worker removes its feature.
        if (fade.to === 0) {
          if (state.favorites.delete(id)) map.removeFeatureState({ source: pinSource, id }, 'favoriteMix')
          update = true
        }
        else map.removeFeatureState({ source: pinSource, id }, 'pinOpacity')
      }
    }
    for (const [id, fade] of state.favorites) {
      if (!canFadeFavorite(id, fade)) continue
      fade.started ??= now
      const progress = Math.min(1, (now - fade.started) / fadeInMs)
      const eased = progress * progress * (3 - 2 * progress)
      fade.mix = fade.from + (fade.to - fade.from) * eased
      map.setFeatureState({ source: pinSource, id }, { favoriteMix: fade.mix })
      if (progress === 1) {
        state.favorites.delete(id)
        map.removeFeatureState({ source: pinSource, id }, 'favoriteMix')
        update = true
      }
    }
    if (update) {
      updateVisible(state)
      void flush(map, source, state)
    }
    scheduleFades(map, source, state)
  })
}

export function isMapPinActive(map: AtlasMap, id: string) {
  const source = map.getSource<GeoJSONSource>(pinSource)
  return Boolean(source && states.get(source)?.desired.has(id))
}

export function syncMapPins(map: AtlasMap, places: readonly Place[], getColor: (category: string) => string, ratingLanguage?: Language, animate = false) {
  const source = map.getSource<GeoJSONSource>(pinSource)
  if (!source) return
  const colors = new Map<string, string>()
  const desired: Pins = new Map()
  const format = ratingLanguage ? ratingFormats[ratingLanguage] : undefined
  for (const place of places) {
    const { id, lon, lat, category, favorite } = place
    if (!category) continue
    let color = colors.get(category)
    if (!color) { color = getColor(category); colors.set(category, color) }
    const rating = format ? savedPlaceRating(place) : null
    const ratingLabel = format && rating !== null ? format.format(Math.round(rating * 10) / 10) : null
    desired.set(id, { id, lon, lat, category, color, favorite: Boolean(favorite), ratingLabel })
  }
  let state = states.get(source)
  if (!state) {
    state = { desired, visible: desired, running: false, fades: new Map(), favorites: new Map() }
    states.set(source, state)
  } else {
    const previous = state.desired
    const entering = [...desired.values()].filter(pin => !previous.has(pin.id))
    const exiting = [...previous.values()].filter(pin => !desired.has(pin.id))
    const changedShape = [...desired.values()].filter(pin => {
      const old = previous.get(pin.id)
      return old && old.favorite !== pin.favorite && old.ratingLabel === null && pin.ratingLabel === null
    })
    if (animate && entering.length + exiting.length + changedShape.length <= maxAnimatedChanges) {
      for (const [pins, to] of [[entering, 1], [exiting, 0]] as const) {
        for (const pin of pins) {
          const opacity = state.fades.get(pin.id)?.opacity ?? (to === 1 ? 0 : 1)
          if (to === 0 && opacity === 0) {
            state.fades.delete(pin.id)
            continue
          }
          state.fades.set(pin.id, { pin, to, from: opacity, opacity })
          map.setFeatureState({ source: pinSource, id: pin.id }, { pinOpacity: opacity })
        }
      }
      for (const [id] of state.favorites) {
        const pin = desired.get(id)
        if (pin?.ratingLabel != null || (!pin && !state.fades.has(id)) ||
            (pin && !previous.has(id) && pin.favorite !== state.applied?.get(id)?.favorite)) {
          state.favorites.delete(id)
          map.removeFeatureState({ source: pinSource, id }, 'favoriteMix')
        }
      }
      for (const pin of changedShape) {
        if (!state.applied?.has(pin.id)) continue
        const to = pin.favorite ? 1 : 0
        const from = state.favorites.get(pin.id)?.mix ?? (to === 1 ? 0 : 1)
        state.favorites.set(pin.id, { to, from, mix: from })
        map.setFeatureState({ source: pinSource, id: pin.id }, { favoriteMix: from })
      }
    } else {
      for (const [id, fade] of state.fades) {
        if (desired.has(id)) map.removeFeatureState({ source: pinSource, id }, 'pinOpacity')
        else if (fade.opacity !== 0) map.setFeatureState({ source: pinSource, id }, { pinOpacity: 0 })
      }
      for (const { id } of entering) {
        if (!state.fades.has(id)) map.removeFeatureState({ source: pinSource, id }, 'pinOpacity')
      }
      state.fades.clear()
      for (const id of state.favorites.keys()) map.removeFeatureState({ source: pinSource, id }, 'favoriteMix')
      state.favorites.clear()
      if (state.fadeFrame !== undefined) cancelAnimationFrame(state.fadeFrame)
      state.fadeFrame = undefined
    }
    state.desired = desired
    updateVisible(state)
  }
  void flush(map, source, state)
  scheduleFades(map, source, state)
}

export function previewMapPinColor(map: AtlasMap, preview?: ColorPreview) {
  const source = map.getSource<GeoJSONSource>('atlas-pins')
  const state = source && states.get(source)
  if (!state) return
  state.nextPreview = preview
  if (state.previewFrame !== undefined) return

  // Keep the latest input for each frame and repaint the affected sprites directly.
  state.previewFrame = requestAnimationFrame(() => {
    state.previewFrame = undefined
    if (map.getSource('atlas-pins') !== source) return
    const { shownPreview: previous, nextPreview: next } = state
    if (previous?.category === next?.category && previous?.color === next?.color) return
    state.shownPreview = next

    for (const category of new Set([previous?.category, next?.category])) {
      if (category === undefined) continue
      const variants = new Set<string>()
      for (const pin of state.visible.values()) {
        if (pin.category !== category) continue
        const color = next?.category === category ? next.color : pin.color
        const shapes = pin.transitioning ? [pin, { ...pin, favorite: !pin.favorite }] : [pin]
        for (const shape of shapes) {
          const variant = shape.ratingLabel ?? (shape.favorite ? 'star' : 'dot')
          if (variants.has(variant)) continue
          variants.add(variant)
          pinIcon(map, shape, color, false)
          pinIcon(map, shape, color, true)
        }
      }
    }
    map.triggerRepaint()
  })
}
