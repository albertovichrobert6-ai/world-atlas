import test from 'node:test'
import assert from 'node:assert/strict'
import { discoverUndpEducationUrl, fetchUndpEducation, parseUndpEducationCsv, UNDP_DOCUMENTATION_URL } from '../server/undpEducation.ts'

const map=new Map([['DZA','DZ'],['GEO','GE'],['BHR','BH'],['WLD','1W']]), valid=new Set(['DZ','GE','BH'])
const csv='\uFEFFiso3,country,mys_2017,mys_2022,mys_2023,mys_2027,eys_2023,mys_f_2024,eys_m_2024\r\nDZA,"Algeria, total",7,7.1,7.416386987,9,15.4951601,12,21\r\nGEO,"Georgia ""total""\ncountry",8,12.5,12.69999981,15,16.75470924,99,99\r\nBHR,Bahrain,1,,0,99,0,99,99\r\nWLD,World,8,8,8,8,8,8,8\r\nZZZ,Unknown,8,8,8,8,8,8,8\r\n'

test('UNDP discovery follows the latest official publisher release and rejects unrelated or untrusted URLs',()=>{
  const links='<a href="https://evil.test/2027_HDR/HDR27_Composite_indices_complete_time_series.csv">bad</a><a href="https://hdr.undp.org/sites/default/files/2024_HDR/HDR24_Composite_indices_complete_time_series.csv">old</a><a href="/sites/default/files/2025_HDR/HDR25_Composite_indices_complete_time_series.csv">current</a><a href="https://hdr.undp.org@evil.test/sites/default/files/HDR26_Composite_indices_complete_time_series.csv">spoof</a>'
  assert.equal(discoverUndpEducationUrl(links),'https://hdr.undp.org/sites/default/files/2025_HDR/HDR25_Composite_indices_complete_time_series.csv')
  assert.throws(()=>discoverUndpEducationUrl('<a href="http://hdr.undp.org/sites/default/files/HDR26_Composite_indices_complete_time_series.csv">insecure</a>'),/not found/)
  assert.throws(()=>discoverUndpEducationUrl('<a href="https://hdr.undp.org/other/HDR26_Composite_indices_complete_time_series.csv">wrong path</a>'),/not found/)
})

test('UNDP parser preserves precision, quotes, histories and zero without substituting gender or future values',()=>{
  const parsed=parseUndpEducationCsv(csv,map,valid,2026,'retrieved','released')
  const mean=parsed.get('meanSchooling')!, expected=parsed.get('expectedSchooling')!
  assert.deepEqual(mean.values.get('DZ'),{value:7.416386987,year:2023})
  assert.deepEqual(mean.history?.get('GE'),[{value:12.69999981,year:2023},{value:12.5,year:2022},{value:8,year:2017}])
  assert.deepEqual(mean.values.get('BH'),{value:0,year:2023})
  assert.equal(expected.values.get('GE')?.value,16.75470924)
  assert.deepEqual([...mean.values.keys()],['DZ','GE','BH'])
  assert.equal(mean.loadedAt,'retrieved');assert.equal(mean.sourceUpdatedAt,'released')
  const invalid='iso3,mys_2022,mys_2023,eys_2023\nDZA,7,NaN,12\nGEO,-1,Infinity,-2\nBHR,,999,4'
  assert.deepEqual([...parseUndpEducationCsv(invalid,map,valid,2026).get('meanSchooling')!.values],[['DZ',{value:7,year:2022}]])
  assert.throws(()=>parseUndpEducationCsv('iso3,mys_f_2023,eys_2023\nDZA,8,12',map,valid,2026),/both-sex/)
  assert.throws(()=>parseUndpEducationCsv('iso3,mys_2023,eys_2023\nDZA,"8,12',map,valid,2026),/unterminated/)
})

test('UNDP live adapter discovers its CSV, validates country metadata and separates release dates from observation years',async()=>{
  const calls:string[]=[]
  const fetcher=(async(input:RequestInfo|URL)=>{
    const url=String(input);calls.push(url)
    if(url===UNDP_DOCUMENTATION_URL)return new Response('<a href="/sites/default/files/2025_HDR/HDR25_Composite_indices_complete_time_series.csv">latest</a>')
    if(url.includes('api.worldbank.org'))return Response.json([{pages:1},[{id:'DZA',iso2Code:'DZ',region:{id:'MEA'}},{id:'WLD',iso2Code:'DZ',region:{id:'NA'}},{id:'GEO',iso2Code:'GE',region:{id:'ECS'}},{id:'BHR',iso2Code:'BH',region:{id:'MEA'}}]])
    const bytes=new TextEncoder().encode(csv.replace(/^\uFEFF/,'').replace('Algeria','Algeria x'))
    bytes[bytes.indexOf(120)]=244 // Publisher's legacy Windows-1252 country-name characters.
    return new Response(bytes,{headers:{'Last-Modified':'Tue, 06 May 2025 12:00:00 GMT'}})
  }) as typeof fetch
  const series=await fetchUndpEducation(fetcher,valid,2026)
  assert.equal(calls.length,3)
  assert.equal(series.get('meanSchooling')?.sourceUpdatedAt,'2025-05-06T12:00:00.000Z')
  assert.equal(series.get('meanSchooling')?.values.get('DZ')?.year,2023)
  assert.ok(Date.parse(series.get('meanSchooling')!.loadedAt)>Date.parse('2025-05-06'))
  await assert.rejects(fetchUndpEducation((async()=>new Response('error',{status:503})) as typeof fetch,valid,2026),/HTTP 503/)
  await assert.rejects(fetchUndpEducation((async()=>new Response('too large',{headers:{'content-length':'9000000'}})) as typeof fetch,valid,2026),/size limit/)
})
