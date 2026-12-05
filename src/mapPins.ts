import type { GeoJSONFeatureDiff, GeoJSONSource, GeoJSONSourceDiff, Map as AtlasMap } from 'maplibre-gl'
import type { Feature, Point } from 'geojson'
import type { Place } from './App'
import { savedPlaceRating } from './favoritePlaces'
import { languages, type Language } from './language'
import { mapMarkImage, mapRatingMarkImage } from './MarkIcon'

type Pin = { id: string; lon: number; lat: number; category: string; color: string; favorite: boolean; ratingLabel: string | null }
type ColorPreview = { category: string; color: string }
type PinProperties = { id: string; color: string; favorite: boolean; rated: boolean; markIcon: string; selectedMarkIcon: string }
type Pins = Map<string, Pin>
type SourceState = {
  desired: Pins; applied?: Pins; running: boolean
  nextPreview?: ColorPreview; shownPreview?: ColorPreview; previewFrame?: number
}
const states = new WeakMap<GeoJSONSource, SourceState>()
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
    id: pin.id, color: pin.color, favorite: pin.favorite, rated: pin.ratingLabel !== null,
    markIcon: pinIcon(map, pin, color, false), selectedMarkIcon: pinIcon(map, pin, color, true),
  }
}

function feature(map: AtlasMap, pin: Pin, preview?: ColorPreview): Feature<Point, PinProperties> {
  return { type: 'Feature', id: pin.id, geometry: point(pin), properties: properties(map, pin, preview) }
}

async function flush(map: AtlasMap, source: GeoJSONSource, state: SourceState) {
  state.running = true
  try {
    while (state.applied !== state.desired && map.getSource('atlas-pins') === source) {
      const { applied, desired } = state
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
          if (old.category !== pin.category || old.color !== pin.color || old.favorite !== pin.favorite || old.ratingLabel !== pin.ratingLabel) {
            const next = properties(map, pin, state.shownPreview)
            changed.addOrUpdateProperties = Object.entries(next).map(([key, value]) => ({ key, value }))
          }
          if (changed.newGeometry || changed.addOrUpdateProperties) update.push(changed)
        }
        if (remove.length || add.length || update.length) {
          const diff: GeoJSONSourceDiff = { remove, add, update }
          try { await source.updateData(diff) }
          catch {
            if (map.getSource('atlas-pins') !== source) return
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
  }
}

export function syncMapPins(map: AtlasMap, places: readonly Place[], getColor: (category: string) => string, ratingLanguage?: Language) {
  const source = map.getSource<GeoJSONSource>('atlas-pins')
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
  if (!state) { state = { desired, running: false }; states.set(source, state) }
  else state.desired = desired
  if (!state.running) void flush(map, source, state)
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
      for (const pin of state.desired.values()) {
        if (pin.category !== category) continue
        const variant = pin.ratingLabel ?? (pin.favorite ? 'star' : 'dot')
        if (variants.has(variant)) continue
        variants.add(variant)
        const color = next?.category === category ? next.color : pin.color
        pinIcon(map, pin, color, false)
        pinIcon(map, pin, color, true)
      }
    }
    map.triggerRepaint()
  })
}
