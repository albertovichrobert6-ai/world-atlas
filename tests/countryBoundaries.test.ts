import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { geoContains } from 'd3'
import type { MultiPolygon, Polygon, Position } from 'geojson'
import { loadCountryBoundaries, loadCountryMapIndex, type CountryBoundaries } from '../src/countryBoundaries.ts'
import countryCodes from '../country-data/country-codes.json'

test('concurrent map consumers share the overview geometry and its in-flight request', async () => {
  const pending = loadCountryBoundaries()
  assert.equal(loadCountryBoundaries(), pending)
  const world = await pending
  assert.equal(await loadCountryBoundaries(), world)
  assert.equal(world.type, 'FeatureCollection')
  assert.ok(world.features.some(feature => feature.properties.iso_a2 === 'FJ' && feature.geometry.type === 'MultiPolygon'))
})

test('all catalogue codes have one polygon and one primary target at both levels of detail', async () => {
  const overview = await loadCountryMapIndex()
  const detail: CountryBoundaries = JSON.parse(readFileSync(new URL('../country-data/country-boundaries-detail.geojson', import.meta.url), 'utf8'))
  const detailPolygons = new Map<string, Polygon | MultiPolygon>()
  const detailAnchors = new Map<string, Position>()
  for (const { geometry, properties } of detail.features) {
    const code = properties.iso_a2
    if (!code) continue
    if (geometry.type === 'Polygon' || geometry.type === 'MultiPolygon') detailPolygons.set(code, geometry)
    if (geometry.type === 'Point' && properties.id === `anchor:${code}`) detailAnchors.set(code, geometry.coordinates)
  }
  for (const entries of [overview.polygons, overview.anchors, detailPolygons, detailAnchors]) {
    assert.deepEqual([...entries.keys()].sort(), [...countryCodes].sort())
  }
  for (const world of [await loadCountryBoundaries(), detail]) {
    const ids = world.features.map(f => f.properties.id)
    assert.equal(new Set(ids).size, ids.length)
  }
  for (const code of countryCodes) {
    const geometry = detailPolygons.get(code)!
    const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
    const clockwise = polys.map(polygon => polygon.map(ring => [...ring].reverse()))
    const point = detailAnchors.get(code)!
    assert.deepEqual(overview.anchors.get(code)!.geometry.coordinates, point, code)
    assert.ok(geoContains({ type: 'MultiPolygon', coordinates: clockwise }, [point[0], point[1]]), code)
  }
  assert.ok(detail.features.filter(f => f.geometry.type === 'Point' && f.properties.iso_a2 === 'UM').length >= 9)
  assert.ok(detail.features.some(f => f.properties.disputed))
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
