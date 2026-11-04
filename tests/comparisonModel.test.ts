import test from 'node:test'
import assert from 'node:assert/strict'
import {
  average, calculateTotals, CRITERION_GROUPS, DEMO_COUNTRIES,
  scoresForCountries, topGaps, type CompareScore,
} from '../src/comparisonModel.ts'

test('average ignores nulls and returns null when no values exist', () => {
  assert.equal(average([null,undefined]),null)
  assert.equal(average([null,2,4]),3)
})

test('empty data and user scores produce no total or rank', () => {
  const countries=DEMO_COUNTRIES.slice(0,2)
  const totals=calculateTotals(countries,[],{},0.5)
  assert.deepEqual(totals.map(total=>[total.dataTotal,total.userTotal,total.final,total.rank]),[
    [null,null,null,null],[null,null,null,null],
  ])
})

test('data-only totals remain usable when a country has no personal ratings', () => {
  const country={code:'AA',name:'A',category:'',experience:'never' as const}
  const data:CompareScore[]=CRITERION_GROUPS.flatMap(group=>group.criteria.map(criterion=>({countryCode:'AA',criterionId:criterion.id,data:{value:6,year:2025,sources:[]}})))
  const [total]=calculateTotals([country],data,{},0.3)
  assert.equal(total.dataTotal,6)
  assert.equal(total.userTotal,null)
  assert.equal(total.final,6)
  assert.equal(total.rank,1)
})

test('equal totals receive stable sequential ranks in comparison order', () => {
  const countries=['AA','BB'].map(code=>({code,name:code,category:'',experience:'never' as const}))
  const data:CompareScore[]=countries.flatMap(country=>CRITERION_GROUPS.flatMap(group=>group.criteria.map(criterion=>({countryCode:country.code,criterionId:criterion.id,data:{value:5,year:2025,sources:[]}}))))
  assert.deepEqual(calculateTotals(countries,data,{},0.5).map(total=>total.rank),[1,2])
})

test('top discrepancies are sorted by absolute gap', () => {
  const scores=scoresForCountries(['BR','US'])
  const users={BR:{safety:10,crime:0},US:{safety:0,crime:10}}
  const gaps=topGaps(DEMO_COUNTRIES.slice(0,2),scores,users)
  assert.equal(gaps.length,3)
  assert.ok(Math.abs(gaps[0].gap)>=Math.abs(gaps[1].gap))
  assert.ok(Math.abs(gaps[1].gap)>=Math.abs(gaps[2].gap))
})

test('matching scores do not consume space in the discrepancy strip', () => {
  const country=DEMO_COUNTRIES[0]
  const data:CompareScore[]=[{countryCode:country.code,criterionId:'crime',data:{value:6,year:2023,sources:[]}}]
  assert.deepEqual(topGaps([country],data,{[country.code]:{crime:6}}),[])
})
