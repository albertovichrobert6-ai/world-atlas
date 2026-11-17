import assert from 'node:assert/strict'
import test from 'node:test'
import { boundConstellationPointer, constrainConstellationCamera, easeConstellationCamera } from '../src/constellationCamera'

test('an old offscreen camera is brought back inside the logical canvas', () => {
  const camera = constrainConstellationCamera({ k: 2, x: 90000, y: -90000 }, 1440, 300, .45)
  assert.equal(camera.x, 1440 * .4)
  assert.equal(camera.y, 300 - 300 * 2 / .45 - 300 * .4)
})

test('zooming out permits panning while keeping the graph within reach', () => {
  const camera = constrainConstellationCamera({ k: .05, x: -8000, y: 9000 }, 1040, 180, .45)
  assert.equal(camera.x, -1040 * .4)
  assert.equal(camera.y, 180 - 180 * .05 / .45 + 180 * .4)
})

test('valid zoomed panning is retained and rechecked against a shorter panel', () => {
  const camera = { k: .9, x: -200, y: -250 }
  assert.deepEqual(constrainConstellationCamera(camera, 1440, 600, .45), camera)
  assert.equal(constrainConstellationCamera(camera, 1440, 180, .45).y, -250)
})

test('default scale supports dragging horizontally and vertically', () => {
  assert.deepEqual(constrainConstellationCamera({k:.45,x:100,y:-45},1440,300,.45),{k:.45,x:100,y:-45})
})

test('wheel bursts ease toward the cursor without a one-frame scale jump', () => {
  let current = { k: .45, x: 0, y: 0 }
  const anchor = { x: 640, y: 180 }
  const world = { x: anchor.x / current.k, y: anchor.y / current.k }
  const target = { k: 4, x: anchor.x - world.x * 4, y: anchor.y - world.y * 4 }
  for (let frame = 0; frame < 120; frame++) {
    const next = easeConstellationCamera(current, target, 1000 / 60)
    assert.ok(Math.abs(Math.log(next.k / current.k)) <= .120001)
    assert.ok(Math.abs(world.x * next.k + next.x - anchor.x) < .05)
    assert.ok(Math.abs(world.y * next.k + next.y - anchor.y) < .05)
    current = next
  }
  assert.equal(current.k, target.k)
})

test('alternating wheel targets settle and never accumulate invalid camera values', () => {
  let current = { k: .45, x: 0, y: 0 }
  for (let frame = 0; frame < 120; frame++) {
    const k = frame % 2 ? .05 : 4
    current = easeConstellationCamera(current, { k, x: 700 * (1 - k / .45), y: 200 * (1 - k / .45) }, 1000 / 60)
    assert.ok(Object.values(current).every(Number.isFinite))
    assert.ok(current.k >= .05 && current.k <= 4)
  }
  const target = { k: .45, x: 0, y: 0 }
  for (let frame = 0; frame < 100; frame++) current = easeConstellationCamera(current, target, 1000 / 60)
  assert.deepEqual(current, target)
})

test('a captured node can use every edge even in the shortest layout', () => {
  for (const [width, height] of [[1440, 100], [1440, 740], [1000, 300]]) {
    assert.deepEqual(boundConstellationPointer(10, height - 9, width, height, 5), [10, height - 9])
    assert.deepEqual(boundConstellationPointer(width - 9, 10, width, height, 5), [width - 9, 10])
    assert.deepEqual(boundConstellationPointer(-30, height + 40, width, height, 5), [5, height - 5])
    assert.deepEqual(boundConstellationPointer(width + 40, -30, width, height, 5), [width - 5, 5])
  }
})
