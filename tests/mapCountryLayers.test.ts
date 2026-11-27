import assert from 'node:assert/strict'
import test from 'node:test'
import type { Map as AtlasMap, Point } from 'maplibre-gl'
import { countryCodeForMapLabel, countryMapTarget } from '../src/mapCountryLayers.ts'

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
