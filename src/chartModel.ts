import { readPlaceAddedAt, type PlaceAddition } from './placeAddedAt'

export type ChartPlace = PlaceAddition & { id: string; name: string; country: string; lon: number; lat: number; category: string; note: string; score: number; favorite?: boolean }
export type ChartType = 'column3d' | 'bar' | 'line' | 'donut'
export type ChartSettings = { type: ChartType; showNames: boolean; showValues: boolean; ringEqualizer: boolean; categoryColors: boolean; categoryFilter: string | null; visibleIds: string[] | null; sort: 'saved' | 'high' | 'low'; timelineOrder: 'newest' | 'oldest'; filter: 'all' | 'low' | 'mid' | 'high' | 'favorites' }
export const CHART_TYPES: { id: ChartType; ru: string; en: string }[] = [
  { id: 'bar', ru: 'История добавлений', en: 'Addition timeline' },
  { id: 'column3d', ru: 'Объёмная', en: '3D columns' }, { id: 'line', ru: 'Линейная', en: 'Line' },
  { id: 'donut', ru: 'Кольцевая', en: 'Ring' },
]
export const DEFAULT_CHART_SETTINGS: ChartSettings = { type: 'bar', showNames: true, showValues: true, ringEqualizer: false, categoryColors: true, categoryFilter: null, visibleIds: null, sort: 'saved', timelineOrder:'newest', filter: 'all' }
export function readChartSettings(raw: unknown): ChartSettings {
  const value = raw && typeof raw === 'object' ? raw as Partial<ChartSettings> : {}
  return {
    type: CHART_TYPES.some(type => type.id === value.type) ? value.type! : DEFAULT_CHART_SETTINGS.type,
    showNames: typeof value.showNames === 'boolean' ? value.showNames : true,
    showValues: typeof value.showValues === 'boolean' ? value.showValues : true,
    ringEqualizer: value.ringEqualizer === true,
    categoryFilter: typeof value.categoryFilter === 'string' && value.categoryFilter ? value.categoryFilter : null,
    categoryColors: typeof value.categoryColors === 'boolean' ? value.categoryColors : true,
    visibleIds: Array.isArray(value.visibleIds) ? [...new Set(value.visibleIds.filter(id => typeof id === 'string'))] : null,
    sort: value.sort === 'high' || value.sort === 'low' ? value.sort : 'saved',
    timelineOrder: value.timelineOrder === 'oldest' ? 'oldest' : 'newest',
    filter: ['low','mid','high','favorites'].includes(value.filter || '') ? value.filter! : 'all',
  }
}

export type TimelineEntry = { place: ChartPlace; time?: Date }

export function additionTimeline(places: ChartPlace[], order: ChartSettings['timelineOrder']) {
  return groupTimeline(places.map(place=>({place})),order)
}

export function groupTimeline<T extends {place:ChartPlace}>(entries:T[], order:ChartSettings['timelineOrder']) {
  type Entry = T & {time?:Date}
  const byDay = new Map<string,{key:string;date:Date;entries:Entry[]}>()
  const undated: Entry[] = []
  let estimated = false
  for (const entry of entries) {
    const {place} = entry
    const time = readPlaceAddedAt(place.addedAt)
    if (!time) { undated.push(entry); continue }
    const date = new Date(time)
    date.setHours(0,0,0,0)
    const key = String(date.getTime())
    let day = byDay.get(key)
    if (!day) {
      day = {key,date,entries:[]}
      byDay.set(key,day)
    }
    day.entries.push({...entry,time})
    estimated ||= !!place.addedAtEstimated
  }
  const direction = order==='oldest' ? 1 : -1
  const days = [...byDay.values()].sort((a,b)=>(a.date.getTime()-b.date.getTime())*direction)
  for (const day of days) day.entries.sort((a,b)=>Number(a.time)-Number(b.time))
  return {days,undated,estimated}
}

export function additionMosaic<T extends TimelineEntry>(entries: T[], columns: number, phase: number) {
  const categories = new Map<string,T[]>()
  for (const entry of entries) {
    const category = categories.get(entry.place.category)
    if (category) category.push(entry)
    else categories.set(entry.place.category,[entry])
  }
  const ordered = [...categories.values()].flat()
  const occupiedColumns = Math.max(1,Math.min(columns,Math.ceil(entries.length/3)))
  const depth = Math.ceil(entries.length/occupiedColumns)
  const rows = Math.max(4,depth+1)
  const tiles = ordered.map((entry,index)=>{
    const band = Math.floor(index/depth)
    const shift = Math.sin(band*1.74+phase)*.29
    const column = Math.floor((band+.5+shift)*columns/occupiedColumns)+1
    const offset = Math.round((1+Math.sin(band*.73+phase))*(rows-depth)/2)
    return {...entry,column,row:offset+(index%depth)+1}
  })
  return {rows,tiles}
}

export function additionTimelineLayout(width: number, height: number) {
  const pitch = Math.round(Math.max(8, Math.min(25, height / 18, width / 34)))
  const growth = pitch - 8
  const dateWidth = 134 + growth * 3
  const inset = 8 + Math.round(growth / 5)
  const columns = Math.max(1, Math.floor((width - dateWidth - 2 * inset - 16) / (pitch * 1.25)))
  return {
    columns, dateWidth, inset, pitch,
    tileSize: pitch - Math.max(1, Math.round(pitch * .16)),
    rowInset: 2 + Math.round(growth / 5),
    fontSize: 9 + Math.round(growth / 4),
  }
}
export function chartPlaceFilter(settings: ChartSettings) {
  const ids = settings.visibleIds === null ? null : new Set(settings.visibleIds)
  return (place:ChartPlace) => (!settings.categoryFilter || place.category === settings.categoryFilter) && (!ids || ids.has(place.id)) && (
    settings.filter === 'all' || settings.filter === 'favorites' && place.favorite ||
    settings.filter === 'low' && place.score < 4 || settings.filter === 'mid' && place.score >= 4 && place.score < 7 ||
    settings.filter === 'high' && place.score >= 7
  )
}
export function selectChartPlaces(places: ChartPlace[], settings: ChartSettings) {
  return places.filter(chartPlaceFilter(settings)).sort((a,b) => settings.sort === 'high' ? b.score - a.score : settings.sort === 'low' ? a.score - b.score : 0)
}
export function cartesianLayout(count: number, viewportWidth: number, viewportHeight: number, names: boolean) {
  const width = Math.max(1, viewportWidth), height = Math.max(1, viewportHeight)
  const compact = height < 150
  const labelHeight = names ? (compact ? 30 : 38) : (compact ? 20 : 24)
  const slot = Math.max(names ? 116 : 64, width / Math.max(1,count))
  const svgHeight = Math.max(32, height - labelHeight)
  const top = compact ? 17 : 20
  const bottom = Math.max(top + 4, svgHeight - (compact ? 4 : 8))
  return { slot, width: Math.max(width,count * slot), svgHeight, labelHeight, top, bottom, plotHeight: bottom - top, ticks: svgHeight < 140 ? [0,5,10] : [0,2,4,6,8,10] }
}
export function ratingRing(places: ChartPlace[]) {
  const groups = new Map<string,{place:ChartPlace;rating:number}[]>()
  let total = 0
  for (const place of places) {
    const rating = Number.isFinite(place.score) ? Math.max(0,Math.min(10,place.score)) : 0
    const entry = {place,rating}
    total += rating
    const group = groups.get(place.category)
    if (group) group.push(entry)
    else groups.set(place.category,[entry])
  }

  let angle = 0
  const sectors = [...groups].map(([category,entries])=>{
    // Reserve space for small categories while giving larger groups room for their tiles.
    const span = 2*Math.PI*(.76*entries.length/places.length+.24/groups.size)
    const gap = Math.min(.048,span*.15)
    const start = angle+gap/2, end = angle+span-gap/2
    angle += span
    const step = (end-start)/entries.length
    return {
      category,start,end,step,
      mean:entries.reduce((sum,entry)=>sum+entry.rating,0)/entries.length,
      tiles:entries.map((entry,index)=>({...entry,angle:start+(index+.5)*step})),
    }
  })
  return { mean:places.length ? total/places.length : 0, sectors }
}
