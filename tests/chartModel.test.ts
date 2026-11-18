import test from 'node:test'
import assert from 'node:assert/strict'
import { additionMosaic, additionTimeline, cartesianLayout, chartPlaceFilter, groupTimeline, ratingRing, readChartSettings, selectChartPlaces, type ChartPlace } from '../src/chartModel.ts'
import { mergePlaceAdditionDates } from '../src/placeAddedAt.ts'
import { completePlaceActivity, readPlaceActivity, recordPlaceActivity } from '../src/placeActivity.ts'
import { createWorkspaceStorage } from '../src/workspaceModel.ts'

const places:ChartPlace[]=[0,3,3.5,4,6,6.6,7,10].map((score,index)=>({id:String(index),name:`Place ${index}`,country:'AT',lon:0,lat:0,category:'test',note:'',score,favorite:index===2}))
test('chart settings preserve old views, selections and disabled labels without accepting malformed preferences',()=>{
  const saved=readChartSettings({type:'column3d',showNames:false,showValues:false,categoryColors:false,visibleIds:['a','a','b',null],sort:'invalid',filter:'invalid'})
  assert.equal(saved.type,'column3d');assert.equal(saved.showNames,false);assert.equal(saved.showValues,false);assert.equal(saved.categoryColors,false)
  assert.deepEqual(saved.visibleIds,['a','b']);assert.equal(saved.sort,'saved');assert.equal(saved.filter,'all')
  assert.equal(readChartSettings(null).type,'bar');assert.deepEqual(readChartSettings({visibleIds:[]}).visibleIds,[])
  assert.equal(readChartSettings({type:'column'}).type,'bar')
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
test('the ring groups country tiles, calculates independent category averages and keeps zero ratings',()=>{
  const ring=ratingRing([places[0],{...places[3],category:'other'},places[4],{...places[1],category:'zero',score:0}])
  assert.equal(ring.mean,2.5)
  assert.deepEqual(ring.sectors.map(({category,mean,tiles})=>[category,mean,tiles.map(tile=>tile.rating)]),[
    ['test',3,[0,6]], ['other',4,[4]], ['zero',0,[0]],
  ])
  assert.ok(ring.sectors.every(({start,end,tiles})=>tiles.every(tile=>tile.angle>start&&tile.angle<end)))
  assert.ok(ring.sectors[0].end<ring.sectors[1].start)
  assert.deepEqual(ratingRing([]),{mean:0,sectors:[]})
})

test("category filtering combines with ratings and keeps matching zero values",()=>{
  const input=[{...places[0],category:"new"},{...places[3],category:"other"},{...places[7],category:"new"}]
  assert.deepEqual(selectChartPlaces(input,readChartSettings({categoryFilter:"new"})).map(p=>p.score),[0,10])
  assert.deepEqual(selectChartPlaces(input,readChartSettings({categoryFilter:"new",filter:"high"})).map(p=>p.score),[10])
})

test('timeline groups additions by local day and time, preserves collisions and keeps old undated entries',()=>{
  const stamp=(day:number,hour:number,minute:number)=>new Date(2026,10,day,hour,minute).toISOString()
  const input=[{...places[0],addedAt:stamp(12,0,7)}, {...places[1],addedAt:stamp(11,23,59)},
    {...places[2],addedAt:stamp(12,0,12),addedAtEstimated:true}, places[3], {...places[4],addedAt:'invalid'}]
  const newest=additionTimeline(input,'newest')
  assert.deepEqual(newest.days.map(day=>day.date.getDate()),[12,11])
  assert.deepEqual(newest.days[0].entries.map(entry=>entry.place.id),['0','2'])
  assert.equal(newest.days[1].entries[0].time?.getMinutes(),59)
  assert.deepEqual(newest.undated.map(entry=>entry.place.id),['3','4'])
  assert.equal(newest.estimated,true)
  assert.deepEqual(additionTimeline(input,'oldest').days.map(day=>day.date.getDate()),[11,12])
})

test('a dense day mosaic displays all additions, grouped by category, across the available width',()=>{
  const entries=Array.from({length:150},(_,index)=>({place:{...places[0],id:String(index),category:String(index%3)}}))
  for (const columns of [6,30,100]) {
    const {tiles,rows}=additionMosaic(entries,columns,3)
    assert.equal(tiles.length,entries.length)
    assert.equal(new Set(tiles.map(({column,row})=>`${column}:${row}`)).size,entries.length)
    assert.ok(tiles.every(({column,row})=>column>=1&&column<=columns&&row>=1&&row<=rows))
    assert.deepEqual(tiles.filter((_,index)=>index%50===0).map(tile=>tile.place.category),['0','1','2'])
    assert.ok(tiles[0].column<columns*.25&&tiles.at(-1)!.column>=columns*.75)
  }
})

test('sync fills legacy dates without replacing local edits or downgrading a precise timestamp',()=>{
  const older='2026-10-21T10:00:00.000Z', newer='2026-11-18T17:30:00.000Z'
  const local:ChartPlace[]=[places[0], {...places[1],addedAt:newer}, {...places[2],addedAt:newer,addedAtEstimated:true}]
  const remote=local.map((place,index)=>({...place,note:'remote text',addedAt:older,addedAtEstimated:index!==2}))
  const merged=mergePlaceAdditionDates(local,remote)
  assert.deepEqual(merged.map(place=>[place.addedAt,place.addedAtEstimated]),[[older,true],[newer,undefined],[older,false]])
  assert.deepEqual(merged.map(place=>place.note),local.map(place=>place.note))
  assert.equal(mergePlaceAdditionDates(merged,remote),merged)
})

test('activity keeps initial additions, records bulk removals on their day and counts re-additions',()=>{
  const stamp=(day:number,hour:number)=>new Date(2026,10,day,hour).toISOString()
  const legacy={...places[0],addedAt:stamp(14,12),addedAtEstimated:true}
  const undated=places[1]
  const current={...places[2],addedAt:stamp(18,9)}
  const added=recordPlaceActivity([],[legacy,undated],[legacy,undated,current],{id:'add',at:stamp(18,9)})
  const modified={...current,category:'changed',score:9,note:'private note'}
  assert.equal(recordPlaceActivity(added,[legacy,undated,current],[legacy,undated,modified],{id:'edit',at:stamp(18,10)}),added)
  assert.equal(completePlaceActivity(added,[modified]).at(-1)?.place.score,9)
  const removed=recordPlaceActivity(added,[legacy,undated,modified],[],{id:'remove',at:stamp(18,11)})
  const readded=recordPlaceActivity(removed,[],[{...modified,score:2}],{id:'readd',at:stamp(19,9)})
  const restored=readPlaceActivity(JSON.parse(JSON.stringify(readded)),name=>name)
  const timeline=groupTimeline(restored,'oldest')
  assert.deepEqual(timeline.days.map(day=>[day.date.getDate(),day.entries.map(event=>event.kind)]),[
    [14,['added']], [18,['added','removed','removed','removed']], [19,['added']],
  ])
  assert.equal(timeline.estimated,true)
  assert.equal(timeline.undated[0].place.id,undated.id)
  assert.equal(new Set(restored.map(event=>event.id)).size,7)
  const matches=chartPlaceFilter(readChartSettings({visibleIds:[current.id],categoryFilter:'changed',filter:'high'}))
  assert.deepEqual(restored.filter(event=>matches(event.place)).map(event=>[event.kind,event.place.score,event.place.note]),[
    ['added',9,''],['removed',9,''],
  ])
})

test('workspaces restore only their own journal and legacy backups infer additions only',()=>{
  const values=new Map<string,string>()
  const local:Storage={get length(){return values.size},key:index=>[...values.keys()][index]??null,clear:()=>values.clear(),
    getItem:key=>values.get(key)??null,setItem:(key,value)=>{values.set(key,value)},removeItem:key=>{values.delete(key)}}
  const first=createWorkspaceStorage(local,'main'), second=createWorkspaceStorage(local,'ws-12345678-1234-1234-1234-123456789abc')
  const journal=recordPlaceActivity([],[places[0]],[],{id:'remove',at:'2026-11-19T09:00:00Z'})
  first.setItem('world-atlas-v1',JSON.stringify({places:[],placeActivity:journal}))
  second.setItem('world-atlas-v1',JSON.stringify({places:[places[1]]}))
  const restore=(raw:string)=>{const payload=JSON.parse(raw);return completePlaceActivity(readPlaceActivity(payload.placeActivity,name=>name),payload.places)}
  assert.deepEqual(restore(first.getItem('world-atlas-v1')!).map(event=>event.kind),['added','removed'])
  assert.deepEqual(restore(second.getItem('world-atlas-v1')!).map(event=>[event.kind,event.place.id]),[['added',places[1].id]])
})
