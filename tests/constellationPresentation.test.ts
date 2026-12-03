import test from 'node:test'
import assert from 'node:assert/strict'
import {constellationEntrance, constellationEntrancePlan, constellationEntrancePoint, constellationOpeningStep} from '../src/constellationEntrance'
import {placeConstellationCaptions} from '../src/constellationLabels'

test('opening propagates through existing links, with parents visible before their children',()=>{
  const edges=[{source:'a',target:'b'},{source:'b',target:'c'},{source:'c',target:'d'},{source:'d',target:'a'},{source:'e',target:'f'}]
  const plan=constellationEntrancePlan(['a','b','c','d','e','f','g'],edges)
  assert.equal(plan.size,7)
  for(const [id,step] of plan){
    if(!step.parentId)continue
    assert.ok(edges.some(e=>e.source===id&&e.target===step.parentId||e.target===id&&e.source===step.parentId))
    const parent=plan.get(step.parentId)!
    assert.ok(step.delay>parent.delay)
    assert.ok(constellationEntrance(step.delay,parent.delay).opacity>0)
  }
  const parent={x:80,y:30},target={x:200,y:100}
  assert.deepEqual(constellationEntrancePoint(target,parent,0),parent)
  assert.deepEqual(constellationEntrancePoint(target,parent,1),target)
  assert.deepEqual(constellationEntrancePoint(target,parent,.5),{x:140,y:65})
})

test('opening keeps its regular frame timing and resumes from a nearby step after a stalled frame',()=>{
  assert.equal(constellationOpeningStep(1000/60),1000/60)
  assert.equal(constellationOpeningStep(1000/30),1000/30)
  const resumed=constellationEntrance(100+constellationOpeningStep(560),0)
  assert.deepEqual(resumed,constellationEntrance(150,0))
  assert.equal(resumed.labelOpacity,0)
  assert.equal(constellationEntrance(1350,0).progress,1)
})

test('all country names remain present and inside short, half and full panels at every zoom',()=>{
  for(const height of [114,190,430,800])for(const scale of [.05,.45,4]){
    const items=Array.from({length:46},(_,i)=>{
      const group=i%5,angle=Math.floor(i/5)*Math.PI*2/10
      return {id:String(i),x:679+(group*250-500+Math.cos(angle)*90)*Math.min(1,scale/.45),y:height/2+Math.sin(angle)*Math.min(height*.28,90)*Math.min(1,scale/.45),radius:Math.min(7*scale,height/8),width:40+i%6*8,height:12+i%3*6}
    })
    const labels=placeConstellationCaptions(items,1358,height)
    assert.equal(labels.size,46,`${height} / ${scale}: no dropped names`)
    for(const r of labels.values())assert.ok(r.x>=0&&r.y>=0&&r.x+r.width<=1358&&r.y+r.height<=height)
    const next=placeConstellationCaptions(items,1358,height)
    assert.equal(next.size,46)
  }
})

test('captions follow their own bubbles directly without detached callouts',()=>{
  const items=Array.from({length:12},(_,i)=>({id:String(i),x:100+i*30,y:90,radius:7,width:65,height:14}))
  const labels=placeConstellationCaptions(items,600,190)
  for(const item of items){
    const caption=labels.get(item.id)!
    assert.equal(caption.x+caption.width/2,item.x)
    assert.equal(caption.y,item.y+item.radius+5)
  }
  const moved=placeConstellationCaptions(items.map(n=>({...n,x:n.x+10,y:n.y+4})),600,190)
  for(const item of items){
    assert.equal(moved.get(item.id)!.x-labels.get(item.id)!.x,10)
    assert.equal(moved.get(item.id)!.y-labels.get(item.id)!.y,4)
  }
})

test('the opening traverses large groups without accumulating seconds of delay',()=>{
  const ids=Array.from({length:250},(_,index)=>String(index))
  const edges=ids.slice(1).map((target,index)=>({source:ids[index],target}))
  const plan=constellationEntrancePlan(ids,edges)
  assert.equal(plan.size,250)
  assert.ok(plan.get('249')!.delay<=540)
  assert.ok(plan.get('120')!.delay>plan.get('119')!.delay)
})
