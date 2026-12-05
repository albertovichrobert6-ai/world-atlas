import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { geoContains } from 'd3'
import type { MultiPolygon, Polygon } from 'geojson'
import { moveCountry } from '../src/countrySizeGeometry.ts'
import codes from '../country-data/country-codes.json'
import index from '../country-data/country-size-outlines-index.json'
const world=JSON.parse(readFileSync(new URL('../country-data/country-boundaries.json',import.meta.url),'utf8'))
const mercator=(lat:number)=>Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))
function extent(feature:any){const coordinates=feature.geometry.type==='Polygon'?[feature.geometry.coordinates]:feature.geometry.coordinates;const points=coordinates.flat(2);const xs=points.map((p:number[])=>p[0]);const ys=points.map((p:number[])=>mercator(p[1]));return [Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)]}
for (const [code,origin,target] of [['IN',[80,22],[15,0]],['GL',[-42,72],[20,5]]] as const) {
 test(`${code}: moving preserves the displayed Mercator dimensions`,()=>{
  const feature=world.features.find((f:any)=>f.properties.iso_a2===code), result=moveCountry(feature,[...origin],[...target]);const before=extent(feature),after=extent(result)
  assert.ok(Math.abs(before[0]-after[0])<1e-7);assert.ok(Math.abs(before[1]-after[1])<1e-7)
 })
}
test('date-line clipping produces finite coordinates',()=>{
 const feature=world.features.find((f:any)=>f.properties.iso_a2==='FJ'),result=moveCountry(feature,[178,-17],[-179,10],15)
 assert.ok(result.geometry.coordinates.length>0)
 for(const polygon of result.geometry.coordinates)for(const ring of polygon)for(const [lng,lat] of ring){assert.ok(Number.isFinite(lng)&&Number.isFinite(lat));assert.ok(Math.abs(lng)<=180.00001&&Math.abs(lat)<=90.00001)}
})
test('Russia antimeridian clipping does not turn exterior fragments into holes',()=>{
 const feature=world.features.find((f:any)=>f.properties.iso_a2==='RU'),result=moveCountry(feature,[90,60],[90,60])
 const signed=(ring:number[][])=>ring.reduce((sum,p,i)=>{const q=ring[(i+1)%ring.length];return sum+p[0]*q[1]-q[0]*p[1]},0)
 for(const polygon of result.geometry.coordinates){assert.ok(signed(polygon[0])<0);for(const hole of polygon.slice(1))assert.ok(signed(hole)>0)}
 assert.ok(result.geometry.coordinates.length>=feature.geometry.coordinates.length)
})

test('the packaged size outlines have a readable, closed land geometry for every country', () => {
  const archive = readFileSync(new URL('../country-data/country-size-outlines.bin', import.meta.url))
  assert.deepEqual(Object.keys(index), codes)
  let end = 0
  for (const code of codes) {
    const [offset, length] = index[code as keyof typeof index]
    assert.equal(offset, end, code)
    end = offset + length
    const { geometry } = JSON.parse(gunzipSync(archive.subarray(offset, end)).toString()) as { geometry: Polygon | MultiPolygon }
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
    assert.ok(polygons.length, code)
    for (const polygon of polygons) for (const ring of polygon) {
      assert.ok(ring.length >= 4, code)
      assert.deepEqual(ring[0], ring.at(-1), code)
    }
  }
  assert.equal(end, archive.length)
})

test('size outlines include Russian Arctic land missed by the overview and retain it after moving', () => {
  const [offset, length] = index.RU
  const archive = readFileSync(new URL('../country-data/country-size-outlines.bin', import.meta.url))
  const { geometry } = JSON.parse(gunzipSync(archive.subarray(offset, offset + length)).toString()) as { geometry: MultiPolygon }
  const coarse = world.features.find((f:any)=>f.properties.iso_a2==='RU').geometry as MultiPolygon
  const arcticPoint: [number, number] = [137.5, 75.2]
  const clockwise = (shape: MultiPolygon): MultiPolygon => ({
    type: 'MultiPolygon', coordinates: shape.coordinates.map(polygon => polygon.map(ring => [...ring].reverse())),
  })
  assert.equal(geoContains(clockwise(coarse), arcticPoint), false)
  assert.equal(geoContains(clockwise(geometry), arcticPoint), true)
  const moved = moveCountry({type:'Feature',properties:{},geometry}, arcticPoint, [139.5,75.2])
  assert.equal(geoContains(moved, [139.5,75.2]), true)
})
