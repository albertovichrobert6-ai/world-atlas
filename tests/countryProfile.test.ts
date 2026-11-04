import test from 'node:test'
import assert from 'node:assert/strict'
import { currentClaims, entityMatchesCode, fetchCountryProfile } from '../server/countryProfile.ts'

const claim = (value: unknown, extra = {}) => ({mainsnak:{datavalue:{value}}, ...extra})
test('profile facts exclude former and future capitals and deprecated claims', () => {
  const now = new Date('2026-11-04')
  const old = claim({id:'Qold'},{qualifiers:{P582:[{datavalue:{value:{time:'+1997-12-10T00:00:00Z'}}}]}})
  const future = claim({id:'Qfuture'},{qualifiers:{P580:[{datavalue:{value:{time:'+2030-01-01T00:00:00Z'}}}]}})
  const preferred = claim({id:'Qcurrent'},{rank:'preferred'})
  assert.deepEqual(currentClaims([old,future,claim({id:'Qnormal'}),preferred,claim({id:'Qbad'},{rank:'deprecated'})],now),[preferred])
})
test('the article identity must match the requested country ISO code', () => {
  assert.equal(entityMatchesCode({claims:{P297:[claim('KZ')]}},'KZ'),true)
  assert.equal(entityMatchesCode({claims:{P297:[claim('CG')]}},'CD'),false)
})
test('verified country facts retain dates, skip historical capitals and tolerate missing sources', async () => {
  const fakeFetch: typeof fetch = async input => {
    const url=String(input)
    let body: unknown
    if(url.includes('api.worldbank')) body=[{},[{countryiso3code:'KAZ',date:'2025',value:20843754}]]
    else if(url.includes('/page/summary/')) body={wikibase_item:'Q232',title:'Казахстан',extract:'Казахста́н, устар. Казакста́н — государство, расположенное преимущественно в Центральной Азии и частично в Восточной Европе. Следующее предложение.',content_urls:{desktop:{page:'https://ru.wikipedia.org/wiki/Казахстан'}}}
    else if(url.includes('Q232.json')) body={entities:{Q232:{claims:{P297:[claim('KZ')],P36:[claim({id:'Q1520'})],P37:[claim({id:'Q9252'})],P38:[claim({id:'Q173751'}),claim({id:'Qterritory'},{qualifiers:{P518:[{datavalue:{value:{id:'Qpart'}}}]}})],P2046:[claim({amount:'+2724900',unit:'http://www.wikidata.org/entity/Q712226'})]}}}}
    else body={entities:{[url.match(/(Q\d+)\.json/)![1]]:{labels:{ru:{value:'Проверенная подпись'}}}}}
    return Response.json(body)
  }
  const profile=await fetchCountryProfile('KZ','ru',fakeFetch)
  assert.match(profile.summary!,/Европе\.$/)
  assert.equal(profile.areaKm2,2724900)
  assert.equal(profile.population?.year,2025)
  assert.deepEqual(profile.capitals,['Проверенная подпись'])
  assert.deepEqual(profile.currencies,['Проверенная подпись'])
  assert.equal(profile.partial,false)
  const offline=await fetchCountryProfile('KZ','ru',async()=>{throw new Error('offline')})
  assert.equal(offline.partial,true)
  assert.deepEqual(offline.capitals,[])
  assert.equal(offline.summary,undefined)
})
