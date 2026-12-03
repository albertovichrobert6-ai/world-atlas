import assert from 'node:assert/strict'
import { once } from 'node:events'
import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import codes from '../../country-data/country-codes.json' with { type: 'json' }
import { CRITERION_GROUPS, calculateComparisonTotals, type CompareScore } from '../../src/comparisonModel.ts'
import { validateComparisonSnapshot } from '../../src/comparisonSnapshot.ts'

const directory = resolve(process.argv[2] || '')
if (!process.argv[2]) throw new Error('Pass the directory produced by capture.mts.')
const status = JSON.parse(await readFile(join(directory, 'source-status.json'), 'utf8'))
assert.equal(status.refreshing, false)
const clock = new Date(Math.max(...[status.checkedAt,status.lastAttemptAt,...status.sources.map((s:{loadedAt:string|null})=>s.loadedAt)].filter(Boolean).map(Date.parse)))
// A replay uses the observation cutoff and freshness of the captured release.
const RealDate = Date
class AuditDate extends RealDate {
  constructor(value?: string | number | Date) { super(value === undefined ? clock.getTime() : value instanceof RealDate ? value.getTime() : value) }
  static now() { return clock.getTime() }
}
globalThis.Date = AuditDate as DateConstructor
process.env.PORT = '0'
process.env.ATLAS_SINGLE_USER_SYNC = '0'
delete process.env.ATLAS_DESKTOP_TOKEN
process.env.WORLD_ATLAS_COMPARISON_CACHE_FILE = join(directory, 'http-cache.json')
await copyFile(join(directory, 'after.json'), process.env.WORLD_ATLAS_COMPARISON_CACHE_FILE)
const { server } = await import('../../server/index.ts')
if (!server.listening) await once(server, 'listening')
const address = server.address()
assert.ok(address && typeof address !== 'string')
async function snapshot(selected: string[]) {
  const response = await fetch('http://127.0.0.1:' + (address as {port: number}).port + '/api/compare?format=snapshot&countries=' + selected.join(','))
  assert.equal(response.status, 200, selected.join(','))
  const result = validateComparisonSnapshot(await response.json(), selected, clock)
  assert.equal(result.meta.refreshing, false)
  return result.scores
}
const singles = new Map<string, CompareScore[]>()
const groupChecks = []
try {
  await writeFile(join(directory, 'catalog.json'), JSON.stringify(CRITERION_GROUPS))
  for (const code of codes) singles.set(code, await snapshot([code]))
  await writeFile(join(directory, 'actual.json.gz'), gzipSync(JSON.stringify([...singles.values()].flat())))
  const batches: string[][] = []
  for (let offset = 0; offset < codes.length; offset += 6) batches.push(codes.slice(offset, offset + 6))
  for (let size = 1; size <= 6; size++) batches.push(['ET','CN','IN','AU','NZ','UA'].slice(0, size))
  batches.push(['FO','JE','AQ','TW','XK','GL'], ['AQ','BV','HM'], ['AF','AO','AI','AG','AW'])
  for (const selected of batches) {
    const rows = await snapshot(selected)
    for (const code of selected) assert.deepEqual(rows.filter(row => row.countryCode === code), singles.get(code))
    const countries = selected.map(code => ({ code, name: code, category: '', experience: 'never' as const }))
    const users = Object.fromEntries(selected.map(code => [code, { crime: 7 }]))
    const { data, final } = calculateComparisonTotals(countries, rows, {}, 1)
    assert.deepEqual(data, final)
    for (const trust of [0, .5, 1]) {
      const unscored = calculateComparisonTotals(countries, rows, {}, trust).final
      if (trust !== 1) assert.ok(unscored.every(total => total.final === null && total.rank === null))
      const mode = calculateComparisonTotals(countries, rows, users, trust)
      for (const [index, total] of mode.data.entries()) {
        assert.equal(total.final, data[index].final)
        assert.equal(total.rank, data[index].rank)
        assert.equal(total.provisionalRank, data[index].provisionalRank)
      }
      const reverse = calculateComparisonTotals([...countries].reverse(), [...rows].reverse(), users, trust)
      for (const total of mode.final) {
        assert.deepEqual(total, reverse.final.find(other => other.code === total.code))
        assert.ok(total.final === null || total.final >= 0 && total.final <= 10)
        if (trust === 0) assert.ok(total.final === 7 && total.rank === 1)
        if (trust === .5) assert.equal(total.final, total.dataTotal === null ? null : (total.dataTotal + 7) / 2)
        if (total.rankEligible) assert.equal(total.rank, 1 + mode.final.filter(other => other.rankEligible && other.final! > total.final!).length)
      }
    }
    groupChecks.push({ selected, data: data.map(({code, dataTotal, rank, inclusiveRank, provisionalRank, warning, indexCount}) =>
      ({code, dataTotal, rank, inclusiveRank, provisionalRank, warning, indexCount})) })
  }
  await writeFile(join(directory, 'groups.json'), JSON.stringify(groupChecks))
  console.log(codes.length, 'individual snapshots;', batches.length, 'group snapshots with mode/order checks')
} finally {
  server.closeAllConnections()
  await new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done()))
  globalThis.Date = RealDate
}
