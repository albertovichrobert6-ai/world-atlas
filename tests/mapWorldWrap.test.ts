import test from 'node:test'
import assert from 'node:assert/strict'
import { createMercatorTransform } from '../node_modules/maplibre-gl/src/geo/projection/mercator_transform.ts'
import { LngLat } from '../node_modules/maplibre-gl/src/geo/lng_lat.ts'
import { LngLatBounds } from '../node_modules/maplibre-gl/src/geo/lng_lat_bounds.ts'

test('flat single world keeps polar and side edges outside the viewport', () => {
  const transform = createMercatorTransform({minZoom:0,maxZoom:22,minPitch:0,maxPitch:0,renderWorldCopies:false})
  transform.setMaxBounds(new LngLatBounds([-179.99999,-85.051128],[179.99999,85.051128]))
  for (const [width,height] of [[1440,640],[2880,1270],[1440,200]]) {
    transform.resize(width,height)
    for (const lat of [-85,0,85]) for (const lng of [-179,0,179]) {
      transform.setZoom(3)
      transform.setCenter(new LngLat(lng,lat))
      const bounds=transform.getBounds()
      assert.ok(bounds.getWest() >= -180 && bounds.getEast() <= 180)
      assert.ok(bounds.getSouth() >= -85.051129 && bounds.getNorth() <= 85.051129)
    }
  }
})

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
