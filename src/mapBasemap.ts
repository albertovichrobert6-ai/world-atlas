import type { ErrorEvent, Map as AtlasMap, MapSourceDataEvent, StyleSpecification } from 'maplibre-gl'
import { normalizeMapTheme, type MapTheme } from './mapThemes'

const openFreeMap = 'https://tiles.openfreemap.org/styles/liberty'
const carto = 'https://basemaps.cartocdn.com/gl'
const loadTimeout = 7_000

const palettes: Record<MapTheme, [water: string, land: string, border: string, target: string]> = {
  'Физическая': ['#dbeaf0', '#dce4cb', '#67776d', '#2d6152'],
  'Регионы': ['#d5e4e8', '#e5ebe0', '#557f79', '#2d6152'],
  'Категории': ['#dce7ea', '#eef0ec', '#707d80', '#2d6152'],
  'Тёмная': ['#192931', '#27353a', '#87999e', '#a2cebc'],
}

export function countryMapPalette(theme: MapTheme) {
  const [water, land, border, target] = palettes[theme]
  return { water, land, border, target }
}

function localBasemap(theme: string): StyleSpecification {
  const { water } = countryMapPalette(normalizeMapTheme(theme))
  return {
    version: 8, sources: {},
    layers: [{ id: 'background', type: 'background', paint: { 'background-color': water } }],
  }
}

// A parsed style can still have an unusable vector source. Wait for a tile
// before considering the provider healthy, and give each provider a deadline.
export function loadBasemap(map: AtlasMap, theme: string, onSwitch: (local: boolean) => void) {
  const cartoStyle = theme === 'Тёмная' ? 'dark-matter' : 'voyager'
  const providers = theme === 'Тёмная'
    ? [`${carto}/${cartoStyle}-gl-style/style.json`]
    : [openFreeMap, `${carto}/${cartoStyle}-gl-style/style.json`]
  let attempt = 0
  let timeout: number | undefined
  let local = false
  const stopWaiting = () => {
    window.clearTimeout(timeout)
    timeout = undefined
  }
  const load = () => {
    stopWaiting()
    const url = providers[attempt++]
    local = !url
    onSwitch(local)
    if (url) timeout = window.setTimeout(checkDeadline, loadTimeout)
    map.setStyle(url || localBasemap(theme), { diff: false })
  }
  const checkDeadline = () => {
    const { clientWidth, clientHeight } = map.getContainer()
    // The fullscreen dock leaves no viewport from which to request tiles.
    if (map.getStyle() && (!clientWidth || !clientHeight)) {
      timeout = window.setTimeout(checkDeadline, loadTimeout)
      return
    }
    load()
  }
  const styleLoaded = () => {
    if (!Object.values(map.getStyle()?.sources ?? {}).some(source => source.type === 'vector')) stopWaiting()
  }
  const isProviderSource = (id?: string) => id === 'openmaptiles' || id === 'protomaps'
  const sourceLoaded = (event: MapSourceDataEvent) => {
    if (isProviderSource(event.sourceId) && event.tile) stopWaiting()
  }
  const sourceError = (error: ErrorEvent) => {
    const event = error as ErrorEvent & Partial<Pick<MapSourceDataEvent, 'sourceId' | 'tile'>>
    if (local || timeout === undefined || event.tile) return
    if (!map.getStyle() || isProviderSource(event.sourceId)) {
      stopWaiting()
      timeout = window.setTimeout(load, 0)
    }
  }
  map.on('style.load', styleLoaded)
  map.on('sourcedata', sourceLoaded)
  map.on('error', sourceError)
  load()
  return () => {
    stopWaiting()
    map.off('style.load', styleLoaded)
    map.off('sourcedata', sourceLoaded)
    map.off('error', sourceError)
  }
}
