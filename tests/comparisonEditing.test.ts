import test from 'node:test'
import assert from 'node:assert/strict'
import { comparisonRatingActions, moveById, replaceComparisonCountries, resetComparisonRatings, restoreComparisonRatings, transferCriterion, updateComparisonRating, type RatingReset } from '../src/comparisonEditing.ts'
import { MAX_COMPARISON_COUNTRIES } from '../src/comparisonLimits.ts'
import { calculateTotals, CRITERION_GROUPS, type CompareScore, type CompareCountry, type UserScore } from '../src/comparisonModel.ts'

test('section and full resets are reversible independently, preserving notes and zero ratings',()=>{
  const countries:CompareCountry[]=['AT','US'].map(code=>({code,name:code,category:'',experience:'never'}))
  const economyCriterion=CRITERION_GROUPS.find(group=>group.id==='economy')!.criteria[0].id
  const state={
    countries,groups:CRITERION_GROUPS,trust:.7,
    users:{AT:{crime:{value:0,note:'Keep this note',updatedAt:'before'},[economyCriterion]:6},US:{crime:9}} as Record<string,Record<string,UserScore|number>>,
    ratingResets:[] as RatingReset[],
  }
  const section=resetComparisonRatings(state,'institutions','reset')
  assert.deepEqual(section.users.AT.crime,{value:null,note:'Keep this note',updatedAt:'reset'})
  assert.equal(section.users.US,undefined)
  assert.equal(section.users.AT[economyCriterion],6)
  assert.deepEqual(comparisonRatingActions(section,'institutions'),{canReset:false,canRestore:true})
  const full=resetComparisonRatings(section,null,'reset')
  assert.equal(full.users.AT[economyCriterion],undefined)
  const restored=restoreComparisonRatings(full,null,'restored')
  assert.equal(restored.users.AT.crime?.value,null)
  assert.deepEqual(restored.users.AT[economyCriterion],{value:6,note:undefined,updatedAt:'restored'})
  const revised=updateComparisonRating(restored,'US','crime',7,'New note','edited')
  const final=restoreComparisonRatings(revised,'institutions','restored')
  assert.deepEqual(final.users.AT.crime,{value:0,note:'Keep this note',updatedAt:'restored'})
  assert.deepEqual(final.users.US.crime,{value:7,note:'New note',updatedAt:'edited'})
  assert.deepEqual(final.ratingResets,[])
  assert.equal(final.trust,.7)
})

test('comparison admits six distinct countries and drops excluded ratings beyond the limit', () => {
  const countries: CompareCountry[] = ['AT','US','BR','FR','KZ','CA','AU'].map(code=>({code,name:code,category:'',experience:'visited'}))
  const state = { countries:countries.slice(0,5), users:{AT:{crime:{value:8,note:'Keep',updatedAt:'now'}},AU:{crime:{value:2,note:'Discard',updatedAt:'now'}}}, trust:.7 }
  const next = replaceComparisonCountries(state,[countries[0],countries[0],...countries.slice(1)])
  assert.equal(MAX_COMPARISON_COUNTRIES,6)
  assert.deepEqual(next.countries.map(country=>country.code),['AT','US','BR','FR','KZ','CA'])
  assert.equal(next.countries[5].experience,'never')
  assert.equal(next.users.AT.crime.note,'Keep')
  assert.equal(next.users.AU,undefined)
  assert.equal(next.trust,.7)
})

test('reordering preserves items and cannot move beyond a boundary',()=>{
  const items=[{id:'a'},{id:'b'},{id:'c'}]
  const moved=moveById(items,'b',-1)
  assert.deepEqual(moved.map(item=>item.id),['b','a','c'])
  assert.equal(moved[0],items[1])
  assert.deepEqual(items.map(item=>item.id),['a','b','c'])
  assert.equal(moveById(items,'a',-1),items)
  assert.equal(moveById(items,'c',1),items)
  assert.equal(moveById(items,'missing',1),items)
})

test('removing a country clears all its ratings and notes; readding starts with no experience',()=>{
  const at={code:'AT',name:'Austria',category:'',experience:'lived' as const}
  const us={code:'US',name:'USA',category:'',experience:'visited' as const}
  const state={countries:[at,us],users:{AT:{crime:{value:9,note:'Remove me',updatedAt:'now'},custom:4},US:{crime:{value:5,note:'Keep me',updatedAt:'now'}},BR:{crime:8}},trust:.7}
  const removed=replaceComparisonCountries(state,[us])
  assert.deepEqual(Object.keys(removed.users),['US'])
  assert.equal(removed.users.US,state.users.US)
  assert.equal(removed.countries[0].experience,'visited')
  const readded=replaceComparisonCountries(removed,[us,at])
  assert.equal(readded.countries[1].experience,'never')
  assert.equal(readded.users.AT,undefined)
  assert.equal(readded.trust,.7)
  assert.equal(state.users.AT.crime.note,'Remove me')
})

test('category replacement preserves retained countries and resets excluded or newly selected countries',()=>{
  const at={code:'AT',name:'Austria',category:'',experience:'lived' as const}
  const us={code:'US',name:'USA',category:'',experience:'visited' as const}
  const br={code:'BR',name:'Brazil',category:'',experience:'lived' as const}
  const state={countries:[at,us],users:{AT:{crime:8},US:{crime:6},BR:{crime:5}}}
  const selected=replaceComparisonCountries(state,[at,br])
  assert.deepEqual(selected.countries.map(country=>country.experience),['lived','never'])
  assert.deepEqual(Object.keys(selected.users),['AT'])
  const restored=replaceComparisonCountries(selected,[at,us])
  assert.equal(restored.users.US,undefined)
  assert.equal(restored.countries[1].experience,'never')
})

test('moving a criterion changes its section while preserving IDs, source, ratings and totals',()=>{
  const groups=structuredClone(CRITERION_GROUPS)
  const country={code:'AT',name:'Austria',category:'',experience:'never' as const}
  const data:CompareScore[]=[{countryCode:'AT',criterionId:'crime',data:{value:9.8,year:2023,sources:[]}}]
  const users={AT:{crime:{value:7,note:'Keep this note',updatedAt:'2026-11-04T12:00:00Z'}}}
  const before=calculateTotals([country],data,users,.7,groups)
  const moved=transferCriterion(groups,'institutions','economy','crime')
  assert.ok(!moved[0].criteria.some(criterion=>criterion.id==='crime'))
  const criterion=moved[1].criteria.find(item=>item.id==='crime')!
  assert.equal(criterion.groupId,'economy')
  assert.equal(criterion.source,groups[0].criteria.find(item=>item.id==='crime')!.source)
  assert.equal(moved.flatMap(group=>group.criteria).filter(item=>item.id==='crime').length,1)
  assert.deepEqual(calculateTotals([country],data,users,.7,moved),before)
  assert.equal(users.AT.crime.note,'Keep this note')
  assert.equal(transferCriterion(groups,'institutions','missing','crime'),groups)
  assert.equal(transferCriterion(groups,'institutions','institutions','crime'),groups)
})
