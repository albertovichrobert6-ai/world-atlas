export type ChartPlace = { id: string; name: string; country: string; lon: number; lat: number; category: string; note: string; score: number; favorite?: boolean }
export type ChartType = 'column' | 'column3d' | 'bar' | 'line' | 'donut' | 'treemap'
export type ChartSettings = { type: ChartType; showNames: boolean; showValues: boolean; categoryColors: boolean; categoryFilter: string | null; visibleIds: string[] | null; sort: 'saved' | 'high' | 'low'; filter: 'all' | 'low' | 'mid' | 'high' | 'favorites' }
export const CHART_TYPES: { id: ChartType; ru: string; en: string }[] = [
  { id: 'bar', ru: 'Линейчатая', en: 'Horizontal bars' }, { id: 'column', ru: 'Столбчатая', en: 'Columns' },
  { id: 'column3d', ru: 'Объёмная', en: '3D columns' }, { id: 'line', ru: 'Линейная', en: 'Line' },
  { id: 'donut', ru: 'Кольцевая', en: 'Ring' }, { id: 'treemap', ru: 'Дерево', en: 'Category tree' },
]
export const DEFAULT_CHART_SETTINGS: ChartSettings = { type: 'bar', showNames: true, showValues: true, categoryColors: true, categoryFilter: null, visibleIds: null, sort: 'saved', filter: 'all' }
export function readChartSettings(raw: unknown): ChartSettings {
  const value = raw && typeof raw === 'object' ? raw as Partial<ChartSettings> : {}
  return {
    type: CHART_TYPES.some(type => type.id === value.type) ? value.type! : DEFAULT_CHART_SETTINGS.type,
    showNames: typeof value.showNames === 'boolean' ? value.showNames : true,
    showValues: typeof value.showValues === 'boolean' ? value.showValues : true,
    categoryFilter: typeof value.categoryFilter === 'string' && value.categoryFilter ? value.categoryFilter : null,
    categoryColors: typeof value.categoryColors === 'boolean' ? value.categoryColors : true,
    visibleIds: Array.isArray(value.visibleIds) ? [...new Set(value.visibleIds.filter(id => typeof id === 'string'))] : null,
    sort: value.sort === 'high' || value.sort === 'low' ? value.sort : 'saved',
    filter: ['low','mid','high','favorites'].includes(value.filter || '') ? value.filter! : 'all',
  }
}
export function selectChartPlaces(places: ChartPlace[], settings: ChartSettings) {
  const ids = settings.visibleIds === null ? null : new Set(settings.visibleIds)
  return places.filter(place => (!settings.categoryFilter || place.category === settings.categoryFilter) && (!ids || ids.has(place.id)) && (
    settings.filter === 'all' || settings.filter === 'favorites' && place.favorite ||
    settings.filter === 'low' && place.score < 4 || settings.filter === 'mid' && place.score >= 4 && place.score < 7 ||
    settings.filter === 'high' && place.score >= 7
  )).sort((a,b) => settings.sort === 'high' ? b.score - a.score : settings.sort === 'low' ? a.score - b.score : 0)
}
export function cartesianLayout(count: number, viewportWidth: number, viewportHeight: number, names: boolean) {
  const width = Math.max(1, viewportWidth), height = Math.max(1, viewportHeight)
  const labelHeight = names ? 38 : 24
  const slot = Math.max(names ? 116 : 64, width / Math.max(1,count))
  const svgHeight = Math.max(32, height - labelHeight)
  const top = 20, bottom = Math.max(top + 4, svgHeight - 8)
  return { slot, width: Math.max(width,count * slot), svgHeight, labelHeight, top, bottom, plotHeight: bottom - top, ticks: svgHeight < 140 ? [0,5,10] : [0,2,4,6,8,10] }
}
export function ringSlices(places: ChartPlace[]) {
  const total = places.reduce((sum,place) => sum + Math.max(0,place.score),0)
  let offset = 0
  return places.map(place => {
    const fraction = total ? Math.max(0,place.score) / total : 0
    const slice = { place, fraction, offset }
    offset += fraction
    return slice
  })
}
