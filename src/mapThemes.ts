export const DEFAULT_MAP_THEME = 'Регионы'

export const MAP_THEMES = [
  [DEFAULT_MAP_THEME, 'Regions'],
  ['Физическая', 'Physical'],
  ['Категории', 'Categories'],
  ['Тёмная', 'Dark'],
] as const

export type MapTheme = (typeof MAP_THEMES)[number][0]

export function normalizeMapTheme(value: unknown): MapTheme {
  return MAP_THEMES.find(([theme]) => theme === value)?.[0] ?? DEFAULT_MAP_THEME
}
