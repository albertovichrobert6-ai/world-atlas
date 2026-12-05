import test from 'node:test'
import assert from 'node:assert/strict'
import { cachedCountryProfile, refreshCountryProfile } from '../src/countryProfileCache.ts'
import { getCountryFacts } from '../src/countryFacts.ts'

test('profile requests share in-flight work and retain verified values after malformed or failed updates', async () => {
  const original=globalThis.fetch
  const profile={code:'US',partial:false,capitals:['Washington'],languages:['English'],currencies:['USD'],summary:'Verified'}
  let count=0
  globalThis.fetch=async()=>{count++;await new Promise(resolve=>setTimeout(resolve,5));return new Response(JSON.stringify(profile))}
  try {
    const [a,b]=await Promise.all([refreshCountryProfile('US','en'),refreshCountryProfile('US','en')])
    assert.equal(count,1);assert.deepEqual(a,b)
    assert.deepEqual(a.capitals, getCountryFacts('US','en')!.profile.capitals)
    assert.equal(a.factsRevision, getCountryFacts('US','en')!.profile.factsRevision)
    assert.equal(cachedCountryProfile('US','en')?.summary,'Verified')
    assert.equal(cachedCountryProfile('US','ru'),null)
    globalThis.fetch=async()=>new Response(JSON.stringify({code:'US',partial:true,capitals:[],languages:[],currencies:[]}))
    assert.equal((await refreshCountryProfile('US','en')).summary,'Verified')
    globalThis.fetch=async()=>new Response(JSON.stringify({...profile,code:'BR'}))
    await assert.rejects(refreshCountryProfile('US','en'))
    assert.equal(cachedCountryProfile('US','en')?.summary,'Verified')
    globalThis.fetch=async()=>new Response(JSON.stringify({...profile,summary:{text:'invalid'}}))
    await assert.rejects(refreshCountryProfile('US','en'))
    globalThis.fetch=async()=>{throw new Error('offline')}
    await assert.rejects(refreshCountryProfile('US','en'))
    assert.equal(cachedCountryProfile('US','en')?.summary,'Verified')
  } finally {globalThis.fetch=original}
})
