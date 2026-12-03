import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createComparisonDataService } from '../server/comparisonCache.ts'
import { CRITERION_SOURCES, INDICATORS, scoresFromSeries } from '../server/comparisonIndicators.ts'
import type { OfficialObservation, OfficialProvider } from '../server/officialObservation.ts'
import { parseUisObservation } from '../server/uisProvider.ts'
import { parseDgbasSeries, taiwanProviders } from '../server/taiwanProvider.ts'
import { parsePacificObservations } from '../server/pacificProvider.ts'
import iso3 from '../country-data/country-iso3.json' with { type: 'json' }
import numeric from '../country-data/country-m49.json' with { type: 'json' }
import { parseSdgObservation, sdgProviders } from '../server/sdgProvider.ts'
import { nationalProviders } from '../server/nationalProviders.ts'
import { jerseyGrowthSummary, jerseyLifeSummary } from '../server/jerseyProvider.ts'

function observation(countryCode: string, criterionId: string, year: number, value: number, extra: Partial<OfficialObservation> = {}): OfficialObservation {
  const config = INDICATORS[CRITERION_SOURCES[criterionId].keys[0]]
  return { countryCode, criterionId, year, value, provider: 'test', datasetId: 'official:test', priority: 3,
    name: 'Official test observation', url: 'https://official.example/data', unit: config.unit,
    license: 'Test fixture', compatibility: 'canonical', observationType: 'reported', ...extra }
}
function score(rows: OfficialObservation[], criterion = rows[0].criterionId, code = rows[0].countryCode) {
  return scoresFromSeries([code], new Map(), { observations: rows, currentYear: 2026, includeMissing: true }).find(row => row.criterionId === criterion)!.data!
}

test('Faroe under-five mortality uses the published rate and checks the returned dimensions', async () => {
  const provider = nationalProviders.find(p => p.id === 'hagstova:under-five-mortality')!
  let label = 'per 1,000 live births', echoed = 'NO', includeMeasure = true
  const fetcher: typeof fetch = async (_url, init) => {
    if (!init?.method) return Response.json({variables:[
      ...(includeMeasure ? [{code:'measure', values:['MORT_YLT5']}] : []),
      {code:'unit', values:['NO'], valueTexts:[label]}, {code:'year', time:true, values:['2023','2024']},
    ]})
    const query = JSON.parse(String(init.body)).query
    assert.deepEqual(query.find((v: {code:string}) => v.code === 'unit').selection.values,['NO'])
    return Response.json({id:['measure','unit','year'], size:[1,1,2], dimension:{
      measure:{category:{index:['MORT_YLT5']}}, unit:{category:{index:[echoed]}}, year:{category:{index:{2024:1,2023:0}}},
    }, value:[8.6,8.4]})
  }
  const rows = await provider.fetch(fetcher, 2026)
  assert.deepEqual(rows.map(({year,value,unit}) => ({year,value,unit})), [
    {year:2023,value:8.6,unit:label}, {year:2024,value:8.4,unit:label}])
  assert.equal(score(rows).value, 9.16)
  echoed = 'COUNT'
  await assert.rejects(provider.fetch(fetcher, 2026), /wrong response dimension/)
  label = 'persons'
  await assert.rejects(provider.fetch(fetcher, 2026), /changed unit/)
  label = 'per 1,000 live births'; includeMeasure = false
  await assert.rejects(provider.fetch(fetcher, 2026), /missing population/)
})

test('Jersey bulletins select real per-head growth and the all-person life table for the stated period', () => {
  const html = '<h2>GDP</h2>In 2025, GDP decreased by 1.7% in real terms<h2>GDP per capita</h2><p>In 2025, GDP per head of population:</p><ul><li>decreased by 2.0% in real terms</li></ul>'
  assert.deepEqual(jerseyGrowthSummary(html, 2026), {year:2025,value:-2})
  assert.throws(() => jerseyGrowthSummary(html.replace('2.0% in real','2.0% in nominal'), 2026))
  assert.throws(() => jerseyGrowthSummary(html, 2025))
  const life = 'The average life expectancy at birth in Jersey for 2023–2025 was 83.7 years.'
  assert.equal(jerseyLifeSummary(life,2023,2025),83.7)
  assert.throws(() => jerseyLifeSummary(life.replace('average life','average healthy life'),2023,2025))
  assert.throws(() => jerseyLifeSummary(life.replace('average life','male life'),2023,2025))
  assert.throws(() => jerseyLifeSummary(life,2022,2024))
})

test('publisher censoring preserves explicit limits and distinguishes a published numeric 2.5', () => {
  const def = {code:'SN_ITK_DEFC', criterion:'undernourishment', unit:'PERCENT', dimensions:{}}
  const raw = {geoAreaCode:'398', series:def.code, dimensions:{'Reporting Type':'G'}, attributes:{Units:'PERCENT'}, timePeriodStart:2024}
  for (const value of ['2.5','<2.5']) {
    const obs = parseSdgObservation({...raw,value},def)!
    assert.equal(score([obs]).sources[0].qualifier,value.startsWith('<') ? '<' : undefined)
  }
  assert.equal(parseSdgObservation({...raw,value:'< '},def),null)
})

test('a latest-only bulletin preserves earlier years through outages and a lagging historical release', async () => {
  const published = (year: number, value: number, datasetId: string) => observation('JE','prospects',year,value,{datasetId})
  let historical: OfficialObservation[] | null = [published(2023,1,'history')]
  let bulletin: OfficialObservation[] | null = [published(2024,-1,'bulletin')]
  const source: OfficialProvider = {id:'jersey-test',name:'Jersey',countries:['JE'],criteria:['prospects'],license:'test',url:'https://official.example',
    fetch:async()=>{if (!historical) throw Error('offline'); return historical},
    fetchLatest:async()=>{if (!bulletin) throw Error('offline'); return bulletin}}
  const service=createComparisonDataService({indicators:{},providers:[source],attempts:1,now:()=>new Date('2026-11-30T12:00:00Z'),warn() {}})
  const years = async () => {
    await service.refreshComparisonData(true)
    const snapshot = await service.comparisonSnapshot(['JE'])
    return snapshot.scores.find(r=>r.criterionId==='prospects')!.data!.yearCandidates!.map(v=>[v.year,v.sources[0].value])
  }
  assert.deepEqual(await years(),[[2024,-1],[2023,1]])
  historical=null; bulletin=[published(2025,-2,'bulletin')]
  assert.deepEqual(await years(),[[2025,-2],[2024,-1],[2023,1]])
  historical=[published(2023,.8,'history')]; bulletin=null
  assert.deepEqual(await years(),[[2025,-2],[2024,-1],[2023,.8]])
  historical=null
  assert.deepEqual(await years(),[[2025,-2],[2024,-1],[2023,.8]])
  historical=[published(2025,-1.9,'history'),published(2024,-1.1,'history'),published(2023,.8,'history')]
  assert.deepEqual(await years(),[[2025,-1.9],[2024,-1.1],[2023,.8]])
})

test('category observation age limits include the boundary and retain older publications without a score', () => {
  for (const [criterion, age] of [['crime', 3], ['work', 3], ['internet', 3], ['life_expectancy', 5], ['water', 5], ['education', 8], ['ecology', 8]] as const) {
    const current = score([observation('TW', criterion, 2026 - age, 10)])
    assert.notEqual(current.value, null, criterion)
    assert.equal(current.maxAgeYears, age)
    const old = score([observation('TW', criterion, 2025 - age, 10)])
    assert.equal(old.value, null, criterion)
    assert.equal(old.availability, 'outdated')
    assert.equal(old.latestObservation?.value, 10)
    assert.equal(old.sources[0].year, 2025 - age)
  }
})

test('newest compatible release wins, while same-year priority prevents a mirror replacing its custodian', () => {
  const rows = [
    observation('TW', 'work', 2024, 3, { priority: 0, datasetId: 'ILO:labour', provider: 'ilo', loadedAt: '2026-10-01' }),
    observation('TW', 'work', 2024, 8, { priority: 2, datasetId: 'ILO:labour', provider: 'mirror', loadedAt: '2026-11-01' }),
    observation('TW', 'work', 2023, 9, { priority: 0 }),
  ]
  assert.equal(score(rows).sources[0].value, 3)
  assert.equal(score([...rows, observation('TW', 'work', 2025, 4)]).sources[0].value, 4)
  const context = score([...rows, observation('TW', 'work', 2026, 1, { compatibility: 'context', datasetId: 'registered-jobseekers', definitionNote: 'Registered people only' })])
  assert.equal(context.sources[0].value, 3)
  assert.equal(context.latestObservation?.year, 2026)
  assert.equal(context.contextObservations?.length, 1)
})

test('forecasts and incompatible definitions never enter the index, and different years remain visible', () => {
  assert.equal(score([observation('TW', 'work', 2025, 1, { observationType: 'forecast' })]).value, null)
  const context = score([observation('TW', 'salary', 2025, 40000, { compatibility: 'context', unit: 'US$', definitionNote: 'Nominal GDP differs from constant PPP GNI' })])
  assert.equal(context.availability, 'incomparable')
  assert.equal(context.value, null)
  const rows = scoresFromSeries(['TW', 'GG'], new Map(), { currentYear: 2026, observations: [observation('TW', 'water', 2025, 99), observation('GG', 'water', 2021, 95)] })
  assert.ok(rows.every(row => row.data?.comparable === false && row.data.availability === 'incomparable'))
  assert.deepEqual(rows.map(row => row.data?.year), [2025, 2021])
})

test('chosen common-year observation and latest publication are both explicit', () => {
  const rows = scoresFromSeries(['TW', 'GG', 'IO'], new Map(), { currentYear: 2026, includeMissing: true,
    observations: [observation('TW', 'water', 2025, 99), observation('TW', 'water', 2024, 98), observation('GG', 'water', 2024, 97)] })
  const taiwan = rows.find(row => row.countryCode === 'TW' && row.criterionId === 'water')!.data!
  assert.equal(taiwan.sources[0].year, 2024)
  assert.equal(taiwan.latestObservation?.year, 2025)
  assert.equal(taiwan.comparisonBasis, 'same-year')
  assert.equal(rows.find(row => row.countryCode === 'IO' && row.criterionId === 'water')?.data?.availability, 'not_applicable')
})

test('missing publication, unavailable source and inapplicability have distinct responses', () => {
  const sources = [{ id: 'official', name: 'Official publisher', url: 'https://official.example', criteria: ['crime'], status: 'ready' }]
  const get = (code: string, checked = sources) => scoresFromSeries([code], new Map(), { currentYear: 2026, includeMissing: true, checkedSources: checked }).find(row => row.criterionId === 'crime')!.data!
  assert.equal(get('TW').availability, 'not_published')
  assert.equal(get('TW', [{ ...sources[0], status: 'unavailable' }]).availability, 'temporarily_unavailable')
  assert.equal(get('BV').availability, 'not_applicable')
  assert.ok(get('BV').checkedSources?.every(source => source.url?.startsWith('https://')))
  assert.equal(get('TW').checkedSources?.length, 1)
})

test('UIS distinguishes true zero, not-applicable zero, suppressed values and unreliable estimates', () => {
  const definition = { code: 'AIR.1.GLAST', criterionId: 'primary_completion', name: 'UNESCO UIS' }
  const raw = { indicatorId: definition.code, geoUnit: 'TWN', year: 2024, value: 0, magnitude: 'NIL' }
  const zero = parseUisObservation(raw, definition)!
  assert.equal(score([zero]).value, 0)
  const na = parseUisObservation({ ...raw, magnitude: 'NA' }, definition)!
  const missing = score([na])
  assert.equal(missing.availability, 'not_applicable')
  assert.equal(missing.value, null)
  assert.equal(missing.sources.length, 0)
  assert.equal(missing.latestObservation, undefined)
  assert.equal(parseUisObservation({ ...raw, magnitude: 'SUPP' }, definition), null)
  assert.equal(parseUisObservation({ ...raw, magnitude: 'LOWREL', value: 95 }, definition)?.compatibility, 'context')
  assert.equal(parseUisObservation({ ...raw, geoUnit: 'FXX' }, definition), null, 'A historical metropolitan code cannot replace the whole present country')
})

test('territorial crosswalks keep Taiwan, Kosovo, Crown dependencies and the Cook Islands separate', () => {
  assert.equal(iso3.TWN, 'TW'); assert.equal(iso3.CHN, 'CN')
  assert.equal(iso3.GGY, 'GG'); assert.equal(iso3.JEY, 'JE'); assert.equal(iso3.GBR, 'GB')
  assert.equal(iso3.COK, 'CK'); assert.equal(iso3.NIU, 'NU'); assert.equal(iso3.XKX, 'XK')
  assert.equal(numeric['158'], 'TW'); assert.equal(numeric['156'], 'CN')
  assert.equal(numeric['831'], 'GG'); assert.equal(numeric['832'], 'JE')
  assert.equal((numeric as Record<string, string>)['383'], undefined)
})

test('DGBAS parser validates the selected population and preserves annual zero without accepting monthly observations', () => {
  const fixture = { meta: { sender: { id: 'dgbas' } }, data: { structure: { dimensions: { series: [{ values: [{ id: '2' }] }, { values: [{ id: '1' }] }], observation: [{ values: [{ id: '2024' }, { id: '2025-M1' }] }] } }, dataSets: [{ series: { '0:0': { observations: { '0': [0], '1': [3] } } } }] } }
  assert.deepEqual([...parseDgbasSeries(fixture, ['2', '1'])], [[2024, 0]])
  assert.throws(() => parseDgbasSeries(fixture, ['2', '2']), /population/)
})

test('national CPI and real per-capita GDP growth use consistent years and percentage units', async () => {
  const body = (field: string, values: number[]) => ({ meta: { sender: { id: 'dgbas' } }, data: {
    structure: { dimensions: { series: [{ values: [{ id: field }] }], observation: [{ values: [{ id: '2024' }, { id: '2025' }] }] } },
    dataSets: [{ series: { '0': { observations: { '0': [values[0]], '1': [values[1]] } } } }],
  } })
  const fetcher = async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('A030101015')) return Response.json(body('1', [105, 110]))
    if (url.includes('/3.1.1.A')) return Response.json(body('3', [2, 3]))
    return Response.json(body('1', [100, 102]))
  }
  const inflation = await taiwanProviders.find(provider => provider.id === 'dgbas:inflation')!.fetch(fetcher as typeof fetch, 2026)
  assert.ok(Math.abs(inflation[0].value - 4.761904761904767) < 1e-12)
  const growth = await taiwanProviders.find(provider => provider.id === 'dgbas:real-gdp-per-capita-growth')!.fetch(fetcher as typeof fetch, 2026)
  assert.ok(Math.abs(growth[0].value - .9803921568627416) < 1e-12)
  assert.equal(growth[0].year, 2025)
  assert.equal(growth[0].unit, '%')
})

test('SDG pagination preserves all selected years and detects incomplete pages; forecasts never become observations', async () => {
  const definition = { code: 'IT_USE_ii99', criterion: 'internet', dimensions: { Sex: 'BOTHSEX' }, unit: 'PERCENT' }
  const raw = { series: definition.code, geoAreaCode: '158', timePeriodStart: 2024, value: '90.25', dimensions: { Sex: 'BOTHSEX', 'Reporting Type': 'G' }, attributes: { Units: 'PERCENT', Nature: 'A' } }
  assert.equal(parseSdgObservation({ ...raw, attributes: { ...raw.attributes, 'Observation Status': 'F' } }, definition), null)
  assert.equal(parseSdgObservation({ ...raw, geoAreaCode: '156' }, definition)?.countryCode, 'CN')
  const provider = sdgProviders.find(provider => provider.id === 'un-sdg:IT_USE_ii99')!
  let incomplete = false
  const fetcher = async (input: RequestInfo | URL) => {
    const url = new URL(String(input))
    assert.equal(url.searchParams.has('timePeriodStart'), false)
    assert.ok(url.searchParams.getAll('timePeriod').includes('2025'))
    const page = Number(url.searchParams.get('page'))
    return new Response(JSON.stringify({ pageNumber: page, totalPages: 2, totalElements: 2, data: incomplete && page === 2 ? [] : [{ ...raw, timePeriodStart: 2022 + page }] }))
  }
  assert.equal((await provider.fetch(fetcher as typeof fetch, 2026)).length, 2)
  incomplete = true
  await assert.rejects(() => provider.fetch(fetcher as typeof fetch, 2026), /incomplete observation pages/)
})

test('SPC parser accepts whole-territory totals with exact units and rejects subdivisions, forecasts and truncated XML', () => {
  const make = (location = '_T', status = 'A', unit = 'PT') => `<message:GenericData xmlns:generic="urn:test"><generic:Series><generic:SeriesKey>${Object.entries({ FREQ: 'A', REPORTING_TYPE: 'G', SERIES: 'SP_ACS_BSRVH2O', REF_AREA: 'CK', SEX: '_T', AGE: '_T', URBANISATION: location }).map(([id, value]) => `<generic:Value id="${id}" value="${value}" />`).join('')}</generic:SeriesKey><generic:Attributes><generic:Value id="UNIT_MEASURE" value="${unit}" /></generic:Attributes><generic:Obs><generic:ObsDimension id="TIME_PERIOD" value="2024" /><generic:ObsValue value="0" /><generic:Attributes><generic:Value id="OBS_STATUS" value="${status}" /><generic:Value id="UNIT_MULT" value="0" /></generic:Attributes></generic:Obs></generic:Series></message:GenericData>`
  assert.equal(parsePacificObservations(make(), 2026)[0].value, 0)
  assert.equal(parsePacificObservations(make('U'), 2026).length, 0)
  assert.equal(parsePacificObservations(make('_T', 'F'), 2026).length, 0)
  assert.equal(parsePacificObservations(make('_T', 'A', 'N'), 2026).length, 0)
  assert.throws(() => parsePacificObservations(make().slice(0, -10), 2026), /incomplete/)
})

test('supplemental observations and revisions survive cache migration, outage and restart', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'atlas-official-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const cachePath = join(directory, 'cache.json')
  let clock = new Date('2026-11-12T00:00:00Z'), value = 3, fail = false
  const provider: OfficialProvider = { id: 'national:TW', name: 'DGBAS fixture', countries: ['TW'], criteria: ['work'], license: 'fixture', url: 'https://official.example',
    async fetch() { if (fail) throw new Error('Temporary outage'); return [observation('TW', 'work', 2025, value)] } }
  const create = () => createComparisonDataService({ cachePath, indicators: {}, providers: [provider], now: () => clock, attempts: 1, warn() {} })
  const service = create()
  await service.refreshComparisonData()
  value = 4; clock = new Date(clock.getTime() + 1000)
  await service.refreshComparisonData(true)
  let disk = JSON.parse(await readFile(cachePath, 'utf8'))
  assert.equal(disk.version, 2)
  assert.equal(disk.revisions[0].value, 3)
  assert.equal(disk.supplemental[provider.id].observations[0].value, 4)
  fail = true
  await service.refreshComparisonData(true)
  assert.equal(service.comparisonMeta().sources[0].status, 'cached')
  const restored = create(); await restored.ready
  const rows = await restored.comparisonScores(['TW', 'CN'])
  assert.equal(rows.find(row => row.countryCode === 'TW' && row.criterionId === 'work')?.data?.sources[0].value, 4)
  assert.equal(rows.find(row => row.countryCode === 'CN' && row.criterionId === 'work')?.data?.value, null)
  disk = JSON.parse(await readFile(cachePath, 'utf8'))
  assert.equal(disk.revisions.length, 1)
})
