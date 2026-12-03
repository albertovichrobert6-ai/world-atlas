import assert from 'node:assert/strict'
import test from 'node:test'
import type { LayerSpecification, Map as AtlasMap, Point } from 'maplibre-gl'
import { COASTAL_HIT_LAYER, COUNTRY_HIT_LAYER, countryCodeForMapLabel, countryMapTarget, installCountryMapLayers, setCountryMapState, updateCoastalCoverVisibility } from '../src/mapCountryLayers.ts'

test('only country-level labels can select a country when the pointer misses its contour', () => {
  assert.equal(countryCodeForMapLabel({ class: 'city', countrycode: 'SG', name: 'Singapore' }, 'en'), '')
  assert.equal(countryCodeForMapLabel({ class: 'country', name: 'Singapore' }, 'en'), 'SG')
  assert.equal(countryCodeForMapLabel({ kind: 'country', iso_a2: 'UK', name: 'United Kingdom' }, 'en'), 'GB')
  assert.equal(countryCodeForMapLabel({ class: 'country', iso_a2: '-99', name: 'Atlantis' }, 'en'), '')
})

test('visible island point takes precedence over its surroundings and resolves the nearest wrapped point', () => {
  const point = {
    distSqr: ({ x, y }: { x: number; y: number }) => (181 - x) ** 2 + y ** 2,
  } as Point
  const pointHit = (code: string, coordinates: number[]) => ({
    layer: { id: 'atlas-country-target' }, properties: { iso_a2: code },
    geometry: { type: 'Point', coordinates },
  })
  const hits: unknown[] = [
    { layer: { id: 'atlas-country-hit' }, properties: { iso_a2: 'FJ' } },
    pointHit('TO', [179, 3]),
    pointHit('WF', [-179, 0]),
  ]
  const map = {
    getLayer: () => true, getCenter: () => ({ lng: 178 }),
    project: ([x, y]: number[]) => ({ x, y }), queryRenderedFeatures: () => hits,
  } as unknown as AtlasMap
  assert.deepEqual(countryMapTarget(map, point, 'en'), { code: 'WF', anchor: [-179, 0] })
  hits.splice(1)
  assert.deepEqual(countryMapTarget(map, point, 'en'), { code: 'FJ' })
})

test('network coast and polygon share a water mask, owner and feature state', () => {
  for (const source of ['openmaptiles', 'protomaps']) {
    const water: LayerSpecification = { id: 'water', type: 'fill', source, 'source-layer': 'water', paint: { 'fill-color': '#aabbdd' } }
    const layers: LayerSpecification[] = [water, { id: 'atlas-pin-dots', type: 'symbol', source: 'atlas-pins' }]
    const visibility = new Map<string, string>()
    const filters = new Map<string, unknown>()
    const states: { id: string; sourceLayer: string }[] = []
    let ready = false
    let hits: unknown[] = []
    const map = {
      getStyle: () => ({ layers, sources: { [source]: { type: 'vector' } } }),
      addSource: () => {},
      getSource: () => ({}),
      addLayer: (layer: LayerSpecification, before?: string) => {
        const index = layers.findIndex(existing => existing.id === before)
        layers.splice(index < 0 ? layers.length : index, 0, layer)
      },
      getLayer: (id: string) => layers.find(layer => layer.id === id),
      getLayoutProperty: (id: string) => visibility.get(id) ?? 'none',
      setLayoutProperty: (id: string, _key: string, value: string) => visibility.set(id, value),
      setFilter: (id: string, filter: unknown) => filters.set(id, filter),
      isSourceLoaded: () => ready,
      setFeatureState: ({ id, sourceLayer }: { id: string; sourceLayer: string }) => states.push({ id, sourceLayer }),
      queryRenderedFeatures: (_point: Point, options: { layers: string[] }) =>
        hits.filter(hit => options.layers.includes((hit as { layer: { id: string } }).layer.id)),
    } as unknown as AtlasMap
    const options = { theme: 'Регионы', language: 'en', local: false, borders: true, labels: true, smallCountryPoints: false } as const
    installCountryMapLayers(map, options)
    const order = layers.map(layer => layer.id)
    assert.ok(order.indexOf(COUNTRY_HIT_LAYER) < order.indexOf('water'))
    assert.ok(order.indexOf(COASTAL_HIT_LAYER) < order.indexOf('water'))
    assert.equal(visibility.get(COASTAL_HIT_LAYER) ?? 'none', 'none')
    ready = true
    updateCoastalCoverVisibility(map, source)
    assert.equal(visibility.get(COASTAL_HIT_LAYER), 'visible')
    assert.match(JSON.stringify(filters.get(COUNTRY_HIT_LAYER)), /hasCoastalCover/)
    const cape = { layer: { id: COASTAL_HIT_LAYER }, properties: { iso_a2: 'BM' } }
    const point = {} as Point
    hits = [cape]
    assert.deepEqual(countryMapTarget(map, point, 'en'), { code: 'BM' })
    hits = [{ layer: { id: 'water' }, properties: {} }, cape]
    assert.equal(countryMapTarget(map, point, 'en'), undefined)
    hits.unshift({ layer: { id: 'atlas-pin-dots' }, properties: { id: 'saved' } })
    assert.deepEqual(countryMapTarget(map, point, 'en', () => 'BM'), { code: 'BM', savedId: 'saved' })
    setCountryMapState(map, 'BM', { hover: true })
    assert.deepEqual(states, [{ id: 'BM', sourceLayer: 'countries' }, { id: 'coast:BM', sourceLayer: 'countries' }])
    updateCoastalCoverVisibility(map, 'atlas-country-hover', true)
    assert.equal(visibility.get(COASTAL_HIT_LAYER), 'visible')
    updateCoastalCoverVisibility(map, source, true)
    updateCoastalCoverVisibility(map, source)
    assert.equal(visibility.get(COASTAL_HIT_LAYER), 'none')
    assert.doesNotMatch(JSON.stringify(filters.get(COUNTRY_HIT_LAYER)), /hasCoastalCover/)
  }
})
