import {writeFile} from 'node:fs/promises'
import countryCodes from '../src/data/country-codes.json' with {type:'json'}
import {CRITERION_SOURCES,INDICATORS,latestObservations,observationHistory,type IndicatorSeries} from '../server/comparisonIndicators.ts'
import {fetchUndpEducation} from '../server/undpEducation.ts'
import {calculateTotals,comparisonBasis,CRITERION_GROUPS,type CompareScore,type CompareCountry} from '../src/comparisonModel.ts'
import {MAX_COMPARISON_COUNTRIES} from '../src/comparisonLimits.ts'

// Read-only: no user records or ratings are changed. Validate actual raw observations,
// including shared-year selections rather than incorrectly requiring each country's latest year.
const currentYear=new Date().getUTCFullYear(),validCodes=new Set(countryCodes)
const remote=new Map<string,IndicatorSeries>()
const jobs=Object.entries(INDICATORS).filter(([,config])=>config.provider!=='undp').map(([key,config])=>async()=>{
 const response=await fetch(`https://api.worldbank.org/v2/country/all/indicator/${config.id}?format=json&per_page=20000&date=${currentYear-8}:${currentYear}`,{signal:AbortSignal.timeout(45_000)})
 if(!response.ok)throw new Error(`${config.id}: HTTP ${response.status}`)
 const payload=await response.json()
 if(!Array.isArray(payload[1])||payload[0].pages>1)throw new Error(`${config.id}: incomplete response`)
 const history=observationHistory(payload[1],config,validCodes,currentYear),values=latestObservations(payload[1],config,validCodes,currentYear)
 if(!values.size)throw new Error(`${config.id}: no valid data`)
 remote.set(key,{values,history,loadedAt:new Date().toISOString(),sourceUpdatedAt:payload[0].lastupdated})
})
jobs.push(async()=>{for(const [key,value] of await fetchUndpEducation(fetch,validCodes,currentYear))remote.set(key,value)})
let cursor=0
await Promise.all(Array.from({length:4},async()=>{while(cursor<jobs.length)await jobs[cursor++]()}))
const rows:CompareScore[]=[],differences:unknown[]=[]
let rawValuesChecked=0
async function checkBatch(codes:string[],include=true){
 const response=await fetch(`http://127.0.0.1:4174/api/compare?countries=${codes.join(',')}`)
 if(!response.ok)throw new Error(`Local API: ${response.status}`)
 const data=await response.json() as CompareScore[]
 if(include)rows.push(...data)
 for(const row of data){
  if(!codes.includes(row.countryCode)||!CRITERION_SOURCES[row.criterionId])differences.push({error:'Unexpected country or criterion',row})
  if(!row.data)continue
  const config=CRITERION_SOURCES[row.criterionId]
  if(row.data.value!==null&&(!Number.isFinite(row.data.value)||row.data.value<0||row.data.value>10))differences.push({error:'Invalid app score',country:row.countryCode,criterion:row.criterionId})
  if(row.data.sources.length!==config?.keys.length)differences.push({error:'Missing source component',country:row.countryCode,criterion:row.criterionId})
  for(const source of row.data.sources){
   rawValuesChecked++
   const key=Object.keys(INDICATORS).find(key=>INDICATORS[key as keyof typeof INDICATORS].id===source.indicatorId)
   const expected=key?remote.get(key)?.history?.get(row.countryCode)?.find(item=>item.year===source.year):undefined
   if(!expected||Math.abs(expected.value-source.value)>1e-8)differences.push({error:'Raw source mismatch',country:row.countryCode,criterion:row.criterionId,source,expected})
   if(!source.loadedAt||!source.license)differences.push({error:'Missing provenance',country:row.countryCode,criterion:row.criterionId})
  }
 }
 for(const code of codes)for(const [criterion,config] of Object.entries(CRITERION_SOURCES)){
  if(config.keys.every(key=>remote.get(key)?.values.has(code))&&!data.some(row=>row.countryCode===code&&row.criterionId===criterion&&row.data))differences.push({error:'Available criterion omitted',country:code,criterion})
 }
 return data
}
for(let index=0;index<countryCodes.length;index+=MAX_COMPARISON_COUNTRIES)await checkBatch(countryCodes.slice(index,index+MAX_COMPARISON_COUNTRIES))
const sampleCodes=['DZ','BD','BB','BA','BH','GE']
const sampleRows=await checkBatch(sampleCodes,false)
const countries:CompareCountry[]=sampleCodes.map(code=>({code,name:code,category:'',experience:'never'}))
const basis=comparisonBasis(countries,sampleRows)
const meta=await fetch('http://127.0.0.1:4174/api/meta').then(response=>response.json())
if(meta.status!=='ready')differences.push({error:'Source refresh incomplete',status:meta.status,sources:meta.sources.filter((source:{status:string})=>source.status!=='ready')})
const counts=countryCodes.map(code=>({code,available:rows.filter(row=>row.countryCode===code).length}))
const report={checkedAt:new Date().toISOString(),countriesRequested:countryCodes.length,connectedCriteria:Object.keys(CRITERION_SOURCES).length,sourceIndicators:Object.keys(INDICATORS).length,scoreRows:rows.length,rawValuesChecked,differenceCount:differences.length,differences,coverage:counts,coverageByCriterion:Object.entries(CRITERION_SOURCES).map(([criterion,config])=>({criterion,source:INDICATORS[config.keys[0]].id,countries:remote.get(config.keys[0])?.values.size||0})),sources:meta.sources,sample:{codes:sampleCodes,commonCriteria:basis.indexCriterionIds.size,eligibleCriteria:basis.eligibleCount,coveredGroups:basis.coveredGroups,totalGroups:basis.groupCount,sufficient:basis.sufficient,totals:calculateTotals(countries,sampleRows,{},.7),rows:sampleRows}}
await writeFile('docs/comparison-data-verification.json',JSON.stringify(report,null,2)+'\n')
console.log(JSON.stringify({countries:countryCodes.length,scoreRows:rows.length,rawValuesChecked,differences:differences.length,sample:report.sample.totals.map(total=>({code:total.code,available:total.dataCount,common:total.indexCount,score:total.dataTotal})),shared:report.sample.commonCriteria,rankable:basis.sufficient,report:'docs/comparison-data-verification.json'}))
if(differences.length)process.exitCode=1
