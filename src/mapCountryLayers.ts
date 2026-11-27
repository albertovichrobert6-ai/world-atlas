import type { ExpressionSpecification, FilterSpecification, GeoJSONSource, LayerSpecification, Map as AtlasMap, Point } from 'maplibre-gl'
import type { CountryBoundaries } from './countryBoundaries'
import { countryCodeFromName, normalizeCountryCode } from './countryCatalog'
import { countryMapPalette } from './mapBasemap'
import { mapFeatureName, mapNameExpression } from './mapInteractions'
import type { MapTheme } from './mapThemes'

export const COUNTRY_MAP_SOURCE = 'atlas-country-hover'
export const COUNTRY_HIT_LAYER = 'atlas-country-hit'
export const SMALL_COUNTRY_LAYER = 'atlas-country-target'
const nationalBorderLayers = ['atlas-country-boundary', 'atlas-country-boundary-disputed']
const providerBorderLayers = new Set(['boundary_2', 'boundary_disputed', 'boundary_country_outline', 'boundary_country_inner'])
const countryLabelLayers = ['label_country_1', 'label_country_2', 'label_country_3', 'place_country_1', 'place_country_2', 'local-country-label']
const savedPinLayers = ['atlas-pin-dots', 'atlas-pin-selected', 'atlas-pin-favorites']
const polygonFilter: FilterSpecification = ['==', ['geometry-type'], 'Polygon']
const selectablePolygon: FilterSpecification = ['all', polygonFilter, ['!=', ['get', 'iso_a2'], '']]
const primaryAnchor: FilterSpecification = ['all', ['==', ['geometry-type'], 'Point'], ['has', 'name_en']]

export function installCountryMapLayers(map: AtlasMap, world: CountryBoundaries, options: {
  theme: MapTheme; language: 'ru' | 'en'; local: boolean; borders: boolean; labels: boolean; smallCountryPoints: boolean
}) {
  const { theme, language, local, borders, labels, smallCountryPoints } = options
  const { land, border, target } = countryMapPalette(theme)
  const source = COUNTRY_MAP_SOURCE
  const dark = theme === 'Тёмная'
  const before = map.getStyle().layers.find(layer => layer.type === 'symbol')?.id
  map.addSource(source, { type: 'geojson', data: world, promoteId: 'id', buffer: 32 })

  const layers: LayerSpecification[] = []
  if (local) {
    layers.push({ id: 'local-country-land', type: 'fill', source, filter: polygonFilter,
      paint: { 'fill-color': land, 'fill-antialias': false } })
  }
  for (const [index, id] of nationalBorderLayers.entries()) {
    layers.push({
      id, type: 'line', source, filter: ['all', ['==', ['geometry-type'], 'LineString'], ['==', ['get', 'disputed'], index === 1]],
      layout: { visibility: borders ? 'visible' : 'none', 'line-join': 'round' },
      paint: {
        'line-color': border, 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.8, 6, 1.2, 13, 2],
        ...(index === 1 ? { 'line-dasharray': [3, 2] } : {}),
      },
    })
  }
  const hovered: ExpressionSpecification = ['boolean', ['feature-state', 'hover'], false]
  const selected: ExpressionSpecification = ['boolean', ['feature-state', 'selected'], false]
  layers.push(
    { id: COUNTRY_HIT_LAYER, type: 'fill', source, filter: selectablePolygon, paint: {
      'fill-color': '#65d9ac',
      'fill-opacity': ['case', ['all', hovered, selected], 0.296, hovered, 0.2, selected, 0.12, 0.001],
      'fill-outline-color': ['case', hovered, '#65d9ac', 'rgba(0,0,0,0)'],
    } },
    { id: 'atlas-country-selected-outline', type: 'line', source, filter: selectablePolygon, paint: {
      'line-color': '#65d9ac', 'line-width': 2, 'line-opacity': ['case', selected, 0.95, 0],
    } },
    { id: SMALL_COUNTRY_LAYER, type: 'circle', source, layout: { visibility: smallCountryPoints ? 'visible' : 'none' }, filter: [
      'all', ['==', ['geometry-type'], 'Point'], ['>=', ['zoom'], ['get', 'minZoom']], ['<', ['zoom'], ['get', 'maxZoom']],
    ], paint: {
      'circle-radius': 5, 'circle-color': target, 'circle-stroke-width': 1.5,
      'circle-stroke-color': dark ? '#17282f' : '#f7fbfa',
    } },
  )
  if (local) {
    layers.push({ id: 'local-country-label', type: 'symbol', source, filter: primaryAnchor, layout: {
      visibility: labels ? 'visible' : 'none', 'text-field': mapNameExpression(language) as ExpressionSpecification,
      'text-font': ['sans-serif'], 'text-size': ['interpolate', ['linear'], ['zoom'], 1, 10, 5, 14],
      'text-max-width': 9, 'text-padding': 5, 'text-offset': [0, 0.75],
    }, paint: {
      'text-color': dark ? '#e9f1f4' : '#293f49', 'text-halo-color': land, 'text-halo-width': 1.2,
    } })
  }
  for (const layer of layers) map.addLayer(layer, before)
  updateCountryBorderVisibility(map, borders)
  return map.getSource<GeoJSONSource>(source)!
}

export function updateCountryBorderVisibility(map: AtlasMap, borders: boolean) {
  const hasAtlasBorders = !!map.getLayer(nationalBorderLayers[0])
  for (const layer of map.getStyle()?.layers ?? []) {
    if (providerBorderLayers.has(layer.id)) {
      map.setLayoutProperty(layer.id, 'visibility', !hasAtlasBorders && borders ? 'visible' : 'none')
    } else if (layer.type === 'line' && /boundary|admin/.test(layer.id)) {
      map.setLayoutProperty(layer.id, 'visibility', borders ? 'visible' : 'none')
    }
  }
}

type Target = { code: string; anchor?: [number, number]; savedId?: string }

export function countryCodeForMapLabel(properties: Record<string, unknown>, language: 'ru' | 'en') {
  const kind = [properties.class, properties.kind, properties.type, properties.place]
  if (!kind.includes('country') && Number(properties.admin_level ?? properties.adminLevel) !== 2) return ''
  for (const value of [properties.countrycode, properties.country_code, properties.iso_a2, properties.iso_3166_1]) {
    if (typeof value !== 'string') continue
    const code = normalizeCountryCode(value)
    if (code) return code
  }
  return normalizeCountryCode(countryCodeFromName(mapFeatureName(properties, language)))
}

export function countryMapTarget(map: AtlasMap, point: Point, language: 'ru' | 'en', savedCountry?: (id: string) => string): Target | undefined {
  const layers = [SMALL_COUNTRY_LAYER, COUNTRY_HIT_LAYER, ...(savedCountry ? savedPinLayers : [])].filter(id => map.getLayer(id))
  if (!layers.length) return
  const hits = map.queryRenderedFeatures(point, { layers })
  let anchor: Target | undefined
  let anchorDistance = Infinity
  let polygonCode = ''
  for (const hit of hits) {
    if (savedCountry && savedPinLayers.includes(hit.layer.id)) {
      const savedId = String(hit.properties.id ?? '')
      const code = savedCountry(savedId)
      if (code) return { code, savedId }
      continue
    }
    const code = normalizeCountryCode(String(hit.properties.iso_a2 ?? ''))
    if (!code) continue
    if (hit.layer.id === SMALL_COUNTRY_LAYER && hit.geometry.type === 'Point') {
      const [lon, lat] = hit.geometry.coordinates
      const wrappedLon = lon + 360 * Math.round((map.getCenter().lng - lon) / 360)
      const projected = map.project([wrappedLon, lat])
      const distance = point.distSqr(projected)
      if (distance < anchorDistance || (distance === anchorDistance && code < (anchor?.code ?? ''))) {
        anchor = { code, anchor: [lon, lat] }
        anchorDistance = distance
      }
    } else if (!polygonCode && hit.layer.id === COUNTRY_HIT_LAYER) {
      polygonCode = code
    }
  }
  if (anchor) return anchor
  if (polygonCode) return { code: polygonCode }

  if (!map.getLayer(COUNTRY_HIT_LAYER)) return
  const labels = countryLabelLayers.filter(id => map.getLayer(id))
  if (!labels.length) return
  for (const hit of map.queryRenderedFeatures(point, { layers: labels })) {
    const code = hit.layer.id === 'local-country-label'
      ? normalizeCountryCode(String(hit.properties.iso_a2 ?? ''))
      : countryCodeForMapLabel(hit.properties, language)
    if (code) return { code }
  }
}
