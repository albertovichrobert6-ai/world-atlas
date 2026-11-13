import test from 'node:test'
import assert from 'node:assert/strict'
import { CRITERION_SOURCES, INDICATORS, latestObservations, observationHistory, scoresFromSeries, type IndicatorSeries, type Observation } from '../server/comparisonIndicators.ts'
import { CRITERION_GROUPS, refreshBuiltinCriterion } from '../src/comparisonModel.ts'

const year = new Date().getUTCFullYear()
const loadedAt = '2026-11-05T10:00:00.000Z'
function series(values: Record<string, Observation[]>): IndicatorSeries {
  return {
    values:new Map(Object.entries(values).map(([code, observations]) => [code, [...observations].sort((a,b) => b.year-a.year)[0]])),
    history:new Map(Object.entries(values)), loadedAt, sourceUpdatedAt:'2026-10-08',
  }
}

test('the complete thirty-criterion default catalog has one named live source per criterion and no unconnected placeholders', () => {
  const criteria = CRITERION_GROUPS.flatMap(group => group.criteria)
  assert.equal(criteria.length,30)
  assert.equal(Object.keys(CRITERION_SOURCES).length,30)
  assert.equal(Object.keys(INDICATORS).length,30)
  assert.deepEqual(new Set(criteria.map(criterion => criterion.id)),new Set(Object.keys(CRITERION_SOURCES)))
  for (const criterion of criteria) {
    const mapping = CRITERION_SOURCES[criterion.id]
    assert.equal(mapping.keys.length,1)
    assert.ok(mapping.ru && mapping.en)
    const config = INDICATORS[mapping.keys[0]]
    assert.ok(config.id && config.name && config.unit && config.license)
    assert.ok(config.url.startsWith('https://'))
    assert.equal(criterion.personalOnly,false)
    assert.ok(config.provider === 'worldbank' || config.provider === 'undp')
  }
  for (const id of ['inflation','unemployment_modelled']) {
    assert.equal(criteria.find(criterion => criterion.id===id)?.indexEligible,false)
    const config = INDICATORS[CRITERION_SOURCES[id].keys[0]]
    assert.equal(config.good(5),null)
  }
})

test('source scales preserve direction, fixed bounds, precision, and gross education over 100', () => {
  assert.equal(INDICATORS.homicide.good(0),10)
  assert.equal(INDICATORS.homicide.good(70),0)
  assert.equal(INDICATORS.homicide.good(19.2752957673079)!.toFixed(1),'6.1')
  assert.equal(INDICATORS.unemployment.good(0),10)
  assert.equal(INDICATORS.unemployment.good(30),0)
  assert.equal(INDICATORS.income.good(1000),0)
  assert.equal(INDICATORS.income.good(150_000),10)
  assert.equal(INDICATORS.education.good(101.358),10)
  assert.equal(INDICATORS.primaryCompletion.good(115),10)
  assert.equal(INDICATORS.incomeGrowth.good(-20),0)
  assert.equal(INDICATORS.incomeGrowth.good(20),10)
  assert.equal(INDICATORS.ruleOfLaw.good(80),8)
  assert.equal(INDICATORS.healthcare.good(84),8.4)
  assert.equal(INDICATORS.lifeExpectancy.good(40),0)
  assert.equal(INDICATORS.lifeExpectancy.good(85),10)
  assert.equal(INDICATORS.childMortality.good(100),0)
  assert.equal(INDICATORS.maternalMortality.good(0),10)
  assert.equal(INDICATORS.meanSchooling.good(15),10)
  assert.equal(INDICATORS.expectedSchooling.good(18),10)
  assert.equal(INDICATORS.broadband.good(50),10)
  assert.equal(INDICATORS.stunting.good(50),0)
  assert.equal(INDICATORS.undernourishment.good(2.5),10)
  for (const config of Object.values(INDICATORS)) {
    if (config.direction==='context') continue
    const low=config.good(5)!, high=config.good(10)!
    assert.ok(low>=0&&low<=10&&high>=0&&high<=10)
    assert.ok(config.direction==='higher'?high>=low:high<=low,config.id)
  }
})

test('observation history rejects aggregates, future, expired, null and invalid values while preserving real zero and complete years', () => {
  const entries = [
    {country:{id:'AT'},date:String(year-3),value:8}, {country:{id:'at'},date:String(year-1),value:7},
    {country:{id:'AT'},date:String(year-2),value:6}, {country:{id:'AT'},date:String(year+1),value:5},
    {country:{id:'FR'},date:String(year-9),value:5}, {country:{id:'US'},date:String(year-1),value:-1},
    {country:{id:'BR'},date:String(year-1),value:NaN}, {country:{id:'1W'},date:String(year-1),value:5},
    {country:{id:'CA'},date:String(year-1),value:null}, {country:{id:'GE'},date:String(year-1),value:0},
    {country:{id:'BH'},date:String(year-1),value:101},
    {country:{id:'GE'},date:String(year),value:1,obs_status:'F'},
  ]
  const valid = new Set(['AT','FR','US','BR','CA','GE','BH'])
  const history = observationHistory(entries,INDICATORS.unemployment,valid,year)
  assert.deepEqual(history.get('AT'),[{value:7,year:year-1},{value:6,year:year-2},{value:8,year:year-3}])
  assert.deepEqual([...latestObservations(entries,INDICATORS.unemployment,valid,year)], [['AT',{value:7,year:year-1}],['GE',{value:0,year:year-1}]])
  assert.equal(observationHistory([{country:{id:'GE'},date:String(year-3),value:20}],{...INDICATORS.unemployment,maxAgeYears:2},valid,year).size,0)
})

test('comparison chooses the latest recent common observation year and retains unrounded scores and provenance', () => {
  const water = series({AT:[{value:99.24,year:year-1},{value:98.76321,year:year-2}],FR:[{value:99,year:year-2},{value:98,year:year-3}]})
  const rows = scoresFromSeries(['AT','FR'],new Map([['basicWater',water]]))
  assert.equal(rows.length,2)
  assert.ok(rows.every(row => row.data?.year===year-2 && row.data.comparable && row.data.comparisonBasis==='same-year'))
  const score = rows.find(row => row.countryCode==='AT')!.data!
  assert.equal(score.value,9.876321)
  assert.deepEqual(score.sources[0],{name:INDICATORS.basicWater.name,value:98.76321,year:year-2,url:INDICATORS.basicWater.url,unit:'%',indicatorId:INDICATORS.basicWater.id,datasetId:INDICATORS.basicWater.id,observationType:'reported',provider:'worldbank',license:'CC BY 4.0',loadedAt,sourceUpdatedAt:'2026-10-08'})
})

test('a territory without observations does not prevent the same-year alignment of covered countries',()=>{
  const water=series({AT:[{value:99,year:year-1},{value:98,year:year-2}],FR:[{value:97,year:year-2}]})
  const source=new Map([['basicWater',water]])
  assert.deepEqual(scoresFromSeries(['IO','AT','FR'],source),scoresFromSeries(['AT','FR'],source))
})

test('old common years do not conceal recent values; incompatible years are explicitly excluded from comparable scoring', () => {
  const data = series({AT:[{value:98,year:year-1},{value:90,year:year-6}],FR:[{value:95,year:year-5},{value:90,year:year-6}]})
  const rows = scoresFromSeries(['AT','FR'],new Map([['basicWater',data]]))
  assert.deepEqual(rows.map(row => row.data?.year),[year-1,year-5])
  assert.ok(rows.every(row => row.data?.comparable===false && row.data.comparisonBasis==='different-years'))
  const near = scoresFromSeries(['AT','FR'],new Map([['basicWater',series({AT:[{value:98,year:year-1}],FR:[{value:97,year:year-2}]})]]))
  assert.ok(near.every(row => row.data?.comparable && row.data.comparisonBasis==='nearby-years'))
})

test('separate infrastructure metrics preserve zeros and never infer missing component data', () => {
  const rows = scoresFromSeries(['AT','FR'],new Map([['electricity',series({AT:[{value:0,year:year-2}]})]]))
  assert.equal(rows.length,1)
  assert.equal(rows[0].criterionId,'electricity')
  assert.equal(rows[0].data?.value,0)
  assert.equal(rows[0].data?.sources[0].value,0)
})

test('UNDP provenance, FAO publication limits, and information-only series are retained without inventing scores', () => {
  const rows = scoresFromSeries(['AT'],new Map([
    ['meanSchooling',series({AT:[{value:12.5,year:year-3}]})],
    ['expectedSchooling',series({AT:[{value:16.5,year:year-3}]})],
    ['undernourishment',series({AT:[{value:2.5,year:year-2}]})],
    ['modelledUnemployment',series({AT:[{value:4.7,year:year-1}]})],
    ['inflation',series({AT:[{value:-0.2,year:year-1}]})],
  ]))
  assert.equal(rows.length,5)
  const school=rows.find(row=>row.criterionId==='mean_schooling')!.data!
  assert.equal(school.sources[0].provider,'undp')
  assert.equal(school.sources[0].indicatorId,'UNDP_MYS')
  assert.equal(school.sources[0].license,'CC BY 3.0 IGO')
  assert.equal(school.value,8.333333)
  const food=rows.find(row=>row.criterionId==='undernourishment')!.data!
  assert.equal(food.sources[0].qualifier,'<')
  assert.equal(food.value,10)
  for (const criterionId of ['unemployment_modelled','inflation']) {
    const context=rows.find(row=>row.criterionId===criterionId)!.data!
    assert.equal(context.value,null)
    assert.ok(Number.isFinite(context.sources[0].value))
    assert.ok(context.methodology?.ru && context.methodology.en)
  }
})

test('current WHO/WGI series, national labour source and constant-price income remain explicit', () => {
  assert.equal(INDICATORS.healthcare.id,'SH_UHC_SCI')
  assert.equal(INDICATORS.ruleOfLaw.id,'GOV_WGI_RL_SC')
  assert.equal(INDICATORS.unemployment.id,'SL.UEM.TOTL.NE.ZS')
  assert.equal(INDICATORS.income.id,'NY.GNP.PCAP.PP.KD')
  assert.equal(INDICATORS.modelledUnemployment.id,'SL.UEM.TOTL.ZS')
  assert.equal(INDICATORS.stunting.id,'SH.STA.STNT.ME.ZS')
})

test('known default labels migrate while user-renamed criteria and IDs survive', () => {
  const work=CRITERION_GROUPS.flatMap(group=>group.criteria).find(criterion=>criterion.id==='work')!
  assert.equal(refreshBuiltinCriterion({...work,label:'Работа / бизнес',labelEn:'Work / business'}).label,work.label)
  const custom=refreshBuiltinCriterion({...work,label:'Моя работа',labelEn:'My work'})
  assert.equal(custom.label,'Моя работа')
  assert.equal(custom.labelEn,'My work')
  assert.equal(custom.id,'work')
})
