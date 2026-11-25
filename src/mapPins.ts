import type { GeoJSONFeatureDiff, GeoJSONSource, GeoJSONSourceDiff, Map as AtlasMap } from 'maplibre-gl'
import type { Feature, Point } from 'geojson'
import type { Place } from './App'
import { mapMarkImage } from './MarkIcon'

type Pin = { id: string; lon: number; lat: number; color: string; favorite: boolean }
type PinProperties = { id: string; color: string; favorite: boolean; markIcon: string; selectedMarkIcon: string }
type Pins = Map<string, Pin>
type SourceState = { desired: Pins; applied?: Pins; running: boolean }
const states = new WeakMap<GeoJSONSource, SourceState>()

const point = (pin: Pin): Point => ({ type: 'Point', coordinates: [pin.lon, pin.lat] })

function properties(map: AtlasMap, pin: Pin): PinProperties {
  return {
    id: pin.id, color: pin.color, favorite: pin.favorite,
    markIcon: mapMarkImage(map, pin.color, false, pin.favorite),
    selectedMarkIcon: mapMarkImage(map, pin.color, true, pin.favorite),
  }
}

function feature(map: AtlasMap, pin: Pin): Feature<Point, PinProperties> {
  return { type: 'Feature', id: pin.id, geometry: point(pin), properties: properties(map, pin) }
}

async function flush(map: AtlasMap, source: GeoJSONSource, state: SourceState) {
  state.running = true
  try {
    while (state.applied !== state.desired && map.getSource('atlas-pins') === source) {
      const { applied, desired } = state
      const replace = () => source.setData({ type: 'FeatureCollection', features: [...desired.values()].map(pin => feature(map, pin)) })
      if (!applied) await replace()
      else {
        const remove: string[] = [], add: Feature<Point, PinProperties>[] = [], update: GeoJSONFeatureDiff[] = []
        for (const id of applied.keys()) if (!desired.has(id)) remove.push(id)
        for (const [id, pin] of desired) {
          const old = applied.get(id)
          if (!old) { add.push(feature(map, pin)); continue }
          const changed: GeoJSONFeatureDiff = { id }
          if (old.lon !== pin.lon || old.lat !== pin.lat) changed.newGeometry = point(pin)
          if (old.color !== pin.color || old.favorite !== pin.favorite) {
            changed.addOrUpdateProperties = Object.entries(properties(map, pin)).map(([key, value]) => ({ key, value }))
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

export function syncMapPins(map: AtlasMap, places: readonly Place[], getColor: (category: string) => string) {
  const source = map.getSource<GeoJSONSource>('atlas-pins')
  if (!source) return
  const colors = new Map<string, string>()
  const desired: Pins = new Map()
  for (const { id, lon, lat, category, favorite } of places) {
    if (!category) continue
    let color = colors.get(category)
    if (!color) { color = getColor(category); colors.set(category, color) }
    desired.set(id, { id, lon, lat, color, favorite: Boolean(favorite) })
  }
  let state = states.get(source)
  if (!state) { state = { desired, running: false }; states.set(source, state) }
  else state.desired = desired
  if (!state.running) void flush(map, source, state)
}
