import { COMPARISON_CATALOG } from './comparisonCatalog'
export { COMPARISON_CATALOG_VERSION } from './comparisonCatalog'
export type Experience = 'lived' | 'visited' | 'never'
export type CompareCountry = { code: string; name: string; category: string; experience: Experience; favorite?: boolean }
export type Criterion = { id: string; groupId: string; label: string; labelEn: string; source: string; sourceEn: string; personalOnly?: boolean; indexEligible?: boolean }
export type CriterionGroup = { id: string; title: string; titleEn: string; criteria: Criterion[] }
export type DataSource = { name: string; value: number; url?: string; year?: number; unit?: string; indicatorId?: string; loadedAt?:string; sourceUpdatedAt?:string; license?:string; provider?:string; qualifier?:'<' }
export type InternetScore = { value: number | null; year: number; sources: DataSource[]; methodology?: { ru: string; en: string }; comparable?:boolean; comparisonBasis?:'same-year'|'nearby-years'|'different-years' } | null
export type UserScore = { value: number; note?: string; updatedAt: string } | null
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

export type ComparisonBasis = { criterionIds:Set<string>; indexCriterionIds:Set<string>; eligibleCount:number; groupCount:number; coveredGroups:number; sufficient:boolean }

export function comparisonBasis(countries:CompareCountry[],scores:CompareScore[],groups:CriterionGroup[]=CRITERION_GROUPS):ComparisonBasis {
  const eligible=groups.flatMap(group=>group.criteria.filter(criterion=>!criterion.personalOnly&&criterion.indexEligible!==false))
  const lookup=new Map(scores.map(score=>[`${score.countryCode}:${score.criterionId}`,score.data]))
  const criterionIds=new Set(eligible.filter(criterion=>{
    const rows=countries.map(country=>lookup.get(`${country.code}:${criterion.id}`))
    if(!rows.length||rows.some(row=>row?.value==null||!Number.isFinite(row.value)||row.value<0||row.value>10||row.comparable===false))return false
    const years=rows.map(row=>row!.year)
    return years.every(year=>Number.isInteger(year))&&Math.max(...years)-Math.min(...years)<=2
  }).map(criterion=>criterion.id))
  const scoredGroups=groups.map(group=>({group,criteria:group.criteria.filter(criterion=>!criterion.personalOnly&&criterion.indexEligible!==false)})).filter(group=>group.criteria.length>0)
  const covered=scoredGroups.filter(({criteria})=>criteria.filter(criterion=>criterionIds.has(criterion.id)).length>=Math.ceil(criteria.length/2))
  const indexCriterionIds=new Set(covered.flatMap(({criteria})=>criteria.filter(criterion=>criterionIds.has(criterion.id)).map(criterion=>criterion.id)))
  const sufficient=eligible.length>0&&indexCriterionIds.size>=Math.ceil(eligible.length*.6)&&covered.length>=Math.ceil(scoredGroups.length*.75)
  return {criterionIds,indexCriterionIds,eligibleCount:eligible.length,groupCount:scoredGroups.length,coveredGroups:covered.length,sufficient}
}

export type CountryTotals = { code: string; dataTotal: number | null; dataCount: number; indexCount:number; rankEligible:boolean; rankProvisional:boolean; userTotal: number | null; userCount: number; final: number | null; rank: number | null }

export function calculateTotals(countries: CompareCountry[], dataScores: CompareScore[], users: Record<string, Record<string, UserScore | number | null>>, trust: number, groups: CriterionGroup[] = CRITERION_GROUPS): CountryTotals[] {
  const criteria = groups.flatMap(group => group.criteria)
  const basis=comparisonBasis(countries,dataScores,groups)
  const lookup = new Map(dataScores.map(score => [`${score.countryCode}:${score.criterionId}`, score.data?.value ?? null]))
  const totals = countries.map(country => {
    const groupData=groups.map(group=>average(group.criteria.filter(criterion=>basis.indexCriterionIds.has(criterion.id)).map(criterion=>lookup.get(`${country.code}:${criterion.id}`))))
    const userValues = criteria.map(criterion => {
      const score = users[country.code]?.[criterion.id]
      return typeof score === 'number' ? score : score?.value ?? null
    })
    const dataTotal = average(groupData), userTotal = average(userValues)
    const final = dataTotal == null ? userTotal : userTotal == null ? dataTotal : trust * dataTotal + (1 - trust) * userTotal
    const dataCount=criteria.filter(criterion=>{const data=dataScores.find(score=>score.countryCode===country.code&&score.criterionId===criterion.id)?.data;return data&&(data.value!=null||data.sources.length>0)}).length
    const rankEligible=final!=null&&Number.isFinite(final)
    return { code: country.code, dataTotal, dataCount, indexCount:basis.indexCriterionIds.size, rankEligible, rankProvisional:rankEligible&&(!basis.sufficient||dataTotal==null), userTotal, userCount: userValues.filter(value => value != null).length, final, rank: null as number | null }
  })
  const ordered = totals.filter(total => total.final != null&&total.rankEligible).sort((a,b) => (b.final! - a.final!) || countries.findIndex(country => country.code === a.code) - countries.findIndex(country => country.code === b.code))
  ordered.forEach((total, index) => { total.rank = index + 1 })
  return totals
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
  const userTotal = average(group.criteria.map(criterion => {
    const score = users[country.code]?.[criterion.id]
    return typeof score === 'number' ? score : score?.value ?? null
  }))
  return { dataTotal, userTotal, dataCount:displayed.length, eligibleCount:eligible.length, dataBasis }
}
