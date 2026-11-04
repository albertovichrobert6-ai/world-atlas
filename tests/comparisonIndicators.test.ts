import test from 'node:test'
import assert from 'node:assert/strict'
import { INDICATORS, latestObservations, scoresFromSeries, type IndicatorSeries } from '../server/comparisonIndicators.ts'
import { CRITERION_GROUPS, refreshBuiltinCriterion } from '../src/comparisonModel.ts'

test('source scales preserve direction, clamp extremes and handle gross education above 100', () => {
  assert.equal(INDICATORS.homicide.good(0),10)
  assert.equal(INDICATORS.homicide.good(19.2752957673079).toFixed(1),'6.1')
  assert.equal(INDICATORS.homicide.good(70),0)
  assert.equal(INDICATORS.unemployment.good(0),10)
  assert.equal(INDICATORS.unemployment.good(30),0)
  assert.equal(INDICATORS.income.good(1000),0)
  assert.equal(INDICATORS.income.good(150_000),10)
  assert.equal(INDICATORS.education.good(101.358),10)
  assert.equal(INDICATORS.incomeGrowth.good(-20),0)
  assert.equal(INDICATORS.incomeGrowth.good(20),10)
  assert.equal(INDICATORS.ruleOfLaw.good(80),8)
  assert.equal(INDICATORS.healthcare.good(84),8.4)
})

test('latest observations exclude aggregates, future, old and invalid data regardless of response order', () => {
  const values=latestObservations([
    {country:{id:'AT'},date:'2023',value:8}, {country:{id:'AT'},date:'2025',value:7},
    {country:{id:'AT'},date:'2024',value:6}, {country:{id:'AT'},date:'2027',value:5},
    {country:{id:'FR'},date:'2017',value:5}, {country:{id:'US'},date:'2025',value:-1},
    {country:{id:'BR'},date:'2025',value:NaN}, {country:{id:'1W'},date:'2025',value:5},
    {country:{id:'CA'},date:'2025',value:null},
  ],INDICATORS.unemployment,new Set(['AT','FR','US','BR','CA']),2026)
  assert.deepEqual([...values],[['AT',{value:7,year:2025}]])
})

test('infrastructure requires both components and retains each raw year', () => {
  const series = new Map<string,IndicatorSeries>([['electricity',{values:new Map([['AT',{value:100,year:2024}]]),loadedAt:'now'}]])
  assert.ok(!scoresFromSeries(['AT'],series).some(row=>row.criterionId==='infrastructure'))
  series.set('internet',{values:new Map([['AT',{value:80,year:2025}]]),loadedAt:'now'})
  const score=scoresFromSeries(['AT'],series).find(row=>row.criterionId==='infrastructure')!
  assert.equal(score.data?.value,9)
  assert.deepEqual(score.data?.sources.map(source=>[source.value,source.year,source.unit]),[[100,2024,'%'],[80,2025,'%']])
  assert.ok(score.data?.methodology?.ru)
  assert.equal(scoresFromSeries(['FR'],series).length,0)
})

test('current WHO and WGI codes are used, national unemployment and constant-price income are explicit', () => {
  assert.equal(INDICATORS.healthcare.id,'SH_UHC_SCI')
  assert.equal(INDICATORS.ruleOfLaw.id,'GOV_WGI_RL_SC')
  assert.equal(INDICATORS.unemployment.id,'SL.UEM.TOTL.NE.ZS')
  assert.equal(INDICATORS.income.id,'NY.GNP.PCAP.PP.KD')
})

test('known default labels migrate while user-renamed criteria and IDs survive', () => {
  const work=CRITERION_GROUPS.flatMap(group=>group.criteria).find(criterion=>criterion.id==='work')!
  assert.equal(refreshBuiltinCriterion({...work,label:'Работа / бизнес',labelEn:'Work / business'}).label,'Безработица')
  const custom=refreshBuiltinCriterion({...work,label:'Моя работа',labelEn:'My work'})
  assert.equal(custom.label,'Моя работа')
  assert.equal(custom.labelEn,'My work')
  assert.equal(custom.id,'work')
})
