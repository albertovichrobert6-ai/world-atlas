import assert from 'node:assert/strict'
import test from 'node:test'
import type { GeoJSONSourceDiff, Map as AtlasMap } from 'maplibre-gl'
import type { FeatureCollection } from 'geojson'
import type { Place } from '../src/App'
import { isMapPinActive, previewMapPinColor, syncMapPins } from '../src/mapPins'

const tick = () => new Promise<void>(resolve => setImmediate(resolve))
const place = (id: string): Place => ({ id, country: 'FR', name: '', category: 'red', lon: 2, lat: 47, note: '', score: 5 })
const color = (category: string) => category

Object.assign(globalThis, {
  Path2D: class {},
  requestAnimationFrame: (draw: () => void) => setImmediate(draw),
  document: {
    createElement: () => ({
      getContext: () => {
        let fill: string
        return {
          fillStyle: '', reset() {}, scale() {}, translate() {}, stroke() {}, strokeText() {}, fillText() {},
          fill() { fill = this.fillStyle }, getImageData() { return fill },
        }
      },
    }),
  },
})

function fixture() {
  const replacements: FeatureCollection[] = []
  const diffs: GeoJSONSourceDiff[] = []
  const images = new Map<string, string>()
  const updatedImages: string[] = []
  const opacity = new Map<string, number>()
  const favoriteMix = new Map<string, number>()
  const source = {
    setData: async (data: FeatureCollection) => { replacements.push(data) },
    updateData: async (diff: GeoJSONSourceDiff) => { diffs.push(diff) },
  }
  const map = {
    getSource: () => source,
    hasImage: (id: string) => images.has(id),
    addImage: (id: string, value: string) => images.set(id, value),
    updateImage: (id: string, value: string) => { images.set(id, value); updatedImages.push(id) },
    setFeatureState: ({ id }: { id: string }, value: { pinOpacity?: number; favoriteMix?: number }) => {
      if (value.pinOpacity !== undefined) opacity.set(id, value.pinOpacity)
      if (value.favoriteMix !== undefined) favoriteMix.set(id, value.favoriteMix)
    },
    removeFeatureState: ({ id }: { id: string }, key: string) => (key === 'favoriteMix' ? favoriteMix : opacity).delete(id),
    triggerRepaint() {},
  } as unknown as AtlasMap
  return { map, source, replacements, diffs, images, updatedImages, opacity, favoriteMix }
}

test('pin and favorite fades keep the source stable during playback and support reversal', async () => {
  const { map, diffs, opacity, favoriteMix, replacements } = fixture()
  const originalFrame = globalThis.requestAnimationFrame
  const originalCancel = globalThis.cancelAnimationFrame
  const frames = new Map<number, FrameRequestCallback>()
  let next = 0
  globalThis.requestAnimationFrame = draw => { frames.set(++next, draw); return next }
  globalThis.cancelAnimationFrame = id => { frames.delete(id) }
  const frame = (time: number) => {
    const current = [...frames.values()]
    frames.clear()
    current.forEach(draw => draw(time))
  }
  try {
    const a = place('a'), b = { ...place('b'), favorite: true }
    syncMapPins(map, [a], color, undefined, true)
    await tick()
    assert.equal(opacity.size, 0)
    syncMapPins(map, [a, b], color, undefined, true)
    await tick()
    assert.equal(opacity.get('b'), 0)
    assert.equal(diffs[0].add?.[0].properties.markIcon, 'atlas-pin-star-red-normal')
    frame(0)
    frame(100)
    assert.ok(opacity.get('b')! > 0 && opacity.get('b')! < 1)
    assert.equal(diffs.length, 1)
    frame(270)
    assert.equal(opacity.has('b'), false)

    syncMapPins(map, [a], color, undefined, true)
    assert.equal(isMapPinActive(map, 'b'), false)
    frame(300)
    frame(420)
    const fading = opacity.get('b')!
    assert.ok(fading < 1 && fading > 0)
    assert.equal(diffs.length, 1)
    syncMapPins(map, [a, b], color, undefined, true)
    assert.equal(isMapPinActive(map, 'b'), true)
    assert.equal(opacity.get('b'), fading)
    frame(430)
    frame(710)
    assert.equal(opacity.has('b'), false)
    assert.equal(diffs.length, 1)

    syncMapPins(map, [a], color, undefined, true)
    frame(800)
    frame(1030)
    await tick()
    assert.deepEqual(diffs.at(-1)?.remove, ['b'])

    syncMapPins(map, [{ ...a, favorite: true }], color, undefined, true)
    await tick()
    assert.equal(favoriteMix.get('a'), 0)
    assert.ok(diffs.at(-1)?.update?.[0].addOrUpdateProperties?.some(
      ({ key, value }) => key === 'alternateIcon' && value === 'atlas-pin-dot-red-normal',
    ))
    const changes = diffs.length
    frame(1100)
    frame(1230)
    assert.equal(favoriteMix.get('a'), 0.5)
    assert.equal(diffs.length, changes)

    syncMapPins(map, [a], color, undefined, true)
    await tick()
    assert.equal(favoriteMix.get('a'), 0.5)
    frame(1250)
    frame(1380)
    assert.equal(favoriteMix.get('a'), 0.25)
    frame(1520)
    await tick()
    assert.equal(favoriteMix.has('a'), false)
    assert.ok(diffs.at(-1)?.update?.[0].addOrUpdateProperties?.some(
      ({ key, value }) => key === 'transitioning' && value === false,
    ))
    assert.equal(replacements.length, 1)
  } finally {
    globalThis.requestAnimationFrame = originalFrame
    globalThis.cancelAnimationFrame = originalCancel
  }
})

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

test('rating mode uses category colors, labels explicit scores, and restores ordinary pins', async () => {
  const { map, replacements, diffs, images } = fixture()
  const places = [
    { ...place('zero'), score: 0, scoreExplicit: true },
    { ...place('middle'), category: 'blue', score: 5.6 },
    { ...place('favorite'), score: 8.4, favorite: true },
    place('unrated'),
  ]
  syncMapPins(map, places, color)
  await tick()
  assert.ok(replacements[0].features.every(pin => !pin.properties?.rated))

  syncMapPins(map, places, color, 'ru')
  await tick()
  const first = diffs[0].update ?? []
  const props = (id: string) => Object.fromEntries(
    first.find(change => change.id === id)?.addOrUpdateProperties?.map(({ key, value }) => [key, value]) ?? [],
  )
  assert.equal(first.length, 3)
  assert.equal(props('zero').markIcon, 'atlas-rated-pin-red-0-normal')
  assert.equal(props('middle').markIcon, 'atlas-rated-pin-blue-5%2C6-normal')
  assert.equal(props('favorite').favorite, true)
  assert.equal(props('favorite').selectedMarkIcon, 'atlas-rated-pin-red-8%2C4-selected')

  syncMapPins(map, places, color, 'en')
  await tick()
  assert.deepEqual(diffs[1].update?.map(change => change.id), ['middle', 'favorite'])

  const updatedColor = (category: string) => category === 'blue' ? '#91a5e8' : color(category)
  syncMapPins(map, places, updatedColor, 'en')
  await tick()
  assert.deepEqual(diffs[2].update?.map(change => change.id), ['middle'])
  const recolored = Object.fromEntries(diffs[2].update?.[0].addOrUpdateProperties?.map(({ key, value }) => [key, value]) ?? [])
  assert.equal(recolored.markIcon, 'atlas-rated-pin-blue-5.6-normal')
  assert.equal(recolored.selectedMarkIcon, 'atlas-rated-pin-blue-5.6-selected')
  assert.equal(images.get(recolored.markIcon), '#91a5e8')
  assert.equal(images.get(recolored.selectedMarkIcon), '#91a5e8')

  syncMapPins(map, places, updatedColor)
  await tick()
  assert.equal(diffs[3].update?.length, 3)
  assert.ok(diffs[3].update?.every(change => change.addOrUpdateProperties?.some(
    property => property.key === 'rated' && property.value === false,
  )))
  assert.ok(diffs[3].update?.find(change => change.id === 'favorite')?.addOrUpdateProperties?.some(
    property => property.key === 'markIcon' && property.value === 'atlas-pin-star-red-normal',
  ))
})

test('category color preview repaints rated, unrated, and favorite pins without changing their source', async () => {
  const { map, replacements, diffs, images, updatedImages } = fixture()
  const places = [
    { ...place('rated'), scoreExplicit: true },
    place('unrated'),
    { ...place('favorite'), favorite: true },
    { ...place('other'), category: 'blue' },
  ]
  syncMapPins(map, places, () => '#ff0000', 'en')
  await tick()
  const initialIds = [...images.keys()]

  for (const value of ['#ff7722', '#aabbcc', undefined]) {
    updatedImages.length = 0
    previewMapPinColor(map, { category: 'red', color: '#111111' })
    previewMapPinColor(map, value ? { category: 'red', color: value } : undefined)
    assert.equal(updatedImages.length, 0)
    await tick()
    assert.equal(updatedImages.length, 6)
    assert.deepEqual([...images.keys()], initialIds)
    assert.equal(images.get('atlas-rated-pin-red-5-normal'), value ?? '#ff0000')
    assert.equal(images.get('atlas-pin-dot-red-normal'), value ?? '#ff0000')
    assert.equal(images.get('atlas-pin-star-red-selected'), value ?? '#ff0000')
    assert.equal(images.get('atlas-pin-dot-blue-normal'), '#ff0000')
  }
  assert.equal(replacements.length, 1)
  assert.equal(diffs.length, 0)
})
