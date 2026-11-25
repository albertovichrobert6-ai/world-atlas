import assert from 'node:assert/strict'
import test from 'node:test'
import type { GeoJSONSourceDiff, Map as AtlasMap } from 'maplibre-gl'
import type { FeatureCollection } from 'geojson'
import type { Place } from '../src/App'
import { syncMapPins } from '../src/mapPins'

const tick = () => new Promise<void>(resolve => setImmediate(resolve))
const place = (id: string): Place => ({ id, country: 'FR', name: '', category: 'red', lon: 2, lat: 47, note: '', score: 5 })
const color = (category: string) => category

function fixture() {
  const replacements: FeatureCollection[] = []
  const diffs: GeoJSONSourceDiff[] = []
  const source = {
    setData: async (data: FeatureCollection) => { replacements.push(data) },
    updateData: async (diff: GeoJSONSourceDiff) => { diffs.push(diff) },
  }
  const map = { getSource: () => source, hasImage: () => true } as unknown as AtlasMap
  return { map, source, replacements, diffs }
}

test('pin updates send only affected IDs and skip changes to notes or scores', async () => {
  const { map, replacements, diffs } = fixture()
  const a = place('a'), b = place('b'), c = place('c')
  syncMapPins(map, [a, b], color)
  await tick()
  syncMapPins(map, [{ ...a, note: 'A note', score: 10 }, b], color)
  assert.equal(diffs.length, 0)
  syncMapPins(map, [{ ...a, lon: 3, favorite: true }, c], color)
  await tick()
  assert.equal(replacements.length, 1)
  assert.equal(diffs.length, 1)
  assert.deepEqual(diffs[0].remove, ['b'])
  assert.deepEqual(diffs[0].add?.map(mark => mark.id), ['c'])
  assert.equal(diffs[0].update?.[0].id, 'a')
  assert.deepEqual(diffs[0].update?.[0].newGeometry, { type: 'Point', coordinates: [3, 47] })
  assert.ok(diffs[0].update?.[0].addOrUpdateProperties?.some(property => property.key === 'favorite' && property.value))
})

test('a failed diff recovers with a full load and applies the latest queued changes', async () => {
  const { map, source, replacements, diffs } = fixture()
  const a = place('a'), b = place('b')
  syncMapPins(map, [a], color)
  await tick()
  const normalUpdate = source.updateData
  let reject!: (reason: Error) => void
  source.updateData = () => new Promise((_resolve, fail) => { reject = fail })
  syncMapPins(map, [a, b], color)
  syncMapPins(map, [{ ...b, category: 'green' }], color)
  source.updateData = normalUpdate
  reject(new Error('Source update failed'))
  await tick()
  assert.deepEqual(replacements.map(collection => collection.features.map(mark => mark.id)), [['a'], ['a', 'b']])
  assert.deepEqual(diffs[0].remove, ['a'])
  assert.equal(diffs[0].update?.[0].id, 'b')
  assert.ok(diffs[0].update?.[0].addOrUpdateProperties?.some(property => property.key === 'color' && property.value === 'green'))
})

test('clearing a category removes the map pin while keeping the saved country', async () => {
  const { map, diffs } = fixture()
  const saved = { ...place('a'), note: 'Saved note', score: 9, favorite: true }
  syncMapPins(map, [saved], color)
  await tick()

  const unmarked = { ...saved, category: '' }
  syncMapPins(map, [unmarked], color)
  await tick()
  assert.deepEqual(diffs[0].remove, [unmarked.id])

  syncMapPins(map, [{ ...unmarked, category: 'green' }], color)
  await tick()
  assert.equal(diffs[1].add?.[0].properties.favorite, true)
  assert.equal(diffs[1].add?.[0].properties.color, 'green')
})
