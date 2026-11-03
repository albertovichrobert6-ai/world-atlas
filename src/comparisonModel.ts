export type Experience = 'lived' | 'visited' | 'never'
export type CompareCountry = { code: string; name: string; category: string; experience: Experience; favorite?: boolean }
export type Criterion = { id: string; groupId: string; label: string; labelEn: string; source: string; sourceEn: string; personalOnly?: boolean }
export type CriterionGroup = { id: string; title: string; titleEn: string; criteria: Criterion[] }
export type DataSource = { name: string; value: number; url?: string; year?: number }
export type InternetScore = { value: number; year: number; sources: DataSource[] } | null
export type UserScore = { value: number; note?: string; updatedAt: string } | null
export type CompareScore = { countryCode: string; criterionId: string; data: InternetScore }

const makeCriterion = (id: string, label: string, labelEn: string, source: string, sourceEn: string, personalOnly = false): Omit<Criterion,'groupId'> => ({ id, label, labelEn, source, sourceEn, personalOnly })
const makeGroup = (id:string,title:string,titleEn:string,criteria:Array<Omit<Criterion,'groupId'>>):CriterionGroup=>({id,title,titleEn,criteria:criteria.map(criterion=>({...criterion,groupId:id}))})

export const CRITERION_GROUPS: CriterionGroup[] = [
  makeGroup('safety_law','Безопасность и право','Safety and law',[
    makeCriterion('safety', 'Безопасность', 'Safety', 'Индекс мира · 2025', 'Global Peace Index · 2025'),
  makeCriterion('crime', '\u041d\u0430\u043c\u0435\u0440\u0435\u043d\u043d\u044b\u0435 \u0443\u0431\u0438\u0439\u0441\u0442\u0432\u0430', 'Intentional homicides', '\u043d\u0430 100 000 \u0436\u0438\u0442\u0435\u043b\u0435\u0439', 'per 100,000 people'),
  makeCriterion('law', '\u041f\u0440\u0430\u0432\u043e\u0432\u0430\u044f \u0441\u0438\u0441\u0442\u0435\u043c\u0430', 'Legal system', 'Rule of Law Estimate', 'World Bank Rule of Law Estimate'),
    makeCriterion('tolerance', 'Толерантность', 'Tolerance', 'Индекс инклюзивности · 2024', 'Inclusion Index · 2024'),
  ]),
  makeGroup('money_work','Деньги и работа','Money and work',[
    makeCriterion('cost', 'Прожиточный минимум', 'Cost of living', 'Стоимость жизни · 2025', 'Cost of Living · 2025'),
  makeCriterion('work', '\u0420\u0430\u0431\u043e\u0442\u0430 / \u0431\u0438\u0437\u043d\u0435\u0441', 'Work / business', '\u0431\u0435\u0437\u0440\u0430\u0431\u043e\u0442\u0438\u0446\u0430 \u0438 \u0440\u043e\u0441\u0442 \u0412\u0412\u041f', 'unemployment and GDP growth'),
  makeCriterion('salary', '\u0414\u043e\u0445\u043e\u0434 \u043d\u0430 \u0434\u0443\u0448\u0443 \u043d\u0430\u0441\u0435\u043b\u0435\u043d\u0438\u044f', 'Income per person', '\u0412\u041d\u0414 \u043d\u0430 \u0434\u0443\u0448\u0443 \u043f\u043e \u041f\u041f\u0421', 'GNI per capita, PPP'),
    makeCriterion('social', 'Социальная защита', 'Social protection', 'Охват соцзащиты · 2023', 'Social protection coverage · 2023'),
  makeCriterion('prospects', '\u041f\u0435\u0440\u0441\u043f\u0435\u043a\u0442\u0438\u0432\u044b', 'Prospects', '\u0440\u043e\u0441\u0442 \u0412\u0412\u041f \u043d\u0430 \u0434\u0443\u0448\u0443', 'GDP per capita growth'),
  ]),
  makeGroup('health_env','Здоровье и среда','Health and environment',[
  makeCriterion('medicine', '\u041c\u0435\u0434\u0438\u0446\u0438\u043d\u0430', 'Healthcare', '\u0438\u043d\u0434\u0435\u043a\u0441 \u043e\u0445\u0432\u0430\u0442\u0430 \u043c\u0435\u0434\u0438\u0446\u0438\u043d\u0441\u043a\u0438\u043c\u0438 \u0443\u0441\u043b\u0443\u0433\u0430\u043c\u0438', 'UHC service coverage index'),
  makeCriterion('education', '\u041e\u0431\u0440\u0430\u0437\u043e\u0432\u0430\u043d\u0438\u0435', 'Education', '\u0437\u0430\u0432\u0435\u0440\u0448\u0435\u043d\u0438\u0435 \u043e\u0441\u043d\u043e\u0432\u043d\u043e\u0439 \u0448\u043a\u043e\u043b\u044b', 'lower secondary completion rate'),
  makeCriterion('ecology', '\u042d\u043a\u043e\u043b\u043e\u0433\u0438\u044f', 'Environment', '\u0432\u043e\u0437\u0434\u0435\u0439\u0441\u0442\u0432\u0438\u0435 PM2.5', 'PM2.5 exposure'),
  makeCriterion('infrastructure', '\u0418\u043d\u0444\u0440\u0430\u0441\u0442\u0440\u0443\u043a\u0442\u0443\u0440\u0430', 'Infrastructure', '\u0434\u043e\u0441\u0442\u0443\u043f \u043a \u044d\u043b\u0435\u043a\u0442\u0440\u0438\u0447\u0435\u0441\u0442\u0432\u0443 \u0438 \u0438\u043d\u0442\u0435\u0440\u043d\u0435\u0442\u0443', 'electricity and internet access'),
    makeCriterion('happiness', 'Уровень жизни / счастья', 'Quality of life / happiness', 'Отчёт о счастье · 2025', 'World Happiness Report · 2025'),
  ]),
  makeGroup('people_leisure','Люди и досуг','People and leisure',[
    makeCriterion('diaspora', 'Диаспора', 'Diaspora', 'Мигранты из вашей страны · 2024', 'Migrants from your country · 2024'),
    makeCriterion('circle', 'Круг общения', 'Social circle', 'Только ваша оценка', 'Your rating only', true),
    makeCriterion('language', 'Язык', 'Language', 'Языки страны и уровень английского', 'Country languages and English proficiency'),
    makeCriterion('culture', 'Культура', 'Culture', 'Объекты ЮНЕСКО · 2024', 'UNESCO sites · 2024'),
    makeCriterion('entertainment', 'Развлечения', 'Entertainment', 'Только ваша оценка', 'Your rating only', true),
    makeCriterion('sport', 'Спорт', 'Sports', 'Только ваша оценка', 'Your rating only', true),
  ]),
]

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
  }))).sort((a,b) => Math.abs(b.gap) - Math.abs(a.gap)).slice(0,limit)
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
