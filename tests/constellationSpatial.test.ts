import test from 'node:test'
import assert from 'node:assert/strict'
import { indexNearbyPairs } from '../src/constellationSpatial.ts'

test('spatial grid retains all overlapping footprints, including long labels and negative positions', () => {
  const boxes = Array.from({length:250},(_,i)=>({left:(i*73)%1500-200,top:(i*37)%650-100,right:(i*73)%1500-200+20+i%180,bottom:(i*37)%650-100+45}))
  const seen = new Set<string>()
  indexNearbyPairs(boxes, box => box).visit((_a,_b,i,j)=>{seen.add(`${i}:${j}`)})
  for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
    const a=boxes[i],b=boxes[j]
    if(a.left<=b.right&&a.right>=b.left&&a.top<=b.bottom&&a.bottom>=b.top)assert.ok(seen.has(`${i}:${j}`))
  }
  assert.ok(seen.size<boxes.length*(boxes.length-1)/4)
})

test('footprints in several cells visit each pair once in solver order', () => {
  const boxes = [
    { left: -50, right: 150, top: -30, bottom: 90 },
    { left: 50, right: 100, top: -30, bottom: 90 },
    { left: -30, right: 120, top: -30, bottom: 50 },
    { left: 60, right: 180, top: 20, bottom: 70 },
  ]
  const visited: number[][] = []
  const pairs = indexNearbyPairs(boxes, (box, index) => {
    assert.equal(box, boxes[index])
    return box
  })
  pairs.visit((_a, _b, i, j) => { visited.push([i, j]) }, true)

  assert.deepEqual(visited, [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]])
})

test('moving contacts update cell memberships for subsequent neighbours', () => {
  const boxes=[{left:0,right:10,top:0,bottom:10},{left:5,right:15,top:0,bottom:10},{left:200,right:210,top:0,bottom:10}]
  const seen:string[]=[]
  const pairs = indexNearbyPairs(boxes, box => box)
  pairs.visit((_a,b,i,j)=>{seen.push(`${i}:${j}`);if(i===0&&j===1){b.left=200;b.right=210;return true}},true)
  assert.ok(seen.includes('1:2'))
  seen.length = 0
  pairs.visit((_a, _b, i, j) => { seen.push(`${i}:${j}`) })
  assert.deepEqual(seen, ['1:2'])
})
