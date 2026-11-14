import test from 'node:test'
import assert from 'node:assert/strict'
import { visitNearbyPairs } from '../src/constellationSpatial.ts'

test('spatial grid retains all overlapping footprints, including long labels and negative positions', () => {
  const boxes = Array.from({length:250},(_,i)=>({left:(i*73)%1500-200,top:(i*37)%650-100,right:(i*73)%1500-200+20+i%180,bottom:(i*37)%650-100+45}))
  const seen = new Set<string>()
  visitNearbyPairs(boxes,box=>box,(_a,_b,i,j)=>{seen.add(`${i}:${j}`)})
  for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
    const a=boxes[i],b=boxes[j]
    if(a.left<=b.right&&a.right>=b.left&&a.top<=b.bottom&&a.bottom>=b.top)assert.ok(seen.has(`${i}:${j}`))
  }
  assert.ok(seen.size<boxes.length*(boxes.length-1)/4)
})
test('moving contacts update cell memberships for subsequent neighbours', () => {
  const boxes=[{left:0,right:10,top:0,bottom:10},{left:5,right:15,top:0,bottom:10},{left:200,right:210,top:0,bottom:10}]
  const seen:string[]=[]
  visitNearbyPairs(boxes,box=>box,(_a,b,i,j)=>{seen.push(`${i}:${j}`);if(i===0&&j===1){b.left=200;b.right=210;return true}},true)
  assert.ok(seen.includes('1:2'))
})
