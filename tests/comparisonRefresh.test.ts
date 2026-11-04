import test from 'node:test'
import assert from 'node:assert/strict'

test('a failed or empty refresh retains cached values and does not claim a full refresh', async t => {
  const originalFetch=globalThis.fetch
  let mode:'ready'|'error'|'empty'='ready'
  t.mock.method(console,'warn',()=>{})
  globalThis.fetch=async()=>{
    if(mode==='error')throw new Error('Simulated source outage')
    return Response.json([{pages:1,lastupdated:'2026-10-08'},mode==='empty'?[]:[{country:{id:'AT'},date:String(new Date().getUTCFullYear()-1),value:20}]])
  }
  try {
    const { comparisonMeta, comparisonScores, refreshComparisonData }=await import('../server/comparisonData.ts')
    await refreshComparisonData()
    const first=comparisonMeta()
    assert.equal(first.status,'ready')
    assert.ok(first.checkedAt)
    const before=await comparisonScores(['AT'])
    assert.equal(before.length,9)
    for(const failure of ['error','empty'] as const){
      mode=failure
      await refreshComparisonData(true)
      const meta=comparisonMeta()
      assert.equal(meta.status,'partial')
      assert.equal(meta.checkedAt,first.checkedAt)
      assert.ok(meta.sources.every(source=>source.status==='cached'))
      assert.deepEqual(await comparisonScores(['AT']),before)
    }
  } finally {globalThis.fetch=originalFetch}
})
