import test from 'node:test'
import assert from 'node:assert/strict'
import type { TestContext } from 'node:test'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, resolve, sep } from 'node:path'
import { createComparisonDataService } from '../server/comparisonCache.ts'
import { INDICATORS, type IndicatorConfig, type IndicatorSeries } from '../server/comparisonIndicators.ts'
import legacySignatures from '../server/comparisonCacheV2Signatures.json' with { type: 'json' }

const configs: Record<string, IndicatorConfig> = INDICATORS
const worldBank = Object.entries(configs).filter(([, config]) => config.provider !== 'undp')
const education = Object.entries(configs).filter(([, config]) => config.provider === 'undp')
const sampleValue = (config: IndicatorConfig) => {
  const value = [20, 10, 5, 1, 50, 100, 1000].find(config.valid)
  assert.notEqual(value, undefined, `A valid test observation is required for ${config.id}`)
  return value!
}
const sourceId = (input: string | URL | Request) => new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url).pathname.split('/').at(-1)!
const nowDate = () => new Date('2026-11-05T12:00:00.000Z')
const quiet = { warn: () => {}, sleep: async () => {} }
function fixtures(now: () => Date) {
  const fetch: typeof globalThis.fetch = async input => {
    const config = Object.values(configs).find(config => config.id === sourceId(input))!
    assert.ok(config)
    return Response.json([{ pages: 1, lastupdated: '2026-10-08' }, [2024, 2025].map(year => ({ country: { id: 'AT' }, date: String(year), value: sampleValue(config) }))])
  }
  const fetchEducation = async () => new Map<string, IndicatorSeries>(education.map(([key, config]) => {
    const history = [{ value: sampleValue(config), year: 2025 }, { value: sampleValue(config), year: 2024 }]
    return [key, { values: new Map([['AT', history[0]]]), history: new Map([['AT', history]]), loadedAt: now().toISOString(), sourceUpdatedAt: '2026-10-08' }]
  }))
  return { fetch, fetchEducation }
}
async function isolated(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), 'world-atlas-comparison-'))
  const target = resolve(directory)
  assert.ok(target.startsWith(resolve(tmpdir()) + sep) && basename(target).startsWith('world-atlas-comparison-'))
  t.after(() => rm(target, { recursive: true, force: true }))
  return { directory, cachePath: join(directory, 'comparison-cache.json') }
}

test('successful source histories survive an atomic disk roundtrip and fresh cache avoids network requests', async t => {
  const { directory, cachePath } = await isolated(t)
  const service = createComparisonDataService({ cachePath, now: nowDate, ...fixtures(nowDate), ...quiet })
  await service.refreshComparisonData()
  const before = await service.comparisonScores(['AT'])
  assert.ok(before.length > 0)
  const meta = service.comparisonMeta()
  assert.equal(meta.status, 'ready')
  assert.equal(meta.sources.length, Object.keys(configs).length)
  assert.ok(meta.checkedAt)
  const disk = JSON.parse(await readFile(cachePath, 'utf8'))
  assert.ok(Object.values(disk.sources).every((source: any) => source.series.history[0][1].length === 2))
  assert.deepEqual(await readdir(directory), ['comparison-cache.json'])
  let requests = 0
  const restored = createComparisonDataService({ cachePath, now: nowDate, fetch: async () => { requests++; throw new Error('Must use fresh disk cache') }, fetchEducation: async () => { requests++; throw new Error('Must use fresh disk cache') }, ...quiet })
  await restored.ready
  assert.deepEqual(await restored.comparisonScores(['AT']), before)
  assert.equal(requests, 0)
  assert.deepEqual(restored.comparisonMeta().sources, meta.sources)
  assert.equal(restored.comparisonMeta().checkedAt, meta.checkedAt)
  const snapshot=await restored.comparisonSnapshot(['AT'])
  assert.equal(snapshot.complete,true)
  assert.equal(snapshot.scores.length,30)
  assert.ok(snapshot.scores.some(row=>row.data?.yearCandidates?.length===2))
  assert.deepEqual(await service.comparisonSnapshot(['AT']),snapshot)
  disk.version = 1
  delete disk.supplemental
  delete disk.revisions
  await writeFile(cachePath, JSON.stringify(disk))
  const migrated = createComparisonDataService({ cachePath, now: nowDate, fetch: async () => { requests++; throw new Error('Migration must retain the old cache') }, ...quiet })
  await migrated.ready
  assert.deepEqual(await migrated.comparisonScores(['AT']), before)
  assert.equal(requests, 0)
  assert.equal(JSON.parse(await readFile(cachePath, 'utf8')).version, 2)
})

test('outages and empty responses retain cache; stale scores return before background refresh completes', async t => {
  const { cachePath } = await isolated(t)
  let clock = nowDate(), mode: 'ready' | 'blocked' | 'empty' = 'ready'
  let release = () => {}
  const gate = new Promise<void>(resolve => { release = resolve })
  const fixture = fixtures(() => clock)
  const service = createComparisonDataService({ cachePath, now: () => clock, attempts: 1, ...quiet,
    fetch: async (input, init) => {
      if (mode === 'blocked') { await gate; throw new Error('Simulated source outage') }
      if (mode === 'empty') return Response.json([{ pages: 1 }, []])
      return fixture.fetch(input, init)
    },
    fetchEducation: async () => { if (mode === 'blocked') { await gate; throw new Error('Simulated source outage') }; if (mode === 'empty') return new Map(); return fixture.fetchEducation() },
  })
  await service.refreshComparisonData()
  const before = await service.comparisonScores(['AT']), first = service.comparisonMeta()
  clock = new Date(clock.getTime() + 24 * 60 * 60_000 + 1)
  mode = 'blocked'
  const result = await Promise.race([service.comparisonScores(['AT']), new Promise<never>((_, reject) => { const timer = setTimeout(() => reject(new Error('Cached response waited for network')), 250); timer.unref() })])
  assert.deepEqual(result, before)
  assert.equal(service.comparisonMeta().refreshing, true)
  release()
  await service.refreshComparisonData()
  assert.equal(service.comparisonMeta().status, 'partial')
  assert.equal(service.comparisonMeta().checkedAt, first.checkedAt)
  assert.ok(service.comparisonMeta().sources.every(source => source.status === 'cached' && source.stale && source.error))
  const expectedCached = before.map(row => ({...row, data: {...row.data!,
    checkedSources: row.data!.checkedSources!.map(source => ({...source, status:'cached'}))}}))
  mode = 'empty'
  await service.refreshComparisonData(true)
  assert.deepEqual(await service.comparisonScores(['AT']), expectedCached)
  assert.equal((await service.comparisonScores(['AQ'])).find(row => row.criterionId === 'law')?.data?.availability,'temporarily_unavailable')
  assert.equal(service.comparisonMeta().checkedAt, first.checkedAt)
  let requests = 0
  const restored = createComparisonDataService({ cachePath, now: () => clock, fetch: async () => { requests++; throw new Error('Retry is not due yet') }, ...quiet })
  await restored.ready
  assert.deepEqual(await restored.comparisonScores(['AT']), expectedCached)
  assert.equal(requests, 0)
  assert.equal(restored.comparisonMeta().status, 'partial')
})

test('transient retries and concurrency are bounded; only failed sources retry after fifteen minutes', async t => {
  await isolated(t)
  let clock = nowDate(), active = 0, maximum = 0, failed = false
  const firstId = worldBank[0][1].id
  const requests = new Map<string, number>()
  const fixture = fixtures(() => clock)
  const service = createComparisonDataService({ now: () => clock, ...quiet, fetchEducation: fixture.fetchEducation,
    fetch: async (input, init) => {
      const id = sourceId(input), attempt = (requests.get(id) || 0) + 1
      requests.set(id, attempt); active++; maximum = Math.max(maximum, active)
      try {
        await new Promise(resolve => setTimeout(resolve, 2))
        if (id === firstId && (attempt <= 2 || failed)) throw new TypeError('Temporary network failure')
        return fixture.fetch(input, init)
      } finally { active-- }
    },
  })
  await service.refreshComparisonData()
  assert.equal(requests.get(firstId), 3)
  assert.ok(maximum <= 4)
  assert.equal(service.comparisonMeta().status, 'ready')
  const checkedAt = service.comparisonMeta().checkedAt
  clock = new Date(clock.getTime() + 1000); failed = true
  await service.refreshComparisonData(true)
  assert.equal(service.comparisonMeta().sources.filter(source => source.status === 'cached').length, 1)
  const count = [...requests.values()].reduce((sum, value) => sum + value, 0)
  clock = new Date(clock.getTime() + 14 * 60_000)
  await service.refreshComparisonData()
  assert.equal([...requests.values()].reduce((sum, value) => sum + value, 0), count)
  clock = new Date(clock.getTime() + 60_000); failed = false
  await service.refreshComparisonData()
  assert.equal([...requests.values()].reduce((sum, value) => sum + value, 0), count + 1)
  assert.equal(service.comparisonMeta().status, 'ready')
  assert.equal(service.comparisonMeta().checkedAt, checkedAt, 'A partial retry must not claim every source was refreshed together')
})

test('corrupt files recover, while cached invalid, future and aggregate observations are rejected', async t => {
  const { cachePath } = await isolated(t)
  await writeFile(cachePath, '{corrupt JSON')
  const service = createComparisonDataService({ cachePath, now: nowDate, ...fixtures(nowDate), ...quiet })
  await service.ready
  assert.equal(service.comparisonMeta().status, 'unavailable')
  assert.ok(service.comparisonMeta().cacheError)
  await service.refreshComparisonData()
  const before = await service.comparisonScores(['AT'])
  assert.equal(service.comparisonMeta().cacheError, null)
  const disk = JSON.parse(await readFile(cachePath, 'utf8'))
  for (const [key, source] of Object.entries(disk.sources) as Array<[string, any]>) {
    const value = sampleValue(configs[key])
    source.series.history.push(['AT', [{ value, year: 2027 }, { value, year: 2010 }, { value: null, year: 2025 }]])
    source.series.history.push(['1W', [{ value, year: 2025 }]])
    if (!configs[key].valid(-999)) source.series.history.push(['AT', [{ value: -999, year: 2026 }]])
  }
  await writeFile(cachePath, JSON.stringify(disk))
  let requests = 0
  const restored = createComparisonDataService({ cachePath, now: nowDate, fetch: async () => { requests++; throw new Error('Fresh valid observations should survive') }, ...quiet })
  await restored.ready
  assert.deepEqual(await restored.comparisonScores(['AT']), before)
  assert.deepEqual(await restored.comparisonScores(['1W']), [])
  assert.equal(requests, 0)
  const [key] = Object.keys(disk.sources)
  disk.sources[key].signature = 'an older indicator definition'
  await writeFile(cachePath, JSON.stringify(disk))
  const changed = createComparisonDataService({ cachePath, now: nowDate, ...fixtures(nowDate), ...quiet })
  await changed.ready
  assert.equal(changed.comparisonMeta().sources.find(source => source.id === configs[key].id)?.loadedAt, null)
  assert.equal(changed.comparisonMeta().checkedAt, null)
})

test('source and packaged legacy digests both migrate to one raw-series identity without network access', async t => {
  const { cachePath } = await isolated(t)
  const config = INDICATORS.ruleOfLaw
  const options = {cachePath, indicators:{ruleOfLaw:config}, now:nowDate, ...fixtures(nowDate), ...quiet}
  const service = createComparisonDataService(options)
  await service.refreshComparisonData()
  const payload = JSON.parse(await readFile(cachePath,'utf8'))
  const stable = payload.sources.ruleOfLaw.signature
  const accepted = (legacySignatures as Record<string,string[]>)[stable]
  assert.equal(accepted.length,2)
  for (const digest of accepted) {
    payload.sources.ruleOfLaw.signature = digest
    await writeFile(cachePath,JSON.stringify(payload))
    const migrated = createComparisonDataService({...options,fetch:async()=>{throw Error('Unexpected refresh')}})
    await migrated.ready
    const snapshot = await migrated.comparisonSnapshot(['AT'])
    assert.equal(snapshot.meta.status,'ready')
    assert.equal(snapshot.meta.refreshing,false)
    assert.ok(snapshot.scores.find(r=>r.criterionId==='law')!.data!.value != null)
    assert.equal(JSON.parse(await readFile(cachePath,'utf8')).sources.ruleOfLaw.signature,stable)
  }
})

test('repeated WDI pages, changed releases and short responses retain the previous accepted series', async () => {
  const config = INDICATORS.ruleOfLaw
  let fault = ''
  const service = createComparisonDataService({indicators:{ruleOfLaw:config}, now:nowDate, attempts:1, ...quiet,
    fetch:async input => {
      const page = Number(new URL(String(input)).searchParams.get('page') || 1)
      const meta = {pages:2, page:fault==='repeat'?1:page,total:fault==='short'?3:2,lastupdated:page===2&&fault==='mixed'?'2026-10-12':'2026-10-10'}
      return Response.json([meta,[{country:{id:'AT'},date:String(2026-page),value:fault?5:79}]])
    }})
  await service.refreshComparisonData(true)
  for (fault of ['repeat','short','mixed']) {
    await service.refreshComparisonData(true)
    const meta = service.comparisonMeta()
    assert.equal(meta.sources[0].status,'cached')
    const row=(await service.comparisonSnapshot(['AT'])).scores.find(v=>v.criterionId==='law')!
    assert.equal(row.data!.sources[0].value,79)
  }
})
