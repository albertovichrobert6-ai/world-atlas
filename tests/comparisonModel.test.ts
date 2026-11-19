import test from 'node:test'
import assert from 'node:assert/strict'
import {
  average, calculateTotals, CRITERION_GROUPS, DEMO_COUNTRIES,
  comparisonBasis, countryCoverage, groupAverages, resolveComparisonScores, topGaps, type CompareScore, type CriterionGroup,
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
  const [total]=calculateTotals([country],data,{},1)
  assert.equal(total.dataTotal,6)
  assert.equal(total.userTotal,null)
  assert.equal(total.final,6)
  assert.equal(total.rank,1)
  assert.equal(total.rankProvisional,false)
})

test('equal totals receive stable sequential ranks in comparison order', () => {
  const countries=['AA','BB'].map(code=>({code,name:code,category:'',experience:'never' as const}))
  const data:CompareScore[]=countries.flatMap(country=>CRITERION_GROUPS.flatMap(group=>group.criteria.map(criterion=>({countryCode:country.code,criterionId:criterion.id,data:{value:5,year:2025,sources:[]}}))))
  assert.deepEqual(calculateTotals(countries,data,{AA:{crime:5},BB:{crime:5}},0.5).map(total=>total.rank),[1,2])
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
  const totals=calculateTotals(pair,data,{},1,smallGroups)
  assert.deepEqual(totals.map(total=>total.dataTotal),[5,5])
  assert.deepEqual(totals.map(total=>total.dataCount),[3,2])
  assert.deepEqual(totals.map(total=>total.indexCount),[2,2])
  assert.deepEqual(totals.map(total=>total.rank),[1,2])
  const complete=[...data,row('BB','a2',10)]
  assert.deepEqual(calculateTotals(pair,complete,{},.7,smallGroups).map(total=>total.dataTotal),[7,7])
})

test('insufficient shared years retain independent preliminary totals without places',()=>{
  const data=[row('AA','a1',0),row('AA','a2',10),row('AA','b1',8),row('BB','a1',0),row('BB','a2',10,2020),row('BB','b1',8,2021)]
  const basis=comparisonBasis(pair,data,smallGroups)
  assert.deepEqual([...basis.criterionIds],['a1'])
  assert.equal(basis.sufficient,false)
  const totals=calculateTotals(pair,data,{},1,smallGroups)
  assert.deepEqual(totals.map(total=>[total.dataTotal,total.rank,total.rankProvisional,total.warning]),[[6.5,null,true,'low-shared-data'],[6.5,null,true,'low-shared-data']])
})

test('a country below the coverage threshold cannot shrink the sufficient participant basis',()=>{
  const groups=structuredClone(smallGroups)
  groups[0].criteria.push({...groups[0].criteria[0],id:'a3'})
  const data=[row('AA','a1',0),row('AA','a2',10),row('AA','b1',8),row('BB','a1',0),row('BB','b1',8)]
  const basis=comparisonBasis(pair,data,groups)
  assert.deepEqual([...basis.indexCriterionIds],['a1','a2','b1'])
  assert.deepEqual(calculateTotals(pair,data,{},1,groups).map(total=>[total.dataTotal,total.rank,total.warning]),[[6.5,1,null],[4,null,'low-data']])
  const summary=groupAverages(pair[1],groups[0],data,{})
  assert.deepEqual([summary.dataTotal,summary.dataCount,summary.eligibleCount,summary.lowCoverage],[0,1,3,true])
})

test('sections without shared years show available country values and preliminary totals',()=>{
  const data=[row('AA','a1',4),row('BB','a1',8,2018)]
  const groups=[smallGroups[0]],basis=comparisonBasis(pair,data,groups)
  assert.equal(basis.criterionIds.size,0)
  assert.deepEqual(calculateTotals(pair,data,{},1,groups).map(total=>[total.dataTotal,total.final,total.rank]),[[4,4,null],[8,8,null]])
  const summary=groupAverages(pair[0],groups[0],data,{},basis.criterionIds)
  assert.deepEqual([summary.dataTotal,summary.dataCount,summary.dataBasis],[4,1,'available'])
  assert.equal(groupAverages(pair[0],groups[0],[],{},basis.criterionIds).dataTotal,null)
})

test('personal rankings use entered ratings without requiring statistical coverage',()=>{
  const totals=calculateTotals(pair,[],{AA:{a1:0},BB:{a1:4}},0,smallGroups)
  assert.deepEqual(totals.map(total=>[total.dataTotal,total.final,total.rank,total.warning]),[[null,0,2,null],[null,4,1,null]])
})

test('Data ignores personal ratings and Equal computes a fifty-fifty score only with both inputs',()=>{
  const data=pair.flatMap(country=>[row(country.code,'a1',4),row(country.code,'a2',8),row(country.code,'b1',6)])
  const users={AA:{a1:2}}
  const original=calculateTotals(pair,data,{},1,smallGroups)
  const rated=calculateTotals(pair,data,users,1,smallGroups)
  assert.deepEqual(rated.map(total=>[total.final,total.rank,total.warning]),original.map(total=>[total.final,total.rank,total.warning]))
  assert.deepEqual(calculateTotals(pair,data,users,0,smallGroups).map(total=>[total.final,total.rank]),[[2,1],[null,null]])
  assert.deepEqual(calculateTotals(pair,data,users,0.5,smallGroups).map(total=>[total.final,total.rank]),[[4,1],[null,null]])
  assert.deepEqual(calculateTotals(pair,[],users,0.5,smallGroups).map(total=>total.final),[null,null])
  assert.deepEqual(calculateTotals(pair,[],users,1,smallGroups).map(total=>total.final),[null,null])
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

test('adding a territory without observations preserves other countries totals and medals',()=>{
  const territory={code:'IO',name:'British Indian Ocean Territory',category:'',experience:'never' as const}
  const data=pair.flatMap(country=>[row(country.code,'a1',4),row(country.code,'a2',8),row(country.code,'b1',6)])
  const before=calculateTotals(pair,data,{},1,smallGroups)
  const after=calculateTotals([territory,...pair],data,{},1,smallGroups)
  assert.deepEqual(after.slice(1),before)
  assert.equal(after[0].dataTotal,null)
  assert.equal(after[0].indexCount,0)
  assert.equal(after[0].rank,null)
  const withPersonal=calculateTotals([territory,...pair],data,{IO:{a1:10}},1,smallGroups)
  assert.equal(withPersonal[0].userTotal,10)
  assert.equal(withPersonal[0].final,null)
  assert.equal(withPersonal[0].rank,null)
})

test('standard coverage requires seventeen criteria and six half-covered sections',()=>{
  const selected=[['crime','law','stability'],['salary','work'],['life_expectancy','child_mortality','medicine'],['education','mean_schooling','expected_schooling'],['internet'],['electricity','water'],['ecology']].flat()
  const seventeen=[...selected.map(id=>row('AA',id,5)),row('AA','corruption',5),row('AA','government',5)]
  assert.deepEqual(countryCoverage('AA',seventeen),{scoredCount:17,eligibleCount:28,coveredGroups:6,groupCount:7,sufficient:true})
  assert.equal(countryCoverage('AA',seventeen.slice(1)).sufficient,false)
  const concentrated=CRITERION_GROUPS.slice(0,5).flatMap(group=>group.criteria.filter(criterion=>criterion.indexEligible!==false).map(criterion=>row('AA',criterion.id,5)))
  assert.equal(countryCoverage('AA',concentrated).coveredGroups,5)
  assert.ok(countryCoverage('AA',concentrated).scoredCount>=17)
  assert.equal(countryCoverage('AA',concentrated).sufficient,false)
})

test('one observation gives a preliminary figure and cannot erase other countries scores',()=>{
  const full=pair.flatMap(country=>CRITERION_GROUPS.flatMap(group=>group.criteria.map(criterion=>row(country.code,criterion.id,country.code==='AA'?6:8))))
  const sparse={code:'AX',name:'Åland Islands',category:'',experience:'never' as const}
  const empty={...sparse,code:'AQ',name:'Antarctica'}
  const after=calculateTotals([...pair,sparse,empty],[...full,row('AX','life_expectancy',9.6)],{},1)
  assert.deepEqual(after.slice(0,2),calculateTotals(pair,full,{},1))
  assert.deepEqual([after[2].final,after[2].rank,after[2].warning],[9.6,null,'low-data'])
  assert.deepEqual([after[3].final,after[3].rank,after[3].warning],[null,null,'no-current-data'])
  const blended=calculateTotals([sparse],[row('AX','life_expectancy',8)],{AX:{life_expectancy:4}},.7)[0]
  assert.equal(blended.final,6.8)
  assert.equal(blended.rank,null)
})

test('category warnings use the sixty percent boundary',()=>{
  for(const [count,total,low] of [[1,2,true],[1,3,true],[2,5,true],[3,5,false],[4,5,false]] as const){
    const group={...smallGroups[0],criteria:Array.from({length:total},(_,index)=>({...smallGroups[0].criteria[0],id:`c${index}`}))}
    const summary=groupAverages(pair[0],group,group.criteria.slice(0,count).map(criterion=>row('AA',criterion.id,0)),{})
    assert.equal(summary.lowCoverage,low)
    assert.equal(summary.availableCount,count)
    assert.equal(summary.dataTotal,0)
  }
})

test('year alignment excludes sparse participants before selecting common years',()=>{
  const all=pair.flatMap(country=>CRITERION_GROUPS.flatMap(group=>group.criteria.filter(criterion=>criterion.indexEligible!==false).map(criterion=>{
    const entry=row(country.code,criterion.id,country.code==='AA'?6:8)
    entry.data!.yearCandidates=[{value:entry.data!.value!,year:2025,sources:[]},{value:4,year:2024,sources:[]}]
    return entry
  })))
  const sparse={...pair[0],code:'AX'}
  const data=[...all,row('AX','life_expectancy',9,2022)]
  const resolved=resolveComparisonScores([...pair,sparse],data)
  assert.deepEqual(resolved.filter(entry=>entry.criterionId==='life_expectancy').map(entry=>entry.data?.year),[2025,2025,2022])
  assert.equal(comparisonBasis([...pair,sparse],data).sufficient,true)
  all.find(entry=>entry.countryCode==='BB'&&entry.criterionId==='life_expectancy')!.data!.yearCandidates!.shift()
  const aligned=resolveComparisonScores([...pair,sparse],data)
  assert.deepEqual(aligned.filter(entry=>entry.criterionId==='life_expectancy').map(entry=>entry.data?.year),[2024,2024,2022])
})

test('restored numerical observations expire with the three five and eight year rules',()=>{
  const scores=[row('AA','crime',0,2023),row('AA','life_expectancy',8,2021),row('AA','education',6,2018)]
  const current=resolveComparisonScores([pair[0]],scores,CRITERION_GROUPS,2026)
  assert.deepEqual(current.map(entry=>entry.data?.value),[0,8,6])
  const expired=resolveComparisonScores([pair[0]],scores,CRITERION_GROUPS,2027)
  assert.ok(expired.every(entry=>entry.data?.value===null&&entry.data.availability==='outdated'))
})
