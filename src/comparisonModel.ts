import { COMPARISON_CATALOG } from './comparisonCatalog'
import { criterionMaxAge, type DataAvailability } from './comparisonAvailability'
export { COMPARISON_CATALOG_VERSION } from './comparisonCatalog'
export type Experience = 'lived' | 'visited' | 'never'
export type CompareCountry = { code: string; name: string; category: string; experience: Experience; favorite?: boolean }
export type Criterion = { id: string; groupId: string; label: string; labelEn: string; source: string; sourceEn: string; personalOnly?: boolean; indexEligible?: boolean }
export type CriterionGroup = { id: string; title: string; titleEn: string; criteria: Criterion[] }
export type DataSource = { name: string; value: number; url?: string; year?: number; unit?: string; indicatorId?: string; loadedAt?:string; sourceUpdatedAt?:string; license?:string; provider?:string; qualifier?:'<'|'≤'; datasetId?:string; observationType?:'reported'|'modelled'|'forecast'; definitionNote?:string; publicationStatus?:'not_applicable' }
export type ScoreObservation = { value: number; year: number; sources: DataSource[] }
export type InternetScore = { value: number | null; year: number; sources: DataSource[]; yearCandidates?:ScoreObservation[]; methodology?: { ru: string; en: string }; comparable?:boolean; comparisonBasis?:'same-year'|'nearby-years'|'different-years'; availability?:DataAvailability; exclusionReason?:string; latestObservation?:DataSource; contextObservations?:DataSource[]; checkedSources?:{name:string;url:string;status:string}[]; maxAgeYears?:number } | null
export type UserScore = { value: number|null; note?: string; updatedAt: string } | null
export type CompareScore = { countryCode: string; criterionId: string; data: InternetScore }

export const CRITERION_GROUPS:CriterionGroup[] = COMPARISON_CATALOG

// Only migrate known default names; preserve user-renamed criteria and their IDs.
const LEGACY_LABELS: Record<string, string[][]> = {
  crime: [['Криминал','Crime'],['Намеренные убийства','Intentional homicides']],
  law: [['Правовая система','Legal system']], cost: [['Прожиточный минимум','Cost of living']],
  work: [['Работа / бизнес','Work / business']], salary: [['Средняя зарплата','Average salary']],
  prospects: [['Перспективы','Prospects']], medicine: [['Медицина','Healthcare']],
  education: [['Образование','Education']], ecology: [['Экология','Environment']],
  infrastructure: [['Инфраструктура','Infrastructure']], happiness: [['Уровень жизни / счастья','Quality of life / happiness']],
  language: [['Язык','Language']], culture: [['Культура','Culture']],
}
export function refreshBuiltinCriterion(criterion: Criterion): Criterion {
  const current = CRITERION_GROUPS.flatMap(group => group.criteria).find(item => item.id === criterion.id)
  if (!current) return criterion
  const legacy = LEGACY_LABELS[criterion.id]?.some(([ru,en]) => criterion.label === ru && criterion.labelEn === en)
  return { ...criterion, ...(legacy ? { label: current.label, labelEn: current.labelEn } : {}), source: current.source, sourceEn: current.sourceEn, personalOnly: current.personalOnly, indexEligible:current.indexEligible }
}


export const DEMO_COUNTRIES: CompareCountry[] = [
  { code: 'BR', name: 'Бразилия', category: 'Не интересно', experience: 'never' },
  { code: 'US', name: 'США', category: 'Хочу переехать', experience: 'visited' },
  { code: 'CA', name: 'Канада', category: 'Хочу переехать', experience: 'never' },
  { code: 'KZ', name: 'Казахстан', category: 'Рассматриваю', experience: 'lived' },
]

export function average(values: Array<number | null | undefined>): number | null {
  const available = values.filter((value): value is number => value != null && Number.isFinite(value))
  return available.length ? available.reduce((sum, value) => sum + value, 0) / available.length : null
}

export type ComparisonBasis = { criterionIds:Set<string>; indexCriterionIds:Set<string>; countryCodes:Set<string>; eligibleCount:number; groupCount:number; coveredGroups:number; sufficient:boolean }

const validScore = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 10
const indexCriteria = (group: CriterionGroup) => group.criteria.filter(criterion => !criterion.personalOnly && criterion.indexEligible !== false)
export const minimumRankingCriteria = (total: number) => Math.ceil(total * .6)
export const minimumRankingSections = (total: number) => Math.ceil(total * .75)
export const hasEnoughCriteria = (count: number, total: number) => total > 0 && count >= minimumRankingCriteria(total)

// Snapshots store independent observations. Choose comparable years only after
// countries with enough coverage have been identified for this comparison.
export function resolveComparisonScores(countries: CompareCountry[], scores: CompareScore[], groups: CriterionGroup[] = CRITERION_GROUPS, currentYear = new Date().getUTCFullYear()): CompareScore[] {
  const catalog = new Map(CRITERION_GROUPS.flatMap(group => group.criteria.map(criterion => [criterion.id, group.id])))
  const individual = scores.map(row => {
    if (!row.data) return row
    const data = row.data
    const age = criterionMaxAge(catalog.get(row.criterionId) || groups.find(group => group.criteria.some(criterion => criterion.id === row.criterionId))?.id || '')
    const candidates = data.yearCandidates ?? (validScore(data.value) ? [{ value: data.value, year: data.year, sources: data.sources }] : [])
    const fresh = candidates.filter(item => validScore(item.value) && Number.isInteger(item.year) && item.year <= currentYear && currentYear - item.year <= age && !item.sources.some(source => source.observationType === 'forecast')).sort((a, b) => b.year - a.year)
    const latest = fresh[0]
    return { ...row, data: latest
      ? { ...data, ...latest, yearCandidates: fresh, comparable: true, availability: 'available' as const, exclusionReason: undefined }
      : { ...data, value: null, yearCandidates: [], comparable: false, ...(validScore(data.value) || candidates.length ? { availability: 'outdated' as const } : {}) } }
  })
  const participants = new Set(countries.filter(country => countryCoverage(country.code, individual, groups).sufficient).map(country => country.code))
  const byCriterion = new Map<string, CompareScore[]>()
  for (const row of individual) if (participants.has(row.countryCode) && row.data?.value != null) {
    const rows = byCriterion.get(row.criterionId) || []
    rows.push(row)
    byCriterion.set(row.criterionId, rows)
  }
  const aligned = new Map<string, InternetScore>()
  for (const rows of byCriterion.values()) {
    if (rows.length !== participants.size) continue
    const newestYear = Math.max(...rows.map(row => row.data!.year))
    const commonYears = rows[0].data!.yearCandidates!.map(item => item.year).filter(year => year >= newestYear - 3 && rows.every(row => row.data!.yearCandidates!.some(item => item.year === year)))
    const commonYear = commonYears.length ? Math.max(...commonYears) : null
    const selected = rows.map(row => commonYear == null ? row.data! : { ...row.data!, ...row.data!.yearCandidates!.find(item => item.year === commonYear)! })
    const years = selected.map(data => data.year)
    const comparable = Math.max(...years) - Math.min(...years) <= 2
    rows.forEach((row, index) => aligned.set(`${row.countryCode}:${row.criterionId}`, {
      ...selected[index], comparable, comparisonBasis: commonYear == null ? comparable ? 'nearby-years' : 'different-years' : 'same-year',
      availability: comparable ? 'available' : 'incomparable',
      exclusionReason: comparable ? undefined : 'Observation years differ by more than two years.',
    }))
  }
  return individual.map(row => ({ ...row, data: aligned.get(`${row.countryCode}:${row.criterionId}`) ?? row.data }))
}

export function countryCoverage(code: string, scores: CompareScore[], groups: CriterionGroup[] = CRITERION_GROUPS) {
  const available = new Set(scores.filter(row => row.countryCode === code && validScore(row.data?.value)).map(row => row.criterionId))
  const sections = groups.map(group => ({ id: group.id, criteria: indexCriteria(group) })).filter(group => group.criteria.length)
  const eligibleCount = sections.reduce((count, group) => count + group.criteria.length, 0)
  const scoredCount = sections.reduce((count, group) => count + group.criteria.filter(criterion => available.has(criterion.id)).length, 0)
  const coveredGroups = sections.filter(group => group.criteria.filter(criterion => available.has(criterion.id)).length >= Math.ceil(group.criteria.length / 2)).length
  return { scoredCount, eligibleCount, coveredGroups, groupCount: sections.length, sufficient: hasEnoughCriteria(scoredCount, eligibleCount) && coveredGroups >= minimumRankingSections(sections.length) }
}

export function comparisonBasis(countries:CompareCountry[],scores:CompareScore[],groups:CriterionGroup[]=CRITERION_GROUPS):ComparisonBasis {
  const eligible=groups.flatMap(group=>group.criteria.filter(criterion=>!criterion.personalOnly&&criterion.indexEligible!==false))
  const resolved=resolveComparisonScores(countries,scores,groups)
  const lookup=new Map(resolved.map(score=>[`${score.countryCode}:${score.criterionId}`,score.data]))
  const participants=countries.filter(country=>countryCoverage(country.code,resolved,groups).sufficient)
  const countryCodes=new Set(participants.map(country=>country.code))
  const criterionIds=new Set(eligible.filter(criterion=>{
    const rows=participants.map(country=>lookup.get(`${country.code}:${criterion.id}`))
    if(!rows.length||rows.some(row=>row?.value==null||!Number.isFinite(row.value)||row.value<0||row.value>10||row.comparable===false))return false
    const years=rows.map(row=>row!.year)
    return years.every(year=>Number.isInteger(year))&&Math.max(...years)-Math.min(...years)<=2
  }).map(criterion=>criterion.id))
  const scoredGroups=groups.map(group=>({group,criteria:group.criteria.filter(criterion=>!criterion.personalOnly&&criterion.indexEligible!==false)})).filter(group=>group.criteria.length>0)
  const covered=scoredGroups.filter(({criteria})=>criteria.filter(criterion=>criterionIds.has(criterion.id)).length>=Math.ceil(criteria.length/2))
  const indexCriterionIds=new Set(covered.flatMap(({criteria})=>criteria.filter(criterion=>criterionIds.has(criterion.id)).map(criterion=>criterion.id)))
  const sufficient=hasEnoughCriteria(indexCriterionIds.size,eligible.length)&&covered.length>=minimumRankingSections(scoredGroups.length)
  return {criterionIds,indexCriterionIds,countryCodes,eligibleCount:eligible.length,groupCount:scoredGroups.length,coveredGroups:covered.length,sufficient}
}

export type ScoreWarning = 'low-data' | 'low-shared-data' | 'no-current-data' | null
export type CountryTotals = { code: string; dataTotal: number | null; dataCount: number; scoredCount:number; indexCount:number; eligibleCount:number; coveredGroups:number; groupCount:number; dataBasis:'shared'|'available'|'none'; warning:ScoreWarning; rankEligible:boolean; rankProvisional:boolean; userTotal: number | null; userCount: number; final: number | null; rank: number | null; inclusiveRank: number | null; provisionalRank: number | null }

// The visible warning measures the country's own coverage independently of ranking eligibility.
export function hasLimitedIndividualData(coverage?: Pick<CountryTotals, 'scoredCount' | 'eligibleCount'>) {
  if (!coverage) return false
  const minimum = Math.ceil(Math.min(coverage.eligibleCount, 28) * 15 / 28)
  return coverage.scoredCount > 0 && coverage.scoredCount < minimum
}

export function blendComparisonScore(data: number | null, user: number | null, trust: number) {
  if (trust === 1) return data
  if (trust === 0) return user
  return data == null || user == null ? null : trust * data + (1 - trust) * user
}

type ComparisonRatings = Record<string, Record<string, UserScore | number | null>>
type CountryScoreInputs = Omit<CountryTotals, 'final' | 'rank' | 'inclusiveRank' | 'provisionalRank' | 'rankEligible' | 'rankProvisional'>

function userScoreValue(score: UserScore | number | undefined) {
  return typeof score === 'number' ? score : score?.value ?? null
}

export function ratingCompletion(rated: number, total: number) {
  return {
    rated,
    total,
    remaining: total - rated,
    fraction: total > 0 ? rated / total : 0,
    status: rated === 0 ? 'not-rated' as const : rated === total ? 'complete' as const : 'provisional' as const,
  }
}

export function summarizeUserRatings(criteria: readonly Criterion[], ratings?: ComparisonRatings[string]) {
  const values = criteria.map(criterion => userScoreValue(ratings?.[criterion.id])).filter(validScore)
  return { ...ratingCompletion(values.length, criteria.length), average: average(values) }
}

function calculateScoreInputs(countries: CompareCountry[], dataScores: CompareScore[], users: ComparisonRatings, groups: CriterionGroup[]): CountryScoreInputs[] {
  const criteria = groups.flatMap(group => group.criteria)
  const resolved=resolveComparisonScores(countries,dataScores,groups)
  const basis=comparisonBasis(countries,resolved,groups)
  const lookup = new Map(resolved.map(score => [`${score.countryCode}:${score.criterionId}`, score.data?.value ?? null]))
  return countries.map(country => {
    const coverage=countryCoverage(country.code,resolved,groups)
    const shared=basis.sufficient&&basis.countryCodes.has(country.code)
    const groupData=groups.map(group=>average(indexCriteria(group).filter(criterion=>!shared||basis.indexCriterionIds.has(criterion.id)).map(criterion=>lookup.get(`${country.code}:${criterion.id}`))))
    const userValues = criteria.map(criterion => userScoreValue(users[country.code]?.[criterion.id]))
    const dataTotal = average(groupData), userTotal = average(userValues)
    const dataCount=criteria.filter(criterion=>{const data=dataScores.find(score=>score.countryCode===country.code&&score.criterionId===criterion.id)?.data;return data&&(data.value!=null||data.sources.length>0||data.latestObservation||data.contextObservations?.length)}).length
    const indexCount=shared?basis.indexCriterionIds.size:0
    let warning:ScoreWarning=null
    if(dataTotal==null)warning='no-current-data'
    else if(!coverage.sufficient)warning='low-data'
    else if(!shared)warning='low-shared-data'
    return { code: country.code, dataTotal, dataCount, ...coverage, indexCount, dataBasis:shared?'shared':dataTotal!=null?'available':'none', warning, userTotal, userCount: userValues.filter(value => value != null).length }
  })
}

function rankTotals(inputs: CountryScoreInputs[], trust: number): CountryTotals[] {
  const totals = inputs.map((input): CountryTotals => {
    const final = blendComparisonScore(input.dataTotal, input.userTotal, trust)
    const hasScore = final != null && Number.isFinite(final)
    const rankEligible = hasScore && (trust === 0 || input.dataBasis === 'shared')
    return { ...input, warning: trust === 0 ? null : input.warning, final, rankEligible, rankProvisional: hasScore && !rankEligible, rank: null, inclusiveRank: null, provisionalRank: null }
  })
  const ordered = totals.filter(total => total.final != null && Number.isFinite(total.final)).sort((a,b) => b.final! - a.final!)
  assignPlaces(ordered, 'inclusiveRank')
  const official = ordered.filter(total => total.rankEligible)
  assignPlaces(official, 'rank')
  // Countries with enough observations of their own still precede sparse
  // countries when the selection has no sufficient shared basis.
  const limitedShared = ordered.filter(total => total.warning === 'low-shared-data')
  const limited = ordered.filter(total => total.warning === 'low-data')
  assignPlaces(limitedShared, 'provisionalRank', official.length)
  assignPlaces(limited, 'provisionalRank', official.length + limitedShared.length)
  return totals
}

function assignPlaces(ordered: CountryTotals[], field: 'rank' | 'inclusiveRank' | 'provisionalRank', offset = 0) {
  ordered.forEach((total, index) => {
    const previous = ordered[index - 1]
    total[field] = previous?.final === total.final ? previous[field] : offset + index + 1
  })
}

export function displayedComparisonPlaces(total: CountryTotals | undefined) {
  const primary = total?.rank ?? total?.provisionalRank ?? null
  const overall = total?.provisionalRank != null && total.inclusiveRank !== primary
    && hasLimitedIndividualData(total) ? total.inclusiveRank : null
  return { primary, overall }
}

export function calculateTotals(countries: CompareCountry[], dataScores: CompareScore[], users: ComparisonRatings, trust: number, groups: CriterionGroup[] = CRITERION_GROUPS): CountryTotals[] {
  return rankTotals(calculateScoreInputs(countries, dataScores, users, groups), trust)
}

export function calculateComparisonTotals(countries: CompareCountry[], dataScores: CompareScore[], users: ComparisonRatings, trust: number, groups: CriterionGroup[] = CRITERION_GROUPS) {
  const inputs = calculateScoreInputs(countries, dataScores, users, groups)
  const data = rankTotals(inputs, 1)
  const you = rankTotals(inputs, 0)
  const final = trust === 1 ? data : trust === 0 ? you : rankTotals(inputs, trust)
  return { data, you, final }
}

export function comparisonScoreFormatter(totals: CountryTotals[], locale: string) {
  const rankedScores = [...new Set(totals.flatMap(total => total.inclusiveRank != null && total.final != null ? [total.final] : []))]
  const base = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const labels = new Map(rankedScores.map(score => [score, base.format(score)]))
  const maxFractionDigits = 20
  for (let digits = 2; digits <= maxFractionDigits + 1; digits++) {
    const current = [...labels.values()]
    const duplicates = new Set(current.filter((label, index) => current.indexOf(label) !== index))
    if (!duplicates.size) break
    const formatter = digits <= maxFractionDigits
      ? new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: digits })
      : new Intl.NumberFormat(locale, { notation: 'scientific', maximumSignificantDigits: 17 })
    for (const [score, label] of labels) {
      if (duplicates.has(label)) labels.set(score, formatter.format(score))
    }
  }
  return (total: CountryTotals | undefined) =>
    total?.final == null ? '—' : labels.get(total.final) ?? base.format(total.final)
}

export type GapInsight = { code: string; criterionId: string; gap: number; data: number; user: number }

export function topGaps(countries: CompareCountry[], dataScores: CompareScore[], users: Record<string, Record<string, UserScore | number | null>>, limit = 3, groups: CriterionGroup[] = CRITERION_GROUPS): GapInsight[] {
  const lookup = new Map(dataScores.map(score => [`${score.countryCode}:${score.criterionId}`, score.data?.value ?? null]))
  return countries.flatMap(country => groups.flatMap(group => group.criteria.flatMap(criterion => {
    const data = lookup.get(`${country.code}:${criterion.id}`)
    const rawUser = users[country.code]?.[criterion.id]
    const user = typeof rawUser === 'number' ? rawUser : rawUser?.value ?? null
    return data == null || user == null ? [] : [{ code: country.code, criterionId: criterion.id, gap: user - data, data, user }]
  }))).filter(item=>Math.abs(item.gap)>=0.05).sort((a,b) => Math.abs(b.gap) - Math.abs(a.gap)).slice(0,limit)
}

export function groupAverages(country: CompareCountry, group: CriterionGroup, dataScores: CompareScore[], users: Record<string, Record<string, UserScore | number | null>>,commonIds?:ReadonlySet<string>) {
  const data = new Map(dataScores.filter(score => score.countryCode === country.code).map(score => [score.criterionId, score.data?.value ?? null]))
  const eligible=group.criteria.filter(criterion=>!criterion.personalOnly&&criterion.indexEligible!==false)
  const available=eligible.filter(criterion=>{const value=data.get(criterion.id);return value!=null&&Number.isFinite(value)&&value>=0&&value<=10})
  const shared=commonIds?available.filter(criterion=>commonIds.has(criterion.id)):[]
  // A section may have useful values without enough shared criteria to enter
  // the final index. Keep these visible without changing the index calculation.
  const displayed=shared.length?shared:available
  const dataTotal=average(displayed.map(criterion=>data.get(criterion.id)))
  const dataBasis=shared.length?'shared' as const:available.length?'available' as const:'none' as const
  const userTotal = average(group.criteria.map(criterion => userScoreValue(users[country.code]?.[criterion.id])))
  return { dataTotal, userTotal, dataCount:displayed.length, availableCount:available.length, eligibleCount:eligible.length, dataBasis, lowCoverage:dataTotal!=null&&!hasEnoughCriteria(displayed.length,eligible.length) }
}
