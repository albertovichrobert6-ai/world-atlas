import { CRITERION_GROUPS, type CompareScore, type DataSource } from '../src/comparisonModel.ts'
import { criterionMaxAge } from '../src/comparisonAvailability.ts'
import { FALLBACK_PRIORITY, type OfficialObservation } from './officialObservation.ts'
import { nonResidentTerritories } from './comparisonTerritories.ts'

export type IndicatorConfig = {
  id: string; name: string; url: string; unit: string
  good: (value: number) => number | null; valid: (value: number) => boolean
  provider?: 'worldbank' | 'undp'; license: string
  direction: 'higher' | 'lower' | 'context'; maxAgeYears?: number
}
export type Observation = { value: number; year: number }
export type WorldBankEntry = { country?: { id?: string }; date?: string; value?: number | null; obs_status?: string }
export type IndicatorSeries = { values: Map<string, Observation>; history?: Map<string, Observation[]>; loadedAt: string; sourceUpdatedAt?: string }
const clamp = (value: number) => Math.max(0, Math.min(10, value))
const linear = (value: number, min: number, max: number) => clamp((value - min) / (max - min) * 10)
const nonnegative = (value: number) => value >= 0
const percent = (value: number) => value >= 0 && value <= 100
const indicator = (id: string, name: string, unit: string, good: IndicatorConfig['good'], valid = nonnegative, direction: IndicatorConfig['direction'] = 'higher'): IndicatorConfig => ({
  id, name, unit, good, valid, direction, provider: 'worldbank', license: 'CC BY 4.0', maxAgeYears: 8, url: `https://data.worldbank.org/indicator/${id}`,
})
const schooling = (id: string, name: string, maximum: number): IndicatorConfig => ({
  id, name, unit: 'years', good: value => linear(value, 0, maximum), valid: nonnegative,
  direction: 'higher', provider: 'undp', license: 'CC BY 3.0 IGO', maxAgeYears: 8,
  url: 'https://hdr.undp.org/data-center/documentation-and-downloads',
})

export const INDICATORS = {
  homicide: indicator('VC.IHR.PSRC.P5', 'Intentional homicides · UNODC', 'per 100,000', value => linear(50 - value, 0, 50), nonnegative, 'lower'),
  unemployment: indicator('SL.UEM.TOTL.NE.ZS', 'Unemployment · ILO national estimate', '%', value => linear(30 - value, 0, 30), percent, 'lower'),
  modelledUnemployment: indicator('SL.UEM.TOTL.ZS', 'Unemployment · ILO modelled estimate', '%', () => null, percent, 'context'),
  income: indicator('NY.GNP.PCAP.PP.KD', 'GNI per capita, constant PPP · World Bank', '2021 intl.$', value => linear(Math.log10(Math.max(1000, value)), 3, Math.log10(150_000)), value => value > 0),
  education: indicator('SE.SEC.CMPT.LO.ZS', 'Lower secondary completion rate · UNESCO UIS', '%', value => linear(value, 0, 100)),
  primaryCompletion: indicator('SE.PRM.CMPT.ZS', 'Primary completion rate · UNESCO UIS', '%', value => linear(value, 0, 100)),
  outOfSchool: indicator('SE.PRM.UNER.ZS', 'Primary-school-age children out of school · UNESCO UIS', '%', value => linear(100 - value, 0, 100), percent, 'lower'),
  meanSchooling: schooling('UNDP_MYS', 'Mean years of schooling, adults aged 25+ · UNDP HDR', 15),
  expectedSchooling: schooling('UNDP_EYS', 'Expected years of schooling · UNDP HDR', 18),
  pm25: indicator('EN.ATM.PM25.MC.M3', 'PM2.5 exposure · IHME / World Bank', 'µg/m³', value => linear(50 - value, 0, 50), nonnegative, 'lower'),
  electricity: indicator('EG.ELC.ACCS.ZS', 'Access to electricity · World Bank', '%', value => linear(value, 0, 100), percent),
  internet: indicator('IT.NET.USER.ZS', 'Individuals using the Internet · ITU', '%', value => linear(value, 0, 100), percent),
  broadband: indicator('IT.NET.BBND.P2', 'Fixed broadband subscriptions · ITU', 'per 100 people', value => linear(value, 0, 50)),
  basicWater: indicator('SH.H2O.BASW.ZS', 'At least basic drinking-water services · WHO / UNICEF JMP', '%', value => linear(value, 0, 100), percent),
  basicSanitation: indicator('SH.STA.BASS.ZS', 'At least basic sanitation services · WHO / UNICEF JMP', '%', value => linear(value, 0, 100), percent),
  cleanCooking: indicator('EG.CFT.ACCS.ZS', 'Access to clean cooking fuels and technologies · WHO', '%', value => linear(value, 0, 100), percent),
  incomeGrowth: indicator('NY.GDP.PCAP.KD.ZG', 'GDP per capita growth · World Bank', '%', value => linear(value, -10, 10), () => true),
  inflation: indicator('FP.CPI.TOTL.ZG', 'Consumer price inflation · IMF / World Bank', '%', () => null, () => true, 'context'),
  ruleOfLaw: indicator('GOV_WGI_RL_SC', 'Rule of law · World Bank WGI', '/100', value => linear(value, 0, 100), percent),
  politicalStability: indicator('GOV_WGI_PV_SC', 'Political stability and absence of violence · World Bank WGI', '/100', value => linear(value, 0, 100), percent),
  controlCorruption: indicator('GOV_WGI_CC_SC', 'Control of corruption · World Bank WGI', '/100', value => linear(value, 0, 100), percent),
  governmentEffectiveness: indicator('GOV_WGI_GE_SC', 'Government effectiveness · World Bank WGI', '/100', value => linear(value, 0, 100), percent),
  healthcare: indicator('SH_UHC_SCI', 'UHC service coverage · WHO', '/100', value => linear(value, 0, 100), percent),
  lifeExpectancy: indicator('SP.DYN.LE00.IN', 'Life expectancy at birth · UN Population Division', 'years', value => linear(value, 40, 85)),
  childMortality: indicator('SH.DYN.MORT', 'Under-five mortality · UN IGME', 'per 1,000 live births', value => linear(100 - value, 0, 100), nonnegative, 'lower'),
  maternalMortality: indicator('SH.STA.MMRT', 'Maternal mortality · WHO / UNICEF / UNFPA / World Bank modelled estimate', 'per 100,000 live births', value => linear(1000 - value, 0, 1000), nonnegative, 'lower'),
  immunizationDpt: indicator('SH.IMM.IDPT', 'DPT immunization, ages 12–23 months · WHO / UNICEF', '%', value => linear(value, 0, 100), percent),
  outOfPocket: indicator('SH.XPD.OOPC.CH.ZS', 'Out-of-pocket share of health spending · WHO', '%', value => linear(100 - value, 0, 100), percent, 'lower'),
  undernourishment: indicator('SN.ITK.DEFC.ZS', 'Prevalence of undernourishment · FAO', '%', value => linear(50 - Math.max(2.5, value), 0, 47.5), percent, 'lower'),
  stunting: indicator('SH.STA.STNT.ME.ZS', 'Child stunting · UNICEF / WHO / World Bank JME modelled estimate', '%', value => linear(50 - value, 0, 50), percent, 'lower'),
} satisfies Record<string, IndicatorConfig>

export const CRITERION_SOURCES: Record<string, { keys: Array<keyof typeof INDICATORS>; ru: string; en: string }> = {
  crime: { keys: ['homicide'], ru: '10 × (1 − убийства / 50), от 0 до 10. Выше — меньше убийств; это не общий индекс преступности.', en: '10 × (1 − homicides / 50), clamped to 0–10. Higher means fewer homicides, not an overall crime index.' },
  work: { keys: ['unemployment'], ru: '10 × (1 − безработица / 30), от 0 до 10. Национальные определения безработицы могут различаться.', en: '10 × (1 − unemployment / 30), clamped to 0–10. National definitions can differ.' },
  salary: { keys: ['income'], ru: 'Логарифмическая шкала ВНД по ППС: 1 000–150 000 международных долларов 2021 года → 0–10. Это не зарплата.', en: 'Log GNI PPP scale: 1,000–150,000 constant 2021 international dollars → 0–10. This is not a salary.' },
  education: { keys: ['education'], ru: 'Показатель завершения основной школы / 10, максимум 10. Исходный валовой показатель может превышать 100%; качество обучения не измеряется.', en: 'Lower secondary completion / 10, capped at 10. The gross ratio can exceed 100%; it does not measure learning quality.' },
  ecology: { keys: ['pm25'], ru: '10 × (1 − PM2.5 / 50), от 0 до 10. Шкала приложения; не индекс ВОЗ и не вся экология. Рекомендация ВОЗ для среднегодового PM2.5 — 5 мкг/м³.', en: '10 × (1 − PM2.5 / 50), clamped to 0–10. An app scale, not a WHO index or all environmental quality. WHO annual PM2.5 guideline: 5 µg/m³.' },
  prospects: { keys: ['incomeGrowth'], ru: '(Реальный рост ВВП на душу + 10) / 2, от 0 до 10. Последнее наблюдение, не прогноз.', en: '(Real GDP per capita growth + 10) / 2, clamped to 0–10. Latest observation, not a forecast.' },
  law: { keys: ['ruleOfLaw'], ru: 'Абсолютная оценка WGI 0–100 / 10. Модельная оценка восприятия верховенства права с неопределённостью; не процентиль и не прежний RL.EST.', en: 'Absolute WGI governance score 0–100 / 10. Model-based perception estimate with uncertainty, not a percentile or the old RL.EST.' },
  medicine: { keys: ['healthcare'], ru: 'Индекс охвата основными медицинскими услугами ВОЗ / 10. Не измеряет стоимость лечения и финансовую защиту.', en: 'WHO essential health service coverage index / 10. Does not measure treatment costs or financial protection.' },
  stability: { keys: ['politicalStability'], ru: 'Абсолютная оценка WGI 0–100 / 10. Модельная оценка политической стабильности и отсутствия насилия; не прогноз безопасности поездок.', en: 'Absolute WGI score 0–100 / 10. Model-based political stability and absence of violence, not a travel-safety forecast.' },
  corruption: { keys: ['controlCorruption'], ru: 'Абсолютная оценка WGI 0–100 / 10. Модельная оценка контроля коррупции; не доля коррумпированных лиц.', en: 'Absolute WGI score 0–100 / 10. Model-based perception of corruption control, not the proportion of corrupt people.' },
  government: { keys: ['governmentEffectiveness'], ru: 'Абсолютная оценка WGI 0–100 / 10. Модельная оценка качества государственных услуг и исполнения политики.', en: 'Absolute WGI score 0–100 / 10. Model-based assessment of public services and policy implementation.' },
  inflation: { keys: ['inflation'], ru: 'Годовое изменение потребительских цен, %. Справочный показатель без балла: ни дефляция, ни высокая инфляция не означают автоматически лучшую жизнь.', en: 'Annual consumer price change, %. Context only, without a score: neither deflation nor high inflation automatically means better living conditions.' },
  unemployment_modelled: { keys: ['modelledUnemployment'], ru: 'Справочная модельная оценка МОТ, %. Включает сообщённые и импутированные данные. МОТ не рекомендует ранжировать страны по импутированным значениям; показатель исключён из индекса.', en: 'Contextual ILO modelled estimate, %. Includes reported and imputed data. ILO advises against country rankings using imputed values; this series is excluded from the index.' },
  life_expectancy: { keys: ['lifeExpectancy'], ru: 'Ожидаемая продолжительность жизни при рождении: 40–85 лет → 0–10. Периодическая демографическая оценка, не прогноз срока жизни конкретного человека.', en: 'Life expectancy at birth: 40–85 years → 0–10. A period demographic estimate, not a prediction for an individual.' },
  child_mortality: { keys: ['childMortality'], ru: '10 × (1 − смертность до 5 лет / 100), от 0 до 10. Смертей на 1 000 живорождений. Историческая оценка World Population Prospects дополняет межведомственную оценку ООН за отсутствующий год.', en: '10 × (1 − under-five mortality / 100), clamped to 0–10. Deaths per 1,000 live births. A historical World Population Prospects estimate can fill a year missing from the UN inter-agency series.' },
  maternal_mortality: { keys: ['maternalMortality'], ru: '10 × (1 − материнская смертность / 1 000), от 0 до 10. Модельная оценка на 100 000 живорождений с неопределённостью, а не точный подсчёт.', en: '10 × (1 − maternal mortality / 1,000), clamped to 0–10. A modelled estimate per 100,000 live births with uncertainty, not an exact count.' },
  immunization: { keys: ['immunizationDpt'], ru: 'Охват третьей дозой вакцины АКДС детей 12–23 месяцев / 10. Совместная оценка ВОЗ и UNICEF; не все вакцины и не все возрасты.', en: 'Third-dose DPT immunization coverage among children aged 12–23 months / 10. Joint WHO/UNICEF estimate, not all vaccines or all ages.' },
  health_costs: { keys: ['outOfPocket'], ru: '10 × (1 − доля личных платежей / 100). Доля платежей пациентов в текущих расходах на здравоохранение; не абсолютная стоимость лечения и не полная финансовая защита.', en: '10 × (1 − out-of-pocket share / 100). Patient payments as a share of current health expenditure, not treatment prices or complete financial protection.' },
  primary_completion: { keys: ['primaryCompletion'], ru: 'Показатель завершения начальной школы / 10, максимум 10. Валовой показатель может превышать 100%; это приближение завершения, не качество обучения.', en: 'Primary completion / 10, capped at 10. The gross ratio can exceed 100%; it is a completion proxy, not learning quality.' },
  children_out_school: { keys: ['outOfSchool'], ru: '10 × (1 − доля детей вне школы / 100). Дети возраста начальной школы, не охваченные начальным или средним образованием; не все несовершеннолетние.', en: '10 × (1 − out-of-school share / 100). Primary-school-age children not enrolled in primary or secondary education, not all minors.' },
  mean_schooling: { keys: ['meanSchooling'], ru: 'Среднее число лет обучения взрослых 25+: 0–15 лет → 0–10. Оценка UNDP HDR с моделированием и восстановлением пропусков; не качество обучения.', en: 'Mean years of schooling among adults aged 25+: 0–15 years → 0–10. UNDP HDR estimate with modelling and gap filling; not learning quality.' },
  expected_schooling: { keys: ['expectedSchooling'], ru: 'Ожидаемое число лет обучения: 0–18 лет → 0–10. Оценка UNDP HDR при сохранении текущих уровней охвата; не гарантия для конкретного ребёнка.', en: 'Expected years of schooling: 0–18 years → 0–10. UNDP HDR estimate assuming current enrolment patterns persist, not a guarantee for a child.' },
  internet: { keys: ['internet'], ru: 'Доля людей, пользовавшихся интернетом за последние 3 месяца / 10. Данные ITU; не скорость и не доступность тарифа.', en: 'Share of people who used the Internet in the last three months / 10. ITU data; not connection speed or price affordability.' },
  broadband: { keys: ['broadband'], ru: 'Фиксированные широкополосные подключения на 100 жителей: 0–50 → 0–10. Не доля отдельных пользователей и не скорость интернета.', en: 'Fixed broadband subscriptions per 100 people: 0–50 → 0–10. Not the share of distinct users or connection speed.' },
  electricity: { keys: ['electricity'], ru: 'Доля населения с доступом к электричеству / 10. Не измеряет надёжность, перебои и стоимость.', en: 'Population with access to electricity / 10. Does not measure reliability, outages or price.' },
  water: { keys: ['basicWater'], ru: 'Доля населения с как минимум базовой питьевой водой / 10. Улучшенный источник и сбор не дольше 30 минут; не равнозначно безопасно управляемой воде.', en: 'Population using at least basic drinking water / 10. Improved source with collection within 30 minutes; not equivalent to safely managed water.' },
  sanitation: { keys: ['basicSanitation'], ru: 'Доля населения с как минимум базовой санитарией / 10. Улучшенные сооружения без совместного использования домохозяйствами; не обязательно безопасная очистка стоков.', en: 'Population using at least basic sanitation / 10. Improved facilities not shared with other households; not necessarily safely treated wastewater.' },
  cooking: { keys: ['cleanCooking'], ru: 'Доля населения с основным использованием чистого топлива и технологий приготовления пищи / 10. Оценка ВОЗ; доступ к электричеству сам по себе не означает чистое приготовление пищи.', en: 'Population primarily relying on clean cooking fuels and technologies / 10. WHO estimate; electricity access alone does not establish clean cooking.' },
  undernourishment: { keys: ['undernourishment'], ru: 'Модельная оценка ФАО. Диапазону 2,5–50% соответствуют 10–0 баллов. Знак < сохраняется из публикации ООН. Всемирный банк кодирует порог числом 2,5, которое отображается как ≤2,5%.', en: 'FAO modelled estimate. The 2.5–50% range maps to 10–0 points. UN values preserve the published < sign. World Bank values encoded at the reporting floor are shown as ≤2.5%.' },
  child_nutrition: { keys: ['stunting'], ru: '10 × (1 − задержка роста / 50), от 0 до 10. Доля детей до 5 лет с низким ростом для возраста; модельная оценка JME, а не отдельное обследование текущего года.', en: '10 × (1 − stunting / 50), clamped to 0–10. Children under five with low height for age; JME modelled estimate, not a new survey in that year.' },
}

const modelledIndicators = new Set([
  'modelledUnemployment', 'meanSchooling', 'expectedSchooling', 'pm25', 'cleanCooking',
  'ruleOfLaw', 'politicalStability', 'controlCorruption', 'governmentEffectiveness',
  'healthcare', 'lifeExpectancy', 'childMortality', 'maternalMortality', 'undernourishment', 'stunting',
])

export function observationHistory(entries: WorldBankEntry[], config: IndicatorConfig, validCodes: Set<string>, currentYear: number): Map<string, Observation[]> {
  const byCountry = new Map<string, Map<number, Observation>>()
  for (const entry of entries) {
    const code = entry.country?.id?.toUpperCase(), value = entry.value, year = Number(entry.date)
    if (!code || !validCodes.has(code) || value == null || !Number.isFinite(value) || !config.valid(value) || !Number.isInteger(year) || year > currentYear || year < currentYear - (config.maxAgeYears ?? 8) || entry.obs_status === 'F') continue
    const years = byCountry.get(code) || new Map<number, Observation>()
    if (!years.has(year)) years.set(year, { value, year })
    byCountry.set(code, years)
  }
  return new Map([...byCountry].map(([code, years]) => [code, [...years.values()].sort((a,b) => b.year - a.year)]))
}

export function latestObservations(entries: WorldBankEntry[], config: IndicatorConfig, validCodes: Set<string>, currentYear: number): Map<string, Observation> {
  return new Map([...observationHistory(entries, config, validCodes, currentYear)].map(([code, observations]) => [code, observations[0]]))
}

export function referenceHistory(entries: WorldBankEntry[], config: IndicatorConfig, validCodes: Set<string>, currentYear: number) {
  return observationHistory(entries, { ...config, maxAgeYears: currentYear - 1900 }, validCodes, currentYear)
}

type ScoreOptions = {
  independent?: boolean
  observations?: OfficialObservation[]
  includeMissing?: boolean
  currentYear?: number
  checkedSources?: { id: string; name: string; url: string; status: string; countries?: readonly string[]; criteria: readonly string[] }[]
}

export function scoresFromSeries(codes: string[], series: Map<string, IndicatorSeries>, options: ScoreOptions = {}): CompareScore[] {
  const requested = [...new Set(codes)]
  const currentYear = options.currentYear ?? new Date().getUTCFullYear()
  const catalog = new Map(CRITERION_GROUPS.flatMap(group => group.criteria.map(criterion => [criterion.id, criterion])))
  const requestedCodes = new Set(requested)
  const supplemental = new Map<string, OfficialObservation[]>()
  for (const row of options.observations || []) {
    if (!requestedCodes.has(row.countryCode)) continue
    const key = `${row.countryCode}:${row.criterionId}`
    const rows = supplemental.get(key)
    if (rows) rows.push(row)
    else supplemental.set(key, [row])
  }
  return Object.entries(CRITERION_SOURCES).flatMap(([criterionId, criterion]): CompareScore[] => {
    const config = INDICATORS[criterion.keys[0]]
    const maxAgeYears = criterionMaxAge(catalog.get(criterionId)!.groupId)
    const candidates = new Map<string, OfficialObservation[]>()
    const notApplicable = new Map<string, OfficialObservation>()
    for (const countryCode of requested) {
      const rows: OfficialObservation[] = []
      for (const key of criterion.keys) {
        const input = series.get(key)
        const raw = [...(input?.history?.get(countryCode) || []), ...(input?.values.has(countryCode) ? [input.values.get(countryCode)!] : [])]
        const history = referenceHistory(raw.map(item => ({ country: { id: countryCode }, date: String(item.year), value: item.value })), INDICATORS[key], new Set([countryCode]), currentYear).get(countryCode) || []
        rows.push(...history.map(item => ({ ...item, countryCode, criterionId, name: INDICATORS[key].name,
          provider: INDICATORS[key].provider || 'worldbank', datasetId: INDICATORS[key].id, indicatorId: INDICATORS[key].id,
          url: INDICATORS[key].url, unit: INDICATORS[key].unit, license: INDICATORS[key].license, priority: 1,
          loadedAt: input?.loadedAt, sourceUpdatedAt: input?.sourceUpdatedAt,
          observationType: modelledIndicators.has(key) ? 'modelled' as const : 'reported' as const,
          compatibility: 'canonical' as const,
        })))
      }
      rows.push(...(supplemental.get(`${countryCode}:${criterionId}`) || []))
      const accepted = rows.filter(item => Number.isInteger(item.year) && item.year >= 1900 && item.year <= currentYear && Number.isFinite(item.value) && config.valid(item.value) && item.observationType !== 'forecast')
      // One observation per publisher series/year; revisions are replaced at refresh.
      const unique = new Map<string, OfficialObservation>()
      for (const row of accepted) {
        if (row.publicationStatus === 'not_applicable') {
          if (!notApplicable.has(countryCode) || row.year > notApplicable.get(countryCode)!.year) notApplicable.set(countryCode, row)
          continue
        }
        const key = `${row.datasetId}:${row.year}:${row.compatibility}`
        const old = unique.get(key)
        if (!old || row.priority < old.priority || row.priority === old.priority && (row.loadedAt || '') > (old.loadedAt || '')) unique.set(key, row)
      }
      const bySeries = [...unique.values()]
      const primaryYears = new Set(bySeries.filter(row => row.priority < FALLBACK_PRIORITY && row.compatibility === 'canonical').map(row => row.year))
      const available = bySeries.filter(row => row.priority < FALLBACK_PRIORITY || row.compatibility === 'context' || !primaryYears.has(row.year))
      candidates.set(countryCode, available.sort((a, b) => b.year - a.year || a.priority - b.priority || a.provider.localeCompare(b.provider)))
    }
    const fresh = new Map([...candidates].map(([code, rows]) => [code, rows.filter(row => row.compatibility === 'canonical' && currentYear - row.year <= maxAgeYears && row.year >= (notApplicable.get(code)?.year || 0))]))
    const covered = [...fresh.values()].filter(rows => rows.length)
    const newestYear = Math.max(...covered.map(rows => rows[0].year))
    const commonYears = (covered[0] || []).map(row => row.year).filter(year => year >= newestYear - 3 && covered.every(rows => rows.some(row => row.year === year)))
    const commonYear = !options.independent && commonYears.length ? Math.max(...commonYears) : null
    const selected = new Map([...fresh].map(([code, rows]) => [code, commonYear == null ? rows[0] : rows.find(row => row.year === commonYear)]))
    const years = [...selected.values()].flatMap(row => row ? [row.year] : [])
    const comparable = Boolean(options.independent) || !years.length || Math.max(...years) - Math.min(...years) <= 2
    const toSource = (row: OfficialObservation): DataSource => {
      const { countryCode: _country, criterionId: _criterion, priority: _priority, compatibility: _compatibility, ...source } = row
      return row.datasetId === INDICATORS.undernourishment.id && row.value === 2.5
        ? { ...source, qualifier: '≤' } : source
    }
    return requested.flatMap(countryCode => {
      const rows = candidates.get(countryCode)!
      const canonical = rows.filter(row => row.compatibility === 'canonical')
      const latest = canonical[0]
      const observation = selected.get(countryCode)
      const context = [...new Map(rows.filter(row => row.compatibility === 'context').reverse().map(row => [row.datasetId, row])).values()].sort((a, b) => b.year - a.year)
      const checkedSources = (options.checkedSources || []).filter(source => source.criteria.includes(criterionId) && (!source.countries || source.countries.includes(countryCode)))
      const nonResident = !['law', 'government', 'corruption', 'stability', 'ecology'].includes(criterionId) ? nonResidentTerritories[countryCode] : undefined
      const declaredNotApplicable = notApplicable.get(countryCode)
      const unavailable = checkedSources.some(source => ['unavailable', 'loading', 'cached'].includes(source.status))
      const availability = observation ? comparable ? 'available' : 'incomparable'
        : declaredNotApplicable || nonResident ? 'not_applicable' : latest ? 'outdated' : context.length ? 'incomparable' : unavailable ? 'temporarily_unavailable' : 'not_published'
      if (!options.includeMissing && !latest && !context.length) return []
      const used = observation || latest
      const score = observation ? config.good(observation.value) : null
      const yearCandidates = [...new Set((fresh.get(countryCode) || []).map(row => row.year))].flatMap(year => {
        const row = fresh.get(countryCode)!.find(row => row.year === year)!
        const value = config.good(row.value)
        return value == null ? [] : [{ value: Math.round(value * 1_000_000) / 1_000_000, year, sources: [toSource(row)] }]
      })
      return [{ countryCode, criterionId, data: {
        value: score == null ? null : Math.round(score * 1_000_000) / 1_000_000,
        year: used?.year || 0, comparable: Boolean(observation) && comparable,
        ...(options.independent ? { yearCandidates } : {}),
        comparisonBasis: commonYear != null ? 'same-year' : comparable ? 'nearby-years' : 'different-years',
        availability, maxAgeYears, latestObservation: rows[0] ? toSource(rows[0]) : undefined,
        contextObservations: context.slice(0, 3).map(toSource),
        checkedSources: [
          ...checkedSources.map(({ name, url, status }) => ({ name, url, status })),
          ...(nonResident ? [{ ...nonResident, status: 'ready' }] : []),
        ],
        exclusionReason: availability === 'available' ? undefined : availability === 'outdated' ? `Observation exceeds the ${maxAgeYears}-year age limit.`
          : availability === 'incomparable' ? observation ? 'Observation years differ by more than two years.' : 'The published definition or territorial/demographic scope differs from this criterion.'
          : availability === 'not_applicable' ? declaredNotApplicable ? 'Publisher marks this indicator not applicable; its encoded zero is not a measured value.' : 'No permanent resident population.'
          : availability === 'temporarily_unavailable' ? 'A checked source could not be loaded; successful cached observations are retained.' : 'No compatible publication was found in the checked source releases.',
        methodology: { ru: criterion.ru, en: criterion.en }, sources: used ? [toSource(used)] : [],
      } }]
    })
  })
}
