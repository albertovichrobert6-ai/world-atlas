import test from 'node:test'
import assert from 'node:assert/strict'
import { createMercatorTransform } from '../node_modules/maplibre-gl/src/geo/projection/mercator_transform.ts'
import { LngLat } from '../node_modules/maplibre-gl/src/geo/lng_lat.ts'

test('single-world Mercator clamps panning and remains finite at desktop viewport sizes', () => {
  const transform = createMercatorTransform({minZoom:0,maxZoom:22,minPitch:0,maxPitch:70,renderWorldCopies:true})
  transform.resize(1440,900)
  transform.setZoom(3)
  transform.setRenderWorldCopies(false)
  for(const longitude of [-1080,-360,-180,0,180,360,1080]) {
    transform.setCenter(new LngLat(longitude,0))
    assert.ok(Number.isFinite(transform.center.lng) && Number.isFinite(transform.zoom))
    assert.ok(transform.center.lng > -180 && transform.center.lng < 180)
  }
  transform.resize(2880,150)
  assert.ok(Number.isFinite(transform.zoom))
  transform.setRenderWorldCopies(true)
  transform.setCenter(new LngLat(540,0))
  assert.equal(transform.center.lng,540)
})
