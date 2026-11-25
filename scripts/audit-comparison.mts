import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import codes from '../country-data/country-codes.json' with { type: 'json' }
import { criterionMaxAge } from '../src/comparisonAvailability.ts'
import { calculateTotals, comparisonBasis, CRITERION_GROUPS, type CompareCountry } from '../src/comparisonModel.ts'
import { CRITERION_SOURCES, INDICATORS, referenceHistory, scoresFromSeries, type IndicatorSeries } from '../server/comparisonIndicators.ts'
import { comparisonProviders } from '../server/comparisonProviders.ts'
import type { OfficialObservation } from '../server/officialObservation.ts'

// This audit reads a snapshot and never updates the cache or user records.
// Run sync-comparison-data.mts first to fetch a new release.
const cache = JSON.parse(await readFile(process.env.WORLD_ATLAS_COMPARISON_CACHE_FILE || 'data/comparison-cache.json', 'utf8'))
const baseline = JSON.parse(await readFile('docs/comparison-coverage-baseline.json', 'utf8'))
const currentYear = new Date().getUTCFullYear(), validCodes = new Set(codes)
const criteria = CRITERION_GROUPS.flatMap(group => group.criteria)
const series = new Map<string, IndicatorSeries>()
const registry: { id: string; name: string; url: string; status: string; countries?: readonly string[]; criteria: readonly string[]; observationCount: number; license?: string; loadedAt?: string; error?: string }[] = []
const observations: OfficialObservation[] = []
for (const [key, config] of Object.entries(INDICATORS)) {
  const saved = cache.sources?.[key]
  const rows = (saved?.series?.history || []).flatMap(([code, values]: [string, { year: number; value: number }[]]) => values.map(row => ({ country: { id: code }, date: String(row.year), value: row.value })))
  const history = referenceHistory(rows, config, validCodes, currentYear)
  if (history.size) series.set(key, { ...saved.series, history, values: new Map([...history].map(([code, values]) => [code, values[0]])) })
  registry.push({ id: key, name: config.name, url: config.url, status: history.size ? saved.state?.error ? 'cached' : 'ready' : 'unavailable',
    criteria: Object.entries(CRITERION_SOURCES).filter(([, definition]) => definition.keys.includes(key as keyof typeof INDICATORS)).map(([id]) => id),
    observationCount: [...history.values()].reduce((sum, values) => sum + values.length, 0), license: config.license, loadedAt: saved?.series?.loadedAt, error: saved?.state?.error })
}
for (const provider of comparisonProviders) {
  const saved = cache.supplemental?.[provider.id]
  const rows: OfficialObservation[] = saved?.observations || []
  for (const row of rows) {
    assert.ok(validCodes.has(row.countryCode) && provider.criteria.includes(row.criterionId))
    assert.ok(!provider.countries || provider.countries.includes(row.countryCode))
    assert.ok(Number.isInteger(row.year) && row.year <= currentYear && Number.isFinite(row.value))
    assert.ok(row.license && row.url?.startsWith('https://') && row.loadedAt, 'Missing provenance')
    const config = INDICATORS[CRITERION_SOURCES[row.criterionId].keys[0]]
    assert.ok(config.valid(row.value))
    assert.ok(row.compatibility === 'context' || row.unit === config.unit, 'Incorrect canonical unit')
  }
  observations.push(...rows)
  registry.push({ id: provider.id, name: provider.name, url: provider.url, countries: provider.countries, criteria: provider.criteria,
    status: rows.length ? saved.state?.error ? 'cached' : 'ready' : 'unavailable', observationCount: rows.length, license: provider.license, loadedAt: saved?.loadedAt, error: saved?.state?.error })
}
const options = { currentYear, observations, includeMissing: true, checkedSources: registry }
const beforeLookup = new Map<string, any>(baseline.cells.map((cell: any) => [`${cell.country}:${cell.criterion}`, cell]))
const matrix: any[] = []
const countryReports: any[] = []
const sourceIds = new Map(registry.map(source => [`${source.name}|${source.url}`, source.id]))
for (const country of codes) {
  const rows = scoresFromSeries([country], series, options)
  assert.equal(rows.length, criteria.length)
  const cells = criteria.map(criterion => {
    const row = rows.find(row => row.criterionId === criterion.id)!.data!
    const before = beforeLookup.get(`${country}:${criterion.id}`)
    const published = Boolean(row.latestObservation || row.sources.length || row.contextObservations?.length)
    const eligible = criterion.indexEligible !== false && row.value != null && row.comparable !== false
    const beforeEligible = Boolean(criterion.indexEligible !== false && before?.available && before.value != null && currentYear - before.year <= criterionMaxAge(criterion.groupId))
    if (eligible) {
      assert.ok(currentYear - row.year <= criterionMaxAge(criterion.groupId))
      assert.ok(row.sources.every(source => source.observationType !== 'forecast' && !source.publicationStatus))
      assert.ok(row.value! >= 0 && row.value! <= 10)
    }
    const source = row.latestObservation
    return { country, criterion: criterion.id, category: criterion.groupId,
      beforePublished: Boolean(before?.available), beforeEligible, beforeYear: before?.year || null,
      published, eligible, availability: row.availability, reason: criterion.indexEligible === false ? 'reference_only_by_design' : row.exclusionReason || null,
      latest: source ? { value: source.value, unit: source.unit, year: source.year, source: source.name, datasetId: source.datasetId, url: source.url, observationType: source.observationType, definitionNote: source.definitionNote } : null,
      used: row.value != null ? { score: row.value, value: row.sources[0]?.value, unit: row.sources[0]?.unit, year: row.year, source: row.sources[0]?.name, datasetId: row.sources[0]?.datasetId } : null,
      checkedSources: row.checkedSources?.map(source => sourceIds.get(`${source.name}|${source.url}`) || source.url) }
  })
  matrix.push(...cells)
  countryReports.push({ country, beforePublished: cells.filter(cell => cell.beforePublished).length, beforeEligible: cells.filter(cell => cell.beforeEligible).length,
    published: cells.filter(cell => cell.published).length, eligible: cells.filter(cell => cell.eligible).length,
    remaining: cells.filter(cell => !cell.published).map(({ criterion, availability, reason, checkedSources }) => ({ criterion, availability, reason, checkedSources })) })
}
assert.equal(matrix.length, 7500)
assert.equal(new Set(matrix.map(cell => `${cell.country}:${cell.criterion}`)).size, 7500)
function comparison(selected: string[]) {
  const rows = scoresFromSeries(selected, series, options)
  const countries: CompareCountry[] = selected.map(code => ({ code, name: code, category: '', experience: 'never' }))
  const basis = comparisonBasis(countries, rows)
  return { codes: selected, commonCriteria: basis.indexCriterionIds.size, coveredGroups: basis.coveredGroups, sufficient: basis.sufficient, totals: calculateTotals(countries, rows, {}, 1), rows }
}
const sample = comparison(['DZ', 'BD', 'BB', 'BA', 'BH', 'GE'])
const emptyTerritory = comparison(['IO', 'ES', 'TO', 'YE', 'ZA', 'PG'])
const withoutEmpty = comparison(['ES', 'TO', 'YE', 'ZA', 'PG'])
for (const expected of withoutEmpty.totals) {
  const actual = emptyTerritory.totals.find(total => total.code === expected.code)!
  assert.equal(actual.dataTotal, expected.dataTotal)
  assert.equal(actual.rank, expected.rank)
}
assert.equal(emptyTerritory.totals.find(total => total.code === 'IO')!.rank, null)
const summary = { countries: codes.length, criteria: criteria.length, cells: matrix.length,
  beforePublished: matrix.filter(cell => cell.beforePublished).length, published: matrix.filter(cell => cell.published).length,
  beforeEligible: matrix.filter(cell => cell.beforeEligible).length, eligible: matrix.filter(cell => cell.eligible).length,
  newlyCoveredCells: matrix.filter(cell => !cell.beforePublished && cell.published).length,
  newlyCoveredCountries: countryReports.filter(country => !country.beforePublished && country.published).map(country => country.country),
  zeroPublicationCountries: countryReports.filter(country => !country.published).map(country => country.country),
  availability: Object.fromEntries([...new Set(matrix.map(cell => cell.availability))].map(status => [status, matrix.filter(cell => cell.availability === status).length])) }
const sourceDefinitions = registry.map(source => {
  const base = series.get(source.id)
  const extra: OfficialObservation[] = cache.supplemental?.[source.id]?.observations || []
  const availableTerritories = base ? [...base.values.keys()] : [...new Set(extra.map(row => row.countryCode))]
  const years = base ? [...(base.history?.values() || [])].flatMap(values => values.map(row => row.year)) : extra.map(row => row.year)
  return { ...source, availableTerritories, observationYears: years.length ? { from: Math.min(...years), to: Math.max(...years) } : null,
    refresh: { checkHours: 24, failedRetryMinutes: 15, maximumConcurrentRequests: 4, previousSuccessfulCacheRetained: true },
    definitions: source.criteria.map(id => ({ criterion: id, unit: INDICATORS[CRITERION_SOURCES[id].keys[0]].unit,
      scale: CRITERION_SOURCES[id], maxAgeYears: criterionMaxAge(criteria.find(criterion => criterion.id === id)!.groupId),
      indexEligible: criteria.find(criterion => criterion.id === id)!.indexEligible !== false })),
    definitionNotes: [...new Set(extra.flatMap(row => row.definitionNote ? [row.definitionNote] : []))].slice(0, 10),
  }
})
const report = { checkedAt: new Date().toISOString(), cacheCheckedAt: cache.checkedAt, baselineCapturedAt: baseline.capturedAt, summary,
  interpretation: 'Published includes old/contextual observations. Eligible means fresh compatible individual stock criteria; selected comparisons additionally require the shared year/section basis. Two stock contextual criteria are excluded by design.',
  sources: sourceDefinitions, archivedRevisions: cache.revisions?.length || 0, countries: countryReports, matrix, sample,
  emptyTerritory: { codes: emptyTerritory.codes, totals: emptyTerritory.totals, unchangedWithoutEmptyTerritory: true } }
await writeFile('docs/comparison-coverage-report.json', JSON.stringify(report, null, 2) + '\n')
const markdown = [
  '# Покрытие Compare после расширения источников', '', `Проверено ${report.checkedAt}. Каталог содержит 250 стран и территорий, 7 категорий и 30 критериев.`, '',
  '| Проверка | До | После |', '| --- | ---: | ---: |',
  `| Ячейки с опубликованным числом | ${summary.beforePublished} | ${summary.published} |`,
  `| Свежие совместимые оценки по правилам 3/5/8 лет | ${summary.beforeEligible} | ${summary.eligible} |`, '',
  `Новые публикации найдены для ${summary.newlyCoveredCells} ранее пустых ячеек. Впервые покрыты территории ${summary.newlyCoveredCountries.join(', ')}.`, '',
  'Число публикаций включает старые и справочные значения. Допуск отдельной ячейки дополнительно ограничивается общей базой выбранных стран, разницей лет до двух и равными весами разделов. Инфляция и модельная безработица сохраняют справочный статус.', '',
  'Все 7 500 ячеек, исходные числа, годы, допуск, причины исключения и проверенные источники записаны в comparison-coverage-report.json. Матрица относится к реально загруженным выпускам. Статус «публикация не найдена» означает отсутствие подходящего наблюдения в этих выпусках.', '',
  '## Проверка сравнений', '', `Для DZ, BD, BB, BA, BH, GE общая база содержит ${sample.commonCriteria} критериев и ${sample.coveredGroups} разделов.`, '',
  '| Страна | Публикаций | Общая база | Балл | Место |', '| --- | ---: | ---: | ---: | ---: |',
  ...sample.totals.map(total => `| ${total.code} | ${total.dataCount} | ${total.indexCount} | ${total.dataTotal?.toFixed(3) || '—'} | ${total.rank || '—'} |`), '',
  'Добавление IO к ES, TO, YE, ZA, PG сохраняет баллы и места остальных. У IO отсутствует статистическое место.', '',
  '## Все страны и территории', '', '«Допущено» означает свежие совместимые критерии до формирования общей базы конкретного сравнения.', '',
  '| ISO | Публикаций до | Публикаций после | Допущено |', '| --- | ---: | ---: | ---: |',
  ...countryReports.map(country => `| ${country.country} | ${country.beforePublished} | ${country.published} | ${country.eligible} |`), '',
  '## Оставшиеся ограничения', '', `У территорий ${summary.zeroPublicationCountries.join(', ')} не найдено пригодного опубликованного числа в подключённых наборах. Для необитаемых территорий демографические и бытовые показатели помечены неприменимыми со ссылкой на официальные сведения. Территориальная статистика сохраняет собственный охват. Национальные показатели с другим периодом или определением доступны справочно.`, '',
  'Доступность 18 площадок PDF и национальных/региональных каталогов повторно проверена в comparison-source-audit.json. Проверка страницы документации отдельно отмечена и не засчитывается как числовое покрытие. Ошибки источников и лицензии указаны в реестре источников JSON-отчёта.', '',
].join('\n')
await writeFile('docs/comparison-coverage-report.md', markdown)
console.log(JSON.stringify({ ...summary, sample: sample.totals.map(total => ({ code: total.code, score: total.dataTotal, published: total.dataCount, shared: total.indexCount, rank: total.rank })) }))
