import type { CompareScore } from '../src/comparisonModel.ts'

export type IndicatorConfig = { id: string; name: string; url: string; unit: string; good: (value: number) => number; valid: (value: number) => boolean }
export type Observation = { value: number; year: number }
export type WorldBankEntry = { country?: { id?: string }; date?: string; value?: number | null }
export type IndicatorSeries = { values: Map<string, Observation>; loadedAt: string; sourceUpdatedAt?: string }
const clamp = (value: number) => Math.max(0, Math.min(10, value))
const linear = (value: number, min: number, max: number) => clamp((value - min) / (max - min) * 10)
const nonnegative = (value: number) => value >= 0
const percent = (value: number) => value >= 0 && value <= 100
const indicator = (id: string, name: string, unit: string, good: IndicatorConfig['good'], valid = nonnegative): IndicatorConfig => ({ id, name, unit, good, valid, url: `https://data.worldbank.org/indicator/${id}` })

export const INDICATORS = {
  homicide: indicator('VC.IHR.PSRC.P5', 'Intentional homicides · UNODC', 'per 100,000', value => linear(50 - value, 0, 50)),
  unemployment: indicator('SL.UEM.TOTL.NE.ZS', 'Unemployment · ILO national estimate', '%', value => linear(30 - value, 0, 30), percent),
  income: indicator('NY.GNP.PCAP.PP.KD', 'GNI per capita, constant PPP · World Bank', '2021 intl.$', value => linear(Math.log10(Math.max(1000, value)), 3, Math.log10(150_000)), value => value > 0),
  education: indicator('SE.SEC.CMPT.LO.ZS', 'Lower secondary completion rate · UNESCO UIS', '%', value => linear(value, 0, 100)),
  pm25: indicator('EN.ATM.PM25.MC.M3', 'PM2.5 exposure · IHME / World Bank', 'µg/m³', value => linear(50 - value, 0, 50)),
  electricity: indicator('EG.ELC.ACCS.ZS', 'Access to electricity · World Bank', '%', value => linear(value, 0, 100), percent),
  internet: indicator('IT.NET.USER.ZS', 'Individuals using the Internet · ITU', '%', value => linear(value, 0, 100), percent),
  incomeGrowth: indicator('NY.GDP.PCAP.KD.ZG', 'GDP per capita growth · World Bank', '%', value => linear(value, -10, 10), () => true),
  ruleOfLaw: indicator('GOV_WGI_RL_SC', 'Rule of law · World Bank WGI', '/100', value => linear(value, 0, 100), percent),
  healthcare: indicator('SH_UHC_SCI', 'UHC service coverage · WHO', '/100', value => linear(value, 0, 100), percent),
} satisfies Record<string, IndicatorConfig>

export const CRITERION_SOURCES: Record<string, { keys: Array<keyof typeof INDICATORS>; ru: string; en: string }> = {
  crime: { keys: ['homicide'], ru: '10 × (1 − убийства / 50), от 0 до 10. Выше — меньше убийств; это не общий индекс преступности.', en: '10 × (1 − homicides / 50), clamped to 0–10. Higher means fewer homicides, not an overall crime index.' },
  work: { keys: ['unemployment'], ru: '10 × (1 − безработица / 30), от 0 до 10. Национальные определения безработицы могут различаться.', en: '10 × (1 − unemployment / 30), clamped to 0–10. National definitions can differ.' },
  salary: { keys: ['income'], ru: 'Логарифмическая шкала ВНД по ППС: 1 000–150 000 международных долларов 2021 года → 0–10. Это не зарплата.', en: 'Log GNI PPP scale: 1,000–150,000 constant 2021 international dollars → 0–10. This is not a salary.' },
  education: { keys: ['education'], ru: 'Показатель завершения основной школы / 10, максимум 10. Исходный валовой показатель может превышать 100%; качество обучения не измеряется.', en: 'Lower secondary completion / 10, capped at 10. The gross ratio can exceed 100%; it does not measure learning quality.' },
  ecology: { keys: ['pm25'], ru: '10 × (1 − PM2.5 / 50), от 0 до 10. Шкала приложения; не индекс ВОЗ и не вся экология. Рекомендация ВОЗ для среднегодового PM2.5 — 5 мкг/м³.', en: '10 × (1 − PM2.5 / 50), clamped to 0–10. An app scale, not a WHO index or all environmental quality. WHO annual PM2.5 guideline: 5 µg/m³.' },
  infrastructure: { keys: ['electricity','internet'], ru: 'Среднее долей доступа к электричеству и использования интернета / 10. Нужны оба показателя; годы могут различаться. Транспорт и качество связи не учитываются.', en: 'Mean electricity access and internet use / 10. Both components are required; years may differ. Transport and connection quality are not measured.' },
  prospects: { keys: ['incomeGrowth'], ru: '(Реальный рост ВВП на душу + 10) / 2, от 0 до 10. Последнее наблюдение, не прогноз.', en: '(Real GDP per capita growth + 10) / 2, clamped to 0–10. Latest observation, not a forecast.' },
  law: { keys: ['ruleOfLaw'], ru: 'Абсолютная оценка WGI 0–100 / 10. Восприятие верховенства права, с неопределённостью; не процентиль и не прежний RL.EST.', en: 'Absolute WGI governance score 0–100 / 10. Perceived rule of law with uncertainty, not a percentile or the old RL.EST.' },
  medicine: { keys: ['healthcare'], ru: 'Индекс охвата основными медицинскими услугами ВОЗ / 10. Не измеряет стоимость лечения и финансовую защиту.', en: 'WHO essential health service coverage index / 10. Does not measure treatment costs or financial protection.' },
}

export function latestObservations(entries: WorldBankEntry[], config: IndicatorConfig, validCodes: Set<string>, currentYear: number): Map<string, Observation> {
  const values = new Map<string, Observation>()
  for (const entry of entries) {
    const code = entry.country?.id?.toUpperCase(), value = entry.value, year = Number(entry.date)
    if (!code || !validCodes.has(code) || value == null || !Number.isFinite(value) || !config.valid(value) || !Number.isInteger(year) || year > currentYear || year < currentYear - 8) continue
    if (!values.has(code) || year > values.get(code)!.year) values.set(code, { value, year })
  }
  return values
}

export function scoresFromSeries(codes: string[], series: Map<string, IndicatorSeries>): CompareScore[] {
  return codes.flatMap(countryCode => Object.entries(CRITERION_SOURCES).flatMap(([criterionId, criterion]) => {
    const found = criterion.keys.flatMap(key => {
      const data = series.get(key)?.values.get(countryCode)
      return data ? [{ config: INDICATORS[key], ...data }] : []
    })
    if (found.length !== criterion.keys.length) return []
    const score = found.reduce((sum, item) => sum + item.config.good(item.value), 0) / found.length
    return [{ countryCode, criterionId, data: {
      value: Math.round(score * 10) / 10, year: Math.min(...found.map(item => item.year)),
      methodology: { ru: criterion.ru, en: criterion.en },
      sources: found.map(item => ({ name: item.config.name, value: item.value, year: item.year, url: item.config.url, unit: item.config.unit, indicatorId: item.config.id })),
    } }]
  }))
}
