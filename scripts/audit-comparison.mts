// Read-only audit: compare every served source value/year with a fresh WB response.
// Run with the local API already running: npm run audit:comparison
import { writeFile } from 'node:fs/promises'
import countryCodes from '../src/data/country-codes.json' with { type: 'json' }
import { INDICATORS, CRITERION_SOURCES } from '../server/comparisonIndicators.ts'
import type { CompareScore } from '../src/comparisonModel.ts'

const currentYear=new Date().getUTCFullYear()
const remote=new Map<string,Map<string,{value:number;year:number}>>()
await Promise.all(Object.values(INDICATORS).map(async indicator=>{
  const url=`https://api.worldbank.org/v2/country/all/indicator/${indicator.id}?format=json&per_page=20000&date=${currentYear-8}:${currentYear}`
  const response=await fetch(url,{signal:AbortSignal.timeout(45_000)})
  if(!response.ok)throw new Error(`${indicator.id}: HTTP ${response.status}`)
  const payload=await response.json()
  if(!Array.isArray(payload[1])||payload[0].pages>1)throw new Error(`${indicator.id}: incomplete response`)
  const values=new Map<string,{value:number;year:number}>()
  for(const entry of payload[1]){
    if(entry.value==null||!Number.isFinite(entry.value))continue
    const year=Number(entry.date),code=entry.country.id
    if(year<=currentYear&&(!values.has(code)||year>values.get(code)!.year))values.set(code,{value:entry.value,year})
  }
  remote.set(indicator.id,values)
}))
const rows:CompareScore[]=[]
for(let i=0;i<countryCodes.length;i+=5){
  const response=await fetch(`http://127.0.0.1:4174/api/compare?countries=${countryCodes.slice(i,i+5).join(',')}`)
  if(!response.ok)throw new Error(`Local API: ${response.status}`)
  rows.push(...await response.json())
}
const differences:unknown[]=[]
let rawValuesChecked=0
for(const row of rows){
  if(!row.data)continue
  if(!Number.isFinite(row.data.value)||row.data.value<0||row.data.value>10)differences.push({code:row.countryCode,criterion:row.criterionId,error:'Invalid normalized score'})
  for(const source of row.data.sources){
    rawValuesChecked++
    const id=source.indicatorId||source.url?.split('/').at(-1)||''
    const expected=remote.get(id)?.get(row.countryCode)
    if(!expected||Math.abs(expected.value-source.value)>1e-8||expected.year!==source.year)differences.push({code:row.countryCode,criterion:row.criterionId,id,actual:{value:source.value,year:source.year},expected})
  }
  const expectedSources=CRITERION_SOURCES[row.criterionId]?.keys.length
  if(row.data.sources.length!==expectedSources)differences.push({code:row.countryCode,criterion:row.criterionId,error:'Incomplete source components'})
}
// Check missing outputs as well, so an empty API cannot pass the audit.
for(const code of countryCodes)for(const [criterion,config] of Object.entries(CRITERION_SOURCES)){
  const complete=config.keys.every(key=>{const observation=remote.get(INDICATORS[key].id)?.get(code);return observation&&observation.year>=currentYear-8&&INDICATORS[key].valid(observation.value)})
  if(complete&&!rows.some(row=>row.countryCode===code&&row.criterionId===criterion))differences.push({code,criterion,error:'Missing available criterion'})
}
const meta=await fetch('http://127.0.0.1:4174/api/meta').then(response=>response.json())
if(meta.status!=='ready')differences.push({error:'Source refresh incomplete',status:meta.status})
const report={checkedAt:new Date().toISOString(),countriesRequested:countryCodes.length,connectedCriteria:Object.keys(CRITERION_SOURCES).length,sourceIndicators:Object.keys(INDICATORS).length,scoreRows:rows.length,rawValuesChecked,differenceCount:differences.length,differences,sources:meta.sources,samples:rows.filter(row=>['AT','US','BR','FR'].includes(row.countryCode))}
await writeFile('docs/comparison-data-verification.json',JSON.stringify(report,null,2)+'\n')
console.log(JSON.stringify({countries:countryCodes.length,scoreRows:rows.length,rawValuesChecked,differences:differences.length,report:'docs/comparison-data-verification.json'}))
if(differences.length)process.exitCode=1
