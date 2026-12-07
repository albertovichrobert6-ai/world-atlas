import assert from 'node:assert/strict'
import { copyFile, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { gzipSync, gunzipSync } from 'node:zlib'
import countryCodes from '../../country-data/country-codes.json' with { type: 'json' }
import auditSummary from '../../docs/compare-verification/summary.json' with { type: 'json' }
import external from '../../docs/compare-verification/external.json' with { type: 'json' }
import { createComparisonDataService } from '../../server/comparisonCache.ts'
import { comparisonProviders } from '../../server/comparisonProviders.ts'
import { absCensusProvider } from '../../server/absCensusProvider.ts'
import { ilostatProvider } from '../../server/ilostatProvider.ts'
import { unodcProvider } from '../../server/unodcProvider.ts'
import { wppProvider } from '../../server/wppProvider.ts'
import { CRITERION_GROUPS, calculateComparisonTotals, comparisonBasis, resolveComparisonScores, type CompareScore, type DataSource } from '../../src/comparisonModel.ts'
import { publisherArchive, sha256 } from './archive.mts'

const [baselineArg, outputArg, cutoffArg] = process.argv.slice(2)
const cutoff = new Date(cutoffArg || '')
assert.ok(baselineArg && outputArg && Number.isFinite(cutoff.getTime()), 'Pass the baseline directory, a separate output directory and an ISO cutoff.')
const baseline = await realpath(baselineArg)
await mkdir(outputArg, { recursive: true })
const output = await realpath(outputArg)
assert.notEqual(output, baseline, 'Use a separate audit directory.')
const cache = resolve(output, 'after.json')
const frozen = await readFile(join(baseline, 'after.json'))
const frozenRowsFile = await readFile(join(baseline, 'actual.json.gz'))
const frozenRows: CompareScore[] = JSON.parse(gunzipSync(frozenRowsFile).toString())
const status = JSON.parse(await readFile(join(baseline, 'source-status.json'), 'utf8'))
const frozenGroups = new Map<string, unknown>((JSON.parse(await readFile(join(baseline, 'groups.json'), 'utf8')) as typeof auditSummary.comparisons)
  .map(group => [group.selected.join(), group.data]))
assert.ok(Date.parse(status.lastAttemptAt) <= cutoff.getTime(), 'Audit cutoff predates the baseline.')
await copyFile(join(baseline, 'after.json'), cache)
const archive = await publisherArchive(join(output, 'releases'), process.argv.includes('--replay'))
const groups = auditSummary.comparisons.map(group => group.selected)
const sourceChecks = [['PT', 'ES'], ['MR', 'SN']]
const control = ['HN', 'HR', 'HT', 'HU', 'ID', 'IE']
const controlIndex = groups.findIndex(group => group.join() === control.join())
assert.equal(groups.length, 50)
assert.ok(controlIndex >= 0)
const indexSections = CRITERION_GROUPS.map(group => ({ id: group.id, criteria: group.criteria.filter(criterion => criterion.indexEligible !== false && !criterion.personalOnly) }))
const criteria = indexSections.flatMap(group => group.criteria.map(criterion => criterion.id))
assert.equal(criteria.length, 28)
const plan = [
  { stage: 'baseline', sources: [] },
  { stage: 'wpp', sources: [wppProvider.id] },
  { stage: 'unodc', sources: [unodcProvider.id] },
  { stage: 'ilostat-abs', sources: [ilostatProvider.id, absCensusProvider.id] },
  { stage: 'uis-jme-broadband', sources: ['uis:AIR.1.GLAST', 'uis:AIR.2.GPV.GLAST', 'uis:ROFST.1.CP', 'SH.STA.STNT.ME.ZS', 'IT.NET.BBND.P2'] },
  { stage: 'gni-territories', sources: ['NY.GNP.PCAP.PP.KD'] },
]
const newSources = new Set([wppProvider.id, unodcProvider.id, ilostatProvider.id, absCensusProvider.id])
const enabledSources = new Set<string>()
const selectedSource = (source?: DataSource) => source && { dataset: source.datasetId, year: source.year, value: source.value, unit: source.unit, qualifier: source.qualifier }
const key = (row: CompareScore) => `${row.countryCode}:${row.criterionId}`
const index = (rows: CompareScore[]) => new Map(rows.map(row => [key(row), row.data]))

function measure(rows: CompareScore[], previous: Map<string, CompareScore['data']>) {
  const cells = rows.map(row => {
    const before = previous.get(key(row))
    const after = row.data
    const addedYears = (after?.yearCandidates || []).filter(candidate => !before?.yearCandidates?.some(old => old.year === candidate.year))
    const removedYears = (before?.yearCandidates || []).filter(candidate => !after?.yearCandidates?.some(next => next.year === candidate.year))
    const published = selectedSource(after?.latestObservation)
    const oldPublication = selectedSource(before?.latestObservation)
    const scored = selectedSource(after?.yearCandidates?.[0]?.sources[0])
    const oldScore = selectedSource(before?.yearCandidates?.[0]?.sources[0])
    if (JSON.stringify(published) === JSON.stringify(oldPublication) && JSON.stringify(scored) === JSON.stringify(oldScore) && !addedYears.length && !removedYears.length) return null
    return {
      code: row.countryCode, criterion: row.criterionId, publishedBefore: oldPublication ?? null, publishedAfter: published ?? null,
      scoreBefore: before?.value ?? null, scoreAfter: after?.value ?? null,
      addedYears: addedYears.map(year => selectedSource(year.sources[0])), removedYears: removedYears.map(year => selectedSource(year.sources[0])),
    }
  }).filter(cell => cell !== null)
  return {
    published: rows.filter(row => row.data?.latestObservation).length,
    scoreable: rows.filter(row => row.data?.value != null).length,
    eligibleYearsAdded: cells.reduce((count, cell) => count + cell.addedYears.length, 0),
    eligibleYearsRemoved: cells.reduce((count, cell) => count + cell.removedYears.length, 0),
    cells,
  }
}

function compareGroup(selected: string[], rows: CompareScore[]) {
  const countries = selected.map(code => ({ code, name: code, category: '', experience: 'never' as const }))
  const basis = comparisonBasis(countries, rows)
  const resolved = index(resolveComparisonScores(countries, rows))
  const sections = indexSections.filter(group => group.criteria.some(criterion => basis.indexCriterionIds.has(criterion.id))).map(group => group.id)
  const exclusions = criteria.flatMap(criterion => {
    if (basis.indexCriterionIds.has(criterion)) return []
    if (!basis.countryCodes.size) return [{ criterion, reason: 'insufficient_individual_coverage' }]
    const blockers = [...basis.countryCodes].flatMap<{ code: string; reason: string; year?: number }>(code => {
      const data = resolved.get(`${code}:${criterion}`)
      return !data || data.value == null ? [{ code, reason: data?.availability || 'not_published', year: data?.latestObservation?.year }]
        : data.comparable === false ? [{ code, reason: 'different_years', year: data.year }] : []
    })
    return [{ criterion, reason: blockers.length ? 'observation_excluded' : 'section_below_half', ...(blockers.length ? { blockers } : {}) }]
  })
  const data = calculateComparisonTotals(countries, rows, {}, 1).data.map(total => ({
    code: total.code, dataTotal: total.dataTotal, rank: total.rank, inclusiveRank: total.inclusiveRank,
    provisionalRank: total.provisionalRank, warning: total.warning, indexCount: total.indexCount, current: total.scoredCount,
    inScore: total.dataBasis === 'shared' ? total.indexCount : total.scoredCount, dataBasis: total.dataBasis,
  }))
  const years = Object.fromEntries([...basis.indexCriterionIds].map(criterion => [criterion, [...basis.countryCodes].map(code => resolved.get(`${code}:${criterion}`)!.year)]))
  return {
    selected, participants: [...basis.countryCodes], sufficient: basis.sufficient, indexCriteria: [...basis.indexCriterionIds],
    coveredGroups: basis.coveredGroups, sections, years, exclusions, data,
  }
}

type Phase = ReturnType<typeof measure> & {
  stage: string
  comparisons: ReturnType<typeof compareGroup>[]
  groupChanges: { increased: number; decreased: number; participantsChanged: number }
  sources: { id: string; sourceUpdatedAt: string | null }[]
}

// The ranking code uses the current UTC year. Run all phases under the same date.
const RealDate = Date
class AuditDate extends RealDate {
  constructor(value?: string | number | Date) { super(value === undefined ? cutoff.getTime() : value instanceof RealDate ? value.getTime() : value) }
  static now() { return cutoff.getTime() }
}
globalThis.Date = AuditDate as DateConstructor
let previous = index(frozenRows)
let candidateCheck: { checked: number; territories: number; newIndividualCells: number } | undefined
let finalMeta: ReturnType<ReturnType<typeof createComparisonDataService>['comparisonMeta']> | undefined
const stages: Phase[] = []
try {
  for (const { stage, sources } of plan) {
    sources.forEach(id => enabledSources.add(id))
    const service = createComparisonDataService({
      cachePath: cache, autoRefresh: false, now: () => cutoff, fetch: archive.fetch,
      providers: comparisonProviders.filter(provider => !newSources.has(provider.id) || enabledSources.has(provider.id)),
    })
    await service.ready
    if (sources.length) await service.refreshComparisonData(true, new Set(sources))
    const meta = service.comparisonMeta()
    finalMeta = meta
    assert.equal(meta.cacheError, null)
    const refreshed = meta.sources.filter(source => sources.includes(source.id))
    assert.equal(refreshed.length, sources.length)
    for (const source of refreshed) assert.equal(source.status, 'ready', `${source.id}: ${source.error ?? source.status}`)
    const rows = await service.comparisonScores(countryCodes, true)
    assert.equal(rows.length, 250 * 30)
    const { cells, ...coverage } = measure(rows, previous)
    const comparisons = [...groups, ...sourceChecks].map(selected => compareGroup(selected, rows.filter(row => selected.includes(row.countryCode))))
    if (stage === 'baseline') {
      assert.deepEqual(coverage, { published: 6129, scoreable: 5320, eligibleYearsAdded: 0, eligibleYearsRemoved: 0 })
      assert.deepEqual(cells, [], 'Base matrix differs from the original HTTP audit.')
      for (const group of comparisons.slice(0, groups.length)) {
        assert.deepEqual(group.data.map(({ current: _current, inScore: _inScore, dataBasis: _dataBasis, ...row }) => row), frozenGroups.get(group.selected.join()))
      }
      assert.equal(comparisons[controlIndex].indexCriteria.length, 20)
    }
    if (stage === 'wpp') {
      const next = index(rows)
      const candidates = external.publishedOutsideConnectedSources.filter(row => row.source === 'wpp')
      assert.equal(candidates.length, 50)
      for (const row of candidates) {
        const source = next.get(`${row.country}:${row.criterion}`)?.yearCandidates?.find(candidate => candidate.year === row.year)?.sources[0]
        assert.equal(source?.datasetId, `UN-WPP-2024:${row.field}`)
        assert.equal(source?.value, row.value)
        assert.equal(source?.unit, row.unit)
      }
      candidateCheck = {
        checked: candidates.length, territories: new Set(candidates.map(row => row.country)).size,
        newIndividualCells: candidates.filter(row => previous.get(`${row.country}:${row.criterion}`)?.value == null).length,
      }
    }
    await writeFile(join(output, stage + '.json.gz'), gzipSync(JSON.stringify({ rows, comparisons }), { level: 1 }))
    const oldGroups = stages.at(-1)?.comparisons
    const groupChanges = {
      increased: comparisons.slice(0, groups.length).filter((group, i) => oldGroups && group.indexCriteria.length > oldGroups[i].indexCriteria.length).length,
      decreased: comparisons.slice(0, groups.length).filter((group, i) => oldGroups && group.indexCriteria.length < oldGroups[i].indexCriteria.length).length,
      participantsChanged: comparisons.slice(0, groups.length).filter((group, i) => oldGroups && group.participants.join() !== oldGroups[i].participants.join()).length,
    }
    stages.push({ stage, ...coverage, groupChanges, comparisons, cells, sources: refreshed.map(({ id, sourceUpdatedAt }) => ({ id, sourceUpdatedAt })) })
    previous = index(rows)
    console.log(JSON.stringify({ stage, ...coverage, groupChanges, control: comparisons[controlIndex].indexCriteria.length }))
  }
} finally { globalThis.Date = RealDate }

const file = join(output, 'expansion-results.json')
const metadata = {
  baseline: { checkedAt: status.lastAttemptAt, cacheSha256: sha256(frozen), rowsSha256: sha256(frozenRowsFile) },
  cutoff: cutoffArg, countryCount: countryCodes.length, matrixCriteria: CRITERION_GROUPS.flatMap(group => group.criteria).length,
  scoreCriteria: criteria.length, auditGroupCount: groups.length, sourceChecks, control, candidateCheck,
}
const timeline = stages.map(({ comparisons, cells, ...stage }, position) => {
  const previous = stages[position - 1]?.comparisons
  const changedComparisons = comparisons.filter((group, index) => !previous || JSON.stringify(group) !== JSON.stringify(previous[index]))
  return { ...stage, changedComparisons, cells }
})
await writeFile(file, JSON.stringify({ ...metadata, stages: timeline }) + '\n')
await writeFile(join(output, 'expansion-releases.json'), JSON.stringify(Object.fromEntries([...archive.receipts].sort(([a], [b]) => a.localeCompare(b))
  .map(([id, { url, sha256, fetchedAt, headers }]) => [id, { url, sha256, fetchedAt, lastModified: headers['last-modified'], etag: headers.etag }])), null, 2) + '\n')
await writeFile(join(output, 'catalog.json'), JSON.stringify(CRITERION_GROUPS))
await writeFile(join(output, 'source-status.json'), JSON.stringify(finalMeta, null, 2))
