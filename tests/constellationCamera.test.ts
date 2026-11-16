import assert from 'node:assert/strict'
import test from 'node:test'
import { constrainConstellationCamera, containConstellationZoom, easeConstellationCamera } from '../src/constellationCamera'

test('an old offscreen camera is brought back inside the logical canvas', () => {
  const camera = constrainConstellationCamera({ k: 2, x: 90000, y: -90000 }, 1440, 300, .45)
  assert.equal(camera.x, (1440 - 82) * .4)
  assert.equal(camera.y, 300 - 300 * 2 / .45 - 300 * .4)
})

test('zooming out permits panning while keeping the graph within reach', () => {
  const camera = constrainConstellationCamera({ k: .05, x: -8000, y: 9000 }, 1040, 180, .45)
  assert.equal(camera.x, -958 * .4)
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

test('large zoom keeps category shapes inside the panel without edge stacks', () => {
  const nodes = [{x:100,y:100},{x:250,y:110},{x:280,y:190},{x:180,y:220}].map(position => ({...position,place:{category:'one'}}))
  const before = nodes.map(node => ({...node}))
  const camera = { k: 4, x: -1800, y: -500 }
  const footprint = () => ({left:-40,right:40,top:-30,bottom:48})
  containConstellationZoom(nodes,camera,1440,190,footprint)
  for (const node of nodes) {
    const x=node.x*camera.k+camera.x,y=node.y*camera.k+camera.y
    assert.ok(x>=44&&x<=1440-126)
    assert.ok(y>=34&&y<=190-52)
  }
  const distance=(a:{x:number;y:number},b:{x:number;y:number})=>Math.hypot(a.x-b.x,a.y-b.y)
  const ratio=distance(nodes[0],nodes[1])/distance(before[0],before[1])
  for(let index=1;index<nodes.length;index++)assert.ok(Math.abs(distance(nodes[0],nodes[index])/distance(before[0],before[index])-ratio)<1e-8)
  assert.equal(new Set(nodes.map(node=>node.y)).size,nodes.length)
})
