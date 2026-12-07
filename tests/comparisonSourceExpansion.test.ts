import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { absCensusProvider } from '../server/absCensusProvider.ts'
import { createComparisonDataService } from '../server/comparisonCache.ts'
import { scoresFromSeries } from '../server/comparisonIndicators.ts'
import { ILOSTAT_CATALOG_CSV, ILOSTAT_WORK_CSV, ilostatDictionaryUrl, ilostatProvider, parseIlostatWork } from '../server/ilostatProvider.ts'
import { parseUnodcHomicide, unodcProvider } from '../server/unodcProvider.ts'
import { parseWpp2024, wppProvider } from '../server/wppProvider.ts'
import { comparisonBasis, type CompareCountry } from '../src/comparisonModel.ts'

const wppHeader = 'ISO2_code,ISO3_code,LocID,LocTypeName,Variant,Time,LEx,Q5'
const demographics = [
  wppHeader,
  'AW,ABW,533,Country/Area,Medium,2023,76.4,0',
  'AW,ABW,533,Country/Area,Medium,2024,77.1,2',
  ',,900,World,Medium,2023,73.4,12',
  'AW,ABW,533,Country/Area,Low,2023,77,2',
].join('\n')

test('WPP uses both-sex historical years and matches territory identifiers', async () => {
  const { observations } = parseWpp2024(demographics, 2026)
  assert.deepEqual(observations.map(row => [row.countryCode, row.year, row.indicatorId, row.unit, row.value]), [
    ['AW', 2023, 'LEx', 'years', 76.4], ['AW', 2023, 'Q5', 'per 1,000 live births', 0],
  ])
  assert.ok(observations.every(row => row.observationType === 'modelled'))
  assert.throws(() => parseWpp2024(demographics.replace('AW,ABW,533', 'AI,ABW,533'), 2026), /territory mapping/)
  assert.throws(() => parseWpp2024(demographics + '\nAW,ABW,533,Country/Area,Medium,2023,77,2', 2026), /duplicate AW/)
  const packed = gzipSync(demographics)
  await assert.rejects(wppProvider.fetch(async () => new Response(new Uint8Array(packed)), 2026), /incomplete release/)
  await assert.rejects(wppProvider.fetch(async () => new Response(new Uint8Array(packed.subarray(0, -4))), 2026))
})

test('fallbacks extend only missing years and obey freshness for each section', () => {
  const { observations } = parseWpp2024(demographics + '\nAW,ABW,533,Country/Area,Estimates,2022,75,3', 2026)
  const series = new Map([
    ['lifeExpectancy', { values: new Map([['AW', { value: 77.5, year: 2023 }]]), loadedAt: '2026-12-01T00:00:00Z' }],
  ])
  const scores = (currentYear: number) => scoresFromSeries(['AW'], series, { observations, currentYear, independent: true })
  const source = (criterion: string, currentYear: number) => scores(currentYear).find(row => row.criterionId === criterion)?.data
  assert.deepEqual(source('life_expectancy', 2027)?.yearCandidates?.map(row => [row.year, row.sources[0].datasetId]), [
    [2023, 'SP.DYN.LE00.IN'], [2022, 'UN-WPP-2024:LEx'],
  ])
  assert.equal(source('child_mortality', 2028)?.value, 10)
  assert.equal(source('child_mortality', 2028)?.yearCandidates?.length, 1)
  assert.equal(source('child_mortality', 2029)?.value, null)
  assert.equal(source('child_mortality', 2029)?.availability, 'outdated')
})

const homicide = {
  iso3_code: 'AND', year: 2023, value: 0, value_str: '0',
  indicator: 'Victims of intentional homicide', dimension: 'Total', category: 'Total', sex: 'Total', age: 'Total',
  unitofmeasurement: 'Rate per 100,000 population', source: 'National police',
}
const homicideResponse = (rows: object[], count = rows.length, status = 200) =>
  Response.json({ report: { id: 'hom-victim' }, data: rows, meta: { next: null, offset: 0, count, total: count } }, { status })

test('UNODC accepts zero, keeps published thresholds as context and excludes other populations', async () => {
  assert.equal(parseUnodcHomicide(homicide, 2026)?.value, 0)
  const threshold = parseUnodcHomicide({ ...homicide, value: null, value_str: '<2,5' }, 2026)
  assert.equal(threshold?.value, 2.5)
  assert.equal(threshold?.qualifier, '<')
  assert.equal(threshold?.compatibility, 'context')
  for (const change of [{ iso3_code: 'GBR_S' }, { sex: 'Male' }, { age: '15–24' },
    { unitofmeasurement: 'Counts' }, { year: 2027 }, { value: null, value_str: '' }]) {
    assert.equal(parseUnodcHomicide({ ...homicide, ...change }, 2026), null)
  }
  const results = await unodcProvider.fetch(async () => homicideResponse([
    homicide, homicide,
    { ...homicide, year: 2024 },
    { ...homicide, year: 2024, value: 1, value_str: '1' },
  ]), 2026)
  assert.deepEqual(results.map(row => [row.year, row.value]), [[2023, 0]])
  await assert.rejects(unodcProvider.fetch(async () => homicideResponse([homicide], 1, 206), 2026), /HTTP 206/)
})

const iloHeader = 'ref_area,source,indicator,sex,classif1,time,obs_value,obs_status,note_source,note_indicator,note_classif'
const rate = (source: string, year: number, value: string, status = '', note = '', age = 'AGE_AGGREGATE_YGE15', sex = 'SEX_T') =>
  `PRT,${source},UNE_DEAP_SEX_AGE_RT,${sex},${age},${year},${value},${status},,${note},`
const surveys = [
  rate('BA:01', 2023, '0', 'R'), rate('BA:01', 2023, '0', 'R', '', 'AGE_YTHADULT_YGE15'),
  rate('BA:01', 2024, '3', 'M'), rate('BA:01', 2022, '2', '', 'T5:115'),
  rate('BA:01', 2020, '"<2,5"'), rate('BA:01', 2025, '2', '', 'UNKNOWN:1'),
  rate('BA:01', 2026, '7', '', '', 'AGE_YTHADULT_Y15-24'), rate('BA:01', 2026, '7', '', '', 'AGE_AGGREGATE_YGE15', 'SEX_F'),
  rate('XA:01', 2026, '3'), rate('BA:01', 2027, '5'),
]
const national = new Map([['PRT:BA:01', 'LFS - National Labour Force Survey'], ['PRT:BA:02', 'LFS - A separate survey']])
const footnotes = new Map([['T5:115', 'Relaxed definition of unemployment.']])

test('ILOSTAT verifies the national source and retains statistical scope notes', () => {
  const parsed = parseIlostatWork([iloHeader, ...surveys].join('\n'), national, footnotes, 2026)
  assert.equal(parsed.count, surveys.length)
  assert.deepEqual(parsed.observations.map(row => [row.year, row.value, row.compatibility, row.observationType, row.qualifier]), [
    [2023, 0, 'canonical', 'reported', undefined],
    [2024, 3, 'context', 'modelled', undefined],
    [2022, 2, 'context', 'reported', undefined],
    [2020, 2.5, 'context', 'reported', '<'],
    [2025, 2, 'context', 'reported', undefined],
  ])
  assert.match(parsed.observations[0].definitionNote!, /National Labour Force Survey.*ages 15\+/)
  assert.match(parsed.observations[2].definitionNote!, /Relaxed definition/)
  const conflict = parseIlostatWork([iloHeader, surveys[0], rate('BA:02', 2023, '4')].join('\n'), national, footnotes, 2026)
  assert.ok(conflict.observations.every(row => row.compatibility === 'context'))
  assert.throws(() => parseIlostatWork([iloHeader, surveys[0]].join('\n'), new Map(), footnotes, 2026), /missing national source metadata/)
})

test('a partial refresh preserves the last complete publisher series across restart', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'atlas-compare-expansion-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const cachePath = join(directory, 'comparison.json')
  const clock = () => new Date('2026-12-05T00:00:00Z')
  let incomplete = false
  const fetcher: typeof fetch = async input => {
    const url = String(input)
    if (url.includes('unodc.org')) return homicideResponse([homicide], incomplete ? 2 : 1)
    if (url === ILOSTAT_WORK_CSV) return new Response([iloHeader, surveys[0]].join('\n'))
    if (url === ILOSTAT_CATALOG_CSV) return new Response('id,freq,unit_measure,unit_mult,n.records,last.update\nUNE_DEAP_SEX_AGE_RT_A,A,PT,0,' +
      (incomplete ? '2' : '1') + ',29/11/2026')
    if (url === ilostatDictionaryUrl('source')) return new Response('ref_area,source,source.label\nPRT,BA:01,LFS - National Labour Force Survey')
    const field = new URL(url).searchParams.get('var')
    return new Response(`${field},${field}.label\n`)
  }
  const options = { cachePath, providers: [unodcProvider, ilostatProvider], indicators: {}, fetch: fetcher, now: clock, autoRefresh: false, warn: () => {} }
  const service = createComparisonDataService(options)
  await service.refreshComparisonData(true)
  const values = async (data: typeof service) => (await data.comparisonScores(['AD', 'PT'])).filter(row => row.data?.value != null).map(row => [row.criterionId, row.data?.value, row.data?.sources[0]?.value, row.data?.sources[0]?.sourceUpdatedAt])
  const successful = await values(service)
  assert.equal(successful.length, 2)
  assert.ok(successful.every(([, score, raw]) => score === 10 && raw === 0))
  assert.equal(successful.find(([criterion]) => criterion === 'work')?.[3], '2026-11-29')
  incomplete = true
  await service.refreshComparisonData(true)
  assert.ok(service.comparisonMeta().sources.every(source => source.status === 'cached'))
  const restarted = createComparisonDataService(options)
  assert.deepEqual(await values(restarted), successful)
})

test('ABS statistics stay visible as historical context for the three territories', async () => {
  const rows = await absCensusProvider.fetch(async input => {
    const names = { '90101': 'Christmas Island', '90102': 'Cocos (Keeling) Islands', '90104': 'Norfolk Island' }
    const geo = String(input).split('/').at(-1) as keyof typeof names
    return new Response(`<h1>2021 Census ${names[geo]}</h1><table><tr><th>Unemployed</th><td>12</td><td>2.8</td></tr></table><p>people aged 15 and over who reported being in the labour force</p>`)
  }, 2026)
  assert.deepEqual(rows.map(row => row.countryCode), ['NF', 'CC', 'CX'])
  const scores = scoresFromSeries(['NF', 'CC', 'CX'], new Map(), { observations: rows, currentYear: 2026, independent: true })
  const countries: CompareCountry[] = rows.map(row => ({ code: row.countryCode, name: row.countryCode, category: '', experience: 'never' }))
  assert.ok(scores.every(row => row.data?.latestObservation?.value === 2.8 && row.data?.value === null && row.data?.availability === 'incomparable'))
  assert.equal(comparisonBasis(countries, scores).countryCodes.size, 0)
})
