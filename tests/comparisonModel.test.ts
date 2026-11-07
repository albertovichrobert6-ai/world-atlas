import test from 'node:test'
import assert from 'node:assert/strict'
import {
  average, calculateTotals, CRITERION_GROUPS, DEMO_COUNTRIES,
  comparisonBasis, groupAverages, topGaps, type CompareScore, type CriterionGroup,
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
  assert.equal(total.rankProvisional,false)
})

test('equal totals receive stable sequential ranks in comparison order', () => {
  const countries=['AA','BB'].map(code=>({code,name:code,category:'',experience:'never' as const}))
  const data:CompareScore[]=countries.flatMap(country=>CRITERION_GROUPS.flatMap(group=>group.criteria.map(criterion=>({countryCode:country.code,criterionId:criterion.id,data:{value:5,year:2025,sources:[]}}))))
  assert.deepEqual(calculateTotals(countries,data,{},0.5).map(total=>total.rank),[1,2])
})

test('top discrepancies are sorted by absolute gap', () => {
  const scores:CompareScore[]=['BR','US'].flatMap(countryCode=>['law','crime'].map(criterionId=>({countryCode,criterionId,data:{value:6,year:2025,sources:[]}})))
  const users={BR:{law:10,crime:0},US:{law:0,crime:10}}
  const gaps=topGaps(DEMO_COUNTRIES.slice(0,2),scores,users)
  assert.equal(gaps.length,3)
  assert.ok(Math.abs(gaps[0].gap)>=Math.abs(gaps[1].gap))
  assert.ok(Math.abs(gaps[1].gap)>=Math.abs(gaps[2].gap))
})

const pair=['AA','BB'].map(code=>({code,name:code,category:'',experience:'never' as const}))
const smallGroups:CriterionGroup[]=[{id:'a',title:'A',titleEn:'A',criteria:['a1','a2'].map(id=>({id,groupId:'a',label:id,labelEn:id,source:'test',sourceEn:'test'}))},{id:'b',title:'B',titleEn:'B',criteria:[{id:'b1',groupId:'b',label:'b1',labelEn:'b1',source:'test',sourceEn:'test'}]}]
const row=(countryCode:string,criterionId:string,value:number,year=2025):CompareScore=>({countryCode,criterionId,data:{value,year,sources:[]}})

test('different individual coverage cannot improve a country total; sections have equal weight',()=>{
  const data=[row('AA','a1',2),row('AA','a2',10),row('AA','b1',8),row('BB','a1',2),row('BB','b1',8)]
  const totals=calculateTotals(pair,data,{},.7,smallGroups)
  assert.deepEqual(totals.map(total=>total.dataTotal),[5,5])
  assert.deepEqual(totals.map(total=>total.dataCount),[3,2])
  assert.deepEqual(totals.map(total=>total.indexCount),[2,2])
  assert.deepEqual(totals.map(total=>total.rank),[1,2])
  const complete=[...data,row('BB','a2',10)]
  assert.deepEqual(calculateTotals(pair,complete,{},.7,smallGroups).map(total=>total.dataTotal),[7,7])
})

test('partial coverage retains provisional places while incompatible years stay out of the total',()=>{
  const data=[row('AA','a1',0),row('AA','a2',10),row('AA','b1',8),row('BB','a1',0),row('BB','a2',10,2020),row('BB','b1',8,2021)]
  const basis=comparisonBasis(pair,data,smallGroups)
  assert.deepEqual([...basis.criterionIds],['a1'])
  assert.equal(basis.sufficient,false)
  const totals=calculateTotals(pair,data,{},.7,smallGroups)
  assert.deepEqual(totals.map(total=>[total.dataTotal,total.rank,total.rankProvisional]),[[0,1,true],[0,2,true]])
})

test('an excluded section still displays its shared scores, including zero, without changing the index',()=>{
  const groups=structuredClone(smallGroups)
  groups[0].criteria.push({...groups[0].criteria[0],id:'a3'})
  const data=[row('AA','a1',0),row('AA','a2',10),row('AA','b1',8),row('BB','a1',0),row('BB','b1',8)]
  const basis=comparisonBasis(pair,data,groups)
  assert.deepEqual([...basis.indexCriterionIds],['b1'])
  assert.deepEqual(calculateTotals(pair,data,{},.7,groups).map(total=>total.dataTotal),[8,8])
  for(const country of pair){
    const summary=groupAverages(country,groups[0],data,{},basis.criterionIds)
    assert.deepEqual([summary.dataTotal,summary.dataCount,summary.eligibleCount,summary.dataBasis,summary.userTotal],[0,1,3,'shared',null])
  }
})

test('sections without shared years show available country values while no data total or rank is invented',()=>{
  const data=[row('AA','a1',4),row('BB','a1',8,2018)]
  const groups=[smallGroups[0]],basis=comparisonBasis(pair,data,groups)
  assert.equal(basis.criterionIds.size,0)
  assert.deepEqual(calculateTotals(pair,data,{},.7,groups).map(total=>[total.dataTotal,total.final,total.rank]),[[null,null,null],[null,null,null]])
  const summary=groupAverages(pair[0],groups[0],data,{},basis.criterionIds)
  assert.deepEqual([summary.dataTotal,summary.dataCount,summary.dataBasis],[4,1,'available'])
  assert.equal(groupAverages(pair[0],groups[0],[],{},basis.criterionIds).dataTotal,null)
})

test('personal-only totals receive provisional places rather than pretending to be complete source rankings',()=>{
  const totals=calculateTotals(pair,[],{AA:{a1:8},BB:{a1:4}},.7,smallGroups)
  assert.deepEqual(totals.map(total=>[total.dataTotal,total.final,total.rank,total.rankProvisional]),[[null,8,1,true],[null,4,2,true]])
})

test('context-only sources do not change the common index but count as available raw information',()=>{
  const groups=structuredClone(smallGroups)
  groups[1].criteria.push({id:'info',groupId:'b',label:'Info',labelEn:'Info',source:'test',sourceEn:'test',indexEligible:false})
  const data=pair.flatMap(country=>[row(country.code,'a1',4),row(country.code,'a2',8),row(country.code,'b1',6),{countryCode:country.code,criterionId:'info',data:{value:null,year:2025,sources:[{name:'source',value:30}]}}])
  const totals=calculateTotals(pair,data,{},.7,groups)
  assert.deepEqual(totals.map(total=>[total.dataTotal,total.dataCount,total.indexCount]),[[6,4,3],[6,4,3]])
})

test('matching scores do not consume space in the discrepancy strip', () => {
  const country=DEMO_COUNTRIES[0]
  const data:CompareScore[]=[{countryCode:country.code,criterionId:'crime',data:{value:6,year:2023,sources:[]}}]
  assert.deepEqual(topGaps([country],data,{[country.code]:{crime:6}}),[])
})
