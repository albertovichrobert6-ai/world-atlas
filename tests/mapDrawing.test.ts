import test from 'node:test'
import assert from 'node:assert/strict'
import { parseMapDrawings, nearDrawingStroke } from '../src/mapDrawingModel'
test('old and colored drawings load and malformed drawings are rejected',()=>{
  assert.deepEqual(parseMapDrawings([[[1,2],[3,4]],{points:[[0,0]],color:'#ff1122'}]),[{points:[[1,2],[3,4]],color:'#3188ec'},{points:[[0,0]],color:'#ff1122'}])
  assert.equal(parseMapDrawings([null]),null)
  assert.equal(parseMapDrawings([{points:[[0,91]],color:'#ff1122'}]),null)
})
test('eraser detects the entire line segment, not only its points',()=>{
  assert.equal(nearDrawingStroke([{x:0,y:0},{x:100,y:0}],50,6,10),true)
  assert.equal(nearDrawingStroke([{x:0,y:0},{x:100,y:0}],50,20,10),false)
})
