import test from 'node:test'
import assert from 'node:assert/strict'
import { additionMosaic, additionTimeline, cartesianLayout, chartPlaceFilter, groupTimeline, ratingRing, readChartSettings, selectChartPlaces, type ChartPlace } from '../src/chartModel.ts'
import { mergePlaceAdditionDates } from '../src/placeAddedAt.ts'
import { completePlaceActivity, readPlaceActivity, recordPlaceActivity } from '../src/placeActivity.ts'
import { createWorkspaceStorage } from '../src/workspaceModel.ts'
import { activityBalances, dayStamp, monthPeriod } from '../src/timelinePeriod.ts'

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
  const removed=recordPlaceActivity(added,[legacy,undated,modified],[],{id:'remove',at:stamp(19,11)})
  const readded=recordPlaceActivity(removed,[],[{...modified,score:2}],{id:'readd',at:stamp(20,9)})
  const restored=readPlaceActivity(JSON.parse(JSON.stringify(readded)),name=>name)
  const timeline=groupTimeline(restored,'oldest')
  assert.deepEqual(timeline.days.map(day=>[day.date.getDate(),day.entries.map(event=>event.kind)]),[
    [14,['added']], [18,['added']], [19,['removed','removed','removed']], [20,['added']],
  ])
  assert.equal(timeline.estimated,true)
  assert.equal(timeline.undated[0].place.id,undated.id)
  assert.equal(new Set(restored.map(event=>event.id)).size,7)
  const matches=chartPlaceFilter(readChartSettings({visibleIds:[current.id],categoryFilter:'changed',filter:'high'}))
  assert.deepEqual(restored.filter(event=>matches(event.place)).map(event=>[event.kind,event.place.score,event.place.note]),[
    ['added',9,''],['removed',9,''],
  ])
})

test('bulk removal erases same-day additions by place ID while retaining unrelated and uncertain activity',()=>{
  const stamp=(day:number,hour:number)=>new Date(2026,10,day,hour).toISOString()
  const old={...places[0],addedAt:stamp(17,23)}
  const temporary=places[1]
  const estimated={...places[2],addedAt:stamp(18,9),addedAtEstimated:true}
  const undated=places[3]
  const before=[old,estimated,undated]
  const saved=[...before,temporary]
  const added=recordPlaceActivity([],before,saved,{id:'add',at:stamp(18,0)})
  const removed=recordPlaceActivity(added,saved,[],{id:'bulk',at:stamp(18,11)})
  assert.deepEqual(removed.map(event=>[event.kind,event.place.id]),[
    ['added',old.id],['added',estimated.id],['added',undated.id],
    ['removed',old.id],['removed',estimated.id],['removed',undated.id],
  ])
  const again=recordPlaceActivity(removed,[],[temporary],{id:'again',at:stamp(18,12)})
  assert.deepEqual(again.filter(event=>event.place.id===temporary.id).map(event=>event.kind),['added'])
  assert.deepEqual(recordPlaceActivity(again,[temporary],[],{id:'again-remove',at:stamp(18,12)}),removed)
})

test('reading older journals removes repeated same-day toggles without losing the original addition',()=>{
  const stamp=(day:number,hour:number)=>new Date(2026,10,day,hour).toISOString()
  const make=(id:string,kind:'added'|'removed',index:number,day:number,hour:number)=>({
    id,kind,place:{...places[index],addedAt:stamp(day,hour)},
  })
  const journal=[
    make('first-add','added',0,17,23),
    make('old-remove','removed',0,18,0),
    make('same-day-add','added',0,18,1),
    make('other-add','added',1,18,2),
    make('same-day-remove','removed',0,18,3),
    make('final-add','added',0,18,4),
  ]
  const clean=readPlaceActivity(JSON.parse(JSON.stringify(journal)),name=>name)
  assert.deepEqual(clean.map(event=>event.id),['first-add','other-add'])
  assert.deepEqual(readPlaceActivity(clean,name=>name),clean)
})

test('a country returned the same day keeps its original date across IDs and localized names',()=>{
  const stamp=(day:number,hour:number)=>new Date(2026,10,day,hour).toISOString()
  const original={...places[0],name:'',country:'Austria',addedAt:stamp(17,12)}
  const returned={...original,id:'new-at',country:'Австрия',addedAt:stamp(18,13),score:9}
  const gone=recordPlaceActivity([],[original],[],{id:'delete',at:stamp(18,10)})
  const restored=recordPlaceActivity(gone,[],[returned],{id:'return',at:stamp(18,13)})
  assert.deepEqual(restored.map(({kind,place})=>[kind,place.id,place.addedAt,place.score]),[
    ['added',returned.id,original.addedAt,9],
  ])
  assert.deepEqual(completePlaceActivity(restored,[returned]),restored)
  const goneAgain=recordPlaceActivity(restored,[returned],[],{id:'delete-again',at:stamp(18,15)})
  assert.deepEqual(goneAgain.map(({kind,place})=>[kind,place.addedAt]),[
    ['added',original.addedAt],['removed',stamp(18,15)],
  ])
  const nextDay=recordPlaceActivity(gone,[],[returned],{id:'next-day',at:stamp(19,10)})
  assert.deepEqual(nextDay.map(event=>event.kind),['added','removed','added'])
  const otherCountry=recordPlaceActivity(gone,[],[{...returned,country:'Germany'}],{id:'other',at:stamp(18,13)})
  assert.deepEqual(otherCountry.map(event=>event.kind),['added','removed','added'])
  const city=recordPlaceActivity(gone,[],[{...returned,name:'Vienna'}],{id:'city',at:stamp(18,13)})
  assert.deepEqual(city.map(event=>event.kind),['added','removed','added'])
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

test('daily totals include the entire journal and carry through dates without activity',()=>{
  const date=(day:number)=>new Date(2025,10,day,13)
  const first=recordPlaceActivity([],[],places.slice(0,3),{id:'first',at:date(14).toISOString()})
  const mixed=recordPlaceActivity(first,places.slice(0,3),[places[1],places[2],places[3],places[4]],{id:'mixed',at:date(16).toISOString()})
  const removed=recordPlaceActivity(mixed,[places[1],places[2],places[3],places[4]],places.slice(2,5),{id:'removed',at:date(18).toISOString()})
  const balance=activityBalances(removed,3)
  assert.deepEqual([13,14,15,16,17,18,19].map(day=>balance(dayStamp(date(day))).total),[0,3,3,4,4,3,3])

  const undated=completePlaceActivity(removed,[places[5]])
  const approximate=activityBalances(undated,4)
  assert.deepEqual(approximate(dayStamp(date(15))),{total:4,approximate:true})
  assert.deepEqual(approximate(dayStamp(new Date())),{total:4,approximate:false})
  const month=monthPeriod(new Date(2024,1,11))
  assert.deepEqual([new Date(month.start).getDate(),new Date(month.end).getDate()],[1,29])
})

test('the mark timeline follows category presence for an existing country record', () => {
  const unmarked = { ...places[0], category: '', favorite: true, note: 'Keep this note' }
  const marked = { ...unmarked, category: 'test' }
  assert.deepEqual(completePlaceActivity([], [unmarked]), [])

  const added = recordPlaceActivity([], [unmarked], [marked], { id: 'mark', at: '2026-11-18T10:00:00Z' })
  assert.deepEqual(added.map(event => event.kind), ['added'])
  const removed = recordPlaceActivity(added, [marked], [unmarked], { id: 'unmark', at: '2026-11-19T10:00:00Z' })
  assert.deepEqual(removed.map(event => event.kind), ['added', 'removed'])
  assert.equal(completePlaceActivity(removed, [unmarked]).at(-1)?.place.category, 'test')
})
