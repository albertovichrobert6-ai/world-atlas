export type Experience = 'lived' | 'visited' | 'never'
export type CompareCountry = { code: string; name: string; category: string; experience: Experience; favorite?: boolean }
export type Criterion = { id: string; groupId: string; label: string; labelEn: string; source: string; sourceEn: string; personalOnly?: boolean }
export type CriterionGroup = { id: string; title: string; titleEn: string; criteria: Criterion[] }
export type DataSource = { name: string; value: number; url?: string; year?: number; unit?: string; indicatorId?: string }
export type InternetScore = { value: number; year: number; sources: DataSource[]; methodology?: { ru: string; en: string } } | null
export type UserScore = { value: number; note?: string; updatedAt: string } | null
export type CompareScore = { countryCode: string; criterionId: string; data: InternetScore }

const makeCriterion = (id: string, label: string, labelEn: string, source: string, sourceEn: string, personalOnly = false): Omit<Criterion,'groupId'> => ({ id, label, labelEn, source, sourceEn, personalOnly })
const makeGroup = (id:string,title:string,titleEn:string,criteria:Array<Omit<Criterion,'groupId'>>):CriterionGroup=>({id,title,titleEn,criteria:criteria.map(criterion=>({...criterion,groupId:id}))})

export const CRITERION_GROUPS: CriterionGroup[] = [
  makeGroup('safety_law','Безопасность и право','Safety and law',[
    makeCriterion('safety','Безопасность','Safety','GPI · источник не подключён','GPI · source not connected'),
    makeCriterion('crime','Умышленные убийства','Intentional homicides','на 100 000 жителей · выше балл — меньше убийств','per 100,000 people · higher score means fewer homicides'),
    makeCriterion('law','Верховенство права','Rule of law','WGI · абсолютная шкала 0–100','WGI · absolute governance score 0–100'),
    makeCriterion('tolerance','Толерантность','Tolerance','Сопоставимый источник не подключён','Comparable source not connected'),
  ]),
  makeGroup('money_work','Деньги и работа','Money and work',[
    makeCriterion('cost','Стоимость жизни','Cost of living','Нужны город и личный бюджет','Requires a city and personal budget'),
    makeCriterion('work','Безработица','Unemployment','доля рабочей силы · национальная оценка','share of labour force · national estimate'),
    makeCriterion('salary','Доход на душу населения','Income per person','ВНД по ППС · в ценах 2021 года','GNI PPP · constant 2021 international dollars'),
    makeCriterion('social','Социальная защита','Social protection','Сопоставимый источник не подключён','Comparable source not connected'),
    makeCriterion('prospects','Рост ВВП на душу','GDP per capita growth','реальный годовой рост · не прогноз','real annual growth · not a forecast'),
  ]),
  makeGroup('health_env','Здоровье и среда','Health and environment',[
    makeCriterion('medicine','Охват медицинских услуг','Health service coverage','UHC · ВОЗ · шкала 0–100','UHC · WHO · scale 0–100'),
    makeCriterion('education','Завершение основной школы','Lower secondary completion','валовой показатель · UNESCO UIS','gross completion ratio · UNESCO UIS'),
    makeCriterion('ecology','Чистота воздуха','Air quality','среднегодовой PM2.5 · мкг/м³','annual population-weighted PM2.5 · µg/m³'),
    makeCriterion('infrastructure','Электричество и интернет','Electricity and internet','доступ и использование · % населения','access and use · % of population'),
    makeCriterion('happiness','Удовлетворённость жизнью','Life evaluation','WHR · источник не подключён','WHR · source not connected'),
  ]),
  makeGroup('people_leisure','Люди и досуг','People and leisure',[
    makeCriterion('diaspora','Диаспора','Diaspora','Нужна страна происхождения','Requires a country of origin'),
    makeCriterion('circle','Круг общения','Social circle','Только ваша оценка','Your rating only',true),
    makeCriterion('language','Языковой комфорт','Language comfort','Зависит от ваших языков','Depends on your languages',true),
    makeCriterion('culture','Культурная среда','Cultural life','Только ваша оценка','Your rating only',true),
    makeCriterion('entertainment','Развлечения','Entertainment','Только ваша оценка','Your rating only',true),
    makeCriterion('sport','Спорт','Sports','Только ваша оценка','Your rating only',true),
  ]),
]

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
  return { ...criterion, ...(legacy ? { label: current.label, labelEn: current.labelEn } : {}), source: current.source, sourceEn: current.sourceEn, personalOnly: current.personalOnly }
}


export const DEMO_COUNTRIES: CompareCountry[] = [
  { code: 'BR', name: 'Бразилия', category: 'Не интересно', experience: 'never' },
  { code: 'US', name: 'США', category: 'Хочу переехать', experience: 'visited' },
  { code: 'CA', name: 'Канада', category: 'Хочу переехать', experience: 'never' },
  { code: 'KZ', name: 'Казахстан', category: 'Рассматриваю', experience: 'lived' },
]

const DEMO_ORDER = ['BR', 'US', 'CA', 'KZ']
const N: number | null = null
const DEMO_ROWS: Array<{ id: string; values: Array<number | null>; users: Array<number | null> }> = [
  { id: 'safety', values: [3.9,6.1,8.3,6.8], users: [2,3,9,7] },
  { id: 'crime', values: [3.2,5.4,7.9,7.1], users: [2,5,N,6] },
  { id: 'law', values: [4.6,7.3,8.6,4.4], users: [3,8,9,3] },
  { id: 'tolerance', values: [5.3,6.4,8.2,N], users: [4,6,9,5] },
  { id: 'cost', values: [6.5,3.1,3.9,7.6], users: [4,2,3,8] },
  { id: 'work', values: [4.8,7.9,7.4,5.6], users: [3,9,8,5] },
  { id: 'salary', values: [3.6,8.7,7.6,3.4], users: [3,10,8,4] },
  { id: 'social', values: [5.0,5.2,8.0,5.9], users: [4,5,9,6] },
  { id: 'prospects', values: [5.1,7.8,7.6,5.8], users: [3,9,9,5] },
  { id: 'medicine', values: [5.4,6.9,8.1,5.2], users: [3,7,9,4] },
  { id: 'education', values: [5.2,7.9,8.4,6.7], users: [3,9,9,6] },
  { id: 'ecology', values: [5.9,6.6,8.7,4.3], users: [6,7,9,7] },
  { id: 'infrastructure', values: [4.7,8.2,8.0,5.5], users: [3,9,8,5] },
  { id: 'happiness', values: [6.3,6.7,7.9,6.2], users: [4,8,10,6] },
  { id: 'diaspora', values: [1.8,8.5,6.2,5.7], users: [1,9,6,8] },
  { id: 'circle', values: [N,N,N,N], users: [1,8,5,9] },
  { id: 'language', values: [3.5,10,9.4,4.1], users: [2,9,8,10] },
  { id: 'culture', values: [7.1,7.6,7.2,5.2], users: [6,8,8,7] },
  { id: 'entertainment', values: [N,N,N,N], users: [7,9,8,4] },
  { id: 'sport', values: [N,N,N,N], users: [6,8,9,5] },
]

const yearByCriterion: Record<string, number> = Object.fromEntries(CRITERION_GROUPS.flatMap(group => group.criteria.map(criterion => [criterion.id, Number(criterion.source.match(/(20\d{2})/)?.[1] || 2025)])))
const sourceByCriterion: Record<string, string> = Object.fromEntries(CRITERION_GROUPS.flatMap(group => group.criteria.map(criterion => [criterion.id, criterion.source.split(' · ')[0]])))

export const DEMO_DATA_SCORES: CompareScore[] = DEMO_ROWS.flatMap(row => row.values.flatMap((value, index) => value == null ? [] : [{ countryCode: DEMO_ORDER[index], criterionId: row.id, data: { value, year: yearByCriterion[row.id] || 2025, sources: [{ name: sourceByCriterion[row.id], value }] } }]))
export const DEMO_USER_SCORES: Record<string, Record<string, number | null>> = Object.fromEntries(DEMO_ORDER.map((code, index) => [code, Object.fromEntries(DEMO_ROWS.map(row => [row.id, row.users[index]]))]))

export function scoresForCountries(codes: string[]): CompareScore[] {
  const set = new Set(codes)
  return DEMO_DATA_SCORES.filter(score => set.has(score.countryCode))
}

export function average(values: Array<number | null | undefined>): number | null {
  const available = values.filter((value): value is number => value != null && Number.isFinite(value))
  return available.length ? available.reduce((sum, value) => sum + value, 0) / available.length : null
}

export type CountryTotals = { code: string; dataTotal: number | null; dataCount: number; userTotal: number | null; userCount: number; final: number | null; rank: number | null }

export function calculateTotals(countries: CompareCountry[], dataScores: CompareScore[], users: Record<string, Record<string, UserScore | number | null>>, trust: number, groups: CriterionGroup[] = CRITERION_GROUPS): CountryTotals[] {
  const criteria = groups.flatMap(group => group.criteria)
  const lookup = new Map(dataScores.map(score => [`${score.countryCode}:${score.criterionId}`, score.data?.value ?? null]))
  const totals = countries.map(country => {
    const dataValues = criteria.map(criterion => lookup.get(`${country.code}:${criterion.id}`) ?? null)
    const userValues = criteria.map(criterion => {
      const score = users[country.code]?.[criterion.id]
      return typeof score === 'number' ? score : score?.value ?? null
    })
    const dataTotal = average(dataValues), userTotal = average(userValues)
    const final = dataTotal == null ? userTotal : userTotal == null ? dataTotal : trust * dataTotal + (1 - trust) * userTotal
    return { code: country.code, dataTotal, dataCount: dataValues.filter(value => value != null).length, userTotal, userCount: userValues.filter(value => value != null).length, final, rank: null as number | null }
  })
  const ordered = totals.filter(total => total.final != null).sort((a,b) => (b.final! - a.final!) || countries.findIndex(country => country.code === a.code) - countries.findIndex(country => country.code === b.code))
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

export function groupAverages(country: CompareCountry, group: CriterionGroup, dataScores: CompareScore[], users: Record<string, Record<string, UserScore | number | null>>) {
  const data = new Map(dataScores.filter(score => score.countryCode === country.code).map(score => [score.criterionId, score.data?.value ?? null]))
  const dataTotal = average(group.criteria.map(criterion => data.get(criterion.id) ?? null))
  const userTotal = average(group.criteria.map(criterion => {
    const score = users[country.code]?.[criterion.id]
    return typeof score === 'number' ? score : score?.value ?? null
  }))
  return { dataTotal, userTotal }
}
