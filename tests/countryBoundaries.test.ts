import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { VectorTile } from '@mapbox/vector-tile'
import { geoContains } from 'd3'
import type { MultiPolygon, Polygon, Position } from 'geojson'
import { PbfReader } from 'pbf'
import { FileSource, PMTiles } from 'pmtiles'
import { loadCountryBoundaries, loadCountryMapIndex } from '../src/countryBoundaries.ts'
import countryCodes from '../country-data/country-codes.json'

test('concurrent map consumers share the overview geometry and its in-flight request', async () => {
  const pending = loadCountryBoundaries()
  assert.equal(loadCountryBoundaries(), pending)
  const world = await pending
  assert.equal(await loadCountryBoundaries(), world)
  assert.equal(world.type, 'FeatureCollection')
  assert.ok(world.features.some(feature => feature.properties.iso_a2 === 'FJ' && feature.geometry.type === 'MultiPolygon'))
})

const polygonParts = (geometry: Polygon | MultiPolygon) => geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates

test('all 250 codes retain their search areas and anchors', async () => {
  const { polygons, anchors } = await loadCountryMapIndex()
  for (const entries of [polygons, anchors]) assert.deepEqual([...entries.keys()].sort(), [...countryCodes].sort())
  for (const code of countryCodes) {
    const { geometry: { coordinates: point }, properties } = anchors.get(code)!
    const clockwise = polygonParts(polygons.get(code)!.geometry).map(polygon => polygon.map(ring => [...ring].reverse()))
    if (properties.maxZoom !== 24) assert.ok(geoContains({ type: 'MultiPolygon', coordinates: clockwise }, [point[0], point[1]]), code)
  }
})

test('the packaged vector tiles carry the same catalogue, anchor and ownership at every detail level', async () => {
  const bytes = new Uint8Array(readFileSync(new URL('../country-data/country-boundaries.pmtiles', import.meta.url)))
  const archive = new PMTiles(new FileSource(new File([bytes], 'country-boundaries.pmtiles')))
  const { anchors } = await loadCountryMapIndex()
  const header = await archive.getHeader()
  assert.equal(header.minZoom, 0)
  assert.equal(header.maxZoom, 9)
  assert.match((await archive.getMetadata() as { attribution: string }).attribution, /Terrae ADM0 2026\.10/)
  const cache = new Map<string, ReturnType<typeof loadTile>>()
  async function loadTile(z: number, x: number, y: number) {
    const entry = await archive.getZxy(z, x, y)
    assert.ok(entry, `${z}/${x}/${y}`)
    const layer = new VectorTile(new PbfReader(new Uint8Array(entry.data))).layers.countries
    return Array.from({ length: layer.length }, (_, i) => layer.feature(i))
  }
  for (const z of [2, 3, 5, 6, 9]) for (const [code, anchor] of anchors) {
    const [lon, lat] = anchor.geometry.coordinates
    const side = 2 ** z
    const x = Math.min(side - 1, Math.floor((lon + 180) / 360 * side))
    const y = Math.max(0, Math.min(side - 1, Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) * side / 2)))
    const key = `${z}/${x}/${y}`
    if (!cache.has(key)) cache.set(key, loadTile(z, x, y))
    const features = (await cache.get(key)!).filter(feature => feature.properties.iso_a2 === code)
    assert.ok(features.some(feature => feature.type === 1 && feature.properties.id === `anchor:${code}`), `${key} ${code} anchor`)
    assert.ok(features.some(feature => feature.type === 3 && feature.properties.id === code), `${key} ${code} land`)
    for (const feature of features.filter(feature => feature.properties.coastalCover)) {
      assert.equal(feature.properties.id, `coast:${code}`)
    }
  }
})

test('solid national borders follow the shared edges of the rendered overview polygons', async () => {
  const overview = await loadCountryBoundaries()
  const edges = new Map<string, string>()
  const shared = new Set<string>()
  const edge = (a: Position, b: Position) => [a.join(','), b.join(',')].sort().join(':')
  for (const { geometry, properties } of overview.features) {
    if (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon') continue
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
    for (const ring of polygons.flat()) for (let i = 1; i < ring.length; i++) {
      const key = edge(ring[i - 1], ring[i])
      const owner = edges.get(key)
      if (owner && owner !== properties.id) shared.add(key)
      edges.set(key, properties.id)
    }
  }
  const borders = overview.features.filter(f => f.properties.disputed === false)
  assert.ok(borders.length)
  for (const { geometry } of borders) {
    assert.equal(geometry.type, 'MultiLineString')
    if (geometry.type !== 'MultiLineString') continue
    for (const line of geometry.coordinates) for (let i = 1; i < line.length; i++) {
      assert.ok(shared.has(edge(line[i - 1], line[i])))
    }
  }
})
