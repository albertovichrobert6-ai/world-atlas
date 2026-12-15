import test from 'node:test'
import assert from 'node:assert/strict'
import { drawingNodeAt, linkDrawingShapes, blankDrawing, drawingText, fitDrawingImage, parseDrawingScene } from '../src/noteDrawingModel.ts'

test('editable drawings survive a JSON round trip with text and normalized pen coordinates',()=>{
  const scene={...blankDrawing(),shapes:[{id:'text',type:'text',x:25,y:40,width:180,height:40,color:'#123456',fill:'none',strokeWidth:3,text:'Вена\nПлан прогулки',fontSize:28,bold:true},{id:'pen',type:'pen',x:50,y:90,width:200,height:100,color:'#123456',fill:'none',strokeWidth:3,points:[[0,0],[.5,1],[1,.5]]}]}
  const parsed=parseDrawingScene(JSON.stringify(scene));assert.ok(parsed);assert.deepEqual(parsed,scene);assert.equal(drawingText(parsed),'Вена\nПлан прогулки')
})
test('drawing imports reject executable image URLs, malformed coordinates, invalid colors and duplicate IDs',()=>{
  const shape={id:'a',type:'rect',x:20,y:30,width:100,height:100,color:'#123456',fill:'none',strokeWidth:3}
  for(const bad of [{...blankDrawing(),image:'javascript:alert(1)'},{...blankDrawing(),image:'data:image/svg+xml;base64,PHN2Zz4='},{...blankDrawing(),shapes:[{...shape,x:NaN}]},{...blankDrawing(),shapes:[{...shape,color:'url(https://example.com)'}]},{...blankDrawing(),shapes:[shape,shape]},{...blankDrawing(),shapes:[{...shape,type:'pen',points:[[2,1]]}]}])assert.equal(parseDrawingScene(bad),null)
  assert.equal(parseDrawingScene('{'),null)
  assert.equal(parseDrawingScene('x'.repeat(1_700_001)),null)
})
test('opening a photograph preserves its aspect ratio within the desktop drawing bounds',()=>{
  const scene=fitDrawingImage(4000,3000,'https://example.com/photo.png');assert.equal(scene.width,1600);assert.equal(scene.height,1200);assert.ok(parseDrawingScene(scene))
})

test('diagram connections follow both objects and disappear when an endpoint is removed',()=>{
  const base={x:20,y:10,width:100,height:80,color:'#224466',fill:'none',strokeWidth:2}
  const from={...base,id:'a',type:'diamond' as const}
  const to={...base,id:'b',type:'ellipse' as const,x:220}
  const raw={...blankDrawing(),shapes:[from,to,{...base,id:'c',type:'arrow',link:['a','b']}]}
  const parsed=parseDrawingScene(JSON.stringify(raw))
  assert.ok(parsed)
  const linked=linkDrawingShapes(parsed)
  assert.deepEqual(linked.shapes[2].link,['a','b'])
  assert.ok(linked.shapes[2].x>120)
  assert.ok(linked.shapes[2].x+linked.shapes[2].width<220)
  assert.equal(drawingNodeAt(linked,{x:20,y:10}),undefined)
  assert.equal(drawingNodeAt(linked,{x:70,y:50})?.id,'a')
  const moved=linkDrawingShapes({...linked,shapes:[{...from,x:500},...linked.shapes.slice(1)]})
  assert.equal(moved.shapes[2].flipX,true)
  assert.equal(linkDrawingShapes({...linked,shapes:linked.shapes.slice(1)}).shapes.length,1)
  assert.equal(parseDrawingScene({...raw,shapes:[{...raw.shapes[2],link:['a',42]}]}),null)
})
test('colored text cards and reverse lines keep their visual properties',()=>{
  const common={x:60,y:90,width:180,height:48,color:'#13232e',fill:'#ffde88',strokeWidth:2}
  const scene={...blankDrawing(),shapes:[
    {...common,id:'1',type:'text',text:'Split notes',fontSize:24,bold:false},
    {...common,id:'2',type:'line',flipX:true,flipY:true}
  ]}
  assert.deepEqual(parseDrawingScene(JSON.stringify(scene)),scene)
})
