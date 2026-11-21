import type { ErrorEvent, ExpressionSpecification, LayerSpecification, Map as AtlasMap, MapSourceDataEvent, StyleSpecification } from 'maplibre-gl'
import { mapNameExpression } from './mapInteractions'

const openFreeMap = 'https://tiles.openfreemap.org/styles/liberty'
const carto = 'https://basemaps.cartocdn.com/gl'
const loadTimeout = 7_000

const palettes: Record<string, [water: string, land: string, border: string]> = {
  'Политическая': ['#d4e5ed', '#f5efdf', '#858d94'],
  'Физическая': ['#dbeaf0', '#dce4cb', '#8b9c85'],
  'Регионы': ['#d5e4e8', '#e5ebe0', '#557f79'],
  'Категории': ['#dce7ea', '#eef0ec', '#929d9e'],
  'Тёмная': ['#192931', '#27353a', '#617780'],
}

function localBasemap(theme: string): StyleSpecification {
  const [water] = palettes[theme] ?? palettes['Политическая']
  return {
    version: 8, sources: {},
    layers: [{ id: 'background', type: 'background', paint: { 'background-color': water } }],
  }
}

export function localCountryLayers(theme: string, language: 'ru' | 'en', borders: boolean, labels: boolean): LayerSpecification[] {
  const [, land, border] = palettes[theme] ?? palettes['Политическая']
  const source = 'atlas-country-hover'
  const dark = theme === 'Тёмная'
  return [
    { id: 'local-country-land', type: 'fill', source, paint: { 'fill-color': land, 'fill-antialias': false } },
    { id: 'local-country-boundary', type: 'line', source, layout: { visibility: borders ? 'visible' : 'none' }, paint: { 'line-color': border, 'line-width': 0.9 } },
    { id: 'local-country-label', type: 'symbol', source, layout: {
      visibility: labels ? 'visible' : 'none', 'text-field': mapNameExpression(language) as ExpressionSpecification, 'text-font': ['sans-serif'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 1, 10, 5, 14],
      'text-max-width': 9, 'text-padding': 5,
    }, paint: {
      'text-color': dark ? '#e9f1f4' : '#293f49', 'text-halo-color': land, 'text-halo-width': 1.2,
    } },
  ]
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
  const sourceLoaded = (event: MapSourceDataEvent) => {
    if (event.source?.type === 'vector' && event.tile) stopWaiting()
  }
  const sourceError = (error: ErrorEvent) => {
    const event = error as ErrorEvent & Partial<Pick<MapSourceDataEvent, 'source' | 'tile'>>
    if (local || timeout === undefined || event.tile) return
    if (!map.getStyle() || event.source?.type === 'vector') {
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
