import test from 'node:test'
import assert from 'node:assert/strict'
import { countryIntroduction, countryProfile, currentClaims, entityMatchesCode, fetchCountryProfile } from '../server/countryProfile.ts'
import { getCountryFacts } from '../src/countryFacts.ts'

const claim = (value: unknown, extra = {}) => ({mainsnak:{datavalue:{value}}, ...extra})
test('country identity lookup excludes expired, future and deprecated claims', () => {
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
test('country facts use the reviewed snapshot with both a working and a failed article source', async () => {
  const fakeFetch: typeof fetch = async input => {
    const url=String(input)
    let body: unknown
    if(url.includes('/page/summary/')) body={wikibase_item:'Q232',title:'Казахстан',extract:'Казахста́н, устар. Казакста́н — государство, расположенное преимущественно в Центральной Азии и частично в Восточной Европе. Следующее предложение.',content_urls:{desktop:{page:'https://ru.wikipedia.org/wiki/Казахстан'}}}
    else if(url.includes('Q232.json')) body={entities:{Q232:{claims:{P297:[claim('KZ')],P36:[claim({id:'Q1520'})],P37:[claim({id:'Q9252'},{qualifiers:{P518:[{datavalue:{value:{id:'Qpart'}}}]}})],P38:[claim({id:'Q173751'}),claim({id:'Qterritory'},{qualifiers:{P518:[{datavalue:{value:{id:'Qpart'}}}]}})],P2046:[claim({amount:'+2724900',unit:'http://www.wikidata.org/entity/Q712226'})]}}}}
    else throw new Error('Unexpected source')
    return Response.json(body)
  }
  const profile=await fetchCountryProfile('KZ','ru',fakeFetch)
  assert.match(profile.summary!,/Европе\./)
  assert.equal(profile.areaKm2,2724910)
  assert.match(profile.areaSource!, /unstats\.un\.org/)
  assert.equal(profile.population?.year,2025)
  const reviewed = getCountryFacts('KZ', 'ru')!.profile
  assert.deepEqual(profile.capitals, ['Астана'])
  assert.deepEqual(profile.languages, reviewed.languages)
  assert.deepEqual(profile.currencies, reviewed.currencies)
  assert.equal(profile.factsRevision, reviewed.factsRevision)
  assert.equal(profile.partial,false)
  const offline=await fetchCountryProfile('KZ','ru',async()=>{throw new Error('offline')})
  assert.equal(offline.areaKm2, profile.areaKm2)
  assert.equal(offline.partial,true)
  assert.deepEqual(offline, { ...reviewed, partial: true })
  assert.equal(offline.summary,undefined)
})

test('country introductions keep useful numbers and separate population and area figures', () => {
  const text = countryIntroduction('The country consists of 50 states. Its population exceeds 300 million. Its total area is 9000000 square kilometers. It borders Canada and Mexico.', 'en')
  assert.match(text, /50 states/)
  assert.match(text, /Canada and Mexico/)
  assert.doesNotMatch(text, /300 million|9000000/)
  assert.equal(countryIntroduction('A country (also called America (U.S.) in English) has 50 states. It borders Canada.', 'en'), 'A country has 50 states. It borders Canada.')
})

test('verified articles and facts can use a newly supported language', async () => {
  const fetcher: typeof fetch = async input => {
    const url = new URL(String(input))
    if (url.hostname === 'fr.wikipedia.org' && url.pathname.includes('/page/summary/')) {
      return Response.json({ wikibase_item: 'Q183', title: 'Allemagne', extract: 'L’Allemagne est un pays situé en Europe centrale qui partage ses frontières avec neuf pays. Son territoire s’étend de la mer du Nord et de la mer Baltique aux Alpes bavaroises.',
        content_urls: { desktop: { page: 'https://fr.wikipedia.org/wiki/Allemagne' } } })
    }
    if (url.pathname.endsWith('/Q183.json')) return Response.json({ entities: { Q183: {
      claims: { P297: [claim('DE')], P36: [claim({ id: 'Q64' })] }, sitelinks: { frwiki: { title: 'Allemagne' } },
    } } })
    return new Response('', { status: 503 })
  }
  const profile = await fetchCountryProfile('DE', 'fr', fetcher)
  assert.deepEqual(profile.capitals, ['Berlin'])
  assert.equal(profile.article?.language, 'fr')
  assert.equal(profile.article?.url, 'https://fr.wikipedia.org/wiki/Allemagne')
  assert.match(profile.summary!, /Europe centrale/)
})

test('a failed summary endpoint falls back to a verified Wikipedia introduction', async () => {
  const fakeFetch: typeof fetch = async input => {
    const url = new URL(String(input))
    if (url.pathname.includes('/page/summary/')) return new Response('', {status: 503})
    if (url.hostname === 'en.wikipedia.org') return Response.json({query:{pages:{1:{title:'United States',pageprops:{wikibase_item:'Q30'},extract:'The United States is a country in North America. It consists of 50 states and borders Canada and Mexico.'}}}})
    if (url.pathname.includes('Q30.json')) return Response.json({entities:{Q30:{claims:{P297:[claim('US')],P37:[claim({id:'Qdeprecated'},{rank:'deprecated'}),claim({id:'Q9999'},{qualifiers:{P518:[{datavalue:{value:{id:'Qregion'}}}]}})],P2936:[claim({id:'Q1860'},{rank:'preferred'})]}}}})
    throw new Error('Unexpected source')
  }
  const profile = await fetchCountryProfile('US', 'en', fakeFetch)
  assert.deepEqual(profile.languages, ['English'])
  assert.match(profile.summary!, /50 states/)
  assert.equal(profile.partial, false, 'absent facts are distinct from a failed source')
  assert.equal(profile.article?.url, 'https://en.wikipedia.org/wiki/United_States')
})

test('retry bypasses a cached partial result instead of returning the same failure', async () => {
  const originalFetch = globalThis.fetch
  let calls = 0
  globalThis.fetch = async () => { calls++; throw new Error('offline') }
  try {
    await countryProfile('AQ', 'en')
    const firstCalls = calls
    await countryProfile('AQ', 'en')
    assert.equal(calls, firstCalls)
    await countryProfile('AQ', 'en', true)
    assert.ok(calls > firstCalls)
  } finally { globalThis.fetch = originalFetch }
})

test('the facts endpoint never requests an external article or reuses older cached facts', async () => {
  const originalFetch = globalThis.fetch
  const requests: string[] = []
  globalThis.fetch = async input => {
    requests.push(String(input))
    throw new Error('offline')
  }
  try {
    const snapshot = await countryProfile('cn', 'en', true, true)
    assert.deepEqual(snapshot, getCountryFacts('CN', 'en')!.profile)
    assert.deepEqual(snapshot.languages, ['Putonghua'])
    assert.equal(snapshot.summary, undefined)
    assert.equal(snapshot.partial, false)
    assert.deepEqual(requests, [])
    await assert.rejects(countryProfile('ZZ', 'en', false, true), /Unsupported country code/)
  } finally { globalThis.fetch = originalFetch }
})

test('a Wikidata description can accompany reviewed facts while Wikipedia is unavailable',async()=>{
  const fakeFetch:typeof fetch=async input=>{
    const url=new URL(String(input))
    if(url.hostname==='query.wikidata.org')return Response.json({results:{bindings:[{code:{value:'GG'},item:{value:'http://www.wikidata.org/entity/Q25230'}}]}})
    if(url.pathname.includes('Q25230.json'))return Response.json({entities:{Q25230:{claims:{P297:[claim('GG')],P36:[claim({id:'Q100'})],P2046:[claim({amount:'+78',unit:'http://www.wikidata.org/entity/Q712226'})]},descriptions:{en:{value:'British Crown dependency in the English Channel'}},sitelinks:{enwiki:{title:'Bailiwick of Guernsey'}}}}})
    return new Response('Rate limited',{status:429})
  }
  const profile=await fetchCountryProfile('GG','en',fakeFetch)
  assert.equal(profile.areaKm2,78)
  assert.deepEqual(profile.capitals,['St. Peter Port'])
  assert.match(profile.summary!,/Crown dependency/)
  assert.equal(profile.entityUrl,'https://www.wikidata.org/wiki/Q25230')
  assert.equal(profile.partial,true)
})

test('verified facts are delivered while the article is still pending', { timeout: 3000 }, async () => {
  const article = Promise.withResolvers<Response>()
  const facts = Promise.withResolvers<Awaited<ReturnType<typeof fetchCountryProfile>>>()
  const fakeFetch: typeof fetch = async input => {
    const url = new URL(String(input))
    if (url.hostname === 'query.wikidata.org') return Response.json({ results: { bindings: [{ code: { value: 'AD' }, item: { value: 'http://www.wikidata.org/entity/Q228' } }] } })
    if (url.pathname.includes('Q228.json')) return Response.json({ entities: { Q228: { claims: {
      P297: [claim('AD')], P2046: [claim({ amount: '+468', unit: 'http://www.wikidata.org/entity/Q712226' })],
    } } } })
    if (url.pathname.includes('/page/summary/')) return article.promise
    throw new Error('Unexpected source')
  }
  let complete = false
  const profile = fetchCountryProfile('AD','en',fakeFetch,facts.resolve).then(value => {
    complete = true
    return value
  })
  try {
    const early = await facts.promise
    assert.equal(early.areaKm2,468)
    assert.equal(early.summary,undefined)
    assert.equal(complete,false)
  } finally {
    article.resolve(Response.json({ wikibase_item: 'Q228', title: 'Andorra', extract: 'Andorra is a country in the Pyrenees.', content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Andorra' } } }))
  }
  assert.match((await profile).summary!, /Pyrenees/)
})
