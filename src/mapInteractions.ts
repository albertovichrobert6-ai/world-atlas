import { type Language } from './language'
import { getCountryNames } from './countryCatalog'
// The map can display neighbouring world copies; saved/search coordinates stay canonical.
export function normalizeLongitude(longitude: number) {
  if (longitude >= -180 && longitude < 180) return longitude
  return ((longitude + 180) % 360 + 360) % 360 - 180
}

export function mapNameKeys(language: Language) {
  return [...new Set([`name:${language}`, `name_${language}`, 'name', 'name:latin', 'name:nonlatin', 'name:en', 'name_en', 'name:ru', 'name_ru'])]
}
export function mapFeatureName(properties: Record<string, unknown> | undefined, language: Language) {
  for (const key of mapNameKeys(language)) {
    const value = properties?.[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}
export function mapNameExpression(language: Language): any[] {
  return ['case', ...mapNameKeys(language).flatMap(key => [ ['all', ['has', key], ['!=', ['get', key], '']], ['get', key] ]), '']
}

export function localCountryNameExpression(language: Language): any[] {
  if (language === 'ru' || language === 'en') return mapNameExpression(language)
  return ['match', ['get', 'iso_a2'], ...getCountryNames().flatMap(country => [country.code, country[language]]), mapNameExpression(language)]
}
// Find the smallest longitude arc, so Fiji/Russia do not fit almost the entire world.
export function countryBounds(geometry: { type: string; coordinates: unknown }): [[number, number], [number, number]] | null {
  const points: [number, number][] = []
  const collect = (value: unknown) => {
    if (!Array.isArray(value)) return
    if (value.length >= 2 && typeof value[0] === 'number' && typeof value[1] === 'number') {
      if (Number.isFinite(value[0]) && Number.isFinite(value[1])) points.push([((value[0] % 360) + 360) % 360, Math.max(-85, Math.min(85, value[1]))])
    } else value.forEach(collect)
  }
  collect(geometry.coordinates)
  if (!points.length) return null
  const longitudes = points.map(point => point[0]).sort((a, b) => a - b)
  let gap = -1, start = 0
  longitudes.forEach((longitude, i) => {
    const next = longitudes[(i + 1) % longitudes.length] + (i === longitudes.length - 1 ? 360 : 0)
    if (next - longitude > gap) { gap = next - longitude; start = next % 360 }
  })
  if (start > 180) start -= 360
  const latitudes = points.map(point => point[1])
  return [[start, Math.min(...latitudes)], [start + 360 - gap, Math.max(...latitudes)]]
}
