import test from 'node:test'
import assert from 'node:assert/strict'
import { createComparisonSnapshot, mergeComparisonSnapshot, validateComparisonSnapshot } from '../src/comparisonSnapshot.ts'
import { fetchComparisonSnapshot } from '../src/comparisonClient.ts'
import { CRITERION_GROUPS, type CompareScore } from '../src/comparisonModel.ts'

const now=new Date('2026-11-12T00:00:00Z')
function fixture(countries=['AX','AD']) {
  const source={name:'Official source',value:50,year:2025,loadedAt:'2026-11-11T00:00:00Z',observationType:'reported' as const}
  const scores:CompareScore[]=countries.flatMap(countryCode=>CRITERION_GROUPS.flatMap(group=>group.criteria.map(criterion=>({countryCode,criterionId:criterion.id,data:{value:0,year:2025,sources:[source],yearCandidates:[{value:0,year:2025,sources:[source]}],availability:'available' as const}}))))
  return createComparisonSnapshot(countries,scores,{checkedAt:now.toISOString(),status:'ready',refreshing:false},now)
}

test('complete snapshots validate independently of country order and preserve real zero',()=>{
  const snapshot=fixture()
  assert.equal(validateComparisonSnapshot(snapshot,['AD','AX'],now),snapshot)
  assert.equal(snapshot.scores[0].data!.value,0)
  assert.equal(snapshot.scores.length,60)
})

test('invalid successful responses cannot replace a complete matrix',()=>{
  for(const mutate of [
    (s:any)=>{s.scores=[]}, (s:any)=>{s.scores.pop()}, (s:any)=>{s.scores[0]=s.scores[1]},
    (s:any)=>{s.countries=['AX','AX']}, (s:any)=>{s.countries=['AX','ZZ']}, (s:any)=>{s.complete=false},
    (s:any)=>{s.methodVersion=99}, (s:any)=>{s.catalogVersion=0}, (s:any)=>{s.generatedAt='invalid'},
    (s:any)=>{s.generatedAt='2027-01-01'}, (s:any)=>{s.scores[0].data.value=NaN},
    (s:any)=>{s.scores[0].data.yearCandidates[0].sources[0].observationType='forecast'},
    (s:any)=>{s.scores[0].data.yearCandidates[0].sources[0].publicationStatus='not_applicable'},
    (s:any)=>{s.scores[0].data.yearCandidates.push(s.scores[0].data.yearCandidates[0])},
    (s:any)=>{s.scores[0].data.availability='unknown'},
  ]){
    const snapshot=fixture();mutate(snapshot)
    assert.throws(()=>validateComparisonSnapshot(snapshot,['AX','AD'],now))
  }
  assert.throws(()=>validateComparisonSnapshot([],['AX','AD'],now))
})

test('temporary source gaps retain previous observations and authoritative gaps replace them',()=>{
  const old=fixture(),next=fixture()
  next.scores[0].data={value:null,year:0,sources:[],yearCandidates:[],availability:'temporarily_unavailable'}
  const merged=mergeComparisonSnapshot(old.scores,next)
  assert.equal(merged.scores[0].data!.value,0)
  assert.equal(merged.scores[1],next.scores[1])
  next.scores[0].data.availability='not_published'
  assert.equal(mergeComparisonSnapshot(old.scores,next).scores[0].data!.value,null)
  assert.equal(old.scores[0].data!.value,0)
})

test('snapshot transport rejects HTTP errors empty bodies and truncated JSON',async()=>{
  const controller=new AbortController()
  for(const response of [new Response('{}',{status:503}),Response.json([]),new Response('{"version":1')]){
    await assert.rejects(fetchComparisonSnapshot(['AX','AD'],controller.signal,async()=>response))
  }
  const snapshot=fixture()
  const loaded=await fetchComparisonSnapshot(snapshot.countries,controller.signal,async(_input,init)=>{
    assert.equal(init?.signal,controller.signal)
    assert.equal(init?.cache,'no-store')
    return Response.json(snapshot)
  })
  assert.deepEqual(loaded,snapshot)
})
