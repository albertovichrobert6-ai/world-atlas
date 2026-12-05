import { localeFor, type Language } from './language'
import { translate } from './translate'
import areaData from '../country-data/country-areas.json'
import { normalizeCountryCode } from './countryCatalog'
import type { CountryProfile } from './countryProfile'

type Area = { km2: number; source: string; landOnly?: boolean; year?: number }
const areas: Partial<Record<string, Area>> = areaData.overrides
const yearbookAreas: Partial<Record<string, number>> = areaData.yearbook

export function countryArea(code: string): Area | undefined {
  const canonical = normalizeCountryCode(code)
  const override = areas[canonical]
  if (override) return override
  const km2 = yearbookAreas[canonical]
  if (km2 !== undefined) return { km2, source: areaData.source }
}

export function withCountryArea(profile: CountryProfile): CountryProfile {
  const area = countryArea(profile.code)
  return { ...profile, areaKm2: area?.km2, areaSource: area?.source }
}

export function formatCountryArea(area: Area | undefined, language: Language, compact = false) {
  if (!area) return translate(language, 'Нет данных о площади', 'Area unavailable')
  const number = compact && area.km2 >= 1_000
    ? new Intl.NumberFormat(localeFor(language), { notation: 'compact', maximumFractionDigits: 1 })
    : new Intl.NumberFormat(localeFor(language), { maximumFractionDigits: 4 })
  return `${number.format(area.km2)} ${language === 'ru' ? 'км²' : 'km²'}`
}

export function countryAreaLabel(area: Area | undefined, language: Language) {
  if (area?.landOnly) return translate(language, 'Площадь суши', 'Land area')
  return translate(language, 'Площадь', 'Area')
}
