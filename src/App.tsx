import { translate, translator } from './translate'
import { isLanguage, languages, localeFor, type Language } from './language'
import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { Protocol } from 'pmtiles'
import marineLabels from './assets/marine-labels.json'
import countryFlagAliases from '../country-data/country-flag-aliases.json'
import { loadCountryMapIndex } from './countryBoundaries'
import { createPanelLoader, scheduleDockPreload } from './dockPreload'
import { NoteIcon } from './NoteIcon'
import { ChartsIcon } from './ChartsIcon'
import { AtlasIcon } from './AtlasIcon'
import { OverviewIcon } from './OverviewIcon'
import { MarkIcon } from './MarkIcon'
import { CategoryColorPicker } from './CategoryColorPicker'
import { isMapPinActive, pinLayers, previewMapPinColor, syncMapPins } from './mapPins'
import { loadBasemap } from './mapBasemap'
import { ANTARCTICA_LABEL, installAntarcticaLabel } from './mapAntarcticaLabel'
import { COUNTRY_HIT_LAYER, COUNTRY_MAP_SOURCE, SMALL_COUNTRY_LAYER, countryMapTarget, installCountryMapLayers, setCountryMapState, updateCoastalCoverVisibility, updateCountryBorderVisibility } from './mapCountryLayers'
import { createMapCountryTooltip } from './mapCountryTooltip'
import { DEFAULT_MAP_THEME, MAP_THEMES, normalizeMapTheme, type MapTheme } from './mapThemes'
import { categories, defaultCategory, localizedCategory, normalizeCategoryName, normalizePlaceCategory, readCategorySettings } from './categorySettings'
import { FavoritesPanel } from './FavoritesPanel'
import { favoriteChange, type FavoriteFields } from './favoritePlaces'
import { FavoriteIcon } from './FavoriteIcon'
import { CompareIcon } from './CompareIcon'
import { replaceComparisonCountries } from './comparisonEditing'
import { MAX_COMPARISON_COUNTRIES } from './comparisonLimits'
import { useWorkspaceComparison } from './useWorkspaceComparison'
import { TableIcon } from './TableIcon'
import { WorkspaceIcon } from './WorkspaceIcon'
import WorkspacesPanel from './WorkspacesPanel'
import { useWorkspace } from './WorkspaceContext'
import type { WorkspaceStorage } from './workspaceModel'
import { MAX_RECENT_COUNTRIES, readRecentCountries, readWorkspaceCamera, readWorkspaceJson, RECENT_COUNTRIES_KEY, summarizeWorkspacePlaces, writeWorkspaceBackup, WORKSPACE_DATA_KEY } from './workspaceModel'
import { readBackupPlaces } from './countryBackup'
import { saveWorkspacePlaces, workspacePlacesUrl } from './workspaceSync'
import { mergePlaceAdditionDates, type PlaceAddition } from './placeAddedAt'
import { completePlaceActivity, readPlaceActivity, recordPlaceActivity, type PlaceActivity } from './placeActivity'
import type { ChartPlace } from './chartModel'
import { inlineLegacyNoteTitle, notesDockOrder } from './countryNotes'
import { exportNoteAudio, importNoteAudio } from './noteAudioStorage'
import { countryCodeFromName, getCountryNames, isCountryPlace, lookupCountry, normalizeCountryCode, normalizeSearchText, placeNameLabel, UN_STATE_CODES } from './countryCatalog'
import type { CardMotionPreference } from './CountryCategoryPalette'
import CountrySheet, { emptyCountryMark, type CountryMark } from './CountrySheet'
import MapSearch from './MapSearch'
import MapDrawing from './MapDrawing'
import { CountrySizeIcon } from './CountrySizeIcon'
import { parseMapDrawings } from './mapDrawingModel'
import { AtlasActionIcon } from './AtlasActionIcon'
import { animateAtlasControl, controlMotionEnabled } from './atlasControlMotion'
import ProjectionToggle from './ProjectionToggle'
import AppearanceSettings from './AppearanceSettings'
import { isDarkPalette, paletteVariables, readAppearance, resolvePalette, type Appearance, type Palette } from './appearance'
import './dock-layout.css'
import { countryBounds, localCountryNameExpression, mapNameExpression, normalizeLongitude } from './mapInteractions'
import { measurementRoute, type MeasurePoint } from './mapMeasurement'
import { installMapPanGestures } from './mapPanGestures'
import { useMapViewport } from './useMapViewport'
import {
  ArrowDownUp, Check, ChevronDown, Expand,
  ChevronLeft, ChevronRight, ChevronUp, CircleHelp, Crosshair,
  Layers2, LocateFixed, Map as MapIcon, Maximize2,
  LassoSelect, MoreHorizontal, Mountain, Navigation, PanelBottom, Pencil, Pin, Plus, Ruler, Search,
  Shrink, Star, Table2, Target, Thermometer,
  Waves, X
} from 'lucide-react'

maplibregl.addProtocol('pmtiles', new Protocol().tile)

const panelLoaders = {
  'Сравнение': createPanelLoader(() => import('./ComparisonPanel')),
  'Графики': createPanelLoader(() => import('./ChartsPanel')),
  'Записи': createPanelLoader(() => import('./RecordsPanel')),
  'Обзор': createPanelLoader(() => import('./CountryConstellation')),
}
const ComparisonPanel = lazy(panelLoaders['Сравнение'].load)
const ChartsPanel = lazy(panelLoaders['Графики'].load)
const RecordsPanel = lazy(panelLoaders['Записи'].load)
const CountryConstellation = lazy(panelLoaders['Обзор'].load)
const CountrySizeTool = lazy(() => import('./CountrySizeTool'))
const preloadPanel = (key: string) => { void panelLoaders[key as keyof typeof panelLoaders]?.load().catch(() => {}) }

export type Place = PlaceAddition & FavoriteFields & { id: string; name: string; country: string; lon: number; lat: number; category: string; note: string; noteHtml?:string; noteTitle?:string; score: number; customFields?: Record<string,string> }
type CountrySelection = {code:string;lon:number;lat:number;placeId?:string;placeName?:string}
type TableColumn = { key: string; title: string; visible: boolean; custom?: boolean }
type AtlasData = { places: Place[]; placeActivity: PlaceActivity[]; category: string; categories?: string[]; lockedCategories?: string[]; deletedCategories?: string[]; categoryColors?: Record<string,string>; tableColumns?: TableColumn[]; theme: MapTheme; projection: string; worldWrap?: boolean; mapInertia: boolean; countryCardMotion: CardMotionPreference; controlMotion: CardMotionPreference; hideScrollbars: boolean; dockTab: string; dockOrder: string[]; dockActionOrder: string[]; dockOpen: boolean; dockHeight: number; pinned: boolean; dark: boolean; appearance?: Appearance; language: Language }
const keys = ['Обзор', 'Графики', 'Сравнение', 'Легенда', 'Записи', 'Таблица', 'Избранное', 'Рабочие пространства']
const dockActions = ['locate', 'select', 'draw', 'measure', 'country-size', 'expand', 'collapse', 'fullscreen', 'layers', 'import', 'export', 'pin', 'favorites', 'compare']
const previousDockOrder = ['Обзор', 'Легенда', 'Таблица', 'Сравнение', 'Графики', 'Избранное', 'Записи', 'Рабочие пространства']
const previousDockActions = ['locate', 'select', 'measure', 'country-size', 'draw', 'layers', 'import', 'export', 'pin', 'favorites', 'compare', 'expand', 'collapse', 'fullscreen']
const defaults: AtlasData = { places: [], placeActivity: [], category: defaultCategory, theme: DEFAULT_MAP_THEME, projection: 'globe', mapInertia: true, countryCardMotion: 'system', controlMotion: 'on', hideScrollbars: true, dockTab: 'Обзор', dockOrder: keys, dockActionOrder: dockActions, dockOpen: true, dockHeight: 236, pinned: false, dark: true, language: 'ru' }
const defaultTableColumns: TableColumn[] = [
  { key: 'country', title: 'Страна', visible: true },
  { key: 'category', title: 'Категория', visible: true },
  { key: 'score', title: 'Оценка', visible: true },
  { key: 'coordinates', title: 'Координаты', visible: true },
]
const categoryColors: Record<string, string> = { 'Хочу переехать': '#7bd2ad', 'Рассматриваю': '#edbf6c', 'Отпало': '#ec3422', 'Был': '#86a7f6', 'Свои': '#6514ed' }
const extraCategoryColors = ['#f29f67', '#5bb8d2', '#d58bd9', '#b5c85c', '#ec7f9d', '#8fa5eb']
function distanceKm(a: MeasurePoint, b: MeasurePoint) {
  const radians = Math.PI / 180
  const lat1 = a[1] * radians, lat2 = b[1] * radians
  const dLat = (b[1] - a[1]) * radians, dLon = (b[0] - a[0]) * radians
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2
  return 6371.0088 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)))
}
function createMeasureFlagIcon(map: MapLibreMap) {
  if (map.hasImage('atlas-measure-flag')) return
  const canvas = document.createElement('canvas')
  canvas.width = 92
  canvas.height = 80
  const context = canvas.getContext('2d')
  if (!context) return

  const poleX = canvas.width / 2
  context.lineJoin = 'round'
  context.strokeStyle = '#10231d'
  context.lineWidth = 3

  context.beginPath()
  context.moveTo(poleX, 10)
  context.lineTo(poleX + 39, 10)
  context.lineTo(poleX + 30, 25.5)
  context.lineTo(poleX + 39, 41)
  context.lineTo(poleX, 41)
  context.closePath()
  context.fillStyle = '#67e3b5'
  context.fill()
  context.stroke()

  context.beginPath()
  context.roundRect(poleX - 6, 3, 12, 75, 6)
  context.fillStyle = '#52bd99'
  context.fill()
  context.stroke()

  map.addImage('atlas-measure-flag', context.getImageData(0, 0, canvas.width, canvas.height), { pixelRatio: 2 })
}
function colorForCategory(category: string, customColors: Record<string,string> = {}) {
  if (!category) return '#89949e'
  if (customColors[category]) return customColors[category]
  if (categoryColors[category]) return categoryColors[category]
  let hash = 0
  for (const char of category) hash = (hash * 31 + char.charCodeAt(0)) | 0
  return extraCategoryColors[Math.abs(hash) % extraCategoryColors.length]
}
function load(storage:WorkspaceStorage): AtlasData {
  try {
    const saved = JSON.parse(storage.getItem(WORKSPACE_DATA_KEY) || '{}')
    const savedOrder = Array.isArray(saved.dockOrder) ? saved.dockOrder.filter((key: unknown): key is string => typeof key === 'string' && keys.includes(key)) : []
    const dockOrder = savedOrder.join('|') === previousDockOrder.join('|') ? keys : notesDockOrder(savedOrder,keys)
    const savedActionOrder = Array.isArray(saved.dockActionOrder) ? saved.dockActionOrder.filter((key: unknown): key is string => typeof key === 'string' && dockActions.includes(key)) : []
    const legacyActionOrder = ['import', 'export', 'expand', 'collapse', 'measure', 'select', 'layers', 'locate', 'fullscreen']
    const useDefaultActionOrder = [legacyActionOrder,previousDockActions].some(order=>savedActionOrder.join('|')===order.join('|'))
    const dockActionOrder = useDefaultActionOrder ? dockActions : [...new Set([...savedActionOrder,...dockActions])]
    const places: Place[] = Array.isArray(saved.places) ? saved.places.filter((place: unknown) => Boolean(place && typeof place === 'object')).map((place: any) => inlineLegacyNoteTitle({ ...place, category: normalizePlaceCategory(place.category) })) : []
    if (Array.isArray(saved.places) && saved.places.some((place:any) => typeof place?.noteTitle === 'string' && Boolean(place.noteTitle.trim()))) {
      try { storage.setItem('world-atlas-v1', JSON.stringify({ ...saved, places })) } catch { /* In-memory migration still keeps the text available. */ }
    }
    const savedDockHeight=saved.dockHeight===226?defaults.dockHeight:Number(saved.dockHeight??defaults.dockHeight)
    const dockHeight=Math.max(57,Math.min(window.innerHeight,savedDockHeight))
    return { ...defaults, ...saved, appearance: readAppearance(saved.appearance), hideScrollbars: typeof saved.hideScrollbars === 'boolean' ? saved.hideScrollbars : defaults.hideScrollbars, language: isLanguage(saved.language) ? saved.language : defaults.language, theme: normalizeMapTheme(saved.theme), controlMotion: ['on','off','system'].includes(saved.controlMotion) ? saved.controlMotion : saved.countryCardMotion === 'off' ? 'off' : defaults.controlMotion, countryCardMotion: saved.countryCardMotion === 'on' || saved.countryCardMotion === 'off' ? saved.countryCardMotion : 'system', dockHeight, ...readCategorySettings(saved, places.filter(isCountryPlace)), places, placeActivity: readPlaceActivity(saved.placeActivity,normalizeCategoryName), dockTab: keys.includes(saved.dockTab) ? saved.dockTab : defaults.dockTab, dockOrder, dockActionOrder, tableColumns: Array.isArray(saved.tableColumns) ? saved.tableColumns : defaultTableColumns }
  } catch { return defaults }
}

const ratingFormats = new Map<Language, Intl.NumberFormat>()
function formatRating(score: number, language: Language) {
  let formatter = ratingFormats.get(language)
  if (!formatter) {
    formatter = new Intl.NumberFormat(localeFor(language), { maximumFractionDigits: 2 })
    ratingFormats.set(language, formatter)
  }
  return formatter.format(Number(score))
}

export default function App() {
  const workspace=useWorkspace(),storage=workspace.storage
  const alive=useRef(true),apiReadyRef=useRef(false),syncReady=useRef(false)
  const [data, setData] = useState<AtlasData>(()=>load(storage))
  // State updates replace AtlasData. Remember the last successful write without
  // retaining an obsolete copy of large notes while the next save is pending.
  const persisted = useRef<WeakSet<AtlasData> | null>(null)
  if (!persisted.current) persisted.current = new WeakSet(data.places.length ? [data] : [])
  useLayoutEffect(() => {
    const root = document.documentElement
    root.toggleAttribute('data-hide-scrollbars', data.hideScrollbars)
    return () => root.removeAttribute('data-hide-scrollbars')
  }, [data.hideScrollbars])
  const [recordPlaceId,setRecordPlaceId]=useState<string|null>(()=>{try{return storage.getItem('world-atlas-record-selection')}catch{return null}})
  const [noteDraft, setNoteDraft] = useState<{ code: string; place: Place } | null>(null)
  const noteDraftRef = useRef(noteDraft)
  const [recordFocus, setRecordFocus] = useState<{ id: string } | null>(null)
  const [dockMaximized, setDockMaximized] = useState(()=>storage.getItem('world-atlas-dock-maximized')==='true')
  const dockRestore = useRef<{ dockHeight: number; dockOpen: boolean } | null>(dockMaximized?{dockHeight:data.dockHeight,dockOpen:data.dockOpen}:null)
  const dockExpanded = data.dockOpen || dockMaximized
  const visibleDockTab = useDeferredValue(data.dockTab)
  const compareVisible = dockExpanded && visibleDockTab === 'Сравнение'
  const [compareOpened, setCompareOpened] = useState(false)
  const keepCompare = compareVisible || compareOpened
  useEffect(() => {
    if (compareVisible) setCompareOpened(true)
  }, [compareVisible])
  const [noteDock,setNoteDock]=useState<HTMLDivElement|null>(null)
  const [hideNotesHeader,setHideNotesHeader]=useState(()=>readWorkspaceJson(storage,'world-atlas-notes-header-hidden',false))
  useEffect(()=>{
    try { storage.setItem('world-atlas-notes-header-hidden',JSON.stringify(hideNotesHeader)) } catch {}
  },[hideNotesHeader,storage])
  const notesHeaderHidden=hideNotesHeader&&dockExpanded&&data.dockTab==='Записи'
  const [draggedDockTab, setDraggedDockTab] = useState<string | null>(null)
  const [draggedDockAction, setDraggedDockAction] = useState<string | null>(null)
  const [tableSearch, setTableSearch] = useState('')
  const [tableCategory, setTableCategory] = useState('')
  const [tableRating, setTableRating] = useState('')
  const [tableSort, setTableSort] = useState('name-asc')
  const [tableSelectedIds, setTableSelectedIds] = useState<string[]>([])
  const [tableColumnsOpen, setTableColumnsOpen] = useState(false)
  const [customColumnDraft, setCustomColumnDraft] = useState('')
  const [tableColumnEdit,setTableColumnEdit]=useState<{key:string;value:string;original:string}|null>(null)
  const [draggedTableColumn, setDraggedTableColumn] = useState<string | null>(null)
  const [categoryEditor, setCategoryEditor] = useState<'add' | 'rename' | null>(null)
  const [categoryEditTarget, setCategoryEditTarget] = useState('')
  const [categoryDraft, setCategoryDraft] = useState('')
  const [categoryInlineEditing, setCategoryInlineEditing] = useState<string | null>(null)
  const [categoryEditPlaceId, setCategoryEditPlaceId] = useState<string | null>(null)
  const tableDragActive = useRef(false)
  const tableDragAnchor = useRef<string | null>(null)
  const tableDidDrag = useRef(false)
  const skipTableClick = useRef(false)
  const skipDockActionClick = useRef(false)
  const orderedDockActions = [...(data.dockActionOrder || []), ...dockActions.filter(action => !(data.dockActionOrder || []).includes(action))]
  const languageRef = useRef(data.language)
  languageRef.current = data.language
  const [apiReady, setApiReady] = useState(false)
  const [map, setMap] = useState<MapLibreMap | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsHelp, setSettingsHelp] = useState(false)
  const [appearanceDraft, setAppearanceDraft] = useState<Palette | null>(null)
  const palette = (settingsOpen && !settingsHelp ? appearanceDraft : null) ?? resolvePalette(data.appearance)
  const uiDark = palette ? isDarkPalette(palette) : data.dark
  const previousMapSelection = useRef<string[]>([])
  const persistenceRef = useRef<()=>void>(()=>{})
  const dataRef = useRef(data)
  dataRef.current = data
  const [countrySelection, setCountrySelection] = useState<CountrySelection | null>(null)
  const countrySelectionRef = useRef(countrySelection)
  countrySelectionRef.current = countrySelection
  const countrySheetRef = useRef<HTMLElement>(null)
  const dockRef = useRef<HTMLDivElement>(null)
  const activeMapRef = useRef<MapLibreMap | null>(null)
  const appliedMapLanguage = useRef<{ map: MapLibreMap; language: Language } | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const dockPreload = useRef<ReturnType<typeof scheduleDockPreload> | null>(null)
  useEffect(() => {
    const preload = scheduleDockPreload(Object.values(panelLoaders))
    dockPreload.current = preload
    return () => {
      preload.stop()
      dockPreload.current = null
    }
  }, [])
  const [drawingActive, setDrawingActive] = useState(false)
  const [countrySizeActive, setCountrySizeActive] = useState(false)
  const [countrySizeRequested, setCountrySizeRequested] = useState(false)
  const countrySizeRef = useRef(false)
  const [drawingVersion, setDrawingVersion] = useState(0)
  const settingsImportNode = useRef<HTMLInputElement>(null)
  const backupImport = useRef(false)
  const [measureActive, setMeasureActive] = useState(false)
  const [measurePoints, setMeasurePoints] = useState<MeasurePoint[]>([])
  const [mapSelectionMode, setMapSelectionMode] = useState(false)
  const [mapSelectionIds, setMapSelectionIds] = useState<string[]>([])
  const [mapSelectionBox, setMapSelectionBox] = useState<{left:number;top:number;width:number;height:number}|null>(null)
  const [localBasemap, setLocalBasemap] = useState(false)
  const [mapRetry, setMapRetry] = useState(0)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<any[]>([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState(false)
  const [activeResult, setActiveResult] = useState(-1)
  const [recentCountries, setRecentCountries] = useState(() => readRecentCountries(storage))
  useEffect(() => {
    try {
      if (recentCountries.length) storage.setItem(RECENT_COUNTRIES_KEY, JSON.stringify(recentCountries))
      else storage.removeItem(RECENT_COUNTRIES_KEY)
    } catch { /* History remains available in memory if storage is unavailable. */ }
  }, [recentCountries, storage])
  const coords = useRef({ lon: 33.6, lat: -0.9 })
  const coordsLabel = useRef<HTMLSpanElement>(null)
  const [showMapCredits, setShowMapCredits] = useState(false)
  const [notice, setNotice] = useState('')
  const [layers, setLayers] = useState(() => {
    const defaults = { borders: true, labels: true, currents: true, markers: true, showMarkerRatings: false, grid: false, smallCountryPoints: false, hoverCountryArea: false }
    try { return { ...defaults, ...JSON.parse(storage.getItem('world-atlas-map-layers') || '{}') } as typeof defaults }
    catch { return defaults }
  })
  const mapNode = useRef<HTMLDivElement>(null)
  useMapViewport(map, mapNode, dockRef)
  const importNode = useRef<HTMLInputElement>(null)
  const debounce = useRef<number | undefined>(undefined)
  const searchAbort = useRef<AbortController | null>(null)
  const searchSequence = useRef(0)
  const lastCoordsUpdate = useRef(0)
  const hoveredCountryCode = useRef<string | null>(null)
  const mapDragActive = useRef(false)
  const measureActiveRef = useRef(false)
  const mapSelectionModeRef = useRef(false)
  const mapSelectionStart = useRef<{pointerId:number;clientX:number;clientY:number;x:number;y:number;shift:boolean}|null>(null)
  const [initialMapView] = useState(() => readWorkspaceCamera(storage))
  const mapView = useRef(initialMapView)
  const comparison = useWorkspaceComparison(storage, data.language)
  const t = translator(data.language)
  const categoryLabel = useCallback((value: string) => localizedCategory(value, data.language), [data.language])
  useEffect(() => { document.documentElement.lang = data.language }, [data.language])
  const getComparisonCategoryColor = useCallback((category: string) => colorForCategory(category,data.categoryColors), [data.categoryColors])
  const countryPlaces = useMemo(() => data.places.filter(isCountryPlace), [data.places])
  const countryActivity = useMemo(() => visibleDockTab === 'Графики'
    ? data.placeActivity.filter(event => isCountryPlace(event.place)) : [], [data.placeActivity,visibleDockTab])
  // Include categories used by saved places even if they are missing from old/imported category lists.
  const { availableCategories, categoryPlaceCounts } = useMemo(() => {
    const counts = new Map((data.categories?.length ? data.categories : categories).map(category => [category, 0]))
    for (const { category } of countryPlaces) if (category) counts.set(category, (counts.get(category) ?? 0) + 1)
    return { availableCategories: [...counts.keys()], categoryPlaceCounts: Object.fromEntries(counts) }
  }, [data.categories, countryPlaces])
  const comparisonCandidates = useMemo(() => {
    if (!keepCompare) return []
    const byCountry = new Map<string, { code: string; name: string; category: string; favorite: boolean }>()
    for (const place of countryPlaces) {
      const country = place.country || place.name
      const code = countryFlagCode(country)
      if (!code) continue
      const previous = byCountry.get(code)
      byCountry.set(code, {
        code, name: localizedCountryName(country, data.language) || country,
        category: place.favorite && !previous?.favorite ? place.category : previous?.category || place.category,
        favorite: Boolean(previous?.favorite || place.favorite),
      })
    }
    return [...byCountry.values()]
  }, [keepCompare, data.language, countryPlaces])
  const configuredTableColumns = Array.isArray(data.tableColumns) ? data.tableColumns.filter(column => column.key !== 'name' || column.custom) : defaultTableColumns
  const visibleTableColumns = configuredTableColumns.filter(column => column.visible)
  const measuredDistanceKm = measurePoints.slice(1).reduce((sum, point, index) => sum + distanceKm(measurePoints[index], point), 0)
  const formatMeasuredDistance = (km: number) => km < 1 ? `${Math.round(km * 1000).toLocaleString(localeFor(data.language))} ${t('м','m')}` : `${km.toLocaleString(localeFor(data.language), { maximumFractionDigits: km < 100 ? 2 : 1 })} km`
  const tabLabel = (value: string) => {
    switch (value) {
      case 'Обзор': return t('Обзор', 'Overview')
      case 'Избранное': return t('Избранное', 'Favorites')
      case 'Записи': return t('Записи', 'Notes')
      case 'Легенда': return t('Отметки', 'Tags')
      case 'Таблица': return t('Таблица', 'Table')
      case 'Сравнение': return t('Сравнение', 'Compare')
      case 'Графики': return t('Графики', 'Charts')
      case 'Рабочие пространства': return t('Рабочие пространства', 'Workspaces')
      default: return value
    }
  }
  const favoritePlaces = useMemo(() => countryPlaces.filter(place => place.favorite), [countryPlaces])
  useEffect(() => { measureActiveRef.current = measureActive }, [measureActive])
  useEffect(() => { mapSelectionModeRef.current = mapSelectionMode }, [mapSelectionMode])
  useEffect(() => {
    if (!categoryInlineEditing) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target as HTMLElement
      if (target.closest('.legend-category-title-input, .table-category-edit')) return
      const input = document.querySelector<HTMLInputElement>('.legend-category-title-input, .table-category-edit')
      input?.blur()
      setCategoryInlineEditing(null)
      setCategoryEditPlaceId(null)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick, true)
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick, true)
  }, [categoryInlineEditing])
  const overviewPlaces = useMemo(() => countryPlaces.filter(place => place.category), [countryPlaces])
  const overviewCount = overviewPlaces.length
  const activeWorkspaceSummary = useMemo(() => summarizeWorkspacePlaces(countryPlaces), [countryPlaces])
  const markedCountryCount = useMemo(() => new Set(overviewPlaces.map(place=>countryCodeFromName(place.country)).filter(code=>UN_STATE_CODES.has(code))).size,[overviewPlaces])
  const { selectedCount, avgScore } = useMemo(() => {
    let favorites = 0, score = 0
    for (const place of overviewPlaces) {
      if (place.favorite) favorites++
      score += place.score
    }
    return { selectedCount: favorites, avgScore: overviewPlaces.length ? (score / overviewPlaces.length).toFixed(1) : '—' }
  }, [overviewPlaces])
  const tableRows = useMemo(() => {
    if (visibleDockTab !== 'Таблица') return []
    const query = normalizeSearchText(tableSearch)
    const byName = new Intl.Collator(data.language).compare
    return countryPlaces.filter(place => {
      const matchesQuery = !query || normalizeSearchText(`${place.name} ${place.country}`).includes(query)
      const matchesCategory = !tableCategory || place.category === tableCategory
      const matchesRating = !tableRating || place.score >= Number(tableRating)
      return matchesQuery && matchesCategory && matchesRating
    }).sort((a, b) => {
      if (tableSort === 'rating-desc') return b.score - a.score || byName(a.name, b.name)
      if (tableSort === 'rating-asc') return a.score - b.score || byName(a.name, b.name)
      if (tableSort === 'name-desc') return byName(b.name, a.name)
      return byName(a.name, b.name)
    })
  }, [visibleDockTab, countryPlaces, data.language, tableSearch, tableCategory, tableRating, tableSort])

  const save = useCallback((patch: Partial<AtlasData>) => {
    const operation = patch.places && patch.placeActivity===undefined
      ? {id:crypto.randomUUID(),at:new Date().toISOString()}
      : null
    setData(old => {
      const next = {...old,...patch}
      if (operation) next.placeActivity = recordPlaceActivity(old.placeActivity,old.places,next.places,operation)
      return next
    })
  }, [])
  useEffect(()=>{
    const resize=()=>{const ceiling=Math.max(57,Math.floor(window.innerHeight));if(dataRef.current.dockHeight>ceiling)save({dockHeight:ceiling})}
    window.addEventListener('resize',resize)
    return()=>window.removeEventListener('resize',resize)
  },[save])
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const flush = () => {
      clearTimeout(timer)
      if(persisted.current?.has(dataRef.current))return
      if(!apiReadyRef.current && storage.getItem('world-atlas-v1')===null && !dataRef.current.places.length)return
      try {
        storage.setItem(WORKSPACE_DATA_KEY, JSON.stringify(dataRef.current))
        persisted.current = new WeakSet([dataRef.current])
      } catch {}
    }
    const schedule = () => { clearTimeout(timer); timer = setTimeout(flush, 250) }
    persistenceRef.current = schedule
    schedule()
    window.addEventListener('pagehide', flush)
    window.addEventListener('world-atlas:flush', flush)
    const hide = () => { if (document.hidden) flush() }
    document.addEventListener('visibilitychange', hide)
    return () => { flush(); window.removeEventListener('world-atlas:flush', flush); window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', hide) }
  }, [storage])
  useEffect(() => { persistenceRef.current() }, [data,apiReady])
  const selectRecord = useCallback((id: string) => {
    if (noteDraftRef.current?.place.id === id && !dataRef.current.places.some(place => place.id === id)) return
    noteDraftRef.current = null
    setNoteDraft(null)
    setRecordPlaceId(id)
    try { storage.setItem('world-atlas-record-selection', id) } catch {}
  }, [storage])
  const openCountryRecord=useCallback((place:Place)=>{selectRecord(place.id);save({dockTab:'Записи',dockOpen:true})},[save,selectRecord])
  const toggleFavorite = useCallback((placeId:string) => {
    const now = new Date().toISOString()
    setData(old => ({ ...old, places: old.places.map(place => place.id === placeId
      ? { ...place, ...favoriteChange(place, !place.favorite, now) }
      : place) }))
  }, [])
  const highlightComparisonCountry=useCallback((code:string|null)=>{
    const current=hoveredCountryCode.current
    try{
      if(current&&map)setCountryMapState(map,current,{hover:false})
      if(code&&map)setCountryMapState(map,code,{hover:true})
    }catch{}
    hoveredCountryCode.current=code
  },[map])
  useEffect(() => {
    if (!map || !mapReady || !countrySelection?.code) return
    const code = countrySelection.code
    const highlight = () => setCountryMapState(map, code, { selected: true })
    highlight(); map.once('idle', highlight)
    return () => {
      map.off('idle',highlight)
      try { setCountryMapState(map, code, { selected: false }) } catch {}
    }
  }, [map,mapReady,countrySelection])

  const reorderDockTab = (draggedKey: string, targetKey: string) => {
    if (!draggedKey || draggedKey === targetKey) return
    const order = [...data.dockOrder]
    const from = order.indexOf(draggedKey)
    const to = order.indexOf(targetKey)
    if (from < 0 || to < 0) return
    order.splice(to, 0, ...order.splice(from, 1))
    save({ dockOrder: notesDockOrder(order,keys) })
  }

  const reorderDockAction = (draggedKey: string, targetKey: string) => {
    if (!draggedKey || draggedKey === targetKey) return
    const order = [...orderedDockActions]
    const from = order.indexOf(draggedKey)
    const to = order.indexOf(targetKey)
    if (from < 0 || to < 0) return
    order.splice(to, 0, ...order.splice(from, 1))
    save({ dockActionOrder: order })
  }

  function toggleDockMaximized() {
    if (dockMaximized) {
      setDockMaximized(false)
      if (dockRestore.current) save(dockRestore.current)
      dockRestore.current = null
    } else {
      dockRestore.current = { dockHeight: data.dockHeight, dockOpen: data.dockOpen }
      setDockMaximized(true)
    }
  }
  const activateDockAction = (action: string) => {
    if (dockMaximized && ['locate','measure','layers','draw','country-size'].includes(action)) toggleDockMaximized()
    if (countrySizeRef.current && ['draw','measure','select'].includes(action)) { countrySizeRef.current=false;setCountrySizeActive(false) }
    if (action === 'country-size') {
      const next=!countrySizeRef.current;countrySizeRef.current=next;setCountrySizeActive(next)
      if(next){setCountrySizeRequested(true);setDrawingActive(false);measureActiveRef.current=false;setMeasureActive(false);setMeasurePoints([]);mapSelectionModeRef.current=false;setMapSelectionMode(false);setMapSelectionBox(null);setCountrySelection(null)}
      return
    }
    if (action === 'draw') { setDrawingActive(active=>!active); measureActiveRef.current=false; setMeasureActive(false); setMeasurePoints([]); mapSelectionModeRef.current=false; setMapSelectionMode(false); setMapSelectionBox(null) }
    else if (action === 'import') importNode.current?.click()
    else if (action === 'export') exportAtlas()
    else if (action === 'pin') save({ pinned: !data.pinned })
    else if (action === 'expand') { setDockMaximized(false); dockRestore.current = null; save({ dockOpen:true, dockHeight: data.dockHeight > 340 ? 236 : Math.round(Math.min(window.innerHeight * .6, 450)) }) }
    else if (action === 'collapse') { setDockMaximized(false); dockRestore.current = null; save({ dockOpen: !dockExpanded }) }
    else if (action === 'favorites') save({ dockTab: 'Избранное', dockOpen: true })
    else if (action === 'compare') save({ dockTab: 'Сравнение', dockOpen: true })
    else if (action === 'measure') {
      setDrawingActive(false)
      const next = !measureActiveRef.current
      measureActiveRef.current = next
      setMeasureActive(next)
      if (next) { mapSelectionModeRef.current = false; setMapSelectionMode(false); setMapSelectionBox(null) }
      if (next) { setMeasurePoints([]) }
    }
    else if (action === 'select') {
      setDrawingActive(false)
      const next = !mapSelectionModeRef.current
      mapSelectionModeRef.current = next
      setMapSelectionMode(next)
      setMapSelectionBox(null)
      if (next) { measureActiveRef.current = false; setMeasureActive(false); setMeasurePoints([]) }
    }
    else if (action === 'layers') { setSettingsHelp(false); setSettingsOpen(true) }
    else if (action === 'locate') map?.fitBounds([[-168,-54],[180,76]],{padding:60,duration:1200})
    else if (action === 'fullscreen') toggleDockMaximized()
  }

  useEffect(() => {
    const controller=new AbortController()
    fetch(workspacePlacesUrl(workspace.current.id),{signal:controller.signal}).then(r => { if (!r.ok) throw new Error('API unavailable'); return r.json() }).then((remote: Place[]) => {
      if(controller.signal.aborted)return
      if(!Array.isArray(remote))throw new Error('Invalid places response')
      syncReady.current=true
      if (Array.isArray(remote) && remote.length > 0) {
        const restore = storage.getItem('world-atlas-v1')===null
        setData(current => {
          const places = restore && current.places.length===0 ? remote.map(place => inlineLegacyNoteTitle({ ...place, category: normalizePlaceCategory(place.category) })) : mergePlaceAdditionDates(current.places,remote)
          return places===current.places ? current : {...current,places}
        })
      }
      apiReadyRef.current=true
      setApiReady(true)
    }).catch(() => {if(!controller.signal.aborted){apiReadyRef.current=true;setApiReady(true)}})
    return()=>controller.abort()
  }, [])
  useEffect(()=>{
    alive.current=true
    return()=>{
      alive.current=false
      if(syncReady.current)void saveWorkspacePlaces(workspace.current.id,dataRef.current.places).catch(()=>{})
    }
  },[])
  useEffect(()=>{storage.setItem('world-atlas-dock-maximized',String(dockMaximized))},[dockMaximized])
  useEffect(()=>{
    const refresh=(event:Event)=>{if((event as CustomEvent).detail?.id===workspace.current.id)setData(load(storage))}
    window.addEventListener('world-atlas:workspace-data',refresh)
    return()=>window.removeEventListener('world-atlas:workspace-data',refresh)
  },[])
  const layersRef = useRef(layers)
  layersRef.current = layers
  const clearCountryTooltipRef = useRef<(() => void) | null>(null)
  useEffect(() => {
    if (!layers.hoverCountryArea) clearCountryTooltipRef.current?.()
  }, [layers.hoverCountryArea])
  useEffect(() => { storage.setItem('world-atlas-map-layers', JSON.stringify(layers)) }, [layers])
  useEffect(() => {
    if (!apiReady||!syncReady.current) return
    const timer = window.setTimeout(() => { void saveWorkspacePlaces(workspace.current.id,data.places).catch(()=>{}) }, 300)
    return () => window.clearTimeout(timer)
  }, [data.places, apiReady])

  useEffect(() => {
    if (!mapNode.current) return
    const instance = new maplibregl.Map({
      container: mapNode.current,
      center: mapView.current?.center || [33.6, -0.9], zoom: mapView.current?.zoom ?? 2.2, bearing: mapView.current?.bearing || 0, pitch: mapView.current?.pitch || 0,
      attributionControl: false, renderWorldCopies: data.worldWrap !== false, maxPitch: 70,
      minZoom: 0, clickTolerance: 5, dragPan: { maxSpeed: 0 },
      fadeDuration: 0, pixelRatio: Math.min(window.devicePixelRatio || 1, 2), maxTileCacheZoomLevels: 4,
    })
    activeMapRef.current = instance
    // Reuse MapLibre's context so automatic driver fallbacks are detected too.
    const canvas = instance.getCanvas()
    const updateRenderer = () => {
      const gl = canvas.getContext('webgl2')
      if (!gl) return
      const info = gl.getExtension('WEBGL_debug_renderer_info')
      const renderer = gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
      const software = /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render|\bwarp\b/i.test(renderer)
      instance.getContainer().toggleAttribute('data-software-renderer', software)
    }
    updateRenderer()
    instance.on('webglcontextrestored', updateRenderer)
    const countryTooltip = createMapCountryTooltip(instance.getContainer(), () => languageRef.current)
    clearCountryTooltipRef.current = countryTooltip.clear
    const rememberCamera=()=>{
      const camera={center:instance.getCenter().toArray() as [number,number],zoom:instance.getZoom(),bearing:instance.getBearing(),pitch:instance.getPitch()}
      mapView.current=camera
      try{storage.setItem('world-atlas-map-camera',JSON.stringify(camera))}catch{}
    }
    instance.on('moveend', event => { if (!('atlasTrackpad' in event) && !('atlasViewportResize' in event)) rememberCamera() })
    hoveredCountryCode.current = null
    instance.scrollZoom.setWheelZoomRate(1 / 600)
    instance.scrollZoom.setZoomRate(1 / 120)
    let clickTimer: number | undefined
    const cancelClick = () => { window.clearTimeout(clickTimer); clickTimer = undefined }
    const removePanGestures = installMapPanGestures(instance, () => dataRef.current.mapInertia && !mapSelectionModeRef.current, cancelClick, rememberCamera)
    instance.on('dblclick', cancelClick)
    instance.on('zoomstart', cancelClick)
    let lastMarineDedupeKey = ''
    let marineRefreshTimer: number | undefined
    const refreshMarineLabels = () => {
      if (!instance.getSource('atlas-marine-labels') || !instance.getSource('openmaptiles') || !instance.isSourceLoaded('openmaptiles')) return
      const existingNames = new Set<string>()
      try {
        for (const feature of instance.querySourceFeatures('openmaptiles', { sourceLayer: 'water_name' })) {
          const properties = feature.properties || {}
          for (const key of ['name:en', 'name_en', 'name:ru', 'name_ru', 'name']) {
            const value = properties[key]
            if (typeof value === 'string' && value.trim()) existingNames.add(value.trim().toLocaleLowerCase())
          }
        }
      } catch { return }
      const features = (marineLabels as any).features.filter((feature: any) => {
        const properties = feature.properties || {}
        return ![properties.name_en, properties.name_ru, properties.name].filter(Boolean).some((name: string) => existingNames.has(name.trim().toLocaleLowerCase()))
      })
      const dedupeKey = features.map((feature: any) => feature.properties.name_en).sort().join('|')
      if (dedupeKey === lastMarineDedupeKey) return
      lastMarineDedupeKey = dedupeKey
      ;(instance.getSource('atlas-marine-labels') as maplibregl.GeoJSONSource).setData({ ...(marineLabels as any), features })
    }
    const cancelMarineRefresh = () => window.clearTimeout(marineRefreshTimer)
    let pendingDockPreload = dockPreload.current
    instance.on('move', cancelMarineRefresh)
    instance.on('idle', () => {
      cancelMarineRefresh()
      marineRefreshTimer = window.setTimeout(refreshMarineLabels, 140)
      if (!pendingDockPreload) return
      if (pendingDockPreload.started) {
        pendingDockPreload = null
        return
      }
      if (!instance.getLayer(COUNTRY_HIT_LAYER)) return
      const { clientWidth, clientHeight } = instance.getContainer()
      if (!clientWidth || !clientHeight) return
      pendingDockPreload.start()
      pendingDockPreload = null
    })
    instance.on('error', e => {
      if ('sourceId' in e && typeof e.sourceId === 'string') updateCoastalCoverVisibility(instance, e.sourceId, true)
      console.error('[World Atlas map]', e.error || e)
    })
    instance.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-right')
    let styleGeneration = 0
    let usingLocalStyle = false
    instance.on('style.load', () => {
      const generation = styleGeneration
      const current = dataRef.current
      try { instance.setProjection({ type: current.projection as any }) } catch {}
      applyMapLanguage(instance, current.language)
      appliedMapLanguage.current = { map: instance, language: current.language }
      try {
        instance.once('render', () => {
          if (activeMapRef.current !== instance || generation !== styleGeneration) return
          try {
            installCountryMapLayers(instance, {
              theme: data.theme, language: languageRef.current, local: usingLocalStyle,
              borders: layersRef.current.borders, labels: layersRef.current.labels,
              smallCountryPoints: layersRef.current.smallCountryPoints,
            })
            const selectedCode = countrySelectionRef.current?.code
            if (selectedCode) setCountryMapState(instance, selectedCode, { selected: true })
          } catch (error) { console.error('[World Atlas country boundaries]', error) }
        })
        instance.addSource('atlas-pins', { type: 'geojson', promoteId: 'id', data: { type: 'FeatureCollection', features: [] } })
        const pinOpacity: maplibregl.ExpressionSpecification = ['number', ['feature-state', 'pinOpacity'], 1]
        const favorite = ['get', 'favorite'] as const
        const favoriteMix: maplibregl.ExpressionSpecification = ['number', ['feature-state', 'favoriteMix'], ['case', [...favorite], 1, 0]]
        const dotMix: maplibregl.ExpressionSpecification = ['-', 1, favoriteMix]
        const markOpacity: maplibregl.ExpressionSpecification = ['case', ['get', 'rated'], pinOpacity, ['*', pinOpacity, ['case', [...favorite], favoriteMix, dotMix]]]
        const alternateOpacity: maplibregl.ExpressionSpecification = ['*', pinOpacity, ['case', [...favorite], dotMix, favoriteMix]]
        const selectedState: maplibregl.ExpressionSpecification = ['boolean', ['feature-state', 'selected'], false]
        instance.addLayer({
          id: 'atlas-pin-dots', type: 'symbol', source: 'atlas-pins', filter: ['==', ['get', 'favorite'], false],
          layout: {
            'icon-image': ['get', 'markIcon'], 'icon-size': 0.8, 'icon-anchor': 'bottom', 'icon-offset': [0, 4],
            'icon-allow-overlap': true, 'icon-ignore-placement': true,
          },
          paint: { 'icon-opacity': ['case', selectedState, 0, markOpacity] },
        })
        instance.addLayer({
          id: 'atlas-pin-favorites', type: 'symbol', source: 'atlas-pins', filter: ['==', ['get', 'favorite'], true],
          layout: {
            'icon-image': ['get', 'markIcon'], 'icon-size': ['case', ['get', 'rated'], 0.8, 0.9],
            'icon-anchor': ['case', ['get', 'rated'], 'bottom', 'center'],
            'icon-offset': ['case', ['get', 'rated'], ['literal', [0, 4]], ['literal', [0, 0]]],
            'icon-allow-overlap': true, 'icon-ignore-placement': true,
          },
          paint: { 'icon-opacity': ['case', selectedState, 0, markOpacity] },
        })
        instance.addLayer({
          id: 'atlas-pin-selected', type: 'symbol', source: 'atlas-pins',
          layout: {
            'icon-image': ['get', 'selectedMarkIcon'], 'icon-size': 0.88,
            'icon-anchor': ['case', ['get', 'rated'], 'bottom', ['get', 'favorite'], 'center', 'bottom'],
            'icon-offset': ['case', ['all', ['get', 'favorite'], ['!', ['get', 'rated']]], ['literal', [0, 0]], ['literal', [0, 4]]],
            'icon-allow-overlap': true, 'icon-ignore-placement': true,
          },
          paint: { 'icon-opacity': ['case', selectedState, markOpacity, 0] },
        })
        for (const selected of [false, true]) {
          instance.addLayer({
            id: selected ? 'atlas-pin-alternate-selected' : 'atlas-pin-alternate',
            type: 'symbol', source: 'atlas-pins', filter: ['==', ['get', 'transitioning'], true],
            layout: {
              'icon-image': ['get', selected ? 'alternateSelectedIcon' : 'alternateIcon'],
              'icon-size': selected ? 0.88 : ['case', [...favorite], 0.8, 0.9],
              'icon-anchor': ['case', [...favorite], 'bottom', 'center'],
              'icon-offset': ['case', [...favorite], ['literal', [0, 4]], ['literal', [0, 0]]],
              'icon-allow-overlap': true, 'icon-ignore-placement': true,
            },
            paint: { 'icon-opacity': ['case', selectedState, selected ? alternateOpacity : 0, selected ? 0 : alternateOpacity] },
          })
        }
        instance.addSource('atlas-measurement', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
        instance.addLayer({ id: 'atlas-measurement-line', type: 'line', source: 'atlas-measurement', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#67e3b5', 'line-width': 2.5, 'line-dasharray': [2, 1.5], 'line-opacity': 0.95 } })
        createMeasureFlagIcon(instance)
        instance.addLayer({ id: 'atlas-measurement-flags', type: 'symbol', source: 'atlas-measurement', filter: ['==', ['geometry-type'], 'Point'], layout: { 'icon-image': 'atlas-measure-flag', 'icon-size': 0.8, 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-ignore-placement': true } })
        instance.addLayer({ id: 'atlas-measurement-labels', type: 'symbol', source: 'atlas-measurement', filter: ['==', ['geometry-type'], 'Point'], layout: { 'text-field': ['get', 'label'], 'text-size': 10, 'text-offset': [0, 1.2], 'text-font': ['Noto Sans Regular'], 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#effff8', 'text-halo-color': '#10231d', 'text-halo-width': 1.5 } })
        instance.addSource('atlas-graticule', { type: 'geojson', data: createGraticule() })
        instance.addLayer({ id: 'atlas-graticule-lines', type: 'line', source: 'atlas-graticule', paint: { 'line-color': '#71849a', 'line-opacity': 0.28, 'line-width': 0.8, 'line-dasharray': [2, 3] }, layout: { visibility: layers.grid ? 'visible' : 'none' } })
        instance.addSource('atlas-marine-labels', { type: 'geojson', data: marineLabels as any, maxzoom: 6 })
        const marineLabelBands = [
          { id: 'atlas-marine-major', max: 2, minzoom: 1 },
          { id: 'atlas-marine-regional', max: 4, minzoom: 2.8 },
          { id: 'atlas-marine-local', max: 6, minzoom: 4.2 },
          { id: 'atlas-marine-detail', max: Infinity, minzoom: 5.5 },
        ]
        for (const band of marineLabelBands) {
          instance.addLayer({
            id: band.id, type: 'symbol', source: 'atlas-marine-labels', minzoom: band.minzoom,
            filter: band.max === Infinity ? ['>', ['get', 'min_label'], 6] : ['<=', ['get', 'min_label'], band.max],
            layout: {
              'text-field': mapNameExpression(current.language) as any,
              'text-font': ['Noto Sans Italic'],
              'text-size': ['interpolate', ['linear'], ['zoom'], 2, 10, 6, 13, 10, 15],
              'text-max-width': 8,
              'text-letter-spacing': 0.08,
            },
            paint: { 'text-color': '#56798d', 'text-halo-color': '#dcebf0', 'text-halo-width': 1.1, 'text-opacity': 0.92 },
          })
        }
        instance.addSource('atlas-terrain', { type: 'raster-dem', tiles: ['https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png'], tileSize: 256, encoding: 'terrarium', maxzoom: 15 })
        instance.addLayer({ id: 'atlas-hillshade', type: 'hillshade', source: 'atlas-terrain', paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#263a32', 'hillshade-highlight-color': '#e6d5a8' }, layout: { visibility: data.theme === 'Физическая' ? 'visible' : 'none' } })
        instance.addSource('atlas-currents', { type: 'geojson', data: { type: 'FeatureCollection', features: [
          { type: 'Feature', properties: { name_ru: '\u0413\u043e\u043b\u044c\u0444\u0441\u0442\u0440\u0438\u043c', name_en: 'Gulf Stream', kind: 'warm' }, geometry: { type: 'LineString', coordinates: [[-80,25],[-71,32],[-63,39],[-52,45],[-40,49],[-30,53]] } },
          { type: 'Feature', properties: { name_ru: '\u041f\u0435\u0440\u0443\u0430\u043d\u0441\u043a\u043e\u0435 \u0442\u0435\u0447\u0435\u043d\u0438\u0435', name_en: 'Peru Current', kind: 'cold' }, geometry: { type: 'LineString', coordinates: [[-78,-5],[-80,-15],[-79,-25],[-77,-36],[-74,-45]] } },
          { type: 'Feature', properties: { name_ru: '\u041a\u0443\u0440\u043e\u0441\u0438\u043e', name_en: 'Kuroshio Current', kind: 'warm' }, geometry: { type: 'LineString', coordinates: [[125,25],[131,31],[138,37],[145,42],[153,45]] } },
          { type: 'Feature', properties: { name_ru: '\u0411\u0435\u043d\u0433\u0435\u043b\u044c\u0441\u043a\u043e\u0435 \u0442\u0435\u0447\u0435\u043d\u0438\u0435', name_en: 'Benguela Current', kind: 'cold' }, geometry: { type: 'LineString', coordinates: [[15,-5],[13,-15],[12,-25],[14,-35]] } },
        ] } })
        instance.addLayer({ id: 'atlas-current-lines', type: 'line', source: 'atlas-currents', paint: { 'line-color': ['match', ['get','kind'], 'warm', '#ec8b93', '#62b8ed'], 'line-width': 2, 'line-opacity': 0.8, 'line-dasharray': [2,1.5] }, layout: { visibility: layers.currents ? 'visible' : 'none', 'line-cap': 'round' } })
        instance.addLayer({ id: 'atlas-current-labels', type: 'symbol', source: 'atlas-currents', layout: { 'symbol-placement': 'line-center', 'text-field': ['get', 'name_ru'], 'text-size': 10, 'text-font': ['Noto Sans Regular'], visibility: layers.currents ? 'visible' : 'none' }, paint: { 'text-color': '#e4e8e7', 'text-halo-color': '#101820', 'text-halo-width': 1.5 } })
        installAntarcticaLabel(instance, current.theme, current.language, layersRef.current.labels)
      } catch (error) { console.error('[World Atlas overlays]', error) }
      syncMapPins(instance, current.places.filter(isCountryPlace), category => colorForCategory(category, current.categoryColors),
        layersRef.current.showMarkerRatings ? current.language : undefined)
      setMapReady(true)
    })
    let hoverFrame=0
    const savedCountry = (id: string) => {
      if (!isMapPinActive(instance, id)) return ''
      const place = dataRef.current.places.find(item => item.id === id)
      return place && isCountryPlace(place) ? normalizeCountryCode(countryFlagCode(place.country)) : ''
    }
    let latestHover: maplibregl.MapMouseEvent | null = null
    const setHover = (code: string | null) => {
      const previous = hoveredCountryCode.current
      if (code === previous) return
      if (previous) setCountryMapState(instance, previous, { hover: false })
      if (code) setCountryMapState(instance, code, { hover: true })
      hoveredCountryCode.current = code
    }
    const clearCountryHover = (keepPointer = false) => {
      cancelAnimationFrame(hoverFrame)
      hoverFrame = 0
      if (!keepPointer) latestHover = null
      setHover(null)
      countryTooltip.clear()
    }
    const updateHover = () => {
      hoverFrame = 0
      const e = latestHover
      if (!e) return
      const crosshair = mapSelectionModeRef.current || measureActiveRef.current
      const canvas = instance.getCanvas()
      const draggingCountry = canvas.dataset.countrySizeDragging === 'true'
      const moving = instance.isMoving() || mapDragActive.current || draggingCountry
      const target = moving || crosshair
        ? undefined
        : countryMapTarget(instance, e.point, languageRef.current, countrySizeRef.current ? undefined : savedCountry)
      setHover(target?.code ?? null)
      if (layersRef.current.hoverCountryArea) countryTooltip.showAfterHover(countrySizeRef.current ? '' : target?.code ?? '', e.point)
      canvas.style.cursor = mapDragActive.current || draggingCountry ? 'grabbing' : crosshair ? 'crosshair' : target ? 'pointer' : 'default'
      if (performance.now() - lastCoordsUpdate.current > 200) {
        const position = instance.unproject(e.point)
        const lon = normalizeLongitude(position.lng), lat = position.lat
        lastCoordsUpdate.current = performance.now()
        coords.current = { lon, lat }
        if(coordsLabel.current)coordsLabel.current.textContent=`${lat.toFixed(4)}°, ${lon.toFixed(4)}°`
      }
    }
    const scheduleHover = () => {
      if (latestHover && !hoverFrame) hoverFrame = requestAnimationFrame(updateHover)
    }
    instance.on('mousemove', e => {
      latestHover = e
      scheduleHover()
    })
    instance.on('sourcedata', event => {
      updateCoastalCoverVisibility(instance, event.sourceId)
      if (event.sourceId === COUNTRY_MAP_SOURCE || event.sourceId === 'openmaptiles' || event.sourceId === 'protomaps') scheduleHover()
    })
    instance.on('movestart', () => clearCountryHover(true))
    instance.on('moveend', scheduleHover)
    instance.on('resize', () => clearCountryHover())
    instance.on('dragstart', () => { cancelClick(); clearCountryHover(true); mapDragActive.current = true; instance.getCanvas().style.cursor = 'grabbing' })
    instance.on('dragend', () => { mapDragActive.current = false; instance.getCanvas().style.cursor = mapSelectionModeRef.current || measureActiveRef.current ? 'crosshair' : hoveredCountryCode.current ? 'pointer' : 'default' })
    instance.on('mouseout', () => {
      clearCountryHover()
      if (!mapDragActive.current) instance.getCanvas().style.cursor = mapSelectionModeRef.current || measureActiveRef.current ? 'crosshair' : 'default'
    })
    instance.on('click', e => {
      countryTooltip.clear()
      if (mapSelectionModeRef.current || countrySizeRef.current) return
      if (measureActiveRef.current) {
        const point: MeasurePoint = [normalizeLongitude(e.lngLat.lng), e.lngLat.lat]
        setMeasurePoints(points => [...points, point])
        return
      }
      cancelClick()
      if (e.originalEvent.detail > 1) return
      clickTimer = window.setTimeout(() => {
        if (activeMapRef.current !== instance || mapDragActive.current || !instance.getStyle()) return
        const target = countryMapTarget(instance, e.point, languageRef.current, savedCountry)
        if (!target) return
        const place = target.savedId && dataRef.current.places.find(item => item.id === target.savedId)
        if (place) {
          openSavedPlace(place, false)
          selectMapRecord(target.code, place.lon, place.lat)
          return
        }
        const [lon, lat] = target.anchor ?? [e.lngLat.lng, e.lngLat.lat]
        openCountry(target.code, lon, lat)
        selectMapRecord(target.code, lon, lat)
      }, 240)
    })
    setMap(instance)
    const cancelBasemap = loadBasemap(instance, data.theme, local => {
      cancelClick()
      clearCountryHover()
      styleGeneration++
      usingLocalStyle = local
      lastMarineDedupeKey = ''
      setLocalBasemap(local)
      setMapReady(false)
    })
    return () => { cancelBasemap(); removePanGestures(); cancelClick(); cancelMarineRefresh(); cancelAnimationFrame(hoverFrame); clearCountryTooltipRef.current = null; countryTooltip.remove(); if (instance.getStyle()) rememberCamera(); if (activeMapRef.current === instance) activeMapRef.current = null; appliedMapLanguage.current = null; instance.remove(); setMap(null); setMapReady(false) }
  }, [data.theme, mapRetry])

  useEffect(() => {
    if (!map || !mapReady) return
    const applied = appliedMapLanguage.current
    if (applied?.map === map && applied.language === data.language) return
    applyMapLanguage(map, data.language)
    appliedMapLanguage.current = { map, language: data.language }
  }, [map, mapReady, data.language])

  // Keep the map constraints in sync with the projection that is actually on screen.
  const [requestedProjection, setRequestedProjection] = useState(data.projection)
  const [mapProjection, setMapProjection] = useState(data.projection)
  useEffect(() => {
    if (!map || !mapReady) return
    const applyProjection = () => {
      try {
        if (map.getProjection()?.type !== requestedProjection) {
          map.setProjection({ type: requestedProjection as 'globe' | 'mercator' })
          map.resize()
        }
        setMapProjection(requestedProjection)
      } catch (error) { console.error('[World Atlas projection]', error) }
    }

    const viewport = map.getCanvasContainer()
    if (map.getProjection()?.type === requestedProjection || !controlMotionEnabled(viewport)) {
      applyProjection()
      return
    }

    // Let the new projection's tiles settle, with a deadline for slow tile providers.
    const dimmed = .06
    const outgoing = viewport.animate([{ opacity: 1 }, { opacity: dimmed }], {
      duration: 160, easing: 'ease-in-out', fill: 'forwards',
    })
    let incoming: Animation | undefined
    let revealDeadline: number | undefined
    const reveal = () => {
      if (incoming) return
      window.clearTimeout(revealDeadline)
      map.off('idle', reveal)
      incoming = viewport.animate([{ opacity: dimmed }, { opacity: 1 }], {
        duration: 280, easing: 'ease-out',
      })
      outgoing.cancel()
    }
    outgoing.onfinish = () => {
      map.once('idle', reveal)
      applyProjection()
      revealDeadline = window.setTimeout(reveal, 650)
      map.triggerRepaint()
    }
    return () => {
      outgoing.onfinish = null
      outgoing.cancel()
      incoming?.cancel()
      window.clearTimeout(revealDeadline)
      map.off('idle', reveal)
    }
  }, [map, mapReady, requestedProjection, data.controlMotion])
  useEffect(() => {
    if (!map || !mapReady) return
    // Keep the flat view planar: perspective exposes the edges of the finite
    // Mercator tile square even when its zoom already fills the viewport.
    const flat = mapProjection === 'mercator'
    map.setMaxPitch(flat ? 0 : 70)
    if (flat) {
      map.dragRotate.disable()
      map.touchZoomRotate.disableRotation()
      if (map.getBearing() || map.getPitch()) map.jumpTo({ bearing: 0, pitch: 0 })
    } else {
      map.dragRotate.enable()
      map.touchZoomRotate.enableRotation()
    }
    const repeatWorld = mapProjection !== 'mercator' || data.worldWrap !== false
    if (map.getRenderWorldCopies() !== repeatWorld) map.setRenderWorldCopies(repeatWorld)
    // Avoid exact ±180: wrapped bounds would collapse to zero width.
    const bounds = map.getMaxBounds()
    if (repeatWorld && bounds) map.setMaxBounds(null)
    if (!repeatWorld && !bounds) map.setMaxBounds([[-179.99999, -85.051128], [179.99999, 85.051128]])
    if (!repeatWorld) {
      const center = map.getCenter()
      if (center.lng < -180 || center.lng >= 180) map.jumpTo({ center: [normalizeLongitude(center.lng), center.lat] })
    }
  }, [map, mapReady, mapProjection, data.worldWrap])

  useEffect(() => {
    if (!map || !mapReady) return
    // With a single Mercator world, keep it large enough to cover the viewport,
    // including when the user rotates the map or resizes the lower panel.
    const updateMinimumZoom = () => {
      if (mapProjection !== 'mercator' || data.worldWrap !== false) {
        if (map.getMinZoom() !== 0) map.setMinZoom(0)
        return
      }
      const { clientWidth: width, clientHeight: height } = map.getContainer()
      if (!width || !height) return
      const angle = map.getBearing() * Math.PI / 180
      const rotatedWidth = Math.abs(width * Math.cos(angle)) + Math.abs(height * Math.sin(angle))
      const rotatedHeight = Math.abs(height * Math.cos(angle)) + Math.abs(width * Math.sin(angle))
      const pitchScale = 1 / Math.max(.35, Math.cos(map.getPitch() * Math.PI / 180))
      const minimum = Math.max(0, Math.log2(Math.max(rotatedWidth, rotatedHeight * pitchScale) / 512))
      if (Math.abs(map.getMinZoom() - minimum) > .001) map.setMinZoom(minimum)
    }
    updateMinimumZoom()
    map.on('resize', updateMinimumZoom)
    map.on('rotate', updateMinimumZoom)
    map.on('pitch', updateMinimumZoom)
    return () => {
      map.off('resize', updateMinimumZoom)
      map.off('rotate', updateMinimumZoom)
      map.off('pitch', updateMinimumZoom)
    }
  }, [map, mapReady, mapProjection, data.worldWrap])

  useEffect(() => {
    if (map && (!dockExpanded || data.dockTab !== 'Легенда')) previewMapPinColor(map)
  }, [map, dockExpanded, data.dockTab])
  useEffect(() => {
    if (map && mapReady) syncMapPins(map, overviewPlaces, category => colorForCategory(category, data.categoryColors),
      layers.showMarkerRatings ? data.language : undefined, layers.markers && controlMotionEnabled(map.getContainer()))
  }, [map, mapReady, overviewPlaces, data.categoryColors, data.language, data.controlMotion, layers.markers, layers.showMarkerRatings])
  useEffect(() => {
    if(!map || !mapReady || !map.getSource('atlas-pins'))return
    for(const id of previousMapSelection.current)map.removeFeatureState({source:'atlas-pins',id}, 'selected')
    for(const id of mapSelectionIds)map.setFeatureState({source:'atlas-pins',id},{selected:true})
    previousMapSelection.current=mapSelectionIds
  }, [map,mapReady,mapSelectionIds,data.places])
  useEffect(() => {
    if (!map || !mapReady || !map.getSource('atlas-measurement')) return
    const features: any[] = measurePoints.length > 1 ? [{
      type: 'Feature', properties: { kind: 'line' },
      geometry: measurementRoute(measurePoints),
    }] : []
    measurePoints.forEach((point, index) => features.push({
      type: 'Feature', properties: { kind: 'point', label: String(index + 1) },
      geometry: { type: 'Point', coordinates: point },
    }))
    ;(map.getSource('atlas-measurement') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features })
  }, [map, mapReady, measurePoints])
  useEffect(() => { if (map) map.getCanvas().style.cursor = measureActive ? 'crosshair' : 'default' }, [map, measureActive])
  useEffect(() => {
    if (!map) return
    if (mapSelectionMode) map.dragPan.disable()
    else map.dragPan.enable({ maxSpeed: 0 })
    map.getCanvas().style.cursor = mapSelectionMode ? 'crosshair' : measureActive ? 'crosshair' : 'default'
    return () => map.dragPan.enable({ maxSpeed: 0 })
  }, [map, mapSelectionMode, measureActive])
  useEffect(() => {
    const removeSelectedPlaces = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('input,textarea,select,[contenteditable="true"]')) return
      if (event.key === 'Escape' && mapSelectionModeRef.current) {
        mapSelectionModeRef.current = false
        setMapSelectionMode(false)
        setMapSelectionBox(null)
        return
      }
      if (event.key !== 'Delete' || !mapSelectionIds.length) return
      event.preventDefault()
      deleteMapSelection()
    }
    window.addEventListener('keydown', removeSelectedPlaces)
    return () => window.removeEventListener('keydown', removeSelectedPlaces)
  }, [mapSelectionIds, data.places, data.language, mapSelectionMode, save])
  useEffect(() => {
    if (!measureActive) return
    const finishOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { measureActiveRef.current = false; setMeasureActive(false) }
    }
    window.addEventListener('keydown', finishOnEscape)
    return () => window.removeEventListener('keydown', finishOnEscape)
  }, [measureActive])
  useEffect(() => {
    if (!map || !mapReady) return
    for (const id of pinLayers) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', layers.markers ? 'visible' : 'none')
    if (map.getLayer('atlas-graticule-lines')) map.setLayoutProperty('atlas-graticule-lines', 'visibility', layers.grid ? 'visible' : 'none')
  }, [map, mapReady, layers.markers, layers.grid])
  useEffect(() => {
    if (map && mapReady && map.getLayer(SMALL_COUNTRY_LAYER)) {
      map.setLayoutProperty(SMALL_COUNTRY_LAYER, 'visibility', layers.smallCountryPoints ? 'visible' : 'none')
    }
  }, [map, mapReady, layers.smallCountryPoints])
  useEffect(() => { if (map && mapReady && map.getLayer('atlas-hillshade')) map.setLayoutProperty('atlas-hillshade', 'visibility', data.theme === 'Физическая' ? 'visible' : 'none') }, [map, mapReady, data.theme])
  useEffect(() => { if (map && mapReady) for (const id of ['atlas-current-lines','atlas-current-labels']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', layers.currents && data.theme === 'Физическая' ? 'visible' : 'none') }, [map, mapReady, layers.currents, data.theme])
  useEffect(() => {
    if (!map || !mapReady) return
    const style = map.getStyle()
    updateCountryBorderVisibility(map, layers.borders)
    for (const layer of style?.layers || []) {
      if (layer.type === 'symbol' && (!layer.id.startsWith('atlas-') || layer.id.startsWith('atlas-marine-') || layer.id === ANTARCTICA_LABEL)) map.setLayoutProperty(layer.id, 'visibility', layers.labels ? 'visible' : 'none')
      if (data.theme === 'Регионы' && layer.type === 'line' && /boundary_(3|4|5|6)|admin_(3|4|5|6)/i.test(layer.id)) {
        map.setPaintProperty(layer.id, 'line-color', '#557f79')
        map.setPaintProperty(layer.id, 'line-width', ['interpolate', ['linear'], ['zoom'], 3, 0.7, 7, 1.35, 11, 2])
        map.setPaintProperty(layer.id, 'line-opacity', 0.78)
      }
    }
  }, [map, mapReady, layers.borders, layers.labels, data.theme])
  useEffect(() => {
    const sequence = ++searchSequence.current
    window.clearTimeout(debounce.current)
    searchAbort.current?.abort()
    const text = query.trim()
    if (text.length < 2) { setResults([]); setSearching(false); setSearchError(false); return }
    const controller = new AbortController(); searchAbort.current = controller
    setSearching(true)
    setSearchError(false)
    setResults([])
    void findLocalCountrySuggestions(text, data.language).then(found => { if (sequence === searchSequence.current && !controller.signal.aborted) setResults(found) }).catch(() => {})
    debounce.current = window.setTimeout(async () => {
      try {
        const found = await findPlaceSuggestions(text, data.language, coords.current, controller.signal, partial => { if (sequence === searchSequence.current && partial.length) setResults(partial) })
        if (sequence === searchSequence.current) { setResults(found); setActiveResult(-1); setSearchError(false) }
      } catch { if (sequence === searchSequence.current && !controller.signal.aborted) setSearchError(true) }
      finally { if (sequence === searchSequence.current) setSearching(false) }
    }, 180)
    return () => { window.clearTimeout(debounce.current); controller.abort() }
  }, [query, data.language])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dockMaximized && !e.defaultPrevented && !(e.target as HTMLElement).closest('input,textarea,select,[contenteditable="true"],[role="dialog"]') && !document.querySelector('[role="dialog"],.modal-backdrop')) {
        e.preventDefault(); toggleDockMaximized(); return
      }
      if (e.key === 'Escape') { setResults([]); setSettingsOpen(false); setSettingsHelp(false); if (!['INPUT','TEXTAREA','SELECT'].includes((e.target as HTMLElement).tagName)) setCountrySelection(null) }
      if (e.key.toLowerCase() === 'b' && !e.defaultPrevented && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target as HTMLElement).closest('input,textarea,select,[contenteditable="true"]')) { setDockMaximized(false); dockRestore.current = null; save({ dockOpen: !dockExpanded }) }
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [data.dockOpen, dockMaximized, save])
  useEffect(() => { if (!notice) return; const t = window.setTimeout(() => setNotice(''), 2200); return () => window.clearTimeout(t) }, [notice])

  function fly(lon: number, lat: number, zoom = 5) { if (dockMaximized) toggleDockMaximized(); map?.flyTo({ center: [lon, lat], zoom, duration: 1600 }); setResults([]); setQuery('') }
  function openCountry(code: string, lon: number, lat: number, fit = false) {
    if (getCountryNames().some(country => country.code === code)) revealSelection({code,lon,lat},fit ? 'country' : undefined)
  }
  function openSavedPlace(place: ChartPlace, navigate = true) {
    if (!isCountryPlace(place)) return
    const candidate = countryCodeFromName(place.country || place.name)
    const code = getCountryNames().some(country=>country.code===candidate) ? candidate : ''
    const language = languageRef.current
    const placeName = placeNameLabel(place) || (!code ? placeDisplayName(place,language) || (translate(language, "Место", "Place")) : undefined)
    if (navigate && dockRestore.current) {
      setDockMaximized(false)
      save(dockRestore.current)
      dockRestore.current = null
    }
    revealSelection({code,lon:place.lon,lat:place.lat,placeId:place.id,placeName},navigate ? (placeName ? 'place' : 'country') : undefined)
  }
  async function openCatalogCountry(code: string) {
    const place=data.places.find(item=>isCountryPlace(item)&&countryFlagCode(item.country||item.name)===code)
    if(place){openSavedPlace(place);return}
    const previous=countrySelectionRef.current
    const index = await loadCountryMapIndex().catch(() => null)
    const anchor = index?.anchors.get(code)
    if (!anchor || countrySelectionRef.current !== previous) return
    const [lon, lat] = anchor.geometry.coordinates
    if(dockMaximized)toggleDockMaximized()
    openCountry(code,lon,lat,true)
  }
  const openCatalogCountryRef = useRef(openCatalogCountry)
  openCatalogCountryRef.current = openCatalogCountry
  const navigateFromCompare = useCallback((code: string) => { void openCatalogCountryRef.current(code) }, [])
  function revealSelection(target:CountrySelection, navigation?: 'country' | 'place') {
    setResults([]); setQuery('')
    const selection = {...target,lon:normalizeLongitude(target.lon)}
    countrySelectionRef.current = selection
    setCountrySelection(selection)
    if (selection.code && !selection.placeName) {
      const code = selection.code
      setRecentCountries(current => current[0] === code ? current : [code, ...current.filter(item => item !== code)].slice(0, MAX_RECENT_COUNTRIES))
    }
    if (!navigation) return
    // Let a restored dock settle before navigating from search or a saved list.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (countrySelectionRef.current !== selection) return
      if (navigation === 'country') void focusCountry(selection)
      else activeMapRef.current?.easeTo({center:[selection.lon,selection.lat],zoom:5,duration:450})
    }))
  }
  async function focusCountry(selection = countrySelectionRef.current) {
    if (!selection) return
    const index = await loadCountryMapIndex().catch(() => null)
    if (countrySelectionRef.current !== selection) return
    const feature = index?.polygons.get(selection.code)
    const bounds = feature ? countryBounds(feature.geometry) : null
    const currentMap = activeMapRef.current
    if (!currentMap) return
    if (bounds) currentMap.fitBounds(bounds, {padding:currentMap.getPadding(),duration:650,maxZoom:7})
    else currentMap.easeTo({center:[selection.lon,selection.lat],zoom:5,duration:650})
  }
  const selectedCountryPlace = countrySelection && (
    data.places.find(place=>place.id===countrySelection.placeId) ??
    (countrySelection.code && !countrySelection.placeName
      ? data.places.find(place=>!placeNameLabel(place) && countryCodeFromName(place.country)===countrySelection.code)
      : undefined)
  ) || undefined
  useEffect(()=>{
    if(countrySelection?.placeName && !selectedCountryPlace)setCountrySelection(null)
  },[countrySelection,selectedCountryPlace])
  function makeCountryPlace(code: string, lon: number, lat: number, language: Language): Place {
    return {
      ...emptyCountryMark, id: crypto.randomUUID(), name: '', country: localizedCountryFromCode(code, language),
      lon: normalizeLongitude(lon), lat,
    }
  }

  function notesAreOpen() {
    const { dockTab, dockOpen } = dataRef.current
    return dockTab === 'Записи' && dockOpen
  }

  function selectMapRecord(code: string, lon: number, lat: number) {
    if (!notesAreOpen() || !getCountryNames().some(country => country.code === code)) return
    const current = dataRef.current
    const saved = current.places.find(place => !placeNameLabel(place) && countryCodeFromName(place.country) === code)
    if (saved) {
      selectRecord(saved.id)
      setRecordFocus({ id: saved.id })
      return
    }
    const draft = noteDraftRef.current?.code === code
      ? noteDraftRef.current
      : { code, place: makeCountryPlace(code, lon, lat, current.language) }
    noteDraftRef.current = draft
    setNoteDraft(draft)
    setRecordFocus({ id: draft.place.id })
  }

  function persistCountryMark(target: CountrySelection, patch: Partial<CountryMark>) {
    const current = dataRef.current
    const { code, placeId, placeName, lon, lat } = target
    const existing = current.places.find(place => place.id === placeId) ??
      (code && !placeName ? current.places.find(place => !placeNameLabel(place) && countryCodeFromName(place.country) === code) : undefined)
    if (!existing && (!code || placeName)) return null
    if (patch.category !== undefined && (existing ? !isCountryPlace(existing) : !lookupCountry(code))) return null
    const draft = noteDraftRef.current?.code === code && !placeName ? noteDraftRef.current : null

    const now = new Date().toISOString()
    const changes = {
      ...patch,
      ...(patch.favorite === undefined ? {} : favoriteChange(existing, patch.favorite, now)),
      ...(patch.score === undefined ? {} : { scoreExplicit: true }),
    }
    const place: Place = existing
      ? { ...existing, ...(patch.note !== undefined && patch.note !== existing.note ? { noteHtml: '' } : {}), ...changes }
      : {
          ...(draft?.place ?? makeCountryPlace(code, lon, lat, current.language)),
          ...changes, addedAt: now,
        }
    const places = existing
      ? current.places.map(item => item.id === existing.id ? place : item)
      : [...current.places, place]
    const next = { ...current, places }
    if (Boolean(existing?.category) !== Boolean(place.category)) {
      next.placeActivity = recordPlaceActivity(current.placeActivity, current.places, places, { id: crypto.randomUUID(), at: now })
    }

    try {
      storage.setItem('world-atlas-v1', JSON.stringify(next))
      persisted.current = new WeakSet([next])
    } catch { return null }
    dataRef.current = next
    setData(next)
    if (draft) {
      selectRecord(place.id)
      if (draft.place.id !== place.id) setRecordFocus({ id: place.id })
    }
    return place
  }

  function commitCountryMark(patch: Partial<CountryMark>) {
    return Boolean(countrySelection && persistCountryMark(countrySelection, patch))
  }

  function saveRecord(id: string, note: string, noteHtml?: string) {
    const draft = noteDraftRef.current
    if (draft?.place.id === id) {
      if (!note && !noteHtml) return
      const { lon, lat } = draft.place
      if (!persistCountryMark({ code: draft.code, lon, lat }, { note, noteHtml })) {
        setNotice(t('Не удалось сохранить запись', 'Could not save the note'))
      }
      return
    }
    updatePlace(id, { note, noteHtml })
  }

  const comparedCountryCodes = new Set(comparison.saved.countries.map(country => country.code))
  const selectionIsCompared = Boolean(countrySelection?.code && comparedCountryCodes.has(countrySelection.code))
  function toggleCountryComparison(code: string, place?: Place) {
    if (!comparedCountryCodes.has(code) && comparison.saved.countries.length >= MAX_COMPARISON_COUNTRIES) {
      setNotice(t("Можно сравнить не больше {0} стран", "You can compare up to {0} countries", MAX_COMPARISON_COUNTRIES))
      return
    }
    comparison.setSaved(current => {
      if (current.countries.some(country => country.code === code)) {
        return replaceComparisonCountries(current, current.countries.filter(country => country.code !== code))
      }
      if (current.countries.length >= MAX_COMPARISON_COUNTRIES) return current
      return replaceComparisonCountries(current, [...current.countries, {
        code,
        name: localizedCountryFromCode(code, data.language),
        category: place?.category ?? '',
        favorite: Boolean(place?.favorite),
        experience: 'never',
      }])
    })
  }
  function chooseResult(f: any) {
    const [lon, lat] = f.geometry.coordinates; const p = f.properties
    const isCountry = p.type === 'country'
    const code = countryCodeFromName(p.countrycode || '') || countryCodeFromName(p.country || p.name || '')
    if (isCountry && code) { openCountry(code,lon,lat,true); return }
    setCountrySelection(null)
    fly(lon, lat, isCountry ? 3.5 : 5)
  }
  function updatePlace(placeId: string, patch: Partial<Place>) {
    // Save late editor updates to their original workspace after a switch.
    const current=alive.current?dataRef.current:load(storage)
    const next={...current,places:current.places.map(place=>place.id===placeId?{...place,...('note' in patch&&!('noteHtml' in patch)&&patch.note!==place.note?{noteHtml:''}:{}),...patch}:place)}
    storage.setItem('world-atlas-v1',JSON.stringify(next));dataRef.current=next
    persisted.current = new WeakSet([next])
    if(alive.current)setData(next)
    else {
      window.dispatchEvent(new CustomEvent('world-atlas:workspace-data',{detail:{id:workspace.current.id}}))
      if(syncReady.current)void saveWorkspacePlaces(workspace.current.id,next.places).catch(()=>{})
    }
  }
  function saveCategory() {
    const oldName = categoryEditor === 'rename' ? categoryEditTarget : ''
    if(oldName&&categoryDraft.trim()===categoryLabel(oldName)){setCategoryEditor(null);setCategoryEditTarget('');return}
    const name = normalizeCategoryName(categoryDraft)
    if (!name) return
    if (oldName === name) { setCategoryEditor(null); return }
    if (availableCategories.some(category => category !== oldName && normalizeCategoryName(category) === name)) { setNotice(t('Такая категория уже есть','That category already exists')); return }
    if (oldName) renameCategory(oldName, name)
    else save({ categories: [...availableCategories, name] })
    setCategoryDraft('')
    setCategoryEditTarget('')
    setCategoryEditor(null)
  }
  function renameCategory(oldName: string, name: string) {
    if(name.trim()===categoryLabel(oldName)){setCategoryInlineEditing(null);setCategoryEditPlaceId(null);return}
    name = normalizeCategoryName(name)
    if (!oldName || !name.trim() || oldName === name) { setCategoryInlineEditing(null); setCategoryEditPlaceId(null); return }
    if (availableCategories.some(category => category !== oldName && normalizeCategoryName(category) === name)) { setNotice(t('Такая категория уже есть','That category already exists')); setCategoryInlineEditing(null); return }
    const { [oldName]: _oldColor, ...remainingColors } = data.categoryColors || {}
    const preservedColor = colorForCategory(oldName, data.categoryColors)
    const deletedCategories = new Set(data.deletedCategories || [])
    if (categories.includes(oldName)) deletedCategories.add(oldName)
    if (categories.includes(name)) deletedCategories.delete(name)
    save({ categories: availableCategories.map(category => category === oldName ? name : category), lockedCategories: (data.lockedCategories || categories).map(category => category === oldName ? name : category), deletedCategories: [...deletedCategories], categoryColors: { ...remainingColors, [name]: preservedColor }, ...(data.category === oldName ? { category: name } : {}), places: data.places.map(place => isCountryPlace(place) && place.category === oldName ? { ...place, category: name } : place) })
    if (tableCategory === oldName) setTableCategory(name)
    setCategoryInlineEditing(null)
    setCategoryEditPlaceId(null)
  }
  function previewCategoryColor(category: string, color: string | null) {
    const activeMap = activeMapRef.current
    if (activeMap) previewMapPinColor(activeMap, color === null ? undefined : { category, color })
  }
  function setCategoryColor(category: string, color: string) {
    setData(current => ({
      ...current, categoryColors: { ...current.categoryColors, [category]: color },
    }))
  }
  function resetCategoryColor(category: string) {
    const { [category]: _removedColor, ...remainingColors } = data.categoryColors || {}
    save({ categoryColors: remainingColors })
  }
  function deleteCategory(name: string) {
    if (availableCategories.length < 2) { setNotice(t('Нельзя удалить последнюю метку','Keep at least one category')); return }
    const removedPlaces = countryPlaces.filter(place => place.category === name)
    const warning = removedPlaces.length
      ? t("Снять метку «{0}» с {1} мест и удалить категорию?", "Remove the tag “{0}” from {1} places and delete the category?", name, removedPlaces.length)
      : t("Удалить метку «{0}»?", "Delete category “{0}”?", name)
    if (!window.confirm(warning)) return
    const nextCategory = availableCategories.find(category => category !== name) || categories[0]
    const { [name]: _removedColor, ...remainingColors } = data.categoryColors || {}
    const deletedCategories = new Set(data.deletedCategories || [])
    if (categories.includes(name)) deletedCategories.add(name)
    save({ categories: availableCategories.filter(category => category !== name), lockedCategories: (data.lockedCategories || categories).filter(category => category !== name), deletedCategories: [...deletedCategories], categoryColors: remainingColors, category: data.category === name ? nextCategory : data.category, places: data.places.map(place => isCountryPlace(place) && place.category === name ? { ...place, category: '' } : place) })
    if (tableCategory === name) setTableCategory('')
    setNotice(t('Метка удалена','Category removed'))
  }
  function deleteSelectedTableRows() {
    if (!tableSelectedIds.length) return
    const deleted = new Set(tableSelectedIds)
    save({ places: data.places.filter(place => !deleted.has(place.id)) })
    setTableSelectedIds([])
  }
  function deleteMapSelection() {
    if (!mapSelectionIds.length) return
    const deleted = new Set(mapSelectionIds)
    save({ places: data.places.filter(place => !deleted.has(place.id)) })
    setNotice(t("{0} мест удалено", "Deleted {0} places", deleted.size))
    setMapSelectionIds([])
  }
  function beginMapSelection(event: ReactPointerEvent<HTMLDivElement>) {
    if (!mapSelectionMode || event.button !== 0 || !mapNode.current) return
    if ((event.target as HTMLElement).closest('.maplibregl-ctrl,button,a')) return
    event.preventDefault()
    event.stopPropagation()
    const bounds = mapNode.current.getBoundingClientRect()
    const x = event.clientX - bounds.left, y = event.clientY - bounds.top
    mapSelectionStart.current = { pointerId:event.pointerId, clientX:event.clientX, clientY:event.clientY, x, y, shift:event.shiftKey }
    event.currentTarget.setPointerCapture(event.pointerId)
    setMapSelectionBox({ left:x, top:y, width:0, height:0 })
  }
  function moveMapSelection(event: ReactPointerEvent<HTMLDivElement>) {
    const start = mapSelectionStart.current
    if (!mapSelectionMode || !start || start.pointerId !== event.pointerId || !mapNode.current) return
    event.preventDefault()
    const bounds = mapNode.current.getBoundingClientRect()
    const x = event.clientX - bounds.left, y = event.clientY - bounds.top
    setMapSelectionBox({ left:Math.min(start.x,x), top:Math.min(start.y,y), width:Math.abs(x-start.x), height:Math.abs(y-start.y) })
  }
  function endMapSelection(event: ReactPointerEvent<HTMLDivElement>) {
    const start = mapSelectionStart.current
    if (!start || start.pointerId !== event.pointerId || !map || !mapNode.current) return
    event.preventDefault()
    const bounds = mapNode.current.getBoundingClientRect()
    const x = event.clientX - bounds.left, y = event.clientY - bounds.top
    const left = Math.min(start.x,x), right = Math.max(start.x,x), top = Math.min(start.y,y), bottom = Math.max(start.y,y)
    if (right-left > 5 || bottom-top > 5) {
      const features = map.getLayer('atlas-pin-dots') ? map.queryRenderedFeatures([[left,top],[right,bottom]], { layers:['atlas-pin-dots','atlas-pin-selected','atlas-pin-favorites'] }) : []
      const found = [...new Set(features.map(feature => String(feature.properties?.id || '')).filter(id=>id&&isMapPinActive(map,id)))]
      setMapSelectionIds(ids => [...new Set([...(start.shift ? ids : []), ...found])])
    } else {
      const point = map.getLayer('atlas-pin-dots') ? map.queryRenderedFeatures([x,y], { layers:['atlas-pin-dots','atlas-pin-selected','atlas-pin-favorites'] })
        .find(feature=>isMapPinActive(map,String(feature.properties?.id || ''))) : undefined
      const id = String(point?.properties?.id || '')
      setMapSelectionIds(ids => id ? start.shift ? [...new Set([...ids,id])] : [id] : start.shift ? ids : [])
    }
    mapSelectionStart.current = null
    setMapSelectionBox(null)
  }
  function tableColumnLabel(column: TableColumn) {
    if (column.custom || column.title !== defaultTableColumns.find(item => item.key === column.key)?.title) return column.title
    const labels: Record<string,[string,string]> = { name:['Место','Place'], country:['Страна','Country'], category:['Категория','Category'], score:['Оценка','Rating'], coordinates:['Координаты','Coordinates'] }
    const label = labels[column.key]
    return label ? t(label[0],label[1]) : column.title
  }
  function addCustomTableColumn() {
    const title = customColumnDraft.trim()
    if (!title) return
    if (configuredTableColumns.some(column => normalizeSearchText(column.title) === normalizeSearchText(title))) { setNotice(t('Столбец с таким названием уже есть','A column with that name already exists')); return }
    const key = `custom-${crypto.randomUUID()}`
    save({ tableColumns: [...configuredTableColumns, { key, title, visible: true, custom: true }], places: data.places.map(place => ({ ...place, customFields: { ...place.customFields, [key]: '' } })) })
    setCustomColumnDraft('')
  }
  function renameTableColumn(key: string, title: string) {
    save({ tableColumns: configuredTableColumns.map(column => column.key === key ? { ...column, title } : column) })
  }
  function setTableColumnVisibility(key: string, visible: boolean) {
    if (!visible && visibleTableColumns.length <= 1) { setNotice(t('Оставьте видимым хотя бы один столбец','Keep at least one column visible')); return }
    save({ tableColumns: configuredTableColumns.map(column => column.key === key ? { ...column, visible } : column) })
  }
  function deleteTableColumn(key: string) {
    const column = configuredTableColumns.find(item => item.key === key)
    if (!column) return
    const tableColumns = configuredTableColumns.filter(item => item.key !== key)
    if (!column.custom) { save({ tableColumns }); return }
    save({ tableColumns, places: data.places.map(place => { const customFields = { ...place.customFields }; delete customFields[key]; return { ...place, customFields } }) })
  }
  function reorderTableColumn(targetKey: string) {
    if (!draggedTableColumn || draggedTableColumn === targetKey) return
    const next = [...configuredTableColumns]
    const from = next.findIndex(column => column.key === draggedTableColumn), to = next.findIndex(column => column.key === targetKey)
    if (from < 0 || to < 0) return
    next.splice(to, 0, ...next.splice(from, 1))
    save({ tableColumns: next })
    setDraggedTableColumn(null)
  }
  function updateCustomTableValue(place: Place, key: string, value: string) {
    save({ places: data.places.map(item => item.id === place.id ? { ...item, customFields: { ...item.customFields, [key]: value } } : item) })
  }
  function beginTableRange(event: ReactPointerEvent<HTMLDivElement>) {
    const row = (event.target as HTMLElement).closest<HTMLTableRowElement>('[data-place-id]')
    const id = row?.dataset.placeId
    if (!id || (event.target as HTMLElement).closest('input,button,select,textarea')) return
    tableDragActive.current = true
    tableDragAnchor.current = id
    tableDidDrag.current = false
    setTableSelectedIds([id])
    window.addEventListener('pointerup', endTableRange, { once: true })
  }
  function extendTableRange(event: ReactPointerEvent<HTMLDivElement>) {
    if (!tableDragActive.current || !tableDragAnchor.current) return
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLTableRowElement>('[data-place-id]')
    const id = row?.dataset.placeId
    if (!id) return
    const ids = tableRows.map(place => place.id)
    const anchorIndex = ids.indexOf(tableDragAnchor.current), targetIndex = ids.indexOf(id)
    if (anchorIndex < 0 || targetIndex < 0) return
    tableDidDrag.current ||= anchorIndex !== targetIndex
    setTableSelectedIds(ids.slice(Math.min(anchorIndex, targetIndex), Math.max(anchorIndex, targetIndex) + 1))
  }
  function endTableRange() {
    tableDragActive.current = false
    skipTableClick.current = tableDidDrag.current
    tableDidDrag.current = false
    window.setTimeout(() => { skipTableClick.current = false }, 0)
  }
  async function exportAtlas() {
    try {
      const { places, placeActivity } = dataRef.current
      const backup = {
        version: 3,
        exportedAt: new Date().toISOString(),
        places,
        tags: readCategorySettings(dataRef.current, places.filter(isCountryPlace)),
        placeActivity: completePlaceActivity(placeActivity, places),
        drawings: readWorkspaceJson(storage,'world-atlas-map-drawings',[]),
        notePins: readWorkspaceJson(storage,'world-atlas-note-pins',[]),
        recordings: await exportNoteAudio(places),
      }
      const file = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = 'world-atlas-countries.json'; a.click(); URL.revokeObjectURL(a.href)
      setNotice(t('Копия данных стран скачана','Country data backup downloaded'))
    } catch { setNotice(t('Не удалось сохранить полную копию: проверьте доступность голосовых записей.','Could not save a complete backup: check that voice recordings are available.')) }
  }
  async function importAtlas(file?: File) {
    if (!file || backupImport.current) return
    backupImport.current = true
    try {
      const parsed = JSON.parse(await file.text())
      const normalizedPlaces = readBackupPlaces(Array.isArray(parsed) ? parsed : parsed?.places)
      const drawings = parsed.drawings === undefined ? [] : parseMapDrawings(parsed.drawings)
      if (!drawings) throw new Error('invalid drawings')
      const notePins = parsed.notePins === undefined ? [] : parsed.notePins
      if (!Array.isArray(notePins) || notePins.some((id: unknown) => typeof id !== 'string')) throw new Error('invalid pins')
      const tags = parsed.tags
      if (tags !== undefined && (!tags || typeof tags !== 'object' || Array.isArray(tags))) throw new Error('invalid tags')
      const placeActivity = readPlaceActivity(parsed.placeActivity, normalizeCategoryName)
      if (!alive.current || !window.confirm(t("Загрузить данные стран в «{0}»? Текущие страны, избранное и заметки в этом пространстве будут заменены.", "Import country data into “{0}”? This replaces the countries, favorites and notes in that workspace.", workspace.current.name))) return
      const places = await importNoteAudio(parsed.recordings, normalizedPlaces)
      if (!alive.current) return
      const ids = new Set(places.map(place => place.id))
      const next = { ...dataRef.current, ...readCategorySettings(tags ?? dataRef.current, places.filter(isCountryPlace)), places, placeActivity }
      writeWorkspaceBackup(storage, [
        ['world-atlas-map-drawings', JSON.stringify(drawings)],
        ['world-atlas-note-pins', JSON.stringify([...new Set(notePins)].filter(id => ids.has(id)))],
        [WORKSPACE_DATA_KEY, JSON.stringify(next)],
      ])
      persisted.current = new WeakSet([next])
      dataRef.current = next
      setData(next)
      setDrawingVersion(version=>version+1)
      setNotice(t("Импортировано мест: {0}", "Places imported: {0}", places.length))
    } catch (error) {
      setNotice(error instanceof DOMException && error.name === 'QuotaExceededError'
        ? t('Не хватает места в хранилище браузера. Копия не загружена.','Browser storage is full. The backup was not imported.')
        : t('Не удалось загрузить копию данных стран','Could not import the country data backup'))
    } finally { backupImport.current = false }
  }
  const settingFields = ['category','categories','lockedCategories','deletedCategories','categoryColors','tableColumns','theme','projection','worldWrap','mapInertia','countryCardMotion','controlMotion','hideScrollbars','dockTab','dockOrder','dockActionOrder','dockOpen','dockHeight','pinned','dark','appearance','language'] as const
  const extraSettingKeys = ['world-atlas-map-layers','world-atlas-chart-settings','world-atlas-graph-settings','world-atlas-table-view','world-atlas-country-card-mode','world-atlas-dock-maximized']
  function exportSettings() {
    const snapshot=dataRef.current
    const settings={ ...Object.fromEntries(settingFields.filter(key=>snapshot[key]!==undefined).map(key=>[key,snapshot[key]])), ...readCategorySettings(snapshot, snapshot.places.filter(isCountryPlace)) }
    const extras=Object.fromEntries(extraSettingKeys.map(key=>[key,storage.getItem(key)]).filter(([,value])=>value!==null))
    const url=URL.createObjectURL(new Blob([JSON.stringify({type:'world-atlas-settings',version:1,settings,extras},null,2)],{type:'application/json'}))
    const a=document.createElement('a');a.href=url;a.download='world-atlas-settings.json';a.click();URL.revokeObjectURL(url)
    setNotice(t('Копия настроек скачана','Settings backup downloaded'))
  }
  async function importSettings(file?:File) {
    if(!file || backupImport.current)return
    backupImport.current = true
    try {
      const parsed=JSON.parse(await file.text())
      if(parsed?.type!=='world-atlas-settings'||parsed.version!==1||!parsed.settings||typeof parsed.settings!=='object'||Array.isArray(parsed.settings)||!parsed.extras||typeof parsed.extras!=='object'||Array.isArray(parsed.extras))throw Error('invalid')
      const patch:Record<string,unknown>={}
      for(const key of settingFields)if(key in parsed.settings){const value=parsed.settings[key],defaultValue=dataRef.current[key];if(value===null||typeof value!==typeof defaultValue&&defaultValue!==undefined)throw Error('invalid');if(['categories','lockedCategories','deletedCategories','tableColumns','dockOrder','dockActionOrder'].includes(key)&&!Array.isArray(value))throw Error('invalid');patch[key]=value}
      for (const key of ['countryCardMotion','controlMotion']) {
        if (patch[key] !== undefined && !['system','on','off'].includes(String(patch[key]))) throw Error('invalid')
      }
      if (patch.appearance !== undefined && !readAppearance(patch.appearance)) throw Error('invalid appearance')
      if(patch.language!==undefined&&!isLanguage(patch.language))throw Error('invalid')
      for(const [key,value] of Object.entries(parsed.extras))if(extraSettingKeys.includes(key)&&typeof value!=='string')throw Error('invalid')
      if(!alive.current || !window.confirm(t("Применить настройки и метки из файла в «{0}»?", "Apply settings and tags to “{0}”?", workspace.current.name)))return
      const candidate={...dataRef.current,...patch,theme:normalizeMapTheme(patch.theme ?? dataRef.current.theme)} as AtlasData
      const next={...candidate,...readCategorySettings(Array.isArray(patch.categories) ? patch : candidate,candidate.places.filter(isCountryPlace))}
      const extras=extraSettingKeys.map((key): [string,string|null] => [key,parsed.extras[key] ?? null])
      writeWorkspaceBackup(storage,[...extras,[WORKSPACE_DATA_KEY,JSON.stringify(next)]])
      dataRef.current=next
      window.location.reload()
    } catch {setNotice(t('Не удалось загрузить файл настроек','Could not import the settings file'))}
    finally {backupImport.current = false}
  }

  const fullscreenLabel = dockMaximized ? t('Вернуть прежний размер панели','Restore previous panel size') : t('Развернуть панель на весь экран','Expand panel to full screen')
  const appView = <main className={`${uiDark ? 'app dark' : 'app light'}${dockMaximized ? ' dock-maximized' : ''}${!dockMaximized && data.dockOpen && data.dockHeight >= window.innerHeight - 75 ? ' dock-overlap' : ''}${countrySelection ? ' country-is-open' : ''}`} data-ui-palette={palette ? '' : undefined} data-map-style={data.theme} data-control-motion={data.controlMotion} style={{...paletteVariables(palette),'--dock-height':dockMaximized?'100dvh':`${data.dockOpen?data.dockHeight:57}px`} as CSSProperties}>
    <div className={`map${mapSelectionMode ? ' map-select-mode' : ''}`} ref={mapNode} onPointerDown={beginMapSelection} onPointerMove={moveMapSelection} onPointerUp={endMapSelection} onPointerCancel={endMapSelection} />
    {countrySizeRequested && <Suspense fallback={null}><CountrySizeTool map={map} ready={mapReady} active={countrySizeActive} language={data.language} bottom={data.dockOpen?data.dockHeight+20:75}/></Suspense>}
    <MapDrawing key={drawingVersion} map={map} storage={storage} language={data.language} active={drawingActive} onClose={()=>setDrawingActive(false)}/>
    {mapSelectionBox && <div className="map-selection-box" style={{ left:mapSelectionBox.left, top:mapSelectionBox.top, width:mapSelectionBox.width, height:mapSelectionBox.height }}/>}
    <div className="map-vignette" />
    {localBasemap && <div className="map-problem" role="status"><b>{t('Резервная карта','Offline map')}</b><span>{t('Детальная подложка недоступна.','The detailed basemap is unavailable.')}</span><button type="button" onClick={() => setMapRetry(retry => retry + 1)}>{t('Повторить загрузку','Retry loading')}</button></div>}
    <header className="topbar map-topbar">
      <MapSearch query={query} onQueryChange={setQuery} results={results} searching={searching} failed={searchError} activeResult={activeResult} onActiveResult={setActiveResult} onChoose={chooseResult} language={data.language}
        recentCountries={recentCountries} onChooseRecent={code => { void openCatalogCountry(code) }} onRemoveRecent={code => setRecentCountries(current => current.filter(item => item !== code))}/>
      <div className="header-actions"><ProjectionToggle projection={data.projection} onSettled={setRequestedProjection} onChange={projection=>save({projection})} language={data.language}/><button className="icon-btn app-settings-trigger" type="button" aria-label={t('Настройки','Settings')} aria-expanded={settingsOpen} onClick={event=>{
        animateAtlasControl(event,'settings')
        setAppearanceDraft(null)
        setSettingsOpen(open=>!open)
      }}><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
        <path d="M10 1h4l.35 3 1.65.7 2.4-1.9 2.8 2.8-1.9 2.4.7 1.65 3 .35v4l-3 .35-.7 1.65 1.9 2.4-2.8 2.8-2.4-1.9-1.65.7L14 23h-4l-.35-3L8 19.3l-2.4 1.9-2.8-2.8L4.7 16 4 14.35 1 14v-4l3-.35L4.7 8 2.8 5.6l2.8-2.8L8 4.7 9.65 4Z"/>
        <circle cx="12" cy="12" r="3.5" stroke="#e96143"/>
      </svg></button></div>
      {settingsOpen && <section className="app-settings" aria-label={t('Настройки','Settings')}>
        <div className="app-settings-head"><b>{settingsHelp?t('Справка','Help'):t('Настройки','Settings')}</b><button type="button" aria-label={t('Закрыть','Close')} onClick={()=>{setSettingsOpen(false);setSettingsHelp(false);setAppearanceDraft(null)}}><X size={17}/></button></div>
        {settingsHelp ? <div className="app-settings-help">
          <p>{t('Ваш атлас помогает сохранять страны, оценивать их и сравнивать данные с личным опытом.','Your atlas helps you save countries, rate them, and compare data with your experience.')}</p>
          {[[t('Обзор','Overview'),t('Связи между сохранёнными странами по категориям.','Connections between saved countries by category.')],[t('Сравнение','Compare'),t('Показатели стран и ваши оценки.','Country indicators and your ratings.')],[t('Отметки','Tags'),t('Управление категориями и отметками стран.','Manage categories and country marks.')],[t('Таблица','Table'),t('Список стран с фильтрами и настраиваемыми столбцами.','A country list with filters and configurable columns.')],[t('Графики','Charts'),t('Визуализация оценок сохранённых стран.','Visualize ratings of saved countries.')],[t('Избранное','Favorites'),t('Страны, добавленные в избранное.','Countries marked as favorites.')],[t('Записи','Notes'),t('Ваши заметки о странах.','Your country notes.')],[t('Рабочие пространства','Workspaces'),t('Отдельные наборы стран и настроек.','Separate collections of countries and settings.')]].map(([title,description])=><p key={title}><strong>{title}</strong><br/>{description}</p>)}
          <p><strong>{t('Как считаются страны','How countries are counted')}</strong><br/>{t('В графиках счётчик показывает число отмеченных государств из 195: 193 члена ООН, Святой Престол и Палестина. Повторные отметки одной страны считаются один раз. Территории и особые случаи в этот счётчик не входят. В обзоре показано число сохранённых отметок стран и территорий, поэтому оно может быть больше.','The Charts counter shows marked states out of 195: 193 UN members, the Holy See and Palestine. Multiple entries for the same country count once. Territories and special-status areas are excluded. Overview counts saved country and territory entries, so its number may be higher.')}</p>
          <button type="button" className="app-settings-back" onClick={()=>setSettingsHelp(false)}>{t('Назад к настройкам','Back to settings')}</button>
        </div> : <div className="app-settings-body">
          <label><span>{t('Язык','Language')}</span><select value={data.language} onChange={event=>{const language=event.target.value;if(isLanguage(language))save({language})}}>{languages.map(({code,name})=><option key={code} value={code} lang={code}>{name}</option>)}</select></label>
          <AppearanceSettings appearance={data.appearance} dark={data.dark} draft={appearanceDraft}
            language={data.language} onPreview={setAppearanceDraft} onClose={()=>setAppearanceDraft(null)}
            onSave={appearance=>{
              const chosen = resolvePalette(appearance)
              if (chosen) save({appearance,dark:isDarkPalette(chosen)})
            }}/>
          <label>
            <span>{t('Скрывать полосы прокрутки', 'Hide scrollbars')}</span>
            <input type="checkbox" checked={data.hideScrollbars} onChange={event => save({ hideScrollbars: event.target.checked })}/>
          </label>
          <label className="app-settings-wrap"><span>{t('Повтор карты за 180°','Repeat map past 180°')}</span><input type="checkbox" checked={data.worldWrap !== false} onChange={event=>save({worldWrap:event.target.checked})}/></label>
          <label className="app-settings-wrap"><span>{t('Инерция карты','Map inertia')}</span><input type="checkbox" checked={data.mapInertia} onChange={event=>save({mapInertia:event.target.checked})}/></label>
          <label>
            <span>{t('Анимации значков и оценок', 'Icon and rating animations')}</span>
            <select value={data.controlMotion} onChange={event => save({ controlMotion: event.target.value as CardMotionPreference })}>
              <option value="on">{t('Включены', 'On')}</option>
              <option value="system">{t('Как в Windows', 'System setting')}</option>
              <option value="off">{t('Выключены', 'Off')}</option>
            </select>
          </label>
          <label>
            <span>{t('Анимации карточки страны', 'Country card animations')}</span>
            <select value={data.countryCardMotion} onChange={event => save({ countryCardMotion: event.target.value as CardMotionPreference })}>
              <option value="system">{t('Как в Windows', 'System setting')}</option>
              <option value="on">{t('Включены', 'On')}</option>
              <option value="off">{t('Выключены', 'Off')}</option>
            </select>
          </label>
          <details className="app-settings-layers">
            <summary>{t('Карта и слои', 'Map & layers')}</summary>
            <div className="theme-menu">
              <small>{t('ТЕМА КАРТЫ', 'MAP THEME')}</small>
              {MAP_THEMES.map(([value, label]) => <button key={value} className={data.theme === value ? 'active' : ''}
                onClick={() => { save({ theme: value }); setNotice(t('Тема карты обновлена', 'Map style updated')) }}>{t(value, label)}</button>)}
            </div>
            <div className="theme-menu-divider"/>
            {([
              ['borders', 'Границы стран', 'Country borders'],
              ['labels', 'Подписи и города', 'Labels and cities'],
              ['hoverCountryArea', 'Площадь страны при наведении', 'Country area on hover'],
              ['currents', 'Океанические течения', 'Ocean currents'],
              ['markers', 'Мои места', 'My places'],
              ['showMarkerRatings', 'Оценки на метках', 'Ratings on map markers'],
              ['smallCountryPoints', 'Точки малых островов и стран', 'Small island and country dots'],
              ['grid', 'Сетка координат', 'Coordinate grid'],
            ] as const).map(([key, ru, en]) => <label className="check-row" key={key}>
              <span>{t(ru, en)}</span>
              <input type="checkbox" checked={layers[key]} onChange={event => setLayers({ ...layers, [key]: event.target.checked })}/>
            </label>)}
          </details>
          <details className="app-settings-transfer"><summary>{t('Копия настроек','Settings backup')}</summary><div><button type="button" onClick={exportSettings}><AtlasActionIcon action="download" size={15}/>{t('Скачать','Download')}</button><button type="button" onClick={()=>settingsImportNode.current?.click()}><AtlasActionIcon action="upload" size={15}/>{t('Загрузить','Import')}</button></div></details>
          <details className="app-settings-transfer"><summary>{t('Копия данных стран','Country data backup')}</summary><div><button type="button" onClick={exportAtlas}><AtlasActionIcon action="download" size={15}/>{t('Скачать','Download')}</button><button type="button" onClick={()=>importNode.current?.click()}><AtlasActionIcon action="upload" size={15}/>{t('Загрузить','Import')}</button></div></details>
          <input ref={settingsImportNode} type="file" accept="application/json,.json" hidden onChange={e=>{void importSettings(e.target.files?.[0]);e.currentTarget.value=''}}/>
          <button type="button" onClick={()=>{setAppearanceDraft(null);setSettingsHelp(true)}}><CircleHelp size={16}/>{t('О приложении','About')}</button>
        </div>}
      </section>}
    </header>

    {showMapCredits && <section className="map-credits-panel"><button className="map-credits-close" aria-label={t('Закрыть', 'Close')} onClick={() => setShowMapCredits(false)}><X size={15}/></button><b>{t('Источники карты', 'Map credits')}</b><a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a><a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">&copy; OpenMapTiles</a><a href="https://carto.com/about-carto/" target="_blank" rel="noreferrer">&copy; CARTO</a><a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Natural Earth</a><a href="https://github.com/terraecore/world-administrative-boundaries" target="_blank" rel="noreferrer">Terrae ADM0</a><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">&copy; OpenStreetMap</a></section>}






    <div className="map-footer"><span><Crosshair size={13}/> <span ref={coordsLabel}>{coords.current.lat.toFixed(4)}°, {coords.current.lon.toFixed(4)}°</span></span></div>
    {(measureActive || measurePoints.length > 0) && <section className="measure-panel"><div className="measure-panel-title"><span><Ruler size={14}/><b>{t('Измерение расстояния','Distance measurement')}</b></span><button type="button" aria-label={t('Закрыть измерение','Close measurement')} onClick={()=>{measureActiveRef.current=false;setMeasureActive(false);setMeasurePoints([])}}><X size={14}/></button></div><strong>{measurePoints.length > 1 ? formatMeasuredDistance(measuredDistanceKm) : t('Поставьте первую точку на карте','Click the map to place a point')}</strong><small>{measurePoints.length < 2 ? t('Затем добавьте следующую точку','Add another point to measure') : `${measurePoints.length} ${t('точек · расстояние по поверхности Земли','points · distance along Earth’s surface')}`}</small><div className="measure-panel-actions"><button type="button" onClick={()=>setMeasurePoints([])} disabled={!measurePoints.length}>{t('Очистить','Clear')}</button>{measureActive ? <button type="button" onClick={()=>{measureActiveRef.current=false;setMeasureActive(false)}}>{t('Готово','Done')}</button> : <button type="button" onClick={()=>{measureActiveRef.current=true;setMeasureActive(true)}}>{t('Продолжить','Continue')}</button>}</div></section>}
    {(mapSelectionMode || mapSelectionIds.length > 0) && <section className="map-selection-hud">
      <header className="map-selection-title">
        <span><LassoSelect size={13}/><b>{mapSelectionIds.length ? `${mapSelectionIds.length} ${t('мест выбрано','places selected')}` : t('Выделение мест','Place selection')}</b></span>
        {mapSelectionMode && <button type="button" onClick={()=>{mapSelectionModeRef.current=false;setMapSelectionMode(false);setMapSelectionBox(null)}}>{t('Готово','Done')}</button>}
      </header>
      <small>{mapSelectionMode ? t('Обведите метки на карте или шары в обзоре · Delete удаляет выбранные','Drag around map markers or Overview nodes · Delete removes selected') : t('Выбранные места на карте и в обзоре','Selected places on the map and in Overview')}</small>
      {mapSelectionIds.length > 0 && <div className="map-selection-actions">
        <button type="button" onClick={()=>setMapSelectionIds([])}>{t('Снять выделение','Clear selection')}</button>
        <button type="button" className="map-selection-delete" onClick={deleteMapSelection}>{t('Удалить','Delete')} · {mapSelectionIds.length}</button>
      </div>}
    </section>}

    {countrySelection && <CountrySheet
      key={countrySelection.placeName ? countrySelection.placeId : countrySelection.code}
      code={countrySelection.code}
      name={countrySelection.placeName || localizedCountryFromCode(countrySelection.code, data.language)}
      language={data.language}
      saved={selectedCountryPlace}
      motionPreference={data.countryCardMotion}
      controlMotion={data.controlMotion}
      categories={countrySelection.placeName || !countrySelection.code ? [] : availableCategories}
      categoryLabel={categoryLabel}
      getCategoryColor={category => colorForCategory(category, data.categoryColors)}
      sheetRef={countrySheetRef}
      onClose={() => setCountrySelection(null)}
      onCommit={commitCountryMark}
      inComparison={selectionIsCompared}
      onToggleComparison={()=>{if(countrySelection?.code)toggleCountryComparison(countrySelection.code,selectedCountryPlace)}}
    />}

    <div className="dock" id="atlas-dock" ref={dockRef} style={{ height: dockMaximized ? 'auto' : data.dockOpen ? data.dockHeight : 57 }}>
      <div className="dock-grip" role="separator" aria-label={t('Изменить высоту панели','Resize panel')} aria-orientation="horizontal" onPointerDown={e => {
        if (e.button !== 0) return
        e.preventDefault()
        const pointerId = e.pointerId, startY = e.clientY
        const startHeight = dockMaximized ? window.innerHeight : data.dockOpen ? data.dockHeight : 57
        let moved = false, frame = 0, latestHeight = startHeight
        const grip = e.currentTarget
        const dock = grip.parentElement
        if (dock) dock.style.transition = 'none'
        grip.setPointerCapture(pointerId)
        const move = (ev: PointerEvent) => {
          if (ev.pointerId !== pointerId) return
          const height = startHeight + startY - ev.clientY
          if (Math.abs(ev.clientY - startY) < 3 && !moved) return
          moved = true
          latestHeight = Math.max(57, Math.min(window.innerHeight, Math.round(height)))
          if (!frame) frame = requestAnimationFrame(() => {
            frame = 0
            setDockMaximized(false); dockRestore.current = null
            setData(old => ({...old, dockOpen:true, dockHeight:latestHeight}))
          })
        }
        const finish = (ev: PointerEvent) => {
          if (ev.pointerId !== pointerId) return
          if (frame) cancelAnimationFrame(frame)
          if (moved) { setDockMaximized(false); dockRestore.current = null; save({dockOpen:true,dockHeight:latestHeight}) }
          if (dock) dock.style.transition = ''
          window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', finish); window.removeEventListener('pointercancel', finish)
        }
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', finish); window.addEventListener('pointercancel', finish)
      }}><span/></div>
      <input ref={importNode} type="file" accept="application/json,.json" hidden onChange={e => { void importAtlas(e.target.files?.[0]); e.currentTarget.value = '' }}/>
      <div className="dock-head" data-notes-header-hidden={notesHeaderHidden||undefined}>
        <div className="dock-heading"><span className="dock-icon"><AtlasIcon size={40}/></span><div><b>{t('Ваш атлас', 'Your atlas')}</b><small>{overviewCount === 1 ? t('Стран с меткой: {0}', '{0} tagged country', overviewCount) : overviewCount ? t('Стран с меткой: {0}', '{0} tagged countries', overviewCount) : t('Ваши места и идеи','Your places and ideas')}</small></div></div>
        <nav className="dock-tabs" aria-label={t('Разделы атласа','Atlas sections')}>
          {data.dockOrder.map(key=><button key={key} title={tabLabel(key)} aria-label={tabLabel(key)} type="button" draggable onPointerEnter={()=>preloadPanel(key)} onFocus={()=>preloadPanel(key)} onDragStart={event=>{setDraggedDockTab(key);event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',key)}} onDragOver={event=>{event.preventDefault();event.dataTransfer.dropEffect='move'}} onDrop={event=>{event.preventDefault();reorderDockTab(event.dataTransfer.getData('text/plain')||draggedDockTab||'',key);setDraggedDockTab(null)}} onDragEnd={()=>setDraggedDockTab(null)} onClick={()=>{preloadPanel(key);save({dockTab:key,dockOpen:true})}} className={data.dockTab===key?'active':''} data-dragging={draggedDockTab===key||undefined}>{key==='Обзор'?<OverviewIcon size={16}/>:key==='Избранное'?<FavoriteIcon size={16}/>:key==='Записи'?<NoteIcon size={14}/>:key==='Легенда'?<MarkIcon size={16}/>:key==='Таблица'?<TableIcon size={16}/>:key==='Сравнение'?<CompareIcon size={16}/>:key==='\u0420\u0430\u0431\u043e\u0447\u0438\u0435 \u043f\u0440\u043e\u0441\u0442\u0440\u0430\u043d\u0441\u0442\u0432\u0430'?<WorkspaceIcon size={18}/>:<ChartsIcon size={14}/>}<span>{tabLabel(key)}</span></button>)}
        </nav>
        <div ref={setNoteDock} className="note-dock" hidden={!dockExpanded||data.dockTab!=='Записи'}/>
        <div className="dock-actions" aria-label={t('Инструменты атласа','Atlas tools')}>
          {orderedDockActions.filter(action=>!['pin','favorites','compare','layers','import','export'].includes(action)).map(action=><button key={action} type="button" draggable onDragStart={event=>{setDraggedDockAction(action);event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',action)}} onDragOver={event=>{event.preventDefault();event.dataTransfer.dropEffect='move'}} onDrop={event=>{event.preventDefault();reorderDockAction(event.dataTransfer.getData('text/plain')||draggedDockAction||'',action);setDraggedDockAction(null);skipDockActionClick.current=true;window.setTimeout(()=>{skipDockActionClick.current=false},250)}} onDragEnd={()=>setDraggedDockAction(null)} onClick={event=>{if(skipDockActionClick.current){event.preventDefault();skipDockActionClick.current=false;return}activateDockAction(action)}} title={action==='country-size'?t('Размер стран','Country size'):action==='draw'?t('Рисовать на карте','Draw on map'):action==='select'?t('Выделение мест','Select places'):action==='measure'?t('Измерить расстояние','Measure distance'):action==='import'?t('Импортировать данные','Import data'):action==='export'?(data.dockTab==='Таблица'?t('Экспортировать таблицу в CSV','Export table to CSV'):t('Скачать резервную копию','Download backup')):action==='pin'?(data.pinned?t('Открепить панель','Unpin panel'):t('Закрепить панель','Pin panel')):action==='expand'?t('Изменить размер панели','Resize panel'):action==='collapse'?(dockExpanded?t('Свернуть панель','Collapse panel'):t('Развернуть панель','Expand panel')):action==='favorites'?t('Открыть избранное','Open favorites'):action==='compare'?t('Открыть сравнение','Open comparison'):action==='layers'?t('Настройки слоёв','Layer settings'):action==='locate'?t('Показать весь мир','Show the whole world'):fullscreenLabel} className={[action==='country-size'&&countrySizeActive?'selected':'',action==='draw'&&drawingActive?'selected':'',action==='select'&&mapSelectionMode?'selected':'',action==='measure'&&measureActive?'selected':'',action==='fullscreen'&&dockMaximized?'selected':'',action==='pin'&&data.pinned?'selected':'',action==='favorites'&&data.dockTab==='Избранное'?'selected':'',action==='compare'&&data.dockTab==='Сравнение'?'selected':''].filter(Boolean).join(' ')} data-dock-action={action} aria-controls={action==='fullscreen'?'atlas-dock':undefined} aria-pressed={action==='fullscreen'?dockMaximized:action==='country-size'?countrySizeActive:undefined} aria-label={action==='fullscreen'?fullscreenLabel:undefined} data-dragging={draggedDockAction===action||undefined}>
            {action==='country-size'?<CountrySizeIcon/>:action==='draw'?<Pencil size={15}/>:action==='import'?<AtlasActionIcon action="upload" size={15}/>:action==='export'?<AtlasActionIcon action="download" size={15}/>:action==='pin'?<Pin size={15}/>:action==='expand'?<Maximize2 size={15}/>:action==='collapse'?(dockExpanded?<ChevronDown size={17}/>:<ChevronUp size={17}/>):action==='favorites'?<Star size={15}/>:action==='compare'?<ArrowDownUp size={15}/>:action==='select'?<LassoSelect size={15}/>:action==='measure'?<Ruler size={15}/>:action==='layers'?<Layers2 size={15}/>:action==='locate'?<LocateFixed size={15}/>:dockMaximized?<Shrink size={15}/>:<Expand size={15}/>}
          </button>)}
        </div>
      </div>
      <div className="dock-body" aria-hidden={!dockExpanded} aria-busy={visibleDockTab!==data.dockTab} style={dockExpanded ? undefined : { height:0, minHeight:0, overflow:'hidden', pointerEvents:'none' }}><Suspense fallback={<div role="status">{t('Загрузка…','Loading…')}</div>}>
        {keepCompare && <ComparisonPanel active={compareVisible} comparison={comparison} candidates={comparisonCandidates}
          categories={availableCategories} language={data.language} categoryLabel={categoryLabel}
          getCategoryColor={getComparisonCategoryColor} lightMode={!uiDark}
          onHoverCountry={highlightComparisonCountry} onOpenCountry={navigateFromCompare}/>}
        {visibleDockTab === 'Сравнение' ? null : visibleDockTab === 'Обзор' ? (dockExpanded &&
        <CountryConstellation places={overviewPlaces} categories={availableCategories} categoryCounts={categoryPlaceCounts} categoryColors={data.categoryColors} layoutPositions={workspace.graphLayout} language={data.language} map={map} colorForCategory={colorForCategory} placeDisplayName={placeDisplayName} countryFlagCode={countryFlagCode} visitedCount={overviewCount} favoriteCount={selectedCount} avgScore={avgScore} selectionMode={mapSelectionMode} selectedIds={mapSelectionIds} onSelectionChange={setMapSelectionIds} onSelect={openSavedPlace} onToggleFavorite={toggleFavorite} onOpenNote={openCountryRecord}/>
      ) : visibleDockTab === 'Записи' ? <RecordsPanel noteDock={noteDock} headerHidden={notesHeaderHidden} setHeaderHidden={setHideNotesHeader} key={drawingVersion} places={countryPlaces} draft={noteDraft?.place} selectedId={noteDraft?.place.id ?? recordPlaceId} focusRequest={recordFocus} onFocusHandled={request => setRecordFocus(current => current === request ? null : current)} language={data.language} getLabel={place=>placeDisplayName(place,data.language)} getFlagCode={place=>countryFlagCode(place.country||place.name)} getCategoryLabel={categoryLabel} getCategoryColor={category=>colorForCategory(category,data.categoryColors)} onSelect={selectRecord} lightMode={!uiDark} onChange={saveRecord} onToggleFavorite={toggleFavorite} onDelete={id=>updatePlace(id,{note:'',noteHtml:'',noteTitle:''})} onLocate={id=>{const place=data.places.find(item=>item.id===id);if(place)openSavedPlace(place)}}/> : visibleDockTab === 'Избранное' ? <FavoritesPanel
        places={favoritePlaces}
        categories={availableCategories}
        language={data.language}
        getLabel={place=>placeDisplayName(place,data.language)}
        getCountryCode={place=>countryFlagCode(place.country||place.name)}
        getCategoryLabel={categoryLabel}
        getCategoryColor={category=>colorForCategory(category,data.categoryColors)}
        selectedPlaceId={selectedCountryPlace?.id}
        onOpenPlace={openSavedPlace}
      /> : visibleDockTab === 'Легенда' ? <section className="legend-manager">
  <div className="legend-manager-head">{categoryEditor ? <form className="legend-category-form" onSubmit={e=>{e.preventDefault();saveCategory()}}><input autoFocus value={categoryDraft} onChange={e=>setCategoryDraft(e.target.value)} placeholder={categoryEditor==='add'?t('Название метки','Category name'):t('Новое название','New name')}/><button type="submit" className="table-tool-button">{t('Сохранить','Save')}</button><button type="button" className="table-tool-button" onClick={()=>{setCategoryEditor(null);setCategoryEditTarget('');setCategoryDraft('')}}>{t('Отмена','Cancel')}</button></form> : <button className="table-tool-button" onClick={()=>{setCategoryEditor('add');setCategoryEditTarget('');setCategoryDraft('')}}><Plus size={13}/>{t('Добавить метку','Add category')}</button>}</div>
  <div className="legend-category-grid">{availableCategories.map(category=>{const count=categoryPlaceCounts[category]??0;const isCustom=!(data.lockedCategories||categories).includes(category);return <article className={`legend-category-card ${isCustom?'is-custom':'is-locked'}`} key={category}><CategoryColorPicker label={t('Цвет метки','Category color')} color={colorForCategory(category,data.categoryColors)}
      onPreview={color=>previewCategoryColor(category,color)} onCommit={color=>setCategoryColor(category,color)}/><div className="legend-category-name">{categoryInlineEditing===category?<input className="legend-category-title-input" autoFocus value={categoryDraft} onChange={event=>setCategoryDraft(event.target.value)} onBlur={()=>renameCategory(category,categoryDraft.trim()||category)} onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur();if(event.key==='Escape'){setCategoryDraft(category);setCategoryInlineEditing(null)}}}/>:<button type="button" className="legend-category-title" onClick={()=>{setCategoryDraft(categoryLabel(category));setCategoryInlineEditing(category)}}><b>{categoryLabel(category)}</b></button>}<small>{count} {t('мест','places')}</small></div><button type="button" className="legend-color-reset" title={t('Сбросить цвет','Reset color')} aria-label={t('Сбросить цвет категории','Reset category color')} onClick={()=>resetCategoryColor(category)}>↺</button><button aria-label={t("Изменить {0}", "Rename {0}", category)} title={t('Переименовать','Rename')} onClick={()=>{setCategoryEditor('rename');setCategoryEditTarget(category);setCategoryDraft(categoryLabel(category))}}><Pencil size={13}/></button><button aria-label={t('Удалить категорию','Delete category')} title={t('Удалить метку','Delete category')} onClick={()=>deleteCategory(category)}><AtlasActionIcon action="delete" size={13}/></button></article>})}</div>
  <small className="legend-manager-note">{t('Метки задают цвет и статус мест. Удаление метки также удаляет все места, сохранённые с ней.','Categories set each place status and map color. Deleting a category also deletes every place saved with it.')}</small>
</section> : visibleDockTab === 'Таблица' ? <div className="table-panel">
  <div className="table-toolbar">
    <input className="table-search" value={tableSearch} onChange={e=>setTableSearch(e.target.value)} placeholder={t('Поиск мест и стран','Search places and countries')}/>
    <select aria-label={t('Фильтр по категории','Filter by category')} value={tableCategory} onChange={e=>setTableCategory(e.target.value)}><option value="">{t('Все категории','All categories')}</option>{availableCategories.map(category=><option key={category} value={category}>{categoryLabel(category)}</option>)}</select>
    <select aria-label={t('Фильтр по рейтингу','Filter by rating')} value={tableRating} onChange={e=>setTableRating(e.target.value)}><option value="">{t('Любой рейтинг','Any rating')}</option>{[8,7,6,5,4,3,2,1].map(score=><option key={score} value={score}>{score}+ / 10</option>)}</select>
    <select aria-label={t('Сортировка','Sort')} value={tableSort} onChange={e=>setTableSort(e.target.value)}><option value="name-asc">{t('Название: А—Я','Name: A—Z')}</option><option value="name-desc">{t('Название: Я—А','Name: Z—A')}</option><option value="rating-desc">{t('Рейтинг: высокий','Rating: highest')}</option><option value="rating-asc">{t('Рейтинг: низкий','Rating: lowest')}</option></select>
    <button className="table-tool-button" onClick={()=>setTableSelectedIds(tableSelectedIds.length===tableRows.length?[]:tableRows.map(place=>place.id))}>{tableSelectedIds.length===tableRows.length && tableRows.length ? t('Снять выделение','Clear selection') : t('Выбрать все','Select all')}</button>
    <button className="table-tool-button" aria-expanded={tableColumnsOpen} onClick={()=>setTableColumnsOpen(open=>!open)}><Table2 size={12}/>{t('Столбцы','Columns')}</button>
    <button className="table-delete-button" disabled={!tableSelectedIds.length} onClick={deleteSelectedTableRows}><AtlasActionIcon action="delete" size={13}/>{t('Удалить','Delete')} {tableSelectedIds.length || ''}</button>
  </div>
  {tableColumnsOpen && <section className="table-column-manager">
    <form className="table-column-add" onSubmit={event=>{event.preventDefault();addCustomTableColumn()}}><input value={customColumnDraft} onChange={event=>setCustomColumnDraft(event.target.value)} placeholder={t('Название нового столбца','New column name')}/><button className="table-tool-button" type="submit"><Plus size={12}/>{t('Добавить столбец','Add column')}</button></form>
    <div className="table-column-list">{configuredTableColumns.map(column=><div className="table-column-row" key={column.key}><label className="table-column-visible"><input type="checkbox" checked={column.visible} onChange={event=>setTableColumnVisibility(column.key,event.target.checked)}/><span>{t('Видимый','Visible')}</span></label><input aria-label={t('Название столбца','Column name')} value={tableColumnEdit?.key===column.key?tableColumnEdit.value:tableColumnLabel(column)} onFocus={()=>setTableColumnEdit({key:column.key,value:tableColumnLabel(column),original:tableColumnLabel(column)})} onChange={event=>setTableColumnEdit(current=>current?{...current,value:event.target.value}:current)} onBlur={()=>{if(tableColumnEdit?.key===column.key&&tableColumnEdit.value.trim()&&tableColumnEdit.value.trim()!==tableColumnEdit.original)renameTableColumn(column.key,tableColumnEdit.value.trim());setTableColumnEdit(null)}} onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur();if(event.key==='Escape'){event.preventDefault();const input=event.currentTarget;setTableColumnEdit(current=>current?{...current,value:current.original}:current);requestAnimationFrame(()=>input.blur())}}}/><button className="table-column-delete" type="button" aria-label={t('Удалить столбец','Delete column') + ': ' + tableColumnLabel(column)} title={t('Удалить столбец','Delete column')} onClick={()=>deleteTableColumn(column.key)}><AtlasActionIcon action="delete" size={13}/></button></div>)}</div>
    <div className="table-column-restore">{defaultTableColumns.filter(column=>!configuredTableColumns.some(item=>item.key===column.key)).map(column=><button key={column.key} type="button" className="table-tool-button" onClick={()=>save({tableColumns:[...configuredTableColumns,{...column}]})}>+ {tableColumnLabel(column)}</button>)}</div>
    <small>{t('Перетащите заголовок таблицы, чтобы изменить порядок. Удалённые стандартные столбцы можно вернуть.','Drag table headers to reorder. Removed built-in columns can be restored.')}</small>
  </section>}
  <div className="table-scroll" onPointerDown={beginTableRange} onPointerMove={extendTableRange} onPointerUp={endTableRange} onPointerCancel={endTableRange}>
    <table><thead><tr>{visibleTableColumns.map(column=><th key={column.key} draggable onDragStart={()=>setDraggedTableColumn(column.key)} onDragOver={event=>event.preventDefault()} onDrop={()=>reorderTableColumn(column.key)} onDragEnd={()=>setDraggedTableColumn(null)} title={t('Перетащите, чтобы изменить порядок','Drag to reorder')}>{tableColumnLabel(column)}</th>)}</tr></thead><tbody>{tableRows.map(place=><tr key={place.id} data-place-id={place.id} className={tableSelectedIds.includes(place.id)?'table-row-selected':''} onClick={event=>{if((event.target as HTMLElement).closest('input,button,select,textarea'))return;if(skipTableClick.current){skipTableClick.current=false;return}openSavedPlace(place)}}>{visibleTableColumns.map(column=><td key={column.key}>{column.key==='name'?(placeNameLabel(place)||'—'):column.key==='country'?(localizedCountryName(place.country,data.language)||'—'):column.key==='category'?!place.category?<span>{categoryLabel('')}</span>:categoryInlineEditing===place.category&&categoryEditPlaceId===place.id?<input className="table-category-edit" autoFocus value={categoryDraft} onChange={event=>setCategoryDraft(event.target.value)} onBlur={()=>renameCategory(place.category,categoryDraft.trim()||place.category)} onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur();if(event.key==='Escape'){setCategoryDraft(place.category);setCategoryInlineEditing(null);setCategoryEditPlaceId(null)}}}/>:<button type="button" className="table-tag table-category-button" style={{color:colorForCategory(place.category,data.categoryColors)}} onClick={event=>{event.stopPropagation();setCategoryDraft(categoryLabel(place.category));setCategoryInlineEditing(place.category);setCategoryEditPlaceId(place.id)}}>{categoryLabel(place.category)}</button>:column.key==='score'?<>{formatRating(place.score,data.language)}/10</>:column.key==='coordinates'?<>{place.lat.toFixed(4)}°, {place.lon.toFixed(4)}°</>:<input className="table-cell-input" aria-label={tableColumnLabel(column) + ': ' + placeDisplayName(place,data.language)} value={place.customFields?.[column.key]||''} onChange={event=>updateCustomTableValue(place,column.key,event.target.value)}/>}</td>)}</tr>)}</tbody></table>{!tableRows.length && <div className="table-empty">{countryPlaces.length?t('По этим фильтрам ничего не найдено','No countries match these filters'):t('Добавьте страну на карте, чтобы увидеть её здесь','Save a country on the map to see it here')}</div>}
  </div>
  </div> : visibleDockTab === '\u0420\u0430\u0431\u043e\u0447\u0438\u0435 \u043f\u0440\u043e\u0441\u0442\u0440\u0430\u043d\u0441\u0442\u0432\u0430' ? <WorkspacesPanel language={data.language} dark={data.dark} activeSummary={activeWorkspaceSummary}/> : <ChartsPanel places={overviewPlaces} placeActivity={countryActivity} markedCountryCount={markedCountryCount} categories={availableCategories} language={data.language} lightMode={!uiDark} getLabel={place=>placeDisplayName(place,data.language)} getFlagCode={place=>countryFlagCode(place.country||place.name)} getCategoryLabel={categoryLabel} getCategoryColor={category=>colorForCategory(category,data.categoryColors)} onSelect={openSavedPlace}/>}</Suspense>
    </div>
    </div>

    {notice && <div className="toast"><Check size={15}/>{notice}</div>}
  </main>
  return appView
}


function countryFlagCode(country:string){
  const normalized=normalizeSearchText(country)
  const aliases:Record<string,string>={'usa':'US','united states of america':'US','uk':'GB','united kingdom':'GB','south korea':'KR','north korea':'KP','czechia':'CZ','czech republic':'CZ','turkiye':'TR','uae':'AE','united arab emirates':'AE'}
  if(aliases[normalized])return aliases[normalized]
  const localCode=countryFlagAliases[normalized as keyof typeof countryFlagAliases]
  if(localCode)return localCode
  if(/^[a-z]{2}$/i.test(country.trim()))return country.trim().toUpperCase()
  return lookupCountry(country)?.code||''
}

type GeoSuggestion = { type: 'Feature'; geometry: { type: 'Point'; coordinates: [number, number] }; properties: Record<string, any> }
function localizedCountryName(value: string, language: Language) {
  const code=countryCodeFromName(value)
  return localizedCountryFromCode(code,language)||value
}
function placeDisplayName(place: Pick<Place, 'name' | 'country'>, language?: Language) {
  const label=placeNameLabel(place)
  if(label)return label
  const country=place.country||place.name||''
  return language?localizedCountryName(country,language):country
}
function localizedCountryFromCode(code: unknown, language: Language) {
  const normalizedCode = String(code || '').toUpperCase().replace(/^[-_]/,'')
  return lookupCountry(normalizedCode)?.[language] || ''
}
function fuzzyNameRank(name: string, query: string) {
  const candidate = normalizeSearchText(name), wanted = normalizeSearchText(query)
  if (!candidate || !wanted) return 99
  if (candidate === wanted) return 0
  if (candidate.startsWith(wanted)) return 1
  if (candidate.includes(wanted)) return 2
  if (wanted.length >= 3) {
    let i=0
    for (const char of candidate) if (char === wanted[i]) i++
    if (i === wanted.length) return 3
  }
  return 99
}
async function findLocalCountrySuggestions(query: string, language: Language): Promise<GeoSuggestion[]> {
  const { anchors } = await loadCountryMapIndex()
  const ranked = getCountryNames().map(country => ({
    ...country, rank: Math.min(fuzzyNameRank(country.code, query), ...languages.map(({ code }) => fuzzyNameRank(country[code], query))),
  })).filter(country => country.rank < 99 && anchors.has(country.code)).sort((a, b) => a.rank - b.rank).slice(0, 6)
  return ranked.map(country => {
    const { code, en, ru } = country
    const [lon, lat] = anchors.get(code)!.geometry.coordinates
    const name = country[language]
    return { type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: { name, country: name, countrycode: code, type: 'country', osm_type: 'local-country', osm_id: code, name_en: en, name_ru: ru } }
  })
}
async function findPlaceSuggestions(query: string, language: Language, location: {lat?:number;lon?:number} = {}, signal?: AbortSignal, onPartial?: (features:GeoSuggestion[])=>void): Promise<GeoSuggestion[]> {
  const localPromise=findLocalCountrySuggestions(query,language).catch(()=>[] as GeoSuggestion[])
  void localPromise.then(features=>{if(!signal?.aborted) onPartial?.(features)})
  const params=new URLSearchParams({q:query,lang:language})
  if(Number.isFinite(location.lat)&&Number.isFinite(location.lon)){params.set('lat',String(location.lat));params.set('lon',String(location.lon))}
  const timeout=AbortSignal.timeout(7000)
  const requestSignal=signal ? AbortSignal.any([signal,timeout]) : timeout
  let remote: GeoSuggestion[]=[]
  try {
    const response=await fetch(`/api/geosearch?${params}`,{signal:requestSignal})
    if(!response.ok) throw new Error(`Place search HTTP ${response.status}`)
    const body=await response.json()
    if(!Array.isArray(body?.features)) throw new Error('Invalid place search response')
    remote=body.features
  } catch(error) {
    if(signal?.aborted||!(await localPromise).length) throw error
  }
  const local=await localPromise
  const merged=new Map<string,GeoSuggestion>()
  for(const feature of [...local,...remote]) {
    const p=feature.properties, key=p.type==='country'?`country:${p.countrycode||p.name}`:`${p.osm_type}:${p.osm_id}`
    if(!merged.has(key)) merged.set(key,feature)
  }
  const normalized=normalizeSearchText(query)
  return [...merged.values()].sort((a,b)=>{
    const rank=(feature:GeoSuggestion)=>{
      const p=feature.properties, names=[p.name,p.city,p.state,p.country,p.name_en,p.name_ru].filter(Boolean).map(String)
      const country=intlCountry(p.countrycode)
      if(country) names.push(...languages.map(({ code }) => country[code]))
      return Math.min(...names.map(name=>fuzzyNameRank(name,normalized)))+(p.type==='country'?-0.15:0)
    }
    return rank(a)-rank(b)
  }).slice(0,8)
}
function intlCountry(code: unknown) { return getCountryNames().find(item=>item.code===String(code||'').toUpperCase()) }

function applyMapLanguage(map: MapLibreMap, language: Language) {
  if (map.getLayer(ANTARCTICA_LABEL)) map.setLayoutProperty(ANTARCTICA_LABEL, 'icon-image', `${ANTARCTICA_LABEL}-${language}`)
  for (const layer of map.getStyle()?.layers || []) {
    if (layer.type !== 'symbol') continue
    let textField: unknown
    try { textField = map.getLayoutProperty(layer.id, 'text-field') } catch { continue }
    const field = JSON.stringify(textField || '')
    if (!/name/i.test(field)) continue
    const localized = layer.id === 'local-country-label' ? localCountryNameExpression(language) : mapNameExpression(language)
    try { map.setLayoutProperty(layer.id, 'text-field', localized as any) } catch {}
  }
}

function createGraticule() {
  const features: any[] = []
  for (let lon = -180; lon < 180; lon += 15) features.push({ type: 'Feature', properties: { axis: 'longitude' }, geometry: { type: 'LineString', coordinates: [[lon, -75], [lon, 75]] } })
  for (let lat = -75; lat <= 75; lat += 15) features.push({ type: 'Feature', properties: { axis: 'latitude' }, geometry: { type: 'LineString', coordinates: [[-180, lat], [180, lat]] } })
  return { type: 'FeatureCollection' as const, features }
}
