import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { flagAssetUrls, flagCoverCrop, flagCircleCrop, loadFlagImage } from '../src/flagAssets.ts'
import codes from '../country-data/country-codes.json' with { type: 'json' }

test('all 250 local SVGs have a viewBox and match the attribution manifest', async () => {
  const manifest = JSON.parse(await readFile('public/flags/manifest.json', 'utf8'))
  const records = manifest.flags
  assert.equal(Object.keys(records).length, codes.length)
  for (const code of codes) {
    const entry = records[code]
    assert.ok(entry, code)
    const svg = await readFile(`public/flags/svg/${code.toLowerCase()}.svg`)
    assert.match(svg.toString(), /\bviewBox=/, code)
    assert.match(svg.toString().match(/<svg\b[^>]*>/)![0], /\bwidth="960"/, code)
    assert.doesNotMatch(svg.toString(), /<script|\bon\w+\s*=|(?:href|xlink:href)\s*=\s*['"]https?:/i)
    assert.equal(createHash('sha256').update(svg).digest('hex'), entry.sha256, code)
    assert.ok((await readFile(`public/flags/${code.toLowerCase()}.png`)).length > 50, code)
  }
})

test('cover crop preserves proportions for circles, 3:2 cards and square/nonrectangular flags', () => {
  assert.deepEqual(flagCoverCrop(600, 300), { x: 150, y: 0, width: 300, height: 300 })
  assert.deepEqual(flagCoverCrop(300, 300, 1.5), { x: 0, y: 50, width: 300, height: 200 })
  assert.ok(flagCircleCrop('QA', 960, 377).x < flagCoverCrop(960, 377).x)
  assert.ok(flagCircleCrop('ZM', 960, 640).x > flagCoverCrop(960, 640).x)
  for (const [width, height] of [[600, 300], [512, 512], [500, 600], [960, 640]]) {
    for (const ratio of [1, 1.5]) {
      const crop = flagCoverCrop(width, height, ratio)
      assert.ok(Math.abs(crop.width / crop.height - ratio) < 1e-12)
      assert.ok(crop.x >= 0 && crop.y >= 0 && crop.width <= width && crop.height <= height)
    }
  }
})

test('the shared canvas loader tries local SVG, local PNG, then allows the ISO fallback', () => {
  const original = globalThis.Image
  class FakeImage { src = ''; onload?: () => void; onerror?: () => void }
  Object.defineProperty(globalThis, 'Image', { configurable: true, writable: true, value: FakeImage })
  try {
    let changed = 0
    const image = loadFlagImage('US', () => changed++) as unknown as FakeImage
    assert.equal(image.src, '/flags/svg/us.svg')
    image.onerror!(); assert.equal(image.src, '/flags/us.png')
    image.onerror!(); assert.equal(changed, 1)
    assert.deepEqual(flagAssetUrls('us'), ['/flags/svg/us.svg', '/flags/us.png'])
    assert.deepEqual(flagAssetUrls('invalid'), [])
  } finally { Object.defineProperty(globalThis, 'Image', { configurable: true, writable: true, value: original }) }
})
