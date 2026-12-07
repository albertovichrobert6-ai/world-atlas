import iso3Codes from '../country-data/country-iso3.json' with { type: 'json' }
import { FALLBACK_PRIORITY, type OfficialObservation, type OfficialProvider } from './officialObservation.ts'
import { csvRecords, fetchSourceCsv } from './sourceCsv.ts'

const indicator = 'UNE_DEAP_SEX_AGE_RT'
const id = `${indicator}_A`
const name = 'National labour force surveys · ILOSTAT'
const host = 'https://rplumber.ilo.org'
export const ILOSTAT_WORK_CSV = `${host}/data/indicator?id=${id}&format=.csv.gz`
export const ILOSTAT_CATALOG_CSV = `${host}/metadata/toc/indicator?lang=en&format=.csv`
const license = 'CC BY 4.0 · International Labour Organization'
const noteFields = ['note_source', 'note_indicator', 'note_classif'] as const
const columns = ['ref_area', 'source', 'indicator', 'sex', 'classif1', 'time', 'obs_value', 'obs_status', ...noteFields] as const
const ageBands = new Set(['AGE_YTHADULT_YGE15', 'AGE_AGGREGATE_YGE15', 'AGE_10YRBANDS_YGE15', 'AGE_5YRBANDS_YGE15'])
const narrowScope = /^(?:S[345]|T[235]|C6):/
const observedStatuses = new Set(['', 'R', 'B'])

export function ilostatDictionaryUrl(variable: string) {
  return `${host}/metadata/dic?var=${variable}&lang=en&format=.csv`
}

function parseCatalog(text: string) {
  const series = [...csvRecords(text, ['id', 'freq', 'unit_measure', 'unit_mult', 'n.records', 'last.update'], 'ILOSTAT catalogue')]
    .filter(row => row.id === id)
  const row = series[0]
  const date = row?.['last.update'].match(/^(\d{2})\/(\d{2})\/(\d{4})\b/)
  const count = Number(row?.['n.records'])
  if (series.length !== 1 || row.freq !== 'A' || row.unit_measure !== 'PT' || row.unit_mult !== '0' ||
    !Number.isSafeInteger(count) || count < 1 || !date) throw new Error('ILOSTAT: missing annual rate release metadata')
  return { count, updatedAt: `${date[3]}-${date[2]}-${date[1]}` }
}

export function parseIlostatWork(
  text: string,
  sources: ReadonlyMap<string, string>,
  notes: ReadonlyMap<string, string>,
  currentYear: number,
) {
  let count = 0
  const byYear = new Map<string, Map<string, OfficialObservation>>()
  for (const row of csvRecords(text, columns, name)) {
    count++
    if (row.indicator !== indicator) throw new Error('ILOSTAT: unexpected unemployment indicator')
    if (!row.source.startsWith('BA:') || row.sex !== 'SEX_T' || !ageBands.has(row.classif1)) continue
    const countryCode = (iso3Codes as Record<string, string>)[row.ref_area]
    const year = Number(row.time)
    if (!countryCode || !/^\d{4}$/.test(row.time) || year < 2000 || year > currentYear) continue
    const parsed = row.obs_value.match(/^([<≤])?\s*(\d+(?:[.,]\d+)?)$/)
    if (!parsed) continue
    const value = Number(parsed[2].replace(',', '.'))
    if (value > 100) continue

    const source = sources.get(`${row.ref_area}:${row.source}`)
    if (!source) throw new Error(`ILOSTAT: missing national source metadata for ${row.ref_area}/${row.source}`)
    if (!source.startsWith('LFS - ')) continue
    const noteCodes = [...new Set(noteFields.flatMap(field => row[field].split('_').filter(Boolean)))].sort()
    const differentScope = noteCodes.some(code => narrowScope.test(code) || !notes.has(code))
    const qualifier = parsed[1] as '<' | '≤' | undefined
    const modelled = row.obs_status === 'M' || row.obs_status === 'I'
    const compatibility = !differentScope && !qualifier && observedStatuses.has(row.obs_status) ? 'canonical' : 'context'
    const scopeNote = differentScope ? 'Reported footnotes change the scope or definition. Context only.' : ''
    const observation: OfficialObservation = {
      countryCode, criterionId: 'work', year, value, unit: '%', name, url: ILOSTAT_WORK_CSV, license,
      provider: 'ilostat', datasetId: `ILOSTAT:${id}:${row.source}`, indicatorId: id,
      priority: FALLBACK_PRIORITY, observationType: modelled ? 'modelled' : 'reported', compatibility,
      definitionNote: [source, `Source ${row.source}. Annual series, both sexes, ages 15+.`,
        ...noteCodes.map(code => notes.get(code) ?? code), row.obs_status ? `Status: ${row.obs_status}.` : '', scopeNote].filter(Boolean).join(' '),
      ...(qualifier ? { qualifier } : {}),
    }
    const key = `${countryCode}:${year}`
    const observations = byYear.get(key) ?? new Map<string, OfficialObservation>()
    // Several age classifications publish the same 15+ projection of the survey.
    const surveyValue = `${row.source}:${value}:${qualifier || ''}`
    const previous = observations.get(surveyValue)
    if (!previous || previous.compatibility === 'context' && compatibility === 'canonical') observations.set(surveyValue, observation)
    byYear.set(key, observations)
  }

  const observations = [...byYear.values()].flatMap(rows => {
    const ordered = [...rows.values()].sort((a, b) => a.datasetId.localeCompare(b.datasetId))
    const canonical = ordered.filter(row => row.compatibility === 'canonical')
    const distinct = new Set(canonical.map(row => row.value))
    // If separately identified surveys disagree, retain the evidence for review.
    if (distinct.size > 1) return ordered.map(row => ({ ...row, compatibility: 'context' as const,
      definitionNote: `${row.definitionNote} The national survey rates disagree for this year.` }))
    const context = ordered.find(row => row.compatibility === 'context')
    return [...canonical.slice(0, 1), ...(context ? [context] : [])]
  })
  return { observations, count }
}

export const ilostatProvider: OfficialProvider = {
  id: `ilostat:${id}`, name, url: 'https://ilostat.ilo.org/data/bulk/', license, criteria: ['work'],
  async fetch(fetcher, currentYear) {
    const [{ text }, { text: catalog }, { text: sourceCsv }, ...noteCsvs] = await Promise.all([
      fetchSourceCsv(ILOSTAT_WORK_CSV, fetcher), fetchSourceCsv(ILOSTAT_CATALOG_CSV, fetcher),
      fetchSourceCsv(ilostatDictionaryUrl('source'), fetcher),
      ...noteFields.map(field => fetchSourceCsv(ilostatDictionaryUrl(field), fetcher)),
    ])
    const release = parseCatalog(catalog)
    const sources = new Map([...csvRecords(sourceCsv, ['source', 'source.label', 'ref_area'], 'ILOSTAT source dictionary')]
      .map(row => [`${row.ref_area}:${row.source}`, row['source.label']]))
    const notes = new Map(noteFields.flatMap((field, index) => [...csvRecords(noteCsvs[index].text, [field, `${field}.label`], `ILOSTAT ${field}`)]
      .map(row => [row[field], row[`${field}.label`]] as const)))
    const { observations, count } = parseIlostatWork(text, sources, notes, currentYear)
    if (count !== release.count || !observations.some(row => row.compatibility === 'canonical')) throw new Error('ILOSTAT: incomplete or mixed unemployment release')
    return observations.map(row => ({ ...row, sourceUpdatedAt: release.updatedAt }))
  },
}
