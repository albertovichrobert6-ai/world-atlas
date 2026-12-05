import test from 'node:test'
import assert from 'node:assert/strict'
import { countryBounds, mapFeatureName, mapNameExpression, normalizeLongitude } from '../src/mapInteractions.ts'
import { measurementRoute, type MeasurePoint } from '../src/mapMeasurement.ts'

test('coordinates remain canonical after crossing the world seam in either direction', () => {
  assert.equal(normalizeLongitude(181),-179)
  assert.equal(normalizeLongitude(-181),179)
  assert.equal(normalizeLongitude(180),-180)
  assert.equal(normalizeLongitude(540),-180)
  assert.equal(normalizeLongitude(-1081),-1)
  assert.equal(normalizeLongitude(73.125),73.125)
  for(const longitude of [-1081,-540,-181,-180,0,180,181,540,1081]) {
    const normalized=normalizeLongitude(longitude)
    assert.ok(normalized>=-180&&normalized<180)
    assert.equal(normalizeLongitude(normalized),normalized)
  }
})

test('labels skip empty translations and retain local script before alternate language', () => {
  assert.equal(mapFeatureName({'name:ru':'',name_ru:'',name:'Astana'},'ru'),'Astana')
  assert.equal(mapFeatureName({'name:ru':'Астана',name:'Astana'},'ru'),'Астана')
  assert.equal(mapFeatureName({'name:latin':'Astana','name:nonlatin':'Астана'},'en'),'Astana')
  assert.equal(mapFeatureName(undefined,'en'),'')
  assert.equal(mapNameExpression('ru')[0],'case')
})
test('country bounds fit the shortest arc across the date line', () => {
  const bounds = countryBounds({type:'MultiPolygon',coordinates:[ [ [[178,-18],[179,-16],[178,-18]] ], [ [[-179,-17],[-178,-16],[-179,-17]] ] ]})
  assert.deepEqual(bounds,[[178,-18],[182,-16]])
  assert.deepEqual(countryBounds({type:'Polygon',coordinates:[[[60,40],[80,55],[60,40]]]}),[[60,40],[80,55]])
  assert.equal(countryBounds({type:'Polygon',coordinates:[]}),null)
})

test('measurement routes join across ±180° without drawing across the map', () => {
  const east: MeasurePoint = [179, 5]
  const west: MeasurePoint = [-179, 6]
  for (const [start, end] of [[east, west], [west, east]]) {
    const route = measurementRoute([start, end])
    assert.equal(route.type, 'MultiLineString')
    const [first, second] = route.coordinates
    assert.equal(route.coordinates.length, 2)
    const atSeam = first.at(-1)!
    assert.equal(atSeam[0], Math.sign(start[0]) * 180)
    assert.deepEqual(second[0], [-atSeam[0], atSeam[1]])
    for (const line of [first, second]) {
      assert.ok(line.every(([lon, lat]) => Math.abs(lon) >= 179 && lat >= 5 && lat <= 6))
    }
  }
})

test('measurement retains regular great-circle arcs and clips even very short seam crossings', () => {
  const arc = measurementRoute([[-60, 30], [-40, 30], [-20, 30]])
  assert.equal(arc.type, 'LineString')
  assert.ok(arc.coordinates.some(([, lat]) => lat > 30.3))

  const close = measurementRoute([[179.9999999, 0], [-179.9999999, 0]])
  assert.equal(close.type, 'MultiLineString')
  assert.ok(close.coordinates.flat().every(([lon, lat]) => Math.abs(lon) > 179.99 && Math.abs(lat) < 0.00001))
})
