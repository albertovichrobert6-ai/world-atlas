import test from 'node:test'
import assert from 'node:assert/strict'
import {
  average, calculateComparisonTotals, calculateTotals, comparisonScoreFormatter, CRITERION_GROUPS, DEMO_COUNTRIES,
  comparisonBasis, countryCoverage, displayedComparisonPlaces, groupAverages, hasLimitedIndividualData,
  resolveComparisonScores, topGaps, type CompareScore, type CriterionGroup,
} from '../src/comparisonModel.ts'

test('average ignores nulls and returns null when no values exist', () => {
  assert.equal(average([null,undefined]),null)
  assert.equal(average([null,2,4]),3)
})

test('empty data and user scores produce no total or rank', () => {
  const countries=DEMO_COUNTRIES.slice(0,2)
  const totals=calculateTotals(countries,[],{},0.5)
  assert.deepEqual(totals.map(total=>[total.dataTotal,total.userTotal,total.final,total.rank,total.inclusiveRank]),[
    [null,null,null,null,null],[null,null,null,null,null],
  ])
})

test('the individual coverage label applies below 15 and scales for a shorter catalog', () => {
  const limited = (scoredCount: number, eligibleCount: number) => hasLimitedIndividualData({scoredCount,eligibleCount})
  assert.equal(limited(0,28),false)
  assert.equal(limited(0,0),false)
  assert.equal(limited(1,28),true)
  assert.equal(limited(13,28),true)
  assert.equal(limited(14,28),true)
  assert.equal(limited(15,28),false)
  assert.equal(limited(28,28),false)
  assert.equal(limited(7,14),true)
  assert.equal(limited(8,14),false)
  assert.equal(limited(14,29),true)
  assert.equal(limited(15,29),false)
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

test('exact ties share a place in all modes and count toward the next place', () => {
  const countries=['AA','BB','CC'].map(code=>({code,name:code,category:'',experience:'never' as const}))
  const data=countries.flatMap(({code})=>smallGroups.flatMap(group=>group.criteria.map(criterion=>row(code,criterion.id,code==='CC'?4:5))))
  const users={AA:{a1:5},BB:{a1:5},CC:{a1:4}}
  for(const trust of [0,0.5,1]){
    const totals=calculateTotals(countries,data,users,trust,smallGroups)
    assert.deepEqual(totals.map(total=>[total.rank,total.inclusiveRank]),[[1,1],[1,1],[3,3]])
    assert.deepEqual(calculateTotals([...countries].reverse(),data,users,trust,smallGroups).map(total=>total.rank),[3,1,1])
  }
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
  assert.deepEqual(totals.map(total=>total.rank),[1,1])
  const complete=[...data,row('BB','a2',10)]
  assert.deepEqual(calculateTotals(pair,complete,{},.7,smallGroups).map(total=>total.dataTotal),[7,7])
})

test('insufficient shared years retain independent totals and give a single place for equal positions',()=>{
  const data=[row('AA','a1',0),row('AA','a2',10),row('AA','b1',8),row('BB','a1',0),row('BB','a2',10,2020),row('BB','b1',8,2021)]
  const basis=comparisonBasis(pair,data,smallGroups)
  assert.deepEqual([...basis.criterionIds],['a1'])
  assert.equal(basis.sufficient,false)
  const totals=calculateTotals(pair,data,{},1,smallGroups)
  assert.deepEqual(totals.map(total=>[total.dataTotal,total.rank,total.inclusiveRank,total.provisionalRank,total.rankProvisional,total.warning]),[[6.5,null,1,1,true,'low-shared-data'],[6.5,null,1,1,true,'low-shared-data']])
  assert.deepEqual(totals.map(hasLimitedIndividualData),[false,false])
  assert.deepEqual(totals.map(displayedComparisonPlaces), [{primary:1,overall:null},{primary:1,overall:null}])
})

test('a provisional comparison shows two different positions only for limited individual data',()=>{
  const countries=[...pair,...['CC','DD','EE','FF'].map(code=>({...pair[0],code}))]
  const data=[
    row('AA','a1',5),row('AA','b1',5),
    row('BB','a1',6),row('BB','b1',6,2021),
    row('CC','a1',9),row('CC','a2',9),
    row('DD','a1',10),
    row('EE','a1',10),
  ]
  const users=Object.fromEntries(countries.filter(c=>c.code!=='FF').map(c=>[c.code,{a1:7}]))
  const expected=[
    {primary:2,overall:null},{primary:1,overall:null},{primary:5,overall:null},
    {primary:3,overall:1},{primary:3,overall:1},{primary:null,overall:null},
  ]
  // Neither sufficient country has usable years for b1 in common. CC reaches 60%
  // of criteria but falls short on sections. DD and EE fall short on both.
  for (const trust of [1,.5]) {
    const totals=calculateTotals(countries,data,users,trust,smallGroups)
    assert.ok(totals.every(total=>total.rank===null))
    assert.deepEqual(totals.map(total=>total.warning),['low-shared-data','low-shared-data','low-data','low-data','low-data','no-current-data'])
    assert.deepEqual(totals.map(hasLimitedIndividualData),[false,false,false,true,true,false])
    assert.deepEqual(totals.map(total=>total.inclusiveRank),[5,4,3,1,1,null])
    assert.deepEqual(totals.map(displayedComparisonPlaces),expected)
    assert.deepEqual(calculateTotals([...countries].reverse(),data,users,trust,smallGroups).map(displayedComparisonPlaces),[...expected].reverse())
  }
})

test('14 current criteria can show two places while 15 show the coverage place',()=>{
  const observations=[['AA',28,6],['BB',28,5],['CC',14,9],['DD',15,8],['EE',1,4],['FF',0,0]] as const
  const countries=observations.map(([code])=>({...pair[0],code}))
  const criteria=CRITERION_GROUPS.flatMap(group=>group.criteria.filter(criterion=>!criterion.personalOnly&&criterion.indexEligible!==false))
  const data=observations.flatMap(([code,count,value])=>criteria.slice(0,count).map(criterion=>row(code,criterion.id,value)))
  const users=Object.fromEntries(countries.map(country=>[country.code,{crime:7}]))
  const expected=[
    {primary:1,overall:null},{primary:2,overall:null},{primary:3,overall:1},
    {primary:4,overall:null},{primary:5,overall:null},{primary:null,overall:null},
  ]
  for (const trust of [1,.5]) {
    const totals=calculateTotals(countries,data,users,trust)
    assert.deepEqual(totals.map(total=>total.scoredCount),[28,28,14,15,1,0])
    assert.deepEqual(totals.map(total=>total.inclusiveRank),[3,4,1,2,5,null])
    assert.deepEqual(totals.map(hasLimitedIndividualData),[false,false,true,false,true,false])
    assert.deepEqual(totals.map(displayedComparisonPlaces),expected)
  }
  const personal=calculateTotals(countries,data,users,0)
  assert.deepEqual(personal.map(displayedComparisonPlaces),countries.map(()=>({primary:1,overall:null})))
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

test('sections without shared years show available country values and preliminary totals',t=>{
  // Both observations must still be valid despite being seven years apart.
  t.mock.timers.enable({apis:['Date'],now:Date.UTC(2026,0,1)})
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

test('comparison modes add precision to overlapping ranked scores and retain one digit elsewhere',()=>{
  const countries=[...pair,...['CC','DD','EE'].map(code=>({...pair[0],code}))]
  const completeScores=(code:string,value:number)=>smallGroups.flatMap(group=>group.criteria.map(criterion=>row(code,criterion.id,value)))
  const data=[...completeScores('AA',8.81),...completeScores('BB',8.82),row('CC','a1',9),...completeScores('EE',6.21)]
  const users={AA:{a1:8.5},BB:{a1:8.5},CC:{a1:9}}
  const dataMode=calculateComparisonTotals(countries,data,users,1,smallGroups)
  assert.equal(dataMode.final,dataMode.data)
  assert.deepEqual(dataMode.data.map(total=>total.rank),[2,1,null,null,3])
  assert.deepEqual(dataMode.data.map(comparisonScoreFormatter(dataMode.data,'en-US')),['8.81','8.82','9.0','—','6.2'])
  assert.deepEqual(dataMode.data.map(comparisonScoreFormatter(dataMode.data,'ru-RU')),['8,81','8,82','9,0','—','6,2'])
  const equalMode=calculateComparisonTotals(countries,data,users,.5,smallGroups)
  assert.deepEqual(equalMode.data,dataMode.data)
  assert.deepEqual(equalMode.final.map(total=>total.rank),[2,1,null,null,null])
  assert.deepEqual(equalMode.final.map(comparisonScoreFormatter(equalMode.final,'en-US')),['8.655','8.66','9.0','—','—'])
  const youMode=calculateComparisonTotals(countries,data,users,0,smallGroups)
  assert.equal(youMode.final,youMode.you)
  assert.deepEqual(youMode.final.map(total=>total.rank),[2,2,1,null,null])
  assert.deepEqual(youMode.final.map(comparisonScoreFormatter(youMode.final,'en-US')),['8.5','8.5','9.0','—','—'])
})

test('limited scores can change preliminary places and precision while official places stay the same',()=>{
  const countries=[...pair,...['CC','DD','EE'].map(code=>({...pair[0],code}))]
  const completeScores=(code:string,value:number)=>smallGroups.flatMap(group=>group.criteria.map(criterion=>row(code,criterion.id,value)))
  const data=[...completeScores('AA',8.81),...completeScores('BB',7),row('CC','a1',8.82),row('DD','a1',8.82)]
  const users={AA:{a1:8},BB:{a1:8},CC:{a1:8}}
  const places=(totals:ReturnType<typeof calculateTotals>)=>totals.map(total=>[total.rank,total.inclusiveRank])
  const modes=calculateComparisonTotals(countries,data,users,1,smallGroups)
  assert.deepEqual(places(modes.data),[[1,3],[2,4],[null,1],[null,1],[null,null]])
  assert.deepEqual(modes.data.map(comparisonScoreFormatter(modes.data,'en-US')),['8.81','7.0','8.82','8.82','—'])
  assert.deepEqual(places(calculateTotals(pair,data.filter(row=>row.countryCode==='AA'||row.countryCode==='BB'),users,1,smallGroups)),[[1,1],[2,2]])
  assert.deepEqual(places(calculateTotals(countries,data,users,.5,smallGroups)),[[1,2],[2,3],[null,1],[null,null],[null,null]])
  assert.deepEqual(places(modes.you),[[1,1],[1,1],[1,1],[null,null],[null,null]])
  assert.deepEqual(modes.data.map(total=>total.provisionalRank),[null,null,3,3,null])
  assert.deepEqual(calculateTotals(countries,data,users,.5,smallGroups).map(total=>total.provisionalRank),[null,null,3,null,null])
  assert.deepEqual(modes.you.map(total=>total.provisionalRank),[null,null,null,null,null])
})

test('limited data countries rank after every official participant, with ties in their own group',()=>{
  const countries=[...pair,...['CC','DD','EE','FF'].map(code=>({...pair[0],code}))]
  const completeScores=pair.flatMap(({code})=>smallGroups.flatMap(group=>group.criteria.map(criterion=>row(code,criterion.id,8))))
  const data=[...completeScores,row('CC','a1',9),row('DD','a1',9),row('EE','a1',7)]
  const totals=calculateTotals(countries,data,{},1,smallGroups)
  assert.deepEqual(totals.map(total=>[total.rank,total.inclusiveRank,total.provisionalRank]),[
    [1,3,null],[1,3,null],[null,1,3],[null,1,3],[null,5,5],[null,null,null],
  ])
  const differentScores=data.map(score=>score.countryCode==='DD'?row('DD','a1',7.5):score)
  const reversed=calculateTotals([...countries].reverse(),differentScores,{},1,smallGroups)
  assert.deepEqual(reversed.map(total=>[total.code,total.provisionalRank]),[
    ['FF',null],['EE',5],['DD',4],['CC',3],['BB',null],['AA',null],
  ])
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
  const before=calculateTotals(pair,full,{},1)
  assert.deepEqual(after.slice(0,2),before.map(total=>({...total,inclusiveRank:total.rank!+1})))
  assert.deepEqual([after[2].final,after[2].rank,after[2].inclusiveRank,after[2].warning],[9.6,null,1,'low-data'])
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
