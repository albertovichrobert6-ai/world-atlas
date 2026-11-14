import test from 'node:test'
import assert from 'node:assert/strict'
import { cartesianLayout, readChartSettings, ringSlices, selectChartPlaces, type ChartPlace } from '../src/chartModel.ts'

const places:ChartPlace[]=[0,3,3.5,4,6,6.6,7,10].map((score,index)=>({id:String(index),name:`Place ${index}`,country:'AT',lon:0,lat:0,category:'test',note:'',score,favorite:index===2}))
test('chart settings preserve old views, selections and disabled labels without accepting malformed preferences',()=>{
  const saved=readChartSettings({type:'column3d',showNames:false,showValues:false,categoryColors:false,visibleIds:['a','a','b',null],sort:'invalid',filter:'invalid'})
  assert.equal(saved.type,'column3d');assert.equal(saved.showNames,false);assert.equal(saved.showValues,false);assert.equal(saved.categoryColors,false)
  assert.deepEqual(saved.visibleIds,['a','b']);assert.equal(saved.sort,'saved');assert.equal(saved.filter,'all')
  assert.equal(readChartSettings(null).type,'bar');assert.deepEqual(readChartSettings({visibleIds:[]}).visibleIds,[])
})
test('chart filters include fractional ratings without gaps, retain zero and respect selected countries',()=>{
  const select=(filter:string)=>selectChartPlaces(places,readChartSettings({filter})).map(place=>place.score)
  assert.deepEqual(select('low'),[0,3,3.5]);assert.deepEqual(select('mid'),[4,6,6.6]);assert.deepEqual(select('high'),[7,10]);assert.deepEqual(select('favorites'),[3.5])
  assert.deepEqual(selectChartPlaces(places,readChartSettings({visibleIds:[]})),[])
  assert.deepEqual(selectChartPlaces(places,readChartSettings({visibleIds:['0','3','7'],sort:'high'})).map(place=>place.score),[10,4,0])
  assert.deepEqual(places.map(place=>place.score),[0,3,3.5,4,6,6.6,7,10])
})
test('many-country charts retain label spacing and use available height rather than scaling text to fit',()=>{
  const compact=cartesianLayout(42,1400,104,true), large=cartesianLayout(42,1400,650,true)
  assert.ok(compact.slot>=116);assert.ok(compact.width>1400);assert.ok(compact.plotHeight>=30);assert.deepEqual(compact.ticks,[0,5,10])
  assert.equal(large.slot,compact.slot);assert.ok(large.plotHeight>550);assert.equal(large.ticks.length,6)
  assert.equal(cartesianLayout(2,1000,300,true).width,1000);assert.ok(Number.isFinite(cartesianLayout(0,0,0,true).plotHeight))
})
test('ring slices represent real shares and do not invent values when every rating is zero',()=>{
  const slices=ringSlices([places[0],places[3],places[4]])
  assert.deepEqual(slices.map(slice=>slice.fraction),[0,.4,.6]);assert.deepEqual(slices.map(slice=>slice.offset),[0,0,.4])
  const empty=ringSlices([{...places[0],score:0},{...places[1],score:0}]);assert.ok(empty.every(slice=>slice.fraction===0&&slice.offset===0))
})

test("category filtering combines with ratings and keeps matching zero values",()=>{
  const input=[{...places[0],category:"new"},{...places[3],category:"other"},{...places[7],category:"new"}]
  assert.deepEqual(selectChartPlaces(input,readChartSettings({categoryFilter:"new"})).map(p=>p.score),[0,10])
  assert.deepEqual(selectChartPlaces(input,readChartSettings({categoryFilter:"new",filter:"high"})).map(p=>p.score),[10])
})
