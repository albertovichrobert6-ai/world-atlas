import { normalizeSearchText } from './countryCatalog'
import type { Language } from './language'
import { translate } from './translate'

export const defaultCategory = 'Рассматриваю'
export const categories = ['Хочу переехать', defaultCategory, 'Отпало', 'Был', 'Свои']

const aliases = new Map([
  ['move here', 'Хочу переехать'],
  ['want to move', 'Хочу переехать'],
  ['considering', defaultCategory],
  ['not interested', 'Отпало'],
  ['visited', 'Был'],
  ['custom', 'Свои'],
  ['custom places', 'Свои'],
  ['свои места', 'Свои'],
])

export function normalizeCategoryName(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return defaultCategory
  const name = value.trim()
  return aliases.get(normalizeSearchText(name)) ?? name
}

export function normalizePlaceCategory(value: unknown): string {
  return value === '' ? '' : normalizeCategoryName(value)
}

export type CategorySettings = {
  category: string
  categories: string[]
  lockedCategories: string[]
  deletedCategories: string[]
  categoryColors: Record<string, string>
}

function readNames(value: unknown) {
  return Array.isArray(value)
    ? value.filter((name): name is string => typeof name === 'string' && Boolean(name.trim())).map(normalizeCategoryName)
    : []
}

export function readCategorySettings(saved: Partial<Record<keyof CategorySettings, unknown>>, places: ReadonlyArray<{ category: string }>): CategorySettings {
  const observed = new Set(places.map(place => normalizePlaceCategory(place.category)).filter(Boolean))
  const deletedCategories = [...new Set(readNames(saved.deletedCategories))].filter(name => !observed.has(name))
  const deleted = new Set(deletedCategories)
  const lockedCategories = [...new Set([...categories, ...readNames(saved.lockedCategories)])].filter(name => !deleted.has(name))
  const active = [...new Set([...readNames(saved.categories), ...lockedCategories, ...observed])].filter(name => !deleted.has(name))
  if (!active.length) active.push(defaultCategory)
  const colors = new Map<string, string>()
  const storedColors = saved.categoryColors
  if (storedColors && typeof storedColors === 'object' && !Array.isArray(storedColors)) {
    for (const [name, color] of Object.entries(storedColors)) {
      if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color) || !name.trim()) continue
      const canonical = normalizeCategoryName(name)
      if (name === canonical || (!categories.includes(canonical) && !colors.has(canonical))) colors.set(canonical, color)
    }
  }
  const selected = normalizeCategoryName(saved.category)
  return {
    category: active.includes(selected) ? selected : active[0],
    categories: active,
    lockedCategories,
    deletedCategories,
    categoryColors: Object.fromEntries(colors),
  }
}

export function localizedCategory(category: string, language: Language) {
  switch (category) {
    case 'Хочу переехать': return translate(language, 'Хочу переехать', 'Move here')
    case 'Рассматриваю': return translate(language, 'Рассматриваю', 'Considering')
    case 'Отпало': return translate(language, 'Отпало', 'Not interested')
    case 'Был': return translate(language, 'Был', 'Visited')
    case 'Свои': return translate(language, 'Свои места', 'Custom')
    case '': return translate(language, 'Нет отметки', 'No tag')
    default: return category
  }
}
