import { cloneElement, isValidElement, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import * as maplibregl from 'maplibre-gl'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { forceLink, forceSimulation, select, zoom, zoomIdentity, type Simulation, type SimulationLinkDatum, type SimulationNodeDatum, type ZoomTransform } from 'd3'
import marineLabels from './data/marine-labels.json'
import countryFlagAliases from './data/country-flag-aliases.json'
import ComparisonPanel from './ComparisonPanel'
import ChartsPanel from './ChartsPanel'
import RecordsPanel from './RecordsPanel'
import { NoteIcon, drawNoteIcon } from './NoteIcon'
import { ChartsIcon } from './ChartsIcon'
import { AtlasIcon } from './AtlasIcon'
import { constellationEntrance } from './constellationEntrance'
import { OverviewIcon } from './OverviewIcon'
import { MarkIcon, mapMarkImage } from './MarkIcon'
import { FavoriteIcon } from './FavoriteIcon'
import { CompareIcon } from './CompareIcon'
import { TableIcon } from './TableIcon'
import { WorkspaceIcon } from './WorkspaceIcon'
import WorkspacesPanel from './WorkspacesPanel'
import { useWorkspace } from './WorkspaceContext'
import type { WorkspaceStorage } from './workspaceModel'
import { readWorkspaceCamera, readWorkspaceJson } from './workspaceModel'
import { saveWorkspacePlaces, workspacePlacesUrl } from './workspaceSync'
import { hasPlaceNote, inlineLegacyNoteTitle, noteExcerpt, NOTE_COLOR, notesDockOrder } from './countryNotes'
import { exportNoteAudio, importNoteAudio } from './noteAudioStorage'
import { getCountryNames } from './countryCatalog'
import CountrySheet, { type CountryMark } from './CountrySheet'
import MapSearch from './MapSearch'
import ProjectionToggle from './ProjectionToggle'
import './dock-layout.css'
import { constellationCenters, constellationEdges, constellationForce, resizeConstellation, constellationRingPosition } from './constellationPhysics'
import { countryBounds, mapFeatureName, mapNameExpression, normalizeLongitude } from './mapInteractions'
import { useMapViewport } from './useMapViewport'
import {
  ArrowDownUp, Check, ChevronDown, Expand,
  ChevronLeft, ChevronRight, ChevronUp, CircleHelp, Crosshair, Download,
  Globe2, Layers2, LocateFixed, Map as MapIcon, MapPinned, Maximize2,
  LassoSelect, MoreHorizontal, Mountain, Navigation, PanelBottom, Pencil, Pin, Plus, Ruler, Search, Trash2,
  Settings2, Shrink, Star, Table2, Target, Thermometer,
  Upload, Waves, X
} from 'lucide-react'

type Place = { id: string; name: string; country: string; lon: number; lat: number; category: string; note: string; noteHtml?:string; noteTitle?:string; score: number; favorite?: boolean; customFields?: Record<string,string> }
type TableColumn = { key: string; title: string; visible: boolean; custom?: boolean }
type AtlasData = { places: Place[]; selected: string | null; category: string; categories?: string[]; lockedCategories?: string[]; deletedCategories?: string[]; categoryColors?: Record<string,string>; tableColumns?: TableColumn[]; theme: string; projection: string; dockTab: string; dockOrder: string[]; dockActionOrder: string[]; dockOpen: boolean; dockHeight: number; pinned: boolean; dark: boolean; language: 'ru' | 'en' }
const keys = ['Обзор', 'Легенда', 'Таблица', 'Сравнение', 'Графики', 'Избранное', 'Записи', 'Рабочие пространства']
const dockActions = ['locate', 'select', 'measure', 'layers', 'import', 'export', 'pin', 'favorites', 'compare', 'expand', 'collapse', 'fullscreen']
const defaults: AtlasData = { places: [], selected: null, category: 'Рассматриваю', theme: 'Политическая', projection: 'globe', dockTab: 'Обзор', dockOrder: keys, dockActionOrder: dockActions, dockOpen: true, dockHeight: 236, pinned: false, dark: true, language: 'ru' }
const categories = ['Хочу переехать', 'Рассматриваю', 'Отпало', 'Был', 'Свои']
function normalizeCategoryName(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return defaults.category
  const name = value.trim()
  const aliases: Record<string, string> = {
    'move here': 'Хочу переехать',
    'want to move': 'Хочу переехать',
    'considering': 'Рассматриваю',
    'not interested': 'Отпало',
    'visited': 'Был',
    'custom': 'Свои',
    'custom places': 'Свои',
    'свои места': 'Свои',
  }
  return aliases[normalizeSearchText(name)] || name
}
const defaultTableColumns: TableColumn[] = [
  { key: 'name', title: 'Место', visible: true },
  { key: 'country', title: 'Страна', visible: true },
  { key: 'category', title: 'Категория', visible: true },
  { key: 'score', title: 'Оценка', visible: true },
  { key: 'coordinates', title: 'Координаты', visible: true },
]
const categoryColors: Record<string, string> = { 'Хочу переехать': '#55d6a2', 'Рассматриваю': '#f3bd62', 'Отпало': '#f07575', 'Был': '#7ba9ff', 'Свои': '#ba8df4' }
const extraCategoryColors = ['#f29f67', '#5bb8d2', '#d58bd9', '#b5c85c', '#ec7f9d', '#8fa5eb']
type MeasurePoint = [number, number]
function distanceKm(a: MeasurePoint, b: MeasurePoint) {
  const radians = Math.PI / 180
  const lat1 = a[1] * radians, lat2 = b[1] * radians
  const dLat = (b[1] - a[1]) * radians, dLon = (b[0] - a[0]) * radians
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2
  return 6371.0088 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)))
}
function greatCirclePath(points: MeasurePoint[]) {
  const radians = Math.PI / 180
  const path: MeasurePoint[] = []
  for (let segment = 1; segment < points.length; segment++) {
    const [lon1, lat1] = points[segment - 1], [lon2, lat2] = points[segment]
    const phi1 = lat1 * radians, lambda1 = lon1 * radians, phi2 = lat2 * radians, lambda2 = lon2 * radians
    const delta = Math.acos(Math.max(-1, Math.min(1, Math.sin(phi1) * Math.sin(phi2) + Math.cos(phi1) * Math.cos(phi2) * Math.cos(lambda2 - lambda1))))
    const steps = Math.max(12, Math.ceil(delta * 24))
    for (let step = segment === 1 ? 0 : 1; step <= steps; step++) {
      const fraction = step / steps
      if (delta < 1e-8) { path.push([lon1 + (lon2 - lon1) * fraction, lat1 + (lat2 - lat1) * fraction]); continue }
      const startWeight = Math.sin((1 - fraction) * delta) / Math.sin(delta)
      const endWeight = Math.sin(fraction * delta) / Math.sin(delta)
      const x = startWeight * Math.cos(phi1) * Math.cos(lambda1) + endWeight * Math.cos(phi2) * Math.cos(lambda2)
      const y = startWeight * Math.cos(phi1) * Math.sin(lambda1) + endWeight * Math.cos(phi2) * Math.sin(lambda2)
      const z = startWeight * Math.sin(phi1) + endWeight * Math.sin(phi2)
      path.push([Math.atan2(y, x) / radians, Math.atan2(z, Math.hypot(x, y)) / radians])
    }
  }
  return path
}
function createMeasureFlagIcon(map: MapLibreMap) {
  if (map.hasImage('atlas-measure-flag')) return
  const canvas = document.createElement('canvas')
  canvas.width = 56; canvas.height = 80
  const context = canvas.getContext('2d')
  if (!context) return
  context.lineJoin = 'round'
  context.strokeStyle = '#10231d'; context.lineWidth = 8
  context.beginPath(); context.moveTo(13, 7); context.lineTo(13, 76); context.stroke()
  context.strokeStyle = '#d9fff1'; context.lineWidth = 4
  context.beginPath(); context.moveTo(13, 7); context.lineTo(13, 76); context.stroke()
  context.fillStyle = '#d9fff1'
  context.beginPath(); context.ellipse(13, 77, 8, 2, 0, 0, Math.PI * 2); context.fill()
  context.fillStyle = '#10231d'
  context.beginPath(); context.moveTo(13, 7); context.quadraticCurveTo(15, 4, 20, 7); context.lineTo(52, 24); context.quadraticCurveTo(58, 27, 52, 31); context.lineTo(14, 49); context.closePath(); context.fill()
  context.fillStyle = '#67e3b5'
  context.beginPath(); context.moveTo(15, 10); context.quadraticCurveTo(17, 8, 20, 10); context.lineTo(50, 25); context.quadraticCurveTo(54, 27, 50, 29); context.lineTo(16, 45); context.closePath(); context.fill()
  map.addImage('atlas-measure-flag', context.getImageData(0, 0, canvas.width, canvas.height), { pixelRatio: 2 })
}
function colorForCategory(category: string, customColors: Record<string,string> = {}) {
  if (customColors[category]) return customColors[category]
  if (categoryColors[category]) return categoryColors[category]
  let hash = 0
  for (const char of category) hash = (hash * 31 + char.charCodeAt(0)) | 0
  return extraCategoryColors[Math.abs(hash) % extraCategoryColors.length]
}
function load(storage:WorkspaceStorage): AtlasData {
  try {
    const saved = JSON.parse(storage.getItem('world-atlas-v1') || '{}')
    const rawCategories = Array.isArray(saved.categories) ? saved.categories.filter((value: unknown): value is string => typeof value === 'string' && Boolean(value.trim())) : []
    const normalizeCategory = normalizeCategoryName
    const savedOrder = Array.isArray(saved.dockOrder) ? saved.dockOrder.filter((key: unknown): key is string => typeof key === 'string' && keys.includes(key)) : []
    const dockOrder = notesDockOrder(savedOrder,keys)
    const savedActionOrder = Array.isArray(saved.dockActionOrder) ? saved.dockActionOrder.filter((key: unknown): key is string => typeof key === 'string' && dockActions.includes(key)) : []
    const legacyActionOrder = ['import', 'export', 'expand', 'collapse', 'measure', 'select', 'layers', 'locate', 'fullscreen']
    const dockActionOrder = savedActionOrder.join('|') === legacyActionOrder.join('|') ? dockActions : [...savedActionOrder, ...dockActions.filter(key => !savedActionOrder.includes(key))]
    const places: Place[] = Array.isArray(saved.places) ? saved.places.filter((place: unknown) => Boolean(place && typeof place === 'object')).map((place: any) => inlineLegacyNoteTitle({ ...place, category: normalizeCategory(place.category) })) : []
    if (Array.isArray(saved.places) && saved.places.some((place:any) => typeof place?.noteTitle === 'string' && Boolean(place.noteTitle.trim()))) {
      try { storage.setItem('world-atlas-v1', JSON.stringify({ ...saved, places })) } catch { /* In-memory migration still keeps the text available. */ }
    }
    const deletedCategories = Array.isArray(saved.deletedCategories) ? [...new Set(saved.deletedCategories.filter((value: unknown): value is string => typeof value === 'string' && Boolean(value.trim())).map(normalizeCategory))] : []
    const isDeletedCategory = (category: string) => deletedCategories.includes(category)
    const lockedCategories = [...new Set([...categories.filter(category => !isDeletedCategory(category)), ...(Array.isArray(saved.lockedCategories) ? saved.lockedCategories.filter((value: unknown): value is string => typeof value === 'string' && Boolean(value.trim())).map(normalizeCategory) : [])])].filter((category: string) => !isDeletedCategory(category))
    const savedCategories = rawCategories.map(normalizeCategory).filter((category: string) => !isDeletedCategory(category))
    const observedCategories = places.map(place => place.category)
    const categoryColors = { ...(saved.categoryColors || {}) }
    // Display labels from older English saves are aliases, not user categories.
    // Never let their custom colors override the canonical built-in colors.
    for (const savedName of Object.keys(categoryColors)) {
      const canonicalName = normalizeCategory(savedName)
      if (canonicalName !== savedName) {
        if (!categories.includes(canonicalName) && !categoryColors[canonicalName]) categoryColors[canonicalName] = categoryColors[savedName]
        delete categoryColors[savedName]
      }
    }
    const activeCategories = [...new Set([...lockedCategories, ...savedCategories, ...observedCategories])]
    const savedCategory = normalizeCategory(saved.category ?? defaults.category)
    const savedDockHeight=saved.dockHeight===226?defaults.dockHeight:Number(saved.dockHeight??defaults.dockHeight)
    const dockHeight=Math.max(220,Math.min(Math.round(window.innerHeight*.6),savedDockHeight))
    return { ...defaults, ...saved, dockHeight, category: activeCategories.includes(savedCategory) ? savedCategory : activeCategories[0] || defaults.category, places, categoryColors, dockTab: keys.includes(saved.dockTab) ? saved.dockTab : defaults.dockTab, dockOrder, dockActionOrder, categories: activeCategories, lockedCategories, deletedCategories, tableColumns: Array.isArray(saved.tableColumns) ? saved.tableColumns : defaultTableColumns }
  } catch { return defaults }
}

function formatRating(score: number, language: 'ru' | 'en') {
  return Number(score).toLocaleString(language === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: 2 })
}

function RatingControl({ value, onChange, language }: { value: number; onChange: (score: number) => void; language: 'ru' | 'en' }) {
  const [inputValue, setInputValue] = useState(String(value))
  const [dragging, setDragging] = useState(false)
  const stars = useRef<HTMLDivElement>(null)
  const pointerId = useRef<number | null>(null)
  const lastPointerValue = useRef<number | null>(null)
  const currentValue = useRef(value)
  currentValue.current = value

  useEffect(() => setInputValue(String(value)), [value])

  const stopDragging = () => {
    const activePointer = pointerId.current
    if (activePointer === null) return
    pointerId.current = null
    lastPointerValue.current = null
    setDragging(false)
    if (stars.current?.hasPointerCapture(activePointer)) {
      stars.current.releasePointerCapture(activePointer)
    }
  }

  useEffect(() => {
    window.addEventListener('blur', stopDragging)
    return () => window.removeEventListener('blur', stopDragging)
  }, [])

  const updateFromPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    const score = Math.max(0, Math.min(10, Math.ceil((event.clientX - bounds.left) / bounds.width * 10)))
    if (score === lastPointerValue.current) return
    lastPointerValue.current = score
    onChange(score)
  }

  const commitInput = () => {
    const parsed = Number(inputValue.trim().replace(',', '.'))
    if (!inputValue.trim() || !Number.isFinite(parsed)) {
      setInputValue(String(value))
      return
    }
    const score = Math.round(Math.max(0, Math.min(10, parsed)) * 100) / 100
    onChange(score)
    setInputValue(String(score))
  }
  const label = (score: number) => language === 'ru'
    ? 'Оценка ' + formatRating(score, language) + ' из 10'
    : 'Rating ' + formatRating(score, language) + ' out of 10'

  return <div className="rating-control" aria-label={label(value)}>
    <div
      ref={stars}
      className={'rating-stars' + (dragging ? ' is-dragging' : '')}
      role="slider"
      tabIndex={0}
      aria-label={language === 'ru' ? 'Оценка звёздами' : 'Star rating'}
      aria-valuemin={0}
      aria-valuemax={10}
      aria-valuenow={value}
      aria-valuetext={label(value)}
      aria-orientation="horizontal"
      onPointerDown={event => {
        if (event.button !== 0) return
        event.preventDefault()
        event.currentTarget.focus({ preventScroll: true })
        event.currentTarget.setPointerCapture(event.pointerId)
        pointerId.current = event.pointerId
        lastPointerValue.current = null
        setDragging(true)
        updateFromPointer(event)
      }}
      onPointerMove={event => {
        if (pointerId.current !== event.pointerId) return
        if (!(event.buttons & 1)) {
          stopDragging()
          return
        }
        updateFromPointer(event)
      }}
      onPointerUp={event => {
        if (pointerId.current !== event.pointerId) return
        updateFromPointer(event)
        stopDragging()
      }}
      onPointerCancel={stopDragging}
      onLostPointerCapture={stopDragging}
      onKeyDown={event => {
        let score = currentValue.current
        switch (event.key) {
          case 'ArrowRight':
          case 'ArrowUp': score = Math.min(10, score + 1); break
          case 'ArrowLeft':
          case 'ArrowDown': score = Math.max(0, score - 1); break
          case 'Home': score = 0; break
          case 'End': score = 10; break
          default: return
        }
        event.preventDefault()
        onChange(Math.round(score * 100) / 100)
      }}
    >
      {[0, 1, 2, 3, 4].map(index => {
        const fill = Math.max(0, Math.min(1, value / 2 - index))
        return <button
          key={index}
          type="button"
          className="rating-star-button"
          tabIndex={-1}
          aria-hidden="true"
          title={label((index + 1) * 2)}
          onClick={event => { if (event.detail === 0) onChange((index + 1) * 2) }}
        ><span className="rating-star">
          <Star size={15}/>
          {fill > 0 && <Star className="rating-star-fill" size={15} style={{ clipPath: 'inset(0 ' + (100 - fill * 100) + '% 0 0)' }}/>}
        </span></button>
      })}
    </div>
    <label className="rating-number">
      <input
        type="number"
        aria-label={language === 'ru' ? 'Своя оценка от 0 до 10' : 'Custom rating from 0 to 10'}
        min="0" max="10" step="0.01"
        value={inputValue}
        onChange={event => setInputValue(event.target.value)}
        onBlur={commitInput}
        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
      /><span>/10</span>
    </label>
  </div>
}

export default function App() {
  const workspace=useWorkspace(),storage=workspace.storage
  const alive=useRef(true),apiReadyRef=useRef(false)
  const [data, setData] = useState<AtlasData>(()=>load(storage))
  const [recordPlaceId,setRecordPlaceId]=useState<string|null>(()=>{try{return storage.getItem('world-atlas-record-selection')}catch{return null}})
  const [dockMaximized, setDockMaximized] = useState(()=>storage.getItem('world-atlas-dock-maximized')==='true')
  const dockRestore = useRef<{ dockHeight: number; dockOpen: boolean } | null>(dockMaximized?{dockHeight:data.dockHeight,dockOpen:data.dockOpen}:null)
  const dockExpanded = data.dockOpen || dockMaximized
  const [draggedDockTab, setDraggedDockTab] = useState<string | null>(null)
  const [draggedDockAction, setDraggedDockAction] = useState<string | null>(null)
  const [tableSearch, setTableSearch] = useState('')
  const [tableCategory, setTableCategory] = useState('')
  const [tableRating, setTableRating] = useState('')
  const [tableSort, setTableSort] = useState('name-asc')
  const [tableSelectedIds, setTableSelectedIds] = useState<string[]>([])
  const [tableColumnsOpen, setTableColumnsOpen] = useState(false)
  const [customColumnDraft, setCustomColumnDraft] = useState('')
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
  const dataRef = useRef(data)
  dataRef.current = data
  const [countrySelection, setCountrySelection] = useState<{code:string;lon:number;lat:number} | null>(null)
  const countrySelectionRef = useRef(countrySelection)
  countrySelectionRef.current = countrySelection
  const countrySheetRef = useRef<HTMLElement>(null)
  const dockRef = useRef<HTMLDivElement>(null)
  const [compareRequest, setCompareRequest] = useState<string | null>(null)
  const activeMapRef = useRef<MapLibreMap | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const [measureActive, setMeasureActive] = useState(false)
  const [measurePoints, setMeasurePoints] = useState<MeasurePoint[]>([])
  const [mapSelectionMode, setMapSelectionMode] = useState(false)
  const [mapSelectionIds, setMapSelectionIds] = useState<string[]>([])
  const [mapSelectionBox, setMapSelectionBox] = useState<{left:number;top:number;width:number;height:number}|null>(null)
  const [mapError, setMapError] = useState('')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<any[]>([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState(false)
  const [activeResult, setActiveResult] = useState(-1)
  const [coords, setCoords] = useState({ lon: 33.6, lat: -0.9 })
  const [openPlaceCardIds, setOpenPlaceCardIds] = useState<string[]>([])
  const placeCardsRailRef = useRef<HTMLDivElement>(null)
  const overviewLayoutRef = useRef(workspace.graphLayout)
  const [showLayers, setShowLayers] = useState(false)
  const [showMapCredits, setShowMapCredits] = useState(false)
  const [showEditor, setShowEditor] = useState(false)
  const [placeLookupPending, setPlaceLookupPending] = useState(false)
  const [draft, setDraft] = useState<Partial<Place>>({})
  const [notice, setNotice] = useState('')
  const [layers, setLayers] = useState(() => {
    try { return { borders: true, labels: true, currents: true, markers: true, grid: false, conflicts: true, ...JSON.parse(storage.getItem('world-atlas-map-layers') || '{}') } }
    catch { return { borders: true, labels: true, currents: true, markers: true, grid: false, conflicts: true } }
  })
  const [conflicts, setConflicts] = useState<{ updatedAt: string; features: any[]; error?: string }>({ updatedAt: '', features: [] })
  const [conflictsBusy, setConflictsBusy] = useState(false)
  const [selectedConflict, setSelectedConflict] = useState<any>(null)
  const mapNode = useRef<HTMLDivElement>(null)
  useMapViewport(map, mapNode, dockRef, countrySheetRef, Boolean(countrySelection), dockMaximized ? -1 : data.dockOpen ? data.dockHeight : 57)
  const importNode = useRef<HTMLInputElement>(null)
  const debounce = useRef<number | undefined>(undefined)
  const searchAbort = useRef<AbortController | null>(null)
  const searchSequence = useRef(0)
  const editToken = useRef(0)
  const lastCoordsUpdate = useRef(0)
  const hoveredCountryCode = useRef<string | null>(null)
  const mapDragActive = useRef(false)
  const measureActiveRef = useRef(false)
  const mapSelectionModeRef = useRef(false)
  const mapSelectionStart = useRef<{pointerId:number;clientX:number;clientY:number;x:number;y:number;shift:boolean}|null>(null)
  const mapView = useRef(readWorkspaceCamera(storage))
  const t = (ru: string, en: string) => data.language === 'ru' ? ru : en
  const categoryLabel = (value: string) => data.language === 'ru' ? (value === 'Свои' ? 'Свои места' : value) : ({ 'Хочу переехать':'Move here', 'Рассматриваю':'Considering', 'Отпало':'Not interested', 'Был':'Visited', 'Свои':'Custom' }[value] || value)
  // Include categories used by saved places even if they are missing from old/imported category lists.
  const availableCategories = [...new Set([...(data.categories?.length ? data.categories : categories), ...data.places.map(place => place.category).filter(Boolean)])]
  const comparisonCountryMap = new Map<string,{code:string;name:string;category:string;favorite:boolean}>()
  for(const place of data.places){
    const country=place.country||place.name
    const code=countryFlagCode(country)
    if(!code)continue
    const previous=comparisonCountryMap.get(code)
    comparisonCountryMap.set(code,{code,name:localizedCountryName(country,data.language)||country,category:place.favorite&&!previous?.favorite?place.category:previous?.category||place.category,favorite:Boolean(previous?.favorite||place.favorite)})
  }
  const comparisonCandidates=[...comparisonCountryMap.values()]
  const categoryPlaceCounts = Object.fromEntries(availableCategories.map(category => [category,data.places.filter(place => place.category === category).length])) as Record<string,number>
  const configuredTableColumns = data.tableColumns?.length ? data.tableColumns : defaultTableColumns
  const visibleTableColumns = configuredTableColumns.filter(column => column.visible)
  const measuredDistanceKm = measurePoints.slice(1).reduce((sum, point, index) => sum + distanceKm(measurePoints[index], point), 0)
  const formatMeasuredDistance = (km: number) => km < 1 ? `${Math.round(km * 1000).toLocaleString(data.language === 'ru' ? 'ru-RU' : 'en-US')} ${t('м','m')}` : `${km.toLocaleString(data.language === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: km < 100 ? 2 : 1 })} km`
  const tabLabel = (value: string) => data.language === 'ru'
    ? ({ 'Легенда':'Отметки' }[value] || value)
    : ({ 'Обзор':'Overview', 'Избранное':'Favorites', 'Записи':'Notes', 'Легенда':'Tags', 'Таблица':'Table', 'Сравнение':'Compare', 'Графики':'Charts', 'Рабочие пространства':'Workspaces' }[value] || value)
  const favoritePlaces = data.places.filter(place => place.favorite)
  const favoriteCategoryGroups = availableCategories.map(category => ({ category, color:colorForCategory(category,data.categoryColors), places:favoritePlaces.filter(place => place.category === category) }))
  useEffect(() => {
    setOpenPlaceCardIds(current => {
      const valid = current.filter(id => data.places.some(place => place.id === id))
      if (data.selected && data.places.some(place => place.id === data.selected) && !valid.includes(data.selected)) valid.push(data.selected)
      return valid.length === current.length && valid.every((id, index) => id === current[index]) ? current : valid
    })
  }, [data.selected, data.places])
  useEffect(() => { if (data.selected) setCountrySelection(null) }, [data.selected])
  useEffect(() => {
    const rail = placeCardsRailRef.current
    if (rail) rail.scrollTo({ left: rail.scrollWidth, behavior: 'smooth' })
  }, [openPlaceCardIds.length])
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
  const refreshConflicts = useCallback(async () => {
    setConflictsBusy(true)
    try {
      const response = await fetch('/api/conflicts', { cache: 'no-store' })
      const json = await response.json()
      if (!response.ok) throw new Error(json.detail || json.error || `HTTP ${response.status}`)
      setConflicts(json)
    } catch (error) { setConflicts(old => ({ ...old, error: String(error) })) }
    finally { setConflictsBusy(false) }
  }, [])
  const visitedCount = data.places.length
  const overviewPlaces = useMemo(() => data.places.filter(place => !placeNameLabel(place) && Boolean(place.country.trim())), [data.places])
  const overviewCount = overviewPlaces.length
  const selectedCount = overviewPlaces.filter(p => p.favorite).length
  const avgScore = overviewPlaces.length ? (overviewPlaces.reduce((a, p) => a + p.score, 0) / overviewPlaces.length).toFixed(1) : String.fromCharCode(0x2014)
  const tableRows = useMemo(() => {
    const query = normalizeSearchText(tableSearch)
    return data.places.filter(place => {
      const matchesQuery = !query || normalizeSearchText(`${place.name} ${place.country}`).includes(query)
      const matchesCategory = !tableCategory || place.category === tableCategory
      const matchesRating = !tableRating || place.score >= Number(tableRating)
      return matchesQuery && matchesCategory && matchesRating
    }).sort((a, b) => {
      if (tableSort === 'rating-desc') return b.score - a.score || a.name.localeCompare(b.name, data.language)
      if (tableSort === 'rating-asc') return a.score - b.score || a.name.localeCompare(b.name, data.language)
      if (tableSort === 'name-desc') return b.name.localeCompare(a.name, data.language)
      return a.name.localeCompare(b.name, data.language)
    })
  }, [data.places, data.language, tableSearch, tableCategory, tableRating, tableSort])

  const save = useCallback((patch: Partial<AtlasData>) => setData(old => {
    const next = { ...old, ...patch }
    storage.setItem('world-atlas-v1', JSON.stringify(next))
    return next
  }), [])
  useEffect(()=>{
    const resize=()=>{const ceiling=Math.max(220,Math.floor(window.innerHeight*.6));if(dataRef.current.dockHeight>ceiling)save({dockHeight:ceiling})}
    window.addEventListener('resize',resize)
    return()=>window.removeEventListener('resize',resize)
  },[save])
  const selectRecord=useCallback((id:string)=>{setRecordPlaceId(id);try{storage.setItem('world-atlas-record-selection',id)}catch{}},[])
  const openCountryRecord=useCallback((place:Place)=>{selectRecord(place.id);save({dockTab:'Записи',dockOpen:true})},[save,selectRecord])
  const toggleFavorite = useCallback((placeId:string) => {
    const place=data.places.find(item=>item.id===placeId)
    if(place&&!place.favorite){const code=countryFlagCode(place.country||place.name);if(code)window.dispatchEvent(new CustomEvent('world-atlas:compare-country',{detail:{code}}))}
    setData(old => {
      const next = { ...old, places:old.places.map(item => item.id === placeId ? { ...item, favorite:!item.favorite } : item) }
      storage.setItem('world-atlas-v1', JSON.stringify(next))
      return next
    })
  }, [data.places])
  const highlightComparisonCountry=useCallback((code:string|null)=>{
    const current=hoveredCountryCode.current
    try{
      if(current&&map?.getSource('atlas-country-hover'))map.setFeatureState({source:'atlas-country-hover',id:current},{hover:false})
      if(code&&map?.getSource('atlas-country-hover'))map.setFeatureState({source:'atlas-country-hover',id:code},{hover:true})
    }catch{}
    hoveredCountryCode.current=code
  },[map])
  useEffect(() => {
    if (!map || !mapReady || !countrySelection) return
    const code = countrySelection.code
    const highlight = () => {
      if (map.getSource('atlas-country-hover')) map.setFeatureState({source:'atlas-country-hover',id:code},{selected:true})
    }
    highlight(); map.once('idle', highlight)
    return () => {
      map.off('idle',highlight)
      try { if (map.getSource('atlas-country-hover')) map.setFeatureState({source:'atlas-country-hover',id:code},{selected:false}) } catch {}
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
    if (dockMaximized && ['locate','measure','layers'].includes(action)) toggleDockMaximized()
    if (action === 'import') importNode.current?.click()
    else if (action === 'export') exportAtlas()
    else if (action === 'pin') save({ pinned: !data.pinned })
    else if (action === 'expand') { setDockMaximized(false); dockRestore.current = null; save({ dockOpen:true, dockHeight: data.dockHeight > 340 ? 236 : Math.round(Math.min(window.innerHeight * .6, 450)) }) }
    else if (action === 'collapse') { setDockMaximized(false); dockRestore.current = null; save({ dockOpen: !dockExpanded }) }
    else if (action === 'favorites') save({ dockTab: 'Избранное', dockOpen: true })
    else if (action === 'compare') save({ dockTab: 'Сравнение', dockOpen: true })
    else if (action === 'measure') {
      const next = !measureActiveRef.current
      measureActiveRef.current = next
      setMeasureActive(next)
      if (next) { mapSelectionModeRef.current = false; setMapSelectionMode(false); setMapSelectionBox(null) }
      if (next) { setMeasurePoints([]); setSelectedConflict(null); save({ selected: null }) }
    }
    else if (action === 'select') {
      const next = !mapSelectionModeRef.current
      mapSelectionModeRef.current = next
      setMapSelectionMode(next)
      setMapSelectionBox(null)
      if (next) { measureActiveRef.current = false; setMeasureActive(false); setMeasurePoints([]) }
    }
    else if (action === 'layers') setShowLayers(value => !value)
    else if (action === 'locate') map?.fitBounds([[-168,-54],[180,76]],{padding:60,duration:1200})
    else if (action === 'fullscreen') toggleDockMaximized()
  }

  useEffect(() => {
    const controller=new AbortController()
    fetch(workspacePlacesUrl(workspace.current.id),{signal:controller.signal}).then(r => { if (!r.ok) throw new Error('API unavailable'); return r.json() }).then((remote: Place[]) => {
      if(controller.signal.aborted)return
      if (storage.getItem('world-atlas-v1')===null && Array.isArray(remote) && remote.length > 0) {
        const next = { ...load(storage), places: remote.map(inlineLegacyNoteTitle) }
        storage.setItem('world-atlas-v1', JSON.stringify(next)); setData(next)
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
      if(apiReadyRef.current)void saveWorkspacePlaces(workspace.current.id,dataRef.current.places).catch(()=>{})
    }
  },[])
  useEffect(()=>{storage.setItem('world-atlas-dock-maximized',String(dockMaximized))},[dockMaximized])
  useEffect(()=>{
    const refresh=(event:Event)=>{if((event as CustomEvent).detail?.id===workspace.current.id)setData(load(storage))}
    window.addEventListener('world-atlas:workspace-data',refresh)
    return()=>window.removeEventListener('world-atlas:workspace-data',refresh)
  },[])
  useEffect(() => { storage.setItem('world-atlas-map-layers', JSON.stringify(layers)) }, [layers])
  useEffect(() => {
    void refreshConflicts()
    const timer = window.setInterval(() => void refreshConflicts(), 15 * 60_000)
    return () => window.clearInterval(timer)
  }, [refreshConflicts])
  useEffect(() => {
    if (!apiReady) return
    const timer = window.setTimeout(() => { void saveWorkspacePlaces(workspace.current.id,data.places).catch(()=>{}) }, 300)
    return () => window.clearTimeout(timer)
  }, [data.places, apiReady])

  useEffect(() => {
    if (!mapNode.current) return
    const instance = new maplibregl.Map({
      container: mapNode.current,
      style: data.theme === 'Тёмная'
        ? 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'
        : 'https://tiles.openfreemap.org/styles/liberty',
      center: mapView.current?.center || [33.6, -0.9], zoom: mapView.current?.zoom ?? 2.2, bearing: mapView.current?.bearing || 0, pitch: mapView.current?.pitch || 0,
      attributionControl: false, renderWorldCopies: true, maxPitch: 70,
      minZoom: 0, clickTolerance: 5,
      fadeDuration: 0, pixelRatio: Math.min(window.devicePixelRatio || 1, 2), maxTileCacheZoomLevels: 4,
    })
    activeMapRef.current = instance
    const rememberCamera=()=>{
      const camera={center:instance.getCenter().toArray() as [number,number],zoom:instance.getZoom(),bearing:instance.getBearing(),pitch:instance.getPitch()}
      mapView.current=camera
      try{storage.setItem('world-atlas-map-camera',JSON.stringify(camera))}catch{}
    }
    instance.on('moveend',rememberCamera)
    hoveredCountryCode.current = null
    instance.scrollZoom.setWheelZoomRate(1 / 600)
    instance.scrollZoom.setZoomRate(1 / 120)
    let clickTimer: number | undefined
    const cancelClick = () => { window.clearTimeout(clickTimer); clickTimer = undefined }
    instance.on('dblclick', cancelClick)
    instance.on('zoomstart', cancelClick)
    let lastMarineDedupeKey = ''
    const refreshMarineLabels = () => {
      if (!instance.getSource('atlas-marine-labels') || !instance.isSourceLoaded('openmaptiles')) return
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
    instance.on('idle', refreshMarineLabels)
    instance.on('error', e => {
      const message = e.error?.message || 'Не удалось загрузить слой карты'
      setMapError(message)
      console.error('[World Atlas map]', e.error || e)
    })
    instance.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-right')
    instance.on('style.load', () => {
      try { instance.setProjection({ type: data.projection as any }) } catch {}
      applyMapLanguage(instance, data.language)
    })
    instance.on('load', () => {
      setMapReady(true)
      setMapError('')
      try {
        void import('./data/country-boundaries.json').then(({default: world}) => {
          if (activeMapRef.current !== instance || !instance.getStyle() || instance.getSource('atlas-country-hover')) return
          instance.addSource('atlas-country-hover', { type: 'geojson', data: world as any, promoteId: 'iso_a2' })
          const firstSymbol = instance.getStyle().layers.find(layer => layer.type === 'symbol')?.id
          instance.addLayer({ id: 'atlas-country-hit', type: 'fill', source: 'atlas-country-hover', paint: { 'fill-color': '#65d9ac', 'fill-opacity': 0.001 } }, firstSymbol)
          instance.addLayer({ id: 'atlas-country-hover-fill', type: 'fill', source: 'atlas-country-hover', paint: {
            'fill-color': '#65d9ac',
            'fill-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.2, 0],
            'fill-outline-color': ['case', ['boolean', ['feature-state', 'hover'], false], '#65d9ac', 'rgba(0,0,0,0)'],
          } }, firstSymbol)
          instance.addLayer({ id: 'atlas-country-selected-fill', type: 'fill', source: 'atlas-country-hover', paint: {
            'fill-color': '#65d9ac', 'fill-opacity': ['case', ['boolean', ['feature-state', 'selected'], false], 0.12, 0],
          } }, firstSymbol)
          instance.addLayer({ id: 'atlas-country-selected-outline', type: 'line', source: 'atlas-country-hover', paint: {
            'line-color': '#65d9ac', 'line-width': 2, 'line-opacity': ['case', ['boolean', ['feature-state', 'selected'], false], 0.95, 0],
          } }, firstSymbol)
          const selected = countrySelectionRef.current
          if (selected) instance.setFeatureState({source:'atlas-country-hover', id:selected.code}, {selected:true})
        }).catch(() => {})
        instance.addSource('atlas-pins', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
        instance.addLayer({ id: 'atlas-pin-dots', type: 'symbol', source: 'atlas-pins', filter: ['==', ['get', 'favorite'], false], layout: { 'icon-image': ['get', 'markIcon'], 'icon-size': ['case', ['boolean', ['get', 'selected'], false], 1.1, 1], 'icon-anchor': 'bottom', 'icon-offset': [0,4], 'icon-allow-overlap': true, 'icon-ignore-placement': true } })
        instance.addLayer({ id: 'atlas-pin-favorites', type: 'symbol', source: 'atlas-pins', filter: ['==', ['get', 'favorite'], true], layout: { 'text-field': '★', 'text-size': ['case', ['boolean', ['get', 'selected'], false], 21, 18], 'text-font': ['Noto Sans Regular'], 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': ['get', 'color'], 'text-halo-color': ['case', ['boolean', ['get', 'selected'], false], '#e9fff5', '#10151b'], 'text-halo-width': ['case', ['boolean', ['get', 'selected'], false], 2.5, 1.5] } })
        instance.addLayer({ id: 'atlas-pin-labels', type: 'symbol', source: 'atlas-pins', layout: { 'text-field': ['get', 'name'], 'text-size': 12, 'text-offset': [0, 1.55], 'text-font': ['Noto Sans Regular'] }, paint: { 'text-color': '#f7f6ef', 'text-halo-color': '#10151b', 'text-halo-width': 1.5 } })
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
              'text-field': ['coalesce', ['get', 'name:' + data.language], ['get', data.language === 'en' ? 'name_en' : 'name_ru'], ['get', 'name']],
              'text-font': ['Noto Sans Italic'],
              'text-size': ['interpolate', ['linear'], ['zoom'], 2, 10, 6, 13, 10, 15],
              'text-max-width': 8,
              'text-letter-spacing': 0.08,
            },
            paint: { 'text-color': '#56798d', 'text-halo-color': '#dcebf0', 'text-halo-width': 1.1, 'text-opacity': 0.92 },
          })
        }
        if (data.theme === 'Политическая') {
          instance.addSource('atlas-conflicts', { type: 'geojson', data: { type: 'FeatureCollection', features: conflicts.features }, cluster: true, clusterMaxZoom: 3, clusterRadius: 42 })
          instance.addLayer({ id: 'atlas-conflict-clusters', type: 'circle', source: 'atlas-conflicts', filter: ['has', 'point_count'], paint: { 'circle-radius': ['step', ['get', 'point_count'], 13, 20, 17, 100, 22], 'circle-color': '#e85e66', 'circle-opacity': 0.82, 'circle-stroke-color': '#fff0e9', 'circle-stroke-width': 1.3 } })
          instance.addLayer({ id: 'atlas-conflict-cluster-count', type: 'symbol', source: 'atlas-conflicts', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 10, 'text-font': ['Noto Sans Regular'] }, paint: { 'text-color': '#fff', 'text-halo-color': '#6b2228', 'text-halo-width': 0.8 } })
          instance.addLayer({ id: 'atlas-conflict-points', type: 'circle', source: 'atlas-conflicts', filter: ['!', ['has', 'point_count']], paint: { 'circle-radius': ['interpolate', ['linear'], ['get', 'count'], 1, 4, 20, 8], 'circle-color': '#f07171', 'circle-opacity': 0.88, 'circle-stroke-color': '#fff0e9', 'circle-stroke-width': 1.2 } })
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
      } catch { /* style can be temporarily unavailable offline */ }
      syncPins(instance, data.places, data.categoryColors, mapSelectionIds, data.language)
    })
    instance.on('mousemove', e => {
      const lon = normalizeLongitude(e.lngLat.lng), lat = e.lngLat.lat
      const hoverFeature = instance.getLayer('atlas-country-hit') ? instance.queryRenderedFeatures(e.point, { layers: ['atlas-country-hit'] })[0] : undefined
      const nextCountryCode = String(hoverFeature?.properties?.iso_a2 || '') || null
      if (nextCountryCode !== hoveredCountryCode.current) {
        if (hoveredCountryCode.current) instance.setFeatureState({ source: 'atlas-country-hover', id: hoveredCountryCode.current }, { hover: false })
        if (nextCountryCode) instance.setFeatureState({ source: 'atlas-country-hover', id: nextCountryCode }, { hover: true })
        hoveredCountryCode.current = nextCountryCode
      }
      instance.getCanvas().style.cursor = mapDragActive.current ? 'grabbing' : mapSelectionModeRef.current || measureActiveRef.current ? 'crosshair' : nextCountryCode ? 'pointer' : 'grab'
      if (performance.now() - lastCoordsUpdate.current > 200) {
        lastCoordsUpdate.current = performance.now()
        setCoords({ lon, lat })
      }
    })
    instance.on('dragstart', () => { cancelClick(); mapDragActive.current = true; instance.getCanvas().style.cursor = 'grabbing' })
    instance.on('dragend', () => { mapDragActive.current = false; instance.getCanvas().style.cursor = mapSelectionModeRef.current || measureActiveRef.current ? 'crosshair' : hoveredCountryCode.current ? 'pointer' : 'grab' })
    instance.on('mouseout', () => {
      if (hoveredCountryCode.current) instance.setFeatureState({ source: 'atlas-country-hover', id: hoveredCountryCode.current }, { hover: false })
      hoveredCountryCode.current = null
      if (!mapDragActive.current) instance.getCanvas().style.cursor = mapSelectionModeRef.current || measureActiveRef.current ? 'crosshair' : 'grab'
    })
    instance.on('click', e => {
      if (mapSelectionModeRef.current) return
      if (measureActiveRef.current) {
        const point: MeasurePoint = [normalizeLongitude(e.lngLat.lng), e.lngLat.lat]
        setMeasurePoints(points => [...points, point])
        setSelectedConflict(null)
        save({ selected: null })
        return
      }
      cancelClick()
      if (e.originalEvent.detail > 1) return
      clickTimer = window.setTimeout(() => {
      if (activeMapRef.current !== instance || mapDragActive.current) return
      const cluster = instance.getLayer('atlas-conflict-clusters') ? instance.queryRenderedFeatures(e.point, { layers: ['atlas-conflict-clusters'] })[0] : undefined
      if (cluster?.properties?.cluster_id !== undefined) {
        const source = instance.getSource('atlas-conflicts') as maplibregl.GeoJSONSource
        void source.getClusterExpansionZoom(Number(cluster.properties.cluster_id)).then(zoom => instance.easeTo({ center: (cluster.geometry as any).coordinates, zoom, duration: 500 })).catch(() => {})
        return
      }
      const conflict = instance.getLayer('atlas-conflict-points') ? instance.queryRenderedFeatures(e.point, { layers: ['atlas-conflict-points'] })[0] : undefined
      if (conflict?.properties) { setSelectedConflict(conflict.properties); return }
      const found = instance.queryRenderedFeatures(e.point, { layers: ['atlas-pin-dots','atlas-pin-favorites'] })[0]
      if (found?.properties?.id) {
        const place = dataRef.current.places.find(item => item.id === String(found.properties.id))
        const code = place && !placeNameLabel(place) ? countryCodeFromName(place.country) : ''
        if (place && code) openCountry(code, place.lon, place.lat)
        else { setCountrySelection(null); save({ selected: String(found.properties.id) }) }
        return
      }
      const activeLanguage = languageRef.current
      const countryFeature = instance.getLayer('atlas-country-hit') ? instance.queryRenderedFeatures(e.point, { layers: ['atlas-country-hit'] })[0] : undefined
      const clickedLabel = instance.queryRenderedFeatures(e.point).find(feature => feature.layer.type === 'symbol' && !feature.layer.id.startsWith('atlas-') && mapFeatureName(feature.properties, activeLanguage))
      const p = clickedLabel?.properties
      const clickedName = mapFeatureName(p, activeLanguage)
      const countryProperties = countryFeature?.properties
      const polygonCountryName = localizedCountryFromCode(countryProperties?.iso_a2, activeLanguage) || String(countryProperties?.[`name_${activeLanguage}`] || countryProperties?.name_en || countryProperties?.name_ru || '')
      const clickedCountry = countryFromMapProperties(p, activeLanguage, clickedName) || polygonCountryName
      const countryLabel = isCountryMapLabel(p, clickedName, activeLanguage) || (!clickedName && Boolean(countryFeature))
      if (countryLabel) {
        const code = countryCodeFromName(clickedCountry || clickedName) || String(countryProperties?.iso_a2 || '')
        if (code) { openCountry(code, e.lngLat.lng, e.lngLat.lat); return }
      }
      const nameAliases = [p?.['name:en'],p?.name_en,p?.['name:ru'],p?.name_ru,p?.name].filter((name:any) => typeof name === 'string' && name.trim()) as string[]
      void startDraftAt(e.lngLat.lng, e.lngLat.lat, countryLabel ? '' : clickedName, clickedCountry, nameAliases)
      }, 240)
    })
    setMap(instance)
    setMapReady(false)
    return () => { cancelClick(); if (instance.loaded()) rememberCamera(); if (activeMapRef.current === instance) activeMapRef.current = null; instance.remove(); setMap(null); setMapReady(false) }
    // map is recreated only when base style changes
  }, [data.theme])

  useEffect(() => { if (map && mapReady) applyMapLanguage(map, data.language) }, [map, mapReady, data.language])
  useEffect(() => {
    if (!map || !mapReady) return
    for (const id of ['atlas-marine-major', 'atlas-marine-regional', 'atlas-marine-local', 'atlas-marine-detail']) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'text-field', ['coalesce', ['get', 'name:' + data.language], ['get', data.language === 'en' ? 'name_en' : 'name_ru'], ['get', 'name']])
    }
  }, [map, mapReady, data.language])
  useEffect(() => { if (map && mapReady && map.getLayer('atlas-current-labels')) map.setLayoutProperty('atlas-current-labels', 'text-field', ['get', 'name_' + data.language]) }, [map, mapReady, data.language])

  useEffect(() => { if (map && mapReady) { try { map.setProjection({ type: data.projection as any }); map.resize() } catch {} } }, [map, mapReady, data.projection])
  useEffect(() => { if (map && mapReady && map.getSource('atlas-pins')) syncPins(map, data.places, data.categoryColors, mapSelectionIds, data.language) }, [map, mapReady, data.places, data.categoryColors, mapSelectionIds, data.language])
  useEffect(() => {
    if (!map || !mapReady || !map.getSource('atlas-measurement')) return
    const features: any[] = measurePoints.length > 1 ? [{
      type: 'Feature', properties: { kind: 'line' },
      geometry: { type: 'LineString', coordinates: greatCirclePath(measurePoints) },
    }] : []
    measurePoints.forEach((point, index) => features.push({
      type: 'Feature', properties: { kind: 'point', label: String(index + 1) },
      geometry: { type: 'Point', coordinates: point },
    }))
    ;(map.getSource('atlas-measurement') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features })
  }, [map, mapReady, measurePoints])
  useEffect(() => { if (map) map.getCanvas().style.cursor = measureActive ? 'crosshair' : 'grab' }, [map, measureActive])
  useEffect(() => {
    if (!map) return
    if (mapSelectionMode) map.dragPan.disable()
    else map.dragPan.enable()
    map.getCanvas().style.cursor = mapSelectionMode ? 'crosshair' : measureActive ? 'crosshair' : 'grab'
    return () => map.dragPan.enable()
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
  }, [mapSelectionIds, data.places, data.selected, data.language, mapSelectionMode, save])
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
    for (const id of ['atlas-pin-dots','atlas-pin-favorites','atlas-pin-labels']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', layers.markers ? 'visible' : 'none')
    if (map.getLayer('atlas-graticule-lines')) map.setLayoutProperty('atlas-graticule-lines', 'visibility', layers.grid ? 'visible' : 'none')
  }, [map, mapReady, layers.markers, layers.grid])
  useEffect(() => {
    if (!map || !mapReady || data.theme !== 'Политическая' || !map.getSource('atlas-conflicts')) return
    ;(map.getSource('atlas-conflicts') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: conflicts.features })
    for (const id of ['atlas-conflict-points', 'atlas-conflict-clusters', 'atlas-conflict-cluster-count']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', layers.conflicts && conflicts.features.length ? 'visible' : 'none')
  }, [map, mapReady, conflicts.features, data.theme, layers.conflicts])
  useEffect(() => { if (map && mapReady && map.getLayer('atlas-hillshade')) map.setLayoutProperty('atlas-hillshade', 'visibility', data.theme === 'Физическая' ? 'visible' : 'none') }, [map, mapReady, data.theme])
  useEffect(() => { if (map && mapReady) for (const id of ['atlas-current-lines','atlas-current-labels']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', layers.currents && data.theme === 'Физическая' ? 'visible' : 'none') }, [map, mapReady, layers.currents, data.theme])
  useEffect(() => {
    if (!map || !mapReady) return
    const style = map.getStyle()
    for (const layer of style?.layers || []) {
      if (layer.id.toLowerCase().includes('boundary') || layer.id.toLowerCase().includes('admin')) map.setLayoutProperty(layer.id, 'visibility', layers.borders ? 'visible' : 'none')
      if (layer.type === 'symbol' && (!layer.id.startsWith('atlas-') || layer.id.startsWith('atlas-marine-'))) map.setLayoutProperty(layer.id, 'visibility', layers.labels ? 'visible' : 'none')
      if (data.theme === 'Регионы' && layer.type === 'line' && /boundary_(3|4|5|6)|admin_(3|4|5|6)/i.test(layer.id)) {
        map.setPaintProperty(layer.id, 'line-color', '#557f79')
        map.setPaintProperty(layer.id, 'line-width', ['interpolate', ['linear'], ['zoom'], 3, 0.7, 7, 1.35, 11, 2])
        map.setPaintProperty(layer.id, 'line-opacity', 0.78)
      }
    }
  }, [map, mapReady, layers, data.theme])
  useEffect(() => { map?.resize() }, [map, data.dockHeight, data.dockOpen])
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
        const found = await findPlaceSuggestions(text, data.language, coords, controller.signal, partial => { if (sequence === searchSequence.current && partial.length) setResults(partial) })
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
      if (e.key === 'Escape') { setShowEditor(false); setResults([]); setShowLayers(false); if (!['INPUT','TEXTAREA','SELECT'].includes((e.target as HTMLElement).tagName)) setCountrySelection(null) }
      if (e.key.toLowerCase() === 'b' && !e.defaultPrevented && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target as HTMLElement).closest('input,textarea,select,[contenteditable="true"]')) { setDockMaximized(false); dockRestore.current = null; save({ dockOpen: !dockExpanded }) }
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [data.dockOpen, dockMaximized, save])
  useEffect(() => { if (!notice) return; const t = window.setTimeout(() => setNotice(''), 2200); return () => window.clearTimeout(t) }, [notice])

  function fly(lon: number, lat: number, zoom = 5) { if (dockMaximized) toggleDockMaximized(); map?.flyTo({ center: [lon, lat], zoom, duration: 1600 }); setResults([]); setQuery('') }
  function openCountry(code: string, lon: number, lat: number, fit = false) {
    if (!getCountryNames().some(country => country.code === code)) return
    lon = normalizeLongitude(lon)
    ++editToken.current
    setShowEditor(false); setSelectedConflict(null); setResults([]); setQuery('')
    save({selected:null})
    const selection = {code,lon,lat}
    countrySelectionRef.current = selection
    setCountrySelection(selection)
    // Wait for the sheet's measured padding before moving the map's visible centre.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (countrySelectionRef.current !== selection) return
      if (fit) void focusCountry(selection)
      else activeMapRef.current?.easeTo({center:[lon,lat],duration:450})
    }))
  }
  async function focusCountry(selection = countrySelectionRef.current) {
    if (!selection) return
    const features = await countryFeatures()
    if (countrySelectionRef.current !== selection) return
    const feature = features.find(item => item.properties.iso_a2 === selection.code)
    const bounds = feature ? countryBounds(feature.geometry) : null
    const currentMap = activeMapRef.current
    if (!currentMap) return
    if (bounds) currentMap.fitBounds(bounds, {padding:currentMap.getPadding(),duration:650,maxZoom:7})
    else currentMap.easeTo({center:[selection.lon,selection.lat],zoom:5,duration:650})
  }
  const selectedCountryPlace = countrySelection ? data.places.find(place => !placeNameLabel(place) && countryCodeFromName(place.country) === countrySelection.code) : undefined
  function commitCountryMark(mark: CountryMark) {
    if (!countrySelection) return
    if (selectedCountryPlace) updatePlace(selectedCountryPlace.id, mark)
    else {
      const place: Place = { ...mark, id:crypto.randomUUID(),name:'',country:localizedCountryFromCode(countrySelection.code,data.language),lon:countrySelection.lon,lat:countrySelection.lat }
      save({places:[...data.places,place]})
    }
  }
  async function startDraftAt(lon: number, lat: number, clickedName = '', clickedCountry = '', nameAliases: string[] = []) {
    lon = normalizeLongitude(lon)
    setCountrySelection(null)
    const token = ++editToken.current
    setPlaceLookupPending(true)
    setDraft({ lon: +lon.toFixed(4), lat: +lat.toFixed(4), category: dataRef.current.category, score: 5, favorite: false, name: clickedName, country: clickedCountry })
    setShowEditor(true)
    try {
      let place: any = null
      let requestedLanguage: 'ru' | 'en'
      do {
        requestedLanguage = languageRef.current
        const aliases = [...new Set([clickedName,...nameAliases].filter(Boolean))].slice(0,2)
        const localCountryPromise = findCountryAt(lon,lat,requestedLanguage).catch(() => '')
        void localCountryPromise.then(country => {
          if (country && token === editToken.current) setDraft(old => ({...old,country:!old.country || old.country === clickedCountry ? country : old.country}))
        })
        const [reversePlace, aliasPlaces, localCountry] = await Promise.all([
          reverseGeocode(lon, lat, requestedLanguage).catch(() => null),
          Promise.all(aliases.map(name => forwardGeocodeContext(name, lon, lat, requestedLanguage).catch(() => null))),
          localCountryPromise
        ])
        const namedPlace = aliasPlaces.find(candidate => candidate?.country) || aliasPlaces.find(Boolean) || null
        place = reversePlace || namedPlace
        if (reversePlace && namedPlace) place = { ...namedPlace, ...reversePlace, country: reversePlace.country || namedPlace.country, countrycode: reversePlace.countrycode || namedPlace.countrycode }
        if (localCountry) place = {...(place || {}), country:localCountry}
        if (token !== editToken.current) return
      } while (requestedLanguage !== languageRef.current)
      if (!place) {
        setNotice(languageRef.current === 'ru' ? 'Не удалось определить место. Проверьте подключение к интернету.' : 'Could not detect this place. Check your internet connection.')
        return
      }
      const zoom = map?.getZoom() ?? 5
      const detectedName = zoom < 4
        ? place.country || place.name || ''
        : zoom < 6
          ? place.state || place.county || place.name || place.country || ''
          : place.name || place.city || place.town || place.village || place.state || place.country || ''
      const countryCode = String(place.countrycode || '').toUpperCase()
      const translatedCountry = getCountryNames().find(item => item.code === countryCode)?.[requestedLanguage]
      const detectedCountry = place.country || clickedCountry || translatedCountry || place.state || ''
      setDraft(old => ({ ...old, name: !old.name || old.name === clickedName ? detectedName || old.name : old.name, country: old.country && old.country !== clickedCountry ? old.country : detectedCountry || old.country }))
    } catch {} finally { if (token === editToken.current) setPlaceLookupPending(false) }
  }
  function chooseResult(f: any) {
    const [lon, lat] = f.geometry.coordinates; const p = f.properties
    const isCountry = p.type === 'country'
    const code = countryCodeFromName(p.countrycode || '') || countryCodeFromName(p.country || p.name || '')
    if (isCountry && code) { openCountry(code,lon,lat,true); return }
    setCountrySelection(null)
    ++editToken.current
    setPlaceLookupPending(false)
    setDraft({ name: isCountry ? '' : p.name || p.city || p.state || '', country: isCountry ? p.name || p.country || '' : p.country || '', lon, lat, category: data.category, score: 5, favorite: false })
    fly(lon, lat, isCountry ? 3.5 : 5); setShowEditor(true)
  }
  function addPlace() {
    const country = draft.country?.trim() || ''
    const name = draft.name?.trim() || ''
    if (!name && !country) { setNotice(data.language === 'ru' ? '\u0412\u044b\u0431\u0435\u0440\u0438\u0442\u0435 \u0441\u0442\u0440\u0430\u043d\u0443 \u0438\u043b\u0438 \u0443\u043a\u0430\u0436\u0438\u0442\u0435 \u043c\u0435\u0441\u0442\u043e' : 'Choose a country or enter a place'); return }
    const place: Place = { id: crypto.randomUUID(), name, country, lon: Number(draft.lon ?? coords.lon), lat: Number(draft.lat ?? coords.lat), category: draft.category || data.category, note: draft.note || '', score: Number(draft.score ?? 5), favorite: Boolean(draft.favorite) }
    save({ places: [...data.places, place], selected: place.id }); setShowEditor(false); setNotice('\u041c\u0435\u0441\u0442\u043e \u0441\u043e\u0445\u0440\u0430\u043d\u0435\u043d\u043e \u0432 \u0430\u0442\u043b\u0430\u0441')
  }
  function updatePlace(placeId: string, patch: Partial<Place>) {
    // A transcription may finish after switching workspaces. Save it to the
    // captured workspace, even when its editor has already unmounted.
    const current=alive.current?dataRef.current:load(storage)
    const next={...current,places:current.places.map(place=>place.id===placeId?{...place,...('note' in patch&&!('noteHtml' in patch)&&patch.note!==place.note?{noteHtml:''}:{}),...patch}:place)}
    storage.setItem('world-atlas-v1',JSON.stringify(next));dataRef.current=next
    if(alive.current)setData(next)
    else {
      window.dispatchEvent(new CustomEvent('world-atlas:workspace-data',{detail:{id:workspace.current.id}}))
      void saveWorkspacePlaces(workspace.current.id,next.places).catch(()=>{})
    }
  }
  function closePlaceCard(placeId: string) {
    setOpenPlaceCardIds(current => current.filter(id => id !== placeId))
    if (data.selected === placeId) save({ selected: null })
  }
  function saveCategory() {
    const name = normalizeCategoryName(categoryDraft)
    if (!name) return
    const oldName = categoryEditor === 'rename' ? categoryEditTarget : ''
    if (oldName === name) { setCategoryEditor(null); return }
    if (availableCategories.some(category => category !== oldName && normalizeCategoryName(category) === name)) { setNotice(t('Такая категория уже есть','That category already exists')); return }
    if (oldName) renameCategory(oldName, name)
    else save({ categories: [...availableCategories, name] })
    setCategoryDraft('')
    setCategoryEditTarget('')
    setCategoryEditor(null)
  }
  function renameCategory(oldName: string, name: string) {
    name = normalizeCategoryName(name)
    if (!oldName || !name.trim() || oldName === name) { setCategoryInlineEditing(null); setCategoryEditPlaceId(null); return }
    if (availableCategories.some(category => category !== oldName && normalizeCategoryName(category) === name)) { setNotice(t('Такая категория уже есть','That category already exists')); setCategoryInlineEditing(null); return }
    const { [oldName]: _oldColor, ...remainingColors } = data.categoryColors || {}
    const preservedColor = colorForCategory(oldName, data.categoryColors)
    const deletedCategories = new Set(data.deletedCategories || [])
    if (categories.includes(oldName)) deletedCategories.add(oldName)
    if (categories.includes(name)) deletedCategories.delete(name)
    save({ categories: availableCategories.map(category => category === oldName ? name : category), lockedCategories: (data.lockedCategories || categories).map(category => category === oldName ? name : category), deletedCategories: [...deletedCategories], categoryColors: { ...remainingColors, [name]: preservedColor }, ...(data.category === oldName ? { category: name } : {}), places: data.places.map(place => place.category === oldName ? { ...place, category: name } : place) })
    if (tableCategory === oldName) setTableCategory(name)
    setCategoryInlineEditing(null)
    setCategoryEditPlaceId(null)
  }
  function setCategoryColor(category: string, color: string) {
    save({ categoryColors: { ...data.categoryColors, [category]: color } })
  }
  function resetCategoryColor(category: string) {
    const { [category]: _removedColor, ...remainingColors } = data.categoryColors || {}
    save({ categoryColors: remainingColors })
  }
  function deleteCategory(name: string) {
    if (availableCategories.length < 2) { setNotice(t('Нельзя удалить последнюю метку','Keep at least one category')); return }
    const removedPlaces = data.places.filter(place => place.category === name)
    const warning = removedPlaces.length
      ? t(`Удаление метки «${name}» также удалит ${removedPlaces.length} сохранённых мест с этой меткой. Это действие нельзя отменить. Продолжить?`, `Deleting category “${name}” will also permanently delete ${removedPlaces.length} saved places with this label. Continue?`)
      : t(`Удалить метку «${name}»? Это действие нельзя отменить.`, `Delete category “${name}”? This action cannot be undone.`)
    if (!window.confirm(warning)) return
    const removedIds = new Set(removedPlaces.map(place => place.id))
    const nextCategory = availableCategories.find(category => category !== name) || categories[0]
    const { [name]: _removedColor, ...remainingColors } = data.categoryColors || {}
    const deletedCategories = new Set(data.deletedCategories || [])
    if (categories.includes(name)) deletedCategories.add(name)
    save({ categories: availableCategories.filter(category => category !== name), lockedCategories: (data.lockedCategories || categories).filter(category => category !== name), deletedCategories: [...deletedCategories], categoryColors: remainingColors, category: data.category === name ? nextCategory : data.category, selected: data.selected && removedIds.has(data.selected) ? null : data.selected, places: data.places.filter(place => place.category !== name) })
    if (tableCategory === name) setTableCategory('')
    setNotice(removedPlaces.length ? t(`Метка и ${removedPlaces.length} мест удалены`, `Category and ${removedPlaces.length} places deleted`) : t('Метка удалена','Category removed'))
  }
  function deleteSelectedTableRows() {
    if (!tableSelectedIds.length) return
    const deleted = new Set(tableSelectedIds)
    save({ places: data.places.filter(place => !deleted.has(place.id)), selected: data.selected && deleted.has(data.selected) ? null : data.selected })
    setTableSelectedIds([])
  }
  function deleteMapSelection() {
    if (!mapSelectionIds.length) return
    const deleted = new Set(mapSelectionIds)
    save({ places: data.places.filter(place => !deleted.has(place.id)), selected: data.selected && deleted.has(data.selected) ? null : data.selected })
    setNotice(t(`${deleted.size} мест удалено`,`Deleted ${deleted.size} places`))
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
      const features = map.getLayer('atlas-pin-dots') ? map.queryRenderedFeatures([[left,top],[right,bottom]], { layers:['atlas-pin-dots','atlas-pin-favorites'] }) : []
      const found = [...new Set(features.map(feature => String(feature.properties?.id || '')).filter(Boolean))]
      setMapSelectionIds(ids => [...new Set([...(start.shift ? ids : []), ...found])])
      if (found.length) save({ selected:null })
    } else {
      const point = map.getLayer('atlas-pin-dots') ? map.queryRenderedFeatures([x,y], { layers:['atlas-pin-dots','atlas-pin-favorites'] })[0] : undefined
      const id = String(point?.properties?.id || '')
      setMapSelectionIds(ids => id ? start.shift ? [...new Set([...ids,id])] : [id] : start.shift ? ids : [])
      if (!id && !start.shift) save({ selected:null })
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
  function deleteCustomTableColumn(key: string) {
    const column = configuredTableColumns.find(item => item.key === key)
    if (!column?.custom) return
    save({ tableColumns: configuredTableColumns.filter(item => item.key !== key), places: data.places.map(place => { const customFields = { ...place.customFields }; delete customFields[key]; return { ...place, customFields } }) })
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
    const content = data.dockTab === 'Таблица'
      ? ['Название,Страна,Категория,Оценка,Широта,Долгота,Заметка', ...data.places.map(p => [p.name,p.country,p.category,p.score,p.lat,p.lon,p.note].map(v => `"${String(v ?? '').replace(/"/g,'""')}"`).join(','))].join('\r\n')
      : JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), places: data.places, recordings:await exportNoteAudio(data.places) }, null, 2)
    const file = new Blob([content], { type: data.dockTab === 'Таблица' ? 'text/csv;charset=utf-8' : 'application/json' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = data.dockTab === 'Таблица' ? 'world-atlas.csv' : 'world-atlas.json'; a.click(); URL.revokeObjectURL(a.href)
    setNotice(data.dockTab === 'Таблица' ? 'Таблица экспортирована в CSV' : 'Резервная копия атласа скачана')
    } catch { setNotice(t('Не удалось сохранить полную копию: проверьте доступность голосовых записей.','Could not save a complete backup: check that voice recordings are available.')) }
  }
  async function importAtlas(file?: File) {
    if (!file) return
    try {
      const parsed = JSON.parse(await file.text())
      const places = Array.isArray(parsed) ? parsed : parsed.places
      if (!Array.isArray(places) || places.some(p => (!p.name && !p.country) || !Number.isFinite(Number(p.lon)) || !Number.isFinite(Number(p.lat)))) throw new Error('invalid')
      const normalizedPlaces = places.map((place: Place) => inlineLegacyNoteTitle({ ...place, category: normalizeCategoryName(place.category) }))
      await importNoteAudio(parsed.recordings,normalizedPlaces)
      save({ places: normalizedPlaces, selected: null }); setNotice(`Импортировано мест: ${places.length}`)
    } catch { setNotice('Не удалось прочитать JSON атласа') }
  }
  const filteredPlaces = useMemo(() => data.places.filter(p => p.category === data.category), [data.places, data.category])
  const renderPlaceCard = (place: Place) => <aside className="place-card" key={place.id} style={{maxHeight:`calc(100vh - ${data.dockOpen?data.dockHeight:57}px - 36px)`}}>
    <button className="favorite-place-toggle" type="button" aria-label={place.favorite ? t('\u0423\u0431\u0440\u0430\u0442\u044c \u0438\u0437 \u0438\u0437\u0431\u0440\u0430\u043d\u043d\u043e\u0433\u043e','Remove from favorites') : t('\u0414\u043e\u0431\u0430\u0432\u0438\u0442\u044c \u0432 \u0438\u0437\u0431\u0440\u0430\u043d\u043d\u043e\u0435','Add to favorites')} title={place.favorite ? t('\u0423\u0431\u0440\u0430\u0442\u044c \u0438\u0437 \u0438\u0437\u0431\u0440\u0430\u043d\u043d\u043e\u0433\u043e','Remove from favorites') : t('\u0414\u043e\u0431\u0430\u0432\u0438\u0442\u044c \u0432 \u0438\u0437\u0431\u0440\u0430\u043d\u043d\u043e\u0435','Add to favorites')} onClick={()=>toggleFavorite(place.id)}><Star size={16} fill={place.favorite?'currentColor':'none'}/></button>
    <button className="close-card" aria-label={t('Закрыть заметку','Close note')} title={t('Закрыть заметку','Close note')} onClick={()=>closePlaceCard(place.id)}><X size={16}/></button>
    <span className="eyebrow">{categoryLabel(place.category).toUpperCase()}</span>
    <h2>{placeDisplayName(place,data.language)}</h2>
    <GeoAutocomplete value={localizedCountryName(place.country,data.language)} language={data.language} location={{lon:place.lon,lat:place.lat}} placeholder={t('Найдите страну или регион','Search country or region')} onChange={country=>updatePlace(place.id,{country})} onSelect={feature=>{const p=feature.properties;updatePlace(place.id,{country:p.type==='country'?(p.name||place.country):(p.country||p.name||place.country)})}}/>
    <div className="score-row"><span>{t('Моя оценка','My rating')}</span><RatingControl value={place.score} onChange={score=>updatePlace(place.id,{score})} language={data.language}/></div>
    <textarea aria-label={`${t('Заметка об этом месте','Note about this place')}: ${placeDisplayName(place,data.language)}`} value={place.note} onChange={event=>updatePlace(place.id,{note:event.target.value})} placeholder={t('Заметка об этом месте…','Note about this place…')}/>
    {!placeNameLabel(place)&&place.country&&<button type="button" className="open-country-record" onClick={()=>openCountryRecord(place)}><NoteIcon size={12}/>{t('Открыть в записях','Open in notes')}</button>}
    <select aria-label={`${t('Категория','Category')}: ${placeDisplayName(place,data.language)}`} value={place.category} onChange={event=>updatePlace(place.id,{category:event.target.value})}>{availableCategories.map(category=><option key={category} value={category}>{categoryLabel(category)}</option>)}</select>
    <button className="delete-place" onClick={()=>{save({places:data.places.filter(item=>item.id!==place.id),selected:data.selected===place.id?null:data.selected});setNotice(t('Место удалено','Place removed'))}}>{t('Удалить из атласа','Remove from atlas')}</button>
  </aside>

  const fullscreenLabel = dockMaximized ? t('Вернуть прежний размер панели','Restore previous panel size') : t('Развернуть панель на весь экран','Expand panel to full screen')
  const appView = <main className={`${data.dark ? 'app dark' : 'app light'}${dockMaximized ? ' dock-maximized' : ''}${countrySelection ? ' country-is-open' : ''}`} data-map-style={data.theme} style={{'--dock-height':dockMaximized?'100dvh':`${data.dockOpen?data.dockHeight:57}px`} as CSSProperties}>
    <div className={`map${mapSelectionMode ? ' map-select-mode' : ''}`} ref={mapNode} onPointerDown={beginMapSelection} onPointerMove={moveMapSelection} onPointerUp={endMapSelection} onPointerCancel={endMapSelection} />
    {mapSelectionBox && <div className="map-selection-box" style={{ left:mapSelectionBox.left, top:mapSelectionBox.top, width:mapSelectionBox.width, height:mapSelectionBox.height }}/>}
    <div className="map-vignette" />
    {mapError && <div className="map-problem"><b>Не загрузилась подложка карты</b><span>{mapError}</span></div>}
    <header className="topbar map-topbar">
      <MapSearch query={query} onQueryChange={setQuery} results={results} searching={searching} failed={searchError} activeResult={activeResult} onActiveResult={setActiveResult} onChoose={chooseResult} language={data.language}/>
      <div className="header-actions"><ProjectionToggle projection={data.projection} onChange={projection=>save({projection})} language={data.language}/><button className="lang-toggle" onClick={() => save({ language: data.language === 'ru' ? 'en' : 'ru' })} title="Русский / English">{data.language === 'ru' ? 'RU' : 'EN'}</button><button className="icon-btn" title={t('Помощь','Help')}><CircleHelp size={18}/></button></div>
    </header>

    {showMapCredits && <section className="map-credits-panel"><button className="map-credits-close" aria-label="Close" onClick={() => setShowMapCredits(false)}><X size={15}/></button><b>Map credits</b><a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a><a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">&copy; OpenMapTiles</a><a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Natural Earth</a><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">&copy; OpenStreetMap contributors</a></section>}



    {showLayers && <div className="layers-pop" style={{ right:22, bottom:data.dockOpen ? data.dockHeight+14 : 58, top:"auto", left:"auto" }}><div className="pop-title"><b>{t('Карта и слои','Map and layers')}</b><button onClick={() => setShowLayers(false)}><X size={15}/></button></div><div className="theme-menu"><small>{t('ТЕМА КАРТЫ','MAP THEME')}</small>{[['Политическая','Political'],['Физическая','Physical'],['Регионы','Regions'],['Категории','Categories'],['Тёмная','Dark']].map(([value,label])=><button key={value} className={data.theme === value ? 'active' : ''} onClick={() => { save({ theme:value }); setShowLayers(false); setNotice(t('Тема карты обновлена','Map style updated')) }}>{t(value,label)}</button>)}</div><div className="theme-menu-divider"/>{[['borders','Границы стран'],['labels','Подписи и города'],['currents','Океанические течения'],['markers','Мои места'],['grid','Сетка координат'],['conflicts','Сигналы конфликтов']].map(([key,label])=><label className="check-row" key={key}><span>{t(label, ({'Границы стран':'Country borders','Подписи и города':'Labels and cities','Океанические течения':'Ocean currents','Мои места':'My places','Сетка координат':'Coordinate grid','Сигналы конфликтов':'Conflict signals'} as Record<string,string>)[label] || label)}</span><input type="checkbox" checked={layers[key as keyof typeof layers]} onChange={e => setLayers({ ...layers, [key]: e.target.checked })}/></label>)}<div className="layer-note">{t('Настройки карты сохраняются автоматически','Map settings are saved automatically')}</div></div>}


    <div className="map-footer"><span><Crosshair size={13}/> {coords.lat.toFixed(4)}°, {coords.lon.toFixed(4)}°</span></div>
    {(measureActive || measurePoints.length > 0) && <section className="measure-panel" style={{ bottom:data.dockOpen ? data.dockHeight + 48 : 62 }}><div className="measure-panel-title"><span><Ruler size={14}/><b>{t('Измерение расстояния','Distance measurement')}</b></span><button type="button" aria-label={t('Закрыть измерение','Close measurement')} onClick={()=>{measureActiveRef.current=false;setMeasureActive(false);setMeasurePoints([])}}><X size={14}/></button></div><strong>{measurePoints.length > 1 ? formatMeasuredDistance(measuredDistanceKm) : t('Поставьте первую точку на карте','Click the map to place a point')}</strong><small>{measurePoints.length < 2 ? t('Затем добавьте следующую точку','Add another point to measure') : `${measurePoints.length} ${t('точек · расстояние по поверхности Земли','points · distance along Earth’s surface')}`}</small><div className="measure-panel-actions"><button type="button" onClick={()=>setMeasurePoints([])} disabled={!measurePoints.length}>{t('Очистить','Clear')}</button>{measureActive ? <button type="button" onClick={()=>{measureActiveRef.current=false;setMeasureActive(false)}}>{t('Готово','Done')}</button> : <button type="button" onClick={()=>{measureActiveRef.current=true;setMeasureActive(true)}}>{t('Продолжить','Continue')}</button>}</div></section>}
    {(mapSelectionMode || mapSelectionIds.length > 0) && <section className="map-selection-hud" style={{ bottom:data.dockOpen ? data.dockHeight + 48 : 62 }}><div><LassoSelect size={14}/><b>{mapSelectionIds.length ? `${mapSelectionIds.length} ${t('мест выбрано','places selected')}` : t('Выделение мест','Place selection')}</b></div><small>{mapSelectionMode ? t('Обведите метки на карте или шары в обзоре · Delete удаляет выбранные','Drag around map markers or Overview nodes · Delete removes selected') : t('Выбранные места на карте и в обзоре','Selected places on the map and in Overview')}</small><div className="map-selection-actions">{mapSelectionIds.length > 0 && <><button type="button" onClick={()=>setMapSelectionIds([])}>{t('Снять выделение','Clear selection')}</button><button type="button" className="map-selection-delete" onClick={deleteMapSelection}>{t('Удалить','Delete')} · {mapSelectionIds.length}</button></>}{mapSelectionMode && <button type="button" onClick={()=>{mapSelectionModeRef.current=false;setMapSelectionMode(false);setMapSelectionBox(null)}}>{t('Готово','Done')}</button>}</div></section>}

    {selectedConflict && <aside className="place-card conflict-card" style={{ top:'auto', bottom:data.dockOpen ? data.dockHeight + 12 : 58, maxHeight:`calc(100% - ${data.dockOpen ? data.dockHeight + 24 : 70}px)` }}><button className="close-card" onClick={() => setSelectedConflict(null)}><X size={16}/></button><span className="eyebrow">{t('СОБЫТИЕ В НОВОСТНОМ ПОТОКЕ · ПРОВЕРЬТЕ ИСТОЧНИК','NEWS-CODED EVENT · VERIFY SOURCE')}</span><h2>{String(selectedConflict.name || t('Место события','Event location'))}</h2><p>{String(selectedConflict.actors || '')} · CAMEO {String(selectedConflict.eventCode || '')}<br/>{selectedConflict.occurredAt ? new Date(String(selectedConflict.occurredAt)).toLocaleString(data.language === 'ru' ? 'ru-RU' : 'en-US') : ''}</p></aside>}
    {countrySelection && <CountrySheet key={countrySelection.code} code={countrySelection.code} name={localizedCountryFromCode(countrySelection.code,data.language)} language={data.language} saved={selectedCountryPlace} defaultCategory={data.category} categories={availableCategories} categoryLabel={categoryLabel} getCategoryColor={category=>colorForCategory(category,data.categoryColors)} sheetRef={countrySheetRef} onClose={()=>setCountrySelection(null)} onCommit={commitCountryMark} onFavorite={()=>{if(selectedCountryPlace)toggleFavorite(selectedCountryPlace.id)}} onRemove={()=>{if(selectedCountryPlace)save({places:data.places.filter(place=>place.id!==selectedCountryPlace.id)})}} renderRating={(score,onChange)=><RatingControl value={score} onChange={onChange} language={data.language}/>}/>}
    {!countrySelection&&openPlaceCardIds.length>0&&<div className="place-cards-rail" ref={placeCardsRailRef} role="region" aria-label={t('Открытые заметки о местах','Open place notes')} style={{bottom:data.dockOpen?data.dockHeight+10:70,maxHeight:`calc(100vh - ${data.dockOpen?data.dockHeight:57}px - 26px)`}}>{openPlaceCardIds.map(id=>{const place=data.places.find(item=>item.id===id);return place?renderPlaceCard(place):null})}</div>}

    <div className="dock" id="atlas-dock" ref={dockRef} style={{ height: dockMaximized ? 'auto' : data.dockOpen ? data.dockHeight : 57 }}>
      <div className="dock-grip" onPointerDown={e => { if (!data.dockOpen || dockMaximized) return; e.currentTarget.setPointerCapture(e.pointerId); const y = e.clientY; const h = data.dockHeight; const move = (ev: PointerEvent) => save({ dockHeight: Math.max(220, Math.min(window.innerHeight * .6, h + y - ev.clientY)) }); const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }; window.addEventListener('pointermove', move); window.addEventListener('pointerup', up) }}><span/></div>
      <input ref={importNode} type="file" accept="application/json,.json" hidden onChange={e => { void importAtlas(e.target.files?.[0]); e.currentTarget.value = '' }}/>
      <div className="dock-head">
        <div className="dock-heading"><span className="dock-icon"><AtlasIcon size={40}/></span><div><b>Ваш атлас</b><small>{visitedCount ? t(`${visitedCount} мест сохранено`,`${visitedCount} places saved`) : t('Ваши места и идеи','Your places and ideas')}</small></div></div>
        <nav className="dock-tabs" aria-label={t('Разделы атласа','Atlas sections')}>
          {data.dockOrder.map(key=><button key={key} type="button" draggable onDragStart={event=>{setDraggedDockTab(key);event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',key)}} onDragOver={event=>{event.preventDefault();event.dataTransfer.dropEffect='move'}} onDrop={event=>{event.preventDefault();reorderDockTab(event.dataTransfer.getData('text/plain')||draggedDockTab||'',key);setDraggedDockTab(null)}} onDragEnd={()=>setDraggedDockTab(null)} onClick={()=>save({dockTab:key,dockOpen:true})} className={data.dockTab===key?'active':''} data-dragging={draggedDockTab===key||undefined} title={tabLabel(key)}>{key==='Обзор'?<OverviewIcon size={16}/>:key==='Избранное'?<FavoriteIcon size={16}/>:key==='Записи'?<NoteIcon size={14}/>:key==='Легенда'?<MarkIcon size={16}/>:key==='Таблица'?<TableIcon size={16}/>:key==='Сравнение'?<CompareIcon size={16}/>:key==='\u0420\u0430\u0431\u043e\u0447\u0438\u0435 \u043f\u0440\u043e\u0441\u0442\u0440\u0430\u043d\u0441\u0442\u0432\u0430'?<WorkspaceIcon size={18}/>:<ChartsIcon size={14}/>}<span>{tabLabel(key)}</span></button>)}
        </nav>
        <div className="dock-actions" aria-label={t('Инструменты атласа','Atlas tools')}>
          {orderedDockActions.filter(action=>!['pin','favorites','compare'].includes(action)).map(action=><button key={action} type="button" draggable onDragStart={event=>{setDraggedDockAction(action);event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',action)}} onDragOver={event=>{event.preventDefault();event.dataTransfer.dropEffect='move'}} onDrop={event=>{event.preventDefault();reorderDockAction(event.dataTransfer.getData('text/plain')||draggedDockAction||'',action);setDraggedDockAction(null);skipDockActionClick.current=true;window.setTimeout(()=>{skipDockActionClick.current=false},250)}} onDragEnd={()=>setDraggedDockAction(null)} onClick={event=>{if(skipDockActionClick.current){event.preventDefault();skipDockActionClick.current=false;return}activateDockAction(action)}} title={action==='select'?t('Выделение мест','Select places'):action==='measure'?t('Измерить расстояние','Measure distance'):action==='import'?t('Импортировать данные','Import data'):action==='export'?(data.dockTab==='Таблица'?t('Экспортировать таблицу в CSV','Export table to CSV'):t('Скачать резервную копию','Download backup')):action==='pin'?(data.pinned?t('Открепить панель','Unpin panel'):t('Закрепить панель','Pin panel')):action==='expand'?t('Изменить размер панели','Resize panel'):action==='collapse'?(dockExpanded?t('Свернуть панель','Collapse panel'):t('Развернуть панель','Expand panel')):action==='favorites'?t('Открыть избранное','Open favorites'):action==='compare'?t('Открыть сравнение','Open comparison'):action==='layers'?t('Настройки слоёв','Layer settings'):action==='locate'?t('Показать весь мир','Show the whole world'):fullscreenLabel} className={[action==='select'&&mapSelectionMode?'selected':'',action==='measure'&&measureActive?'selected':'',action==='fullscreen'&&dockMaximized?'selected':'',action==='pin'&&data.pinned?'selected':'',action==='favorites'&&data.dockTab==='Избранное'?'selected':'',action==='compare'&&data.dockTab==='Сравнение'?'selected':''].filter(Boolean).join(' ')} data-dock-action={action} aria-controls={action==='fullscreen'?'atlas-dock':undefined} aria-pressed={action==='fullscreen'?dockMaximized:undefined} aria-label={action==='fullscreen'?fullscreenLabel:undefined} data-dragging={draggedDockAction===action||undefined}>
            {action==='import'?<Upload size={15}/>:action==='export'?<Download size={15}/>:action==='pin'?<Pin size={15}/>:action==='expand'?<Maximize2 size={15}/>:action==='collapse'?(dockExpanded?<ChevronDown size={17}/>:<ChevronUp size={17}/>):action==='favorites'?<Star size={15}/>:action==='compare'?<ArrowDownUp size={15}/>:action==='select'?<LassoSelect size={15}/>:action==='measure'?<Ruler size={15}/>:action==='layers'?<Layers2 size={15}/>:action==='locate'?<LocateFixed size={15}/>:dockMaximized?<Shrink size={15}/>:<Expand size={15}/>}
          </button>)}
        </div>
      </div>
      <div className="dock-body" aria-hidden={!dockExpanded} style={dockExpanded ? undefined : { height:0, minHeight:0, overflow:'hidden', pointerEvents:'none' }}>{data.dockTab === 'Обзор' ? <>
        <CountryConstellation places={overviewPlaces} categories={availableCategories} categoryCounts={categoryPlaceCounts} categoryColors={data.categoryColors} layoutPositions={overviewLayoutRef.current} language={data.language} visitedCount={overviewCount} favoriteCount={selectedCount} avgScore={avgScore} selectionMode={mapSelectionMode} selectedIds={mapSelectionIds} onSelectionChange={setMapSelectionIds} onSelect={place=>{save({selected:place.id});fly(place.lon,place.lat,5)}} onToggleFavorite={toggleFavorite} onOpenNote={openCountryRecord}/>
      </> : data.dockTab === 'Записи' ? <RecordsPanel places={overviewPlaces} selectedId={recordPlaceId} language={data.language} getLabel={place=>placeDisplayName(place,data.language)} getFlagCode={place=>countryFlagCode(place.country||place.name)} getCategoryLabel={categoryLabel} getCategoryColor={category=>colorForCategory(category,data.categoryColors)} onSelect={selectRecord} lightMode={!data.dark} isFullscreen={dockMaximized} onToggleFullscreen={toggleDockMaximized} onChange={(id,note,noteHtml)=>updatePlace(id,{note,noteHtml})} onDelete={id=>updatePlace(id,{note:'',noteHtml:'',noteTitle:''})} onLocate={id=>{const place=data.places.find(item=>item.id===id);if(place){save({selected:id});fly(place.lon,place.lat,5)}}}/> : data.dockTab === 'Избранное' ? <section className="favorites-panel">{favoritePlaces.length ? <div className="favorites-category-table-wrap"><table className="favorites-category-table" style={{minWidth:`${favoriteCategoryGroups.length*175}px`}}><thead><tr>{favoriteCategoryGroups.map(group=><th key={group.category} style={{'--favorite-color':group.color} as CSSProperties}><span className="favorite-category-heading"><i/><span><b>{categoryLabel(group.category)}</b><small>{group.places.length} {t('\u043c\u0435\u0441\u0442','places')}</small></span></span></th>)}</tr></thead><tbody><tr>{favoriteCategoryGroups.map(group=><td key={group.category} style={{'--favorite-color':group.color} as CSSProperties}><div className="favorite-category-items">{group.places.length?group.places.map(place=><button type="button" className="favorite-category-place" key={place.id} onClick={()=>{save({selected:place.id});fly(place.lon,place.lat,5)}} title={placeDisplayName(place,data.language)}><span><b>{placeDisplayName(place,data.language)}</b><small>{place.note?.trim()||`${place.lat.toFixed(2)}${String.fromCharCode(0x00b0)}, ${place.lon.toFixed(2)}${String.fromCharCode(0x00b0)}`}</small></span><strong><Star size={11} fill="currentColor"/>{formatRating(place.score,data.language)}</strong></button>):<span className="favorite-category-empty">{String.fromCharCode(0x2014)}</span>}</div></td>)}</tr></tbody></table></div> : <div className="favorites-empty"><Star size={20}/><b>{t('\u041f\u043e\u043a\u0430 \u043d\u0435\u0442 \u0438\u0437\u0431\u0440\u0430\u043d\u043d\u044b\u0445 \u043c\u0435\u0441\u0442','No favorites yet')}</b><small>{t('\u041e\u0442\u043a\u0440\u043e\u0439\u0442\u0435 \u043a\u0430\u0440\u0442\u043e\u0447\u043a\u0443 \u043c\u0435\u0441\u0442\u0430 \u043d\u0430 \u043a\u0430\u0440\u0442\u0435 \u0438 \u043d\u0430\u0436\u043c\u0438\u0442\u0435 \u043d\u0430 \u0437\u0432\u0451\u0437\u0434\u043e\u0447\u043a\u0443.','Open a place card on the map and tap the star icon.')}</small></div>}</section> : data.dockTab === 'Легенда' ? <section className="legend-manager">
  <div className="legend-manager-head"><div><b>{t('Метки атласа','Atlas categories')}</b><small>{t('Количество сохранённых мест по каждой метке','Saved places by category')}</small></div>{categoryEditor ? <form className="legend-category-form" onSubmit={e=>{e.preventDefault();saveCategory()}}><input autoFocus value={categoryDraft} onChange={e=>setCategoryDraft(e.target.value)} placeholder={categoryEditor==='add'?t('Название метки','Category name'):t('Новое название','New name')}/><button type="submit" className="table-tool-button">{t('Сохранить','Save')}</button><button type="button" className="table-tool-button" onClick={()=>{setCategoryEditor(null);setCategoryEditTarget('');setCategoryDraft('')}}>{t('Отмена','Cancel')}</button></form> : <button className="table-tool-button" onClick={()=>{setCategoryEditor('add');setCategoryEditTarget('');setCategoryDraft('')}}><Plus size={13}/>{t('Добавить метку','Add category')}</button>}</div>
  <div className="legend-category-grid">{availableCategories.map(category=>{const count=data.places.filter(place=>place.category===category).length;const isCustom=!(data.lockedCategories||categories).includes(category);return <article className={`legend-category-card ${isCustom?'is-custom':'is-locked'}`} key={category}><input className="legend-color-picker" type="color" aria-label={t('Цвет метки','Category color')} value={colorForCategory(category,data.categoryColors)} onChange={event=>setCategoryColor(category,event.target.value)}/><div className="legend-category-name">{categoryInlineEditing===category?<input className="legend-category-title-input" autoFocus value={categoryDraft} onChange={event=>setCategoryDraft(event.target.value)} onBlur={()=>renameCategory(category,categoryDraft.trim()||category)} onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur();if(event.key==='Escape'){setCategoryDraft(category);setCategoryInlineEditing(null)}}}/>:<button type="button" className="legend-category-title" onClick={()=>{setCategoryDraft(category);setCategoryInlineEditing(category)}}><b>{categoryLabel(category)}</b></button>}<small>{count} {t('мест','places')}</small></div><button type="button" className="legend-color-reset" title={t('Сбросить цвет','Reset color')} aria-label={t('Сбросить цвет категории','Reset category color')} onClick={()=>resetCategoryColor(category)}>↺</button><button aria-label={t(`Изменить ${category}`,`Rename ${category}`)} title={t('Переименовать','Rename')} onClick={()=>{setCategoryEditor('rename');setCategoryEditTarget(category);setCategoryDraft(category)}}><Pencil size={13}/></button><button aria-label={t('Удалить категорию','Delete category')} title={t('Удалить метку','Delete category')} onClick={()=>deleteCategory(category)}><Trash2 size={13}/></button></article>})}</div>
  <small className="legend-manager-note">{t('Метки задают цвет и статус мест. Удаление метки также удаляет все места, сохранённые с ней.','Categories set each place status and map color. Deleting a category also deletes every place saved with it.')}</small>
</section> : data.dockTab === 'Таблица' ? <div className="table-panel">
  <div className="table-toolbar">
    <input className="table-search" value={tableSearch} onChange={e=>setTableSearch(e.target.value)} placeholder={t('Поиск мест и стран','Search places and countries')}/>
    <select aria-label={t('Фильтр по категории','Filter by category')} value={tableCategory} onChange={e=>setTableCategory(e.target.value)}><option value="">{t('Все категории','All categories')}</option>{availableCategories.map(category=><option key={category} value={category}>{categoryLabel(category)}</option>)}</select>
    <select aria-label={t('Фильтр по рейтингу','Filter by rating')} value={tableRating} onChange={e=>setTableRating(e.target.value)}><option value="">{t('Любой рейтинг','Any rating')}</option>{[8,7,6,5,4,3,2,1].map(score=><option key={score} value={score}>{score}+ / 10</option>)}</select>
    <select aria-label={t('Сортировка','Sort')} value={tableSort} onChange={e=>setTableSort(e.target.value)}><option value="name-asc">{t('Название: А—Я','Name: A—Z')}</option><option value="name-desc">{t('Название: Я—А','Name: Z—A')}</option><option value="rating-desc">{t('Рейтинг: высокий','Rating: highest')}</option><option value="rating-asc">{t('Рейтинг: низкий','Rating: lowest')}</option></select>
    <button className="table-tool-button" onClick={()=>setTableSelectedIds(tableSelectedIds.length===tableRows.length?[]:tableRows.map(place=>place.id))}>{tableSelectedIds.length===tableRows.length && tableRows.length ? t('Снять выделение','Clear selection') : t('Выбрать все','Select all')}</button>
    <button className="table-tool-button" aria-expanded={tableColumnsOpen} onClick={()=>setTableColumnsOpen(open=>!open)}><Table2 size={12}/>{t('Столбцы','Columns')}</button>
    <button className="table-delete-button" disabled={!tableSelectedIds.length} onClick={deleteSelectedTableRows}><span aria-hidden="true">×</span>{t('Удалить','Delete')} {tableSelectedIds.length || ''}</button>
  </div>
  {tableColumnsOpen && <section className="table-column-manager">
    <form className="table-column-add" onSubmit={event=>{event.preventDefault();addCustomTableColumn()}}><input value={customColumnDraft} onChange={event=>setCustomColumnDraft(event.target.value)} placeholder={t('Название нового столбца','New column name')}/><button className="table-tool-button" type="submit"><Plus size={12}/>{t('Добавить столбец','Add column')}</button></form>
    <div className="table-column-list">{configuredTableColumns.map(column=><div className="table-column-row" key={column.key}><label className="table-column-visible"><input type="checkbox" checked={column.visible} onChange={event=>setTableColumnVisibility(column.key,event.target.checked)}/><span>{t('Видимый','Visible')}</span></label><input aria-label={t('Название столбца','Column name')} value={column.title} onChange={event=>renameTableColumn(column.key,event.target.value)} onBlur={event=>{if(!event.target.value.trim())renameTableColumn(column.key,tableColumnLabel(column))}}/><button className="table-column-delete" type="button" disabled={!column.custom} title={column.custom?t('Удалить столбец','Delete column'):t('Стандартные столбцы можно только скрыть','Built-in columns can only be hidden')} onClick={()=>deleteCustomTableColumn(column.key)}><Trash2 size={13}/></button></div>)}</div>
    <small>{t('Перетащите заголовок таблицы, чтобы изменить порядок. Стандартные столбцы можно скрыть, пользовательские — также удалить.','Drag table headers to reorder. Built-in columns can be hidden; custom columns can also be deleted.')}</small>
  </section>}
  <div className="table-scroll" onPointerDown={beginTableRange} onPointerMove={extendTableRange} onPointerUp={endTableRange} onPointerCancel={endTableRange}>
    <table><thead><tr>{visibleTableColumns.map(column=><th key={column.key} draggable onDragStart={()=>setDraggedTableColumn(column.key)} onDragOver={event=>event.preventDefault()} onDrop={()=>reorderTableColumn(column.key)} onDragEnd={()=>setDraggedTableColumn(null)} title={t('Перетащите, чтобы изменить порядок','Drag to reorder')}>{tableColumnLabel(column)}</th>)}</tr></thead><tbody>{tableRows.map(place=><tr key={place.id} data-place-id={place.id} className={tableSelectedIds.includes(place.id)?'table-row-selected':''} onClick={event=>{if((event.target as HTMLElement).closest('input,button,select,textarea'))return;if(skipTableClick.current){skipTableClick.current=false;return}save({selected:place.id});fly(place.lon,place.lat,5)}}>{visibleTableColumns.map(column=><td key={column.key}>{column.key==='name'?(placeNameLabel(place)||'—'):column.key==='country'?(localizedCountryName(place.country,data.language)||'—'):column.key==='category'?categoryInlineEditing===place.category&&categoryEditPlaceId===place.id?<input className="table-category-edit" autoFocus value={categoryDraft} onChange={event=>setCategoryDraft(event.target.value)} onBlur={()=>renameCategory(place.category,categoryDraft.trim()||place.category)} onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur();if(event.key==='Escape'){setCategoryDraft(place.category);setCategoryInlineEditing(null);setCategoryEditPlaceId(null)}}}/>:<button type="button" className="table-tag table-category-button" style={{color:colorForCategory(place.category,data.categoryColors)}} onClick={event=>{event.stopPropagation();setCategoryDraft(place.category);setCategoryInlineEditing(place.category);setCategoryEditPlaceId(place.id)}}>{categoryLabel(place.category)}</button>:column.key==='score'?<>{formatRating(place.score,data.language)}/10</>:column.key==='coordinates'?<>{place.lat.toFixed(4)}°, {place.lon.toFixed(4)}°</>:<input className="table-cell-input" aria-label={tableColumnLabel(column) + ': ' + placeDisplayName(place,data.language)} value={place.customFields?.[column.key]||''} onChange={event=>updateCustomTableValue(place,column.key,event.target.value)}/>}</td>)}</tr>)}</tbody></table>{!tableRows.length && <div className="table-empty">{data.places.length?t('По этим фильтрам ничего не найдено','No places match these filters'):t('Добавьте место на карте, чтобы увидеть его здесь','Add a place on the map to see it here')}</div>}
  </div>
  </div> : data.dockTab === '\u0420\u0430\u0431\u043e\u0447\u0438\u0435 \u043f\u0440\u043e\u0441\u0442\u0440\u0430\u043d\u0441\u0442\u0432\u0430' ? <WorkspacesPanel language={data.language} dark={data.dark}/> : data.dockTab === 'Сравнение' ? <ComparisonPanel candidates={comparisonCandidates} categories={availableCategories} language={data.language} categoryLabel={categoryLabel} getCategoryColor={category=>colorForCategory(category,data.categoryColors)} lightMode={!data.dark} onHoverCountry={highlightComparisonCountry} requestedCountry={compareRequest} onRequestHandled={()=>setCompareRequest(null)}/> : <ChartsPanel places={data.places} language={data.language} lightMode={!data.dark} getLabel={place=>placeDisplayName(place,data.language)} getFlagCode={place=>countryFlagCode(place.country||place.name)} getCategoryLabel={categoryLabel} getCategoryColor={category=>colorForCategory(category,data.categoryColors)} onSelect={place=>{save({selected:place.id});fly(place.lon,place.lat,5)}}/>}
    </div>
    </div>

    {showEditor && (
      <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setShowEditor(false) }}>
        <section className="edit-modal">
          <div className="modal-head">
            <span className="modal-icon"><MapPinned size={18}/></span>
            <div><span className="eyebrow">{t('НОВОЕ МЕСТО','NEW PLACE')}</span><h2>{t('Добавить в атлас','Add to atlas')}</h2></div>
            <button type="button" className={'edit-favorite-toggle'+(draft.favorite?' active':'')} aria-label={draft.favorite?t('Убрать из избранного','Remove from favorites'):t('Добавить в избранное','Add to favorites')} aria-pressed={Boolean(draft.favorite)} title={draft.favorite?t('Убрать из избранного','Remove from favorites'):t('Добавить в избранное','Add to favorites')} onClick={()=>setDraft(old=>({...old,favorite:!old.favorite}))}><Star size={17} fill={draft.favorite?'currentColor':'none'}/></button>
            <button type="button" onClick={() => setShowEditor(false)} aria-label={t('Закрыть','Close')}><X size={17}/></button>
          </div>
          <label>{t('Страна','Country')}
            <GeoAutocomplete value={localizedCountryName(draft.country || '',data.language)} language={data.language} location={coords} placeholder={placeLookupPending ? t('Определяю страну…','Detecting country…') : t('Начните вводить страну…','Start typing a country…')} onChange={value => setDraft(old => ({...old,country:value}))} onSelect={feature => { const p=feature.properties, [lon,lat]=feature.geometry.coordinates; setDraft(old=>({...old,country:p.type==='country'?(p.name||p.country||old.country):(p.country||p.name||old.country),...(p.type==='country'?{name:'',lon,lat}:{})})) }}/>
          </label>
          <label>{t('Место или регион (необязательно)','Place or region (optional)')}
            <GeoAutocomplete value={draft.name || ''} language={data.language} location={coords} placeholder={placeLookupPending ? t('Определяю место…','Detecting place…') : t('Введите город, регион или место…','Enter a city, region or place…')} onChange={value => setDraft(old => ({...old,name:value}))} onSelect={feature => { const p=feature.properties, [lon,lat]=feature.geometry.coordinates; setDraft(old=>p.type==='country'?({...old,name:'',country:p.name||p.country||old.country,lon,lat}):({...old,name:p.name||p.city||p.state||old.name,country:p.country||old.country,lon,lat})) }}/>
          </label>
          <div className="form-row">
            <label>{t('Категория','Category')}<select value={draft.category || data.category} onChange={event=>setDraft({...draft,category:event.target.value})}>{availableCategories.map(category=><option key={category} value={category}>{categoryLabel(category)}</option>)}</select></label>
            <div className="rating-field"><span>{t('Моя оценка','My rating')}</span><RatingControl value={Number(draft.score ?? 5)} onChange={score=>setDraft(old=>({...old,score}))} language={data.language}/></div>
          </div>
          <label>{t('Заметка','Note')}<textarea value={draft.note || ''} onChange={event=>setDraft({...draft,note:event.target.value})} placeholder={t('Что хотите запомнить об этом месте?','What do you want to remember about this place?')}/></label>
          <div className="coordinates">{t('КООРДИНАТЫ','COORDINATES')} <span>{Number(draft.lat ?? coords.lat).toFixed(4)}°, {Number(draft.lon ?? coords.lon).toFixed(4)}°</span></div>
          <div className="modal-actions"><button className="cancel-btn" onClick={()=>setShowEditor(false)}>{t('Отмена','Cancel')}</button><button className="primary-btn" onClick={addPlace}><Check size={15}/>{t('Сохранить место','Save place')}</button></div>
        </section>
      </div>
    )}
    {notice && <div className="toast"><Check size={15}/>{notice}</div>}
  </main>
  return data.language === 'en' ? translateTree(appView) : appView
}

type AtlasGraphNode = SimulationNodeDatum & { id:string; place:Place; radius:number; pulse?:number; out?:number; bornAt?:number; layoutCategory:string; entranceOrigin?:{x:number;y:number} }
type AtlasGraphLink = SimulationLinkDatum<AtlasGraphNode> & { category:string }
type AtlasGraphSettings = { size:number; dist:number; gap:number; rep:number; cross:number }
const defaultAtlasGraphSettings:AtlasGraphSettings={size:7,dist:64,gap:14,rep:120,cross:900}
const DEFAULT_ATLAS_GRAPH_SCALE=.45
const MIN_ATLAS_GRAPH_SCALE=.05
function loadAtlasGraphSettings(storage:WorkspaceStorage):AtlasGraphSettings{
  try{
    const raw=JSON.parse(storage.getItem('world-atlas-graph-settings')||'{}')
    if(!raw||typeof raw!=='object')return defaultAtlasGraphSettings
    const value=(key:keyof AtlasGraphSettings,min:number,max:number)=>typeof raw[key]==='number'&&Number.isFinite(raw[key])?Math.max(min,Math.min(max,raw[key])):defaultAtlasGraphSettings[key] as number
    return {size:value('size',3,16),dist:value('dist',16,320),gap:value('gap',0,90),rep:value('rep',0,800),cross:value('cross',0,3000)}
  }catch{return defaultAtlasGraphSettings}
}

function CountryConstellation({ places, categories, categoryCounts, categoryColors, layoutPositions, language, visitedCount, favoriteCount, avgScore, selectionMode, selectedIds, onSelectionChange, onSelect, onToggleFavorite, onOpenNote }: { places: Place[]; categories:string[]; categoryCounts:Record<string,number>; categoryColors?:Record<string,string>; layoutPositions:Map<string,{x:number;y:number}>; language: 'ru' | 'en'; visitedCount:number; favoriteCount:number; avgScore:string; selectionMode:boolean; selectedIds:string[]; onSelectionChange:(ids:string[])=>void; onSelect: (place: Place) => void; onToggleFavorite:(id:string)=>void; onOpenNote:(place:Place)=>void }) {
  const {storage}=useWorkspace()
  const canvasRef=useRef<HTMLCanvasElement>(null)
  const stageRef=useRef<HTMLDivElement>(null)
  const simulationRef=useRef<Simulation<AtlasGraphNode,AtlasGraphLink>|null>(null)
  const graphNodesRef=useRef<AtlasGraphNode[]>([])
  const transformRef=useRef<ZoomTransform>((()=>{const camera=readWorkspaceJson<{k:number;x:number;y:number}|null>(storage,'world-atlas-graph-camera',null);return camera&&[camera.k,camera.x,camera.y].every(Number.isFinite)&&camera.k>=MIN_ATLAS_GRAPH_SCALE&&camera.k<=4?zoomIdentity.translate(camera.x,camera.y).scale(camera.k):zoomIdentity.scale(DEFAULT_ATLAS_GRAPH_SCALE)})())
  const hoveredRef=useRef<AtlasGraphNode|null>(null)
  const drawRef=useRef<()=>void>(()=>{})
  const callbacksRef=useRef({onSelect,onToggleFavorite,onSelectionChange,onOpenNote})
  const flagImagesRef=useRef<Record<string,HTMLImageElement>>({})
  const clickTimerRef=useRef<number|null>(null)
  const draggedNodeRef=useRef<AtlasGraphNode|null>(null)
  const favoritePendingRef=useRef(new Set<string>())
  const pointerDragRef=useRef<{pointerId:number;nodeId:string;offsetX:number;offsetY:number;startX:number;startY:number;moved:boolean}|null>(null)
  const selectionModeRef=useRef(selectionMode)
  const selectedIdsRef=useRef(selectedIds)
  const graphSelectionRef=useRef<{pointerId:number;startX:number;startY:number;x:number;y:number;shift:boolean;moved:boolean}|null>(null)
  const languageRef=useRef(language)
  languageRef.current=language
  selectionModeRef.current=selectionMode
  selectedIdsRef.current=selectedIds
  const graphStructureKey=JSON.stringify(places.map(place=>[place.id,place.name,place.country,place.lon,place.lat,place.category]))
  const [settingsOpen,setSettingsOpen]=useState(false)
  const [graphSettings,setGraphSettings]=useState<AtlasGraphSettings>(()=>loadAtlasGraphSettings(storage))
  const categoryDisplayName=(category:string)=>language==='ru'?(category==='Свои'?'Свои места':category):({'Хочу переехать':'Move here','Рассматриваю':'Considering','Отпало':'Not interested','Был':'Visited','Свои':'Custom'} as Record<string,string>)[category]||category
  useEffect(()=>{try{storage.setItem('world-atlas-graph-settings',JSON.stringify(graphSettings))}catch{}},[graphSettings])
  const updateGraphSettings=(patch:Partial<AtlasGraphSettings>)=>setGraphSettings(current=>{const next={...current,...patch};try{storage.setItem('world-atlas-graph-settings',JSON.stringify(next))}catch{}return next})
  const stageTop=stageRef.current?.getBoundingClientRect().top??window.innerHeight
  const settingsTop=Math.max(12,Math.min(stageTop,window.innerHeight-220))
  const settingsMaxHeight=Math.max(120,Math.min(520,window.innerHeight-settingsTop-12))
  useEffect(()=>{callbacksRef.current={onSelect,onToggleFavorite,onSelectionChange,onOpenNote}},[onSelect,onToggleFavorite,onSelectionChange,onOpenNote])
  useEffect(()=>{drawRef.current()},[selectedIds,selectionMode,language])
  useEffect(()=>{if(canvasRef.current)canvasRef.current.style.cursor=selectionMode?'crosshair':'grab'},[selectionMode])
  useEffect(()=>{
    const latestPlaces=new Map(places.map(place=>[place.id,place]))
    graphNodesRef.current.forEach(node=>{const place=latestPlaces.get(node.id);if(place)node.place=place})
    drawRef.current()
  },[places])

  useEffect(()=>{
    const canvas=canvasRef.current,stage=stageRef.current
    if(!canvas||!stage)return
    const context=canvas.getContext('2d')
    if(!context)return
    let width=Math.max(1,stage.clientWidth),height=Math.max(80,stage.clientHeight),dpr=window.devicePixelRatio||1
    const previous=new Map(graphNodesRef.current.map(node=>[node.id,node]))
    simulationRef.current?.stop()
    const activeCategories=[...new Set(places.map(place=>place.category))].sort()
    // The simulation has a stable logical viewport. Wheel/pan controls the
    // camera only, so zooming cannot crush its nodes against the visible edges.
    const layoutView=()=>({width,height,k:DEFAULT_ATLAS_GRAPH_SCALE,x:0,y:0})
    let categoryCenters=constellationCenters(activeCategories,width,height)
    const categoryIndexes=new Map<string,number>()
    const nodes:AtlasGraphNode[]=places.map((place,index)=>{
      const old=previous.get(place.id)
      const saved=layoutPositions.get(place.id)
      const groupIndex=categoryIndexes.get(place.category)||0
      categoryIndexes.set(place.category,groupIndex+1)
      const groupCount=places.filter(peer=>peer.category===place.category).length
      const center=categoryCenters.get(place.category)??{x:width*.5,y:height*.5,width,height}
      const {x,y}=constellationRingPosition(groupIndex,groupCount,place.category,center,Math.max(40,graphSettings.dist*DEFAULT_ATLAS_GRAPH_SCALE))
      const moved=Boolean(old&&old.layoutCategory!==place.category)
      const arriving=Boolean(previous.size&&(!old||moved))
      const peers=[...previous.values()].filter(peer=>peer.id!==place.id&&peer.layoutCategory===place.category)
      const neighbor=peers[peers.length-1]
      const origin=arriving?{x:neighbor?.x??x/DEFAULT_ATLAS_GRAPH_SCALE,y:neighbor?.y??y/DEFAULT_ATLAS_GRAPH_SCALE}:undefined
      const position=origin
        ? {x:origin.x+18/DEFAULT_ATLAS_GRAPH_SCALE,y:origin.y+10/DEFAULT_ATLAS_GRAPH_SCALE}
        : {x:(saved?saved.x*width:x)/DEFAULT_ATLAS_GRAPH_SCALE,y:(saved?saved.y*height:y)/DEFAULT_ATLAS_GRAPH_SCALE}
      return {
        id:place.id,place,layoutCategory:place.category,radius:graphSettings.size,
        pulse:old?.pulse??0,out:old?.out??0,
        x:arriving?position.x:old?.x??position.x,
        y:arriving?position.y:old?.y??position.y,
        vx:arriving?0:old?.vx??0,vy:arriving?0:old?.vy??0,
        bornAt:arriving?Infinity:old?.bornAt??(saved?-Infinity:Infinity),
        entranceOrigin:origin??old?.entranceOrigin,
      }
    })
    const links:AtlasGraphLink[]=[]
    links.push(...constellationEdges(nodes))
    const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches
    graphNodesRef.current=nodes

    const density=()=>Math.max(.72,Math.min(1,Math.sqrt(Math.max(1,(width-82)*height)/Math.max(1,nodes.length*5500))))
    const labels=new Map<string,{key:string;lines:string[];width:number;font:number;lineHeight:number}>()
    const labelInfo=(node:AtlasGraphNode)=>{
      const font=11*density(),label=placeDisplayName(node.place,languageRef.current)
      const key=`${label}:${font}`,cached=labels.get(node.id)
      if(cached?.key===key)return cached
      context.font=`${font}px system-ui, sans-serif`
      const max=118*density(),lines:string[]=[]
      let line=''
      for(const word of label.split(/\s+/)){
        if(line&&context.measureText(`${line} ${word}`).width>max){lines.push(line);line=word}else line=line?`${line} ${word}`:word
      }
      if(line)lines.push(line)
      if(lines.length>2)lines.splice(1,lines.length-1,lines.slice(1).join(' '))
      for(let i=0;i<lines.length;i++){
        let value=lines[i]
        if(context.measureText(value).width>max){while(value.length&&context.measureText(value+'\u2026').width>max)value=value.slice(0,-1);lines[i]=value+'\u2026'}
      }
      const result={key,lines,width:Math.max(0,...lines.map(value=>context.measureText(value).width)),font,lineHeight:font*1.25}
      labels.set(node.id,result);return result
    }
    const footprint=(node:AtlasGraphNode)=>{
      const k=DEFAULT_ATLAS_GRAPH_SCALE,r=node.radius*k,label=labelInfo(node)
      const half=Math.max(r+(hasPlaceNote(node.place)?12:2),label.width/2+2)
      const top=node.place.favorite?Math.max(r+2,r*.82+6):r+2
      return {left:-half,right:half,top:-top,bottom:r+5+(label.lines.length-1)*label.lineHeight+label.font+2}
    }
    const boundedPoint=(node:AtlasGraphNode,x:number,y:number):[number,number]=>{
      const f=footprint(node),k=DEFAULT_ATLAS_GRAPH_SCALE
      const left=4-f.left,right=Math.max(left,width-82-4-f.right),top=4-f.top,bottom=Math.max(top,height-4-f.bottom)
      return [Math.max(left,Math.min(right,x*k))/k,Math.max(top,Math.min(bottom,y*k))/k]
    }
    const physics=constellationForce<AtlasGraphNode,AtlasGraphLink>(nodes,graphSettings,layoutView,()=>draggedNodeRef.current,footprint,reducedMotion)
    let favoriteAnimationFrame:number|null=null
    const animateFavoriteChange=()=>{
      if(favoriteAnimationFrame!==null)return
      const frame=()=>{
        favoriteAnimationFrame=null
        drawRef.current()
        if(nodes.some(node=>(node.pulse??0)>0||(node.out??0)>0))favoriteAnimationFrame=window.requestAnimationFrame(frame)
      }
      favoriteAnimationFrame=window.requestAnimationFrame(frame)
    }
    const changeFavorite=(node:AtlasGraphNode,favorite:boolean)=>{
      if(Boolean(node.place.favorite)===favorite||favoritePendingRef.current.has(node.id))return
      favoritePendingRef.current.add(node.id)
      if(favorite)node.pulse=1;else node.out=1
      animateFavoriteChange()
      callbacksRef.current.onToggleFavorite(node.id)
      window.setTimeout(()=>favoritePendingRef.current.delete(node.id),350)
    }
    const toggleFavoriteManually=(node:AtlasGraphNode)=>{
      changeFavorite(node,!node.place.favorite)
    }
    const linkForce=forceLink<AtlasGraphNode,AtlasGraphLink>(links).id(node=>node.id).distance(link=>{
      const source=link.source as AtlasGraphNode,target=link.target as AtlasGraphNode,k=DEFAULT_ATLAS_GRAPH_SCALE
      return Math.max(graphSettings.dist,source.radius+target.radius+graphSettings.gap+12,(Math.max(labelInfo(source).width,labelInfo(target).width)+10)/k)
    }).strength(.045).iterations(2)
    const simulation=forceSimulation<AtlasGraphNode>(nodes)
      .force('link',linkForce)
      .force('layout',physics.force)
      .velocityDecay(.32)
      .alpha(.45)
      .alphaTarget(.14)
      .alphaDecay(.035)
      .stop()
    // Settle the first frame offscreen; opening the panel never exposes a tangled seed layout.
    if(!previous.size)simulation.tick(150)
    physics.settled()
    simulationRef.current=simulation
    const startPendingEntrance=()=>{
      const openingAt=performance.now(),indexes=new Map<string,number>()
      nodes.forEach(node=>{
        const index=indexes.get(node.place.category)??0;indexes.set(node.place.category,index+1)
        if(node.bornAt===Infinity)node.bornAt=node.entranceOrigin?openingAt+Math.min(index*35,140):openingAt+Math.min(index*85,1000)+activeCategories.indexOf(node.place.category)*60
      })
    }

    const renderedNode=(node:AtlasGraphNode)=>{
      const entrance=constellationEntrance(performance.now(),node.bornAt??-Infinity,reducedMotion,Boolean(node.entranceOrigin))
      const cx=node.entranceOrigin?.x??(width-82)/2/DEFAULT_ATLAS_GRAPH_SCALE,cy=node.entranceOrigin?.y??height/2/DEFAULT_ATLAS_GRAPH_SCALE
      const angle=(1-entrance.spread)*.18,dx=(node.x??cx)-cx,dy=(node.y??cy)-cy
      return {...entrance,x:cx+(dx*Math.cos(angle)-dy*Math.sin(angle))*entrance.spread,y:cy+(dx*Math.sin(angle)+dy*Math.cos(angle))*entrance.spread,r:node.radius*entrance.size}
    }

    const hitAt=(screenX:number,screenY:number)=>{
      const transform=transformRef.current
      let nearest:{node:AtlasGraphNode;isNote:boolean;distance:number}|null=null
      for(const node of nodes){
        const p=renderedNode(node)
        if(p.progress<=.8)continue
        const x=transform.applyX(p.x),y=transform.applyY(p.y),radius=p.r*transform.k
        const circleDistance=Math.hypot(x-screenX,y-screenY)
        if(circleDistance<radius+6&&(!nearest||circleDistance<nearest.distance))nearest={node,isNote:false,distance:circleDistance}
        if(hasPlaceNote(node.place)){
          const badgeDistance=Math.hypot(x-radius*.85-4-screenX,y+radius*.7-screenY)
          if(badgeDistance<4&&(!nearest||badgeDistance<nearest.distance))nearest={node,isNote:true,distance:badgeDistance}
        }
      }
      return nearest
    }
    const nodeAt=(screenX:number,screenY:number)=>hitAt(screenX,screenY)?.node??null
    let visibleCaptionIds=new Set<string>()
    const captionVisibility=new Map<string,number>()
    const draw=()=>{
      if(!context)return
      context.setTransform(dpr,0,0,dpr,0,0)
      context.clearRect(0,0,width,height)
      const transform=transformRef.current,hovered=hoveredRef.current,activeNode=draggedNodeRef.current??hovered,activeCategory=activeNode?.place.category
      const rendered=new Map(nodes.map(node=>[node,renderedNode(node)]))
      const opening=nodes.some(node=>rendered.get(node)!.progress<1)
      const declutter=opening||transform.k<.25
      const visibleLabels=new Set<AtlasGraphNode>(),captionBounds:{left:number;right:number;top:number;bottom:number}[]=[]
      const captionPriority=(node:AtlasGraphNode)=>(node===activeNode?8:0)+(selectedIdsRef.current.includes(node.id)?4:0)+(node.place.favorite?1:0)+(visibleCaptionIds.has(node.id)?.5:0)
      if(declutter)for(const node of [...nodes].sort((a,b)=>captionPriority(b)-captionPriority(a)||rendered.get(b)!.progress-rendered.get(a)!.progress)){
        const p=rendered.get(node)!,label=labelInfo(node)
        if(p.labelOpacity<.05)continue
        const x=transform.applyX(p.x),y=transform.applyY(p.y)+p.r*transform.k+5
        const rect={left:x-label.width/2-3,right:x+label.width/2+3,top:y-2,bottom:y+label.lines.length*label.lineHeight+2}
        if(captionBounds.some(other=>rect.left<other.right&&rect.right>other.left&&rect.top<other.bottom&&rect.bottom>other.top))continue
        visibleLabels.add(node);captionBounds.push(rect)
      }
      visibleCaptionIds=new Set([...visibleLabels].map(node=>node.id))
      context.save();context.translate(transform.x,transform.y);context.scale(transform.k,transform.k)
      for(const link of links){
        const source=link.source as AtlasGraphNode,target=link.target as AtlasGraphNode
        const active=Boolean(activeCategory&&link.category===activeCategory)
        const a=rendered.get(source)!,b=rendered.get(target)!
        context.globalAlpha=(activeCategory&&!active ? .14 : 1)*Math.min(a.opacity,b.opacity)
        context.strokeStyle=colorForCategory(link.category,categoryColors)
        context.lineWidth=(active?1.8:1)/transform.k
        context.beginPath();context.moveTo(a.x,a.y);context.lineTo(b.x,b.y);context.stroke()
      }
      for(const node of nodes){
        const {x,y,r,opacity,labelOpacity}=rendered.get(node)!
        if((node.pulse??0)>0){context.globalAlpha=node.pulse??0;context.strokeStyle=colorForCategory(node.place.category,categoryColors);context.lineWidth=2/transform.k;context.beginPath();context.arc(x,y,r+(1-(node.pulse??0))*14,0,Math.PI*2);context.stroke();node.pulse=Math.max(0,(node.pulse??0)-.03);context.globalAlpha=1}
        if((node.out??0)>0){context.globalAlpha=node.out??0;context.strokeStyle='#ff6b6b';context.lineWidth=2/transform.k;context.beginPath();context.arc(x,y,r+(node.out??0)*14,0,Math.PI*2);context.stroke();context.font=`${11/transform.k}px system-ui`;context.textAlign='center';context.textBaseline='middle';context.fillStyle=colorForCategory(node.place.category,categoryColors);context.fillText('★',x+r*.85+(1-(node.out??0))*12,y-r*.85-(1-(node.out??0))*16);node.out=Math.max(0,(node.out??0)-.03);context.globalAlpha=1}
        const image=flagImagesRef.current[countryFlagCode(node.place.country||node.place.name)]
        context.globalAlpha=(activeCategory&&node.place.category!==activeCategory ? .24 : 1)*opacity
        context.save();context.beginPath();context.arc(x,y,r,0,Math.PI*2);context.clip()
        if(image?.complete&&image.naturalWidth)context.drawImage(image,x-r,y-r,r*2,r*2)
        else{context.fillStyle=node.place.favorite?'#d6ad71':'#8198b8';context.fillRect(x-r,y-r,r*2,r*2)}
        const shine=context.createRadialGradient(x-r*.35,y-r*.4,0,x,y,r*1.45)
        shine.addColorStop(0,'rgba(255,255,255,.28)');shine.addColorStop(.65,'rgba(255,255,255,0)');shine.addColorStop(1,'rgba(0,0,0,.38)')
        context.fillStyle=shine;context.fillRect(x-r,y-r,r*2,r*2);context.restore()
        context.globalAlpha=(activeCategory&&node.place.category!==activeCategory ? .24 : 1)*opacity
        const isSelected=selectedIdsRef.current.includes(node.id)
        context.strokeStyle=isSelected?'#ffffff':node===activeNode||node.place.favorite?colorForCategory(node.place.category,categoryColors):'rgba(229,238,242,.72)'
        context.lineWidth=(isSelected?2.8:node===activeNode?2:1.2)/transform.k;context.beginPath();context.arc(x,y,r+(isSelected?2:0),0,Math.PI*2);context.stroke()
        if(node.place.favorite){
          const sx=x+r*.82,sy=y-r*.82,size=11
          context.globalAlpha=opacity;context.font=`${size/transform.k}px system-ui`;context.textAlign='center';context.textBaseline='middle';context.lineWidth=3/transform.k;context.strokeStyle='#11151b';context.strokeText('★',sx,sy);context.fillStyle=colorForCategory(node.place.category,categoryColors);context.fillText('★',sx,sy)
        }
        if(hasPlaceNote(node.place)){
          const bx=x-r*.85-4/transform.k,by=y+r*.7,size=8/transform.k
          context.globalAlpha=opacity
          context.fillStyle='#17242c';context.beginPath();context.arc(bx,by,size*.7,0,Math.PI*2);context.fill()
          drawNoteIcon(context,bx,by,size,NOTE_COLOR)
        }
        const captionTarget=!declutter||visibleLabels.has(node)?1:0
        const captionAlpha=reducedMotion?captionTarget:(captionVisibility.get(node.id)??captionTarget)+((captionTarget-(captionVisibility.get(node.id)??captionTarget))*.2)
        captionVisibility.set(node.id,captionAlpha)
        if(height>=44&&captionAlpha>.01){
          const label=labelInfo(node)
          context.globalAlpha=(activeCategory&&node.place.category!==activeCategory ? .28 : 1)*labelOpacity*captionAlpha
          context.font=`${label.font/transform.k}px system-ui, sans-serif`;context.textAlign='center';context.textBaseline='top';context.lineWidth=3/transform.k;context.strokeStyle='#10151bd9'
          label.lines.forEach((line,index)=>{const ly=y+r+(5+index*label.lineHeight)/transform.k;context.strokeText(line,x,ly);context.fillStyle='#edf1f3';context.fillText(line,x,ly)})
        }
      }
      context.restore();context.globalAlpha=1
      const selectionBox=graphSelectionRef.current
      if(selectionBox?.moved){const left=Math.min(selectionBox.startX,selectionBox.x),top=Math.min(selectionBox.startY,selectionBox.y),boxWidth=Math.abs(selectionBox.x-selectionBox.startX),boxHeight=Math.abs(selectionBox.y-selectionBox.startY);context.fillStyle='rgba(101,217,172,.14)';context.strokeStyle='#65d9ac';context.lineWidth=1;context.fillRect(left,top,boxWidth,boxHeight);context.strokeRect(left,top,boxWidth,boxHeight)}
    }
    drawRef.current=draw
    simulation.on('tick',draw)
    let stageVisible=false
    const resize=()=>{
      const nextWidth=stage.clientWidth,nextHeight=stage.clientHeight,nextDpr=window.devicePixelRatio||1
      if(nextWidth<100||nextHeight<44||document.hidden){
        stageVisible=false;simulation.stop()
        nodes.forEach(node=>{node.fx=null;node.fy=null})
        draggedNodeRef.current=null
        const pointer=pointerDragRef.current
        if(pointer&&canvas.hasPointerCapture(pointer.pointerId))canvas.releasePointerCapture(pointer.pointerId)
        pointerDragRef.current=null
        return
      }
      const becameVisible=!stageVisible,resized=nextWidth!==width||nextHeight!==height
      stageVisible=true
      startPendingEntrance()
      if(resized){
        resizeConstellation(nodes,layoutView(),{width:nextWidth,height:nextHeight,k:DEFAULT_ATLAS_GRAPH_SCALE,x:0,y:0})
      }
      width=nextWidth;height=nextHeight;dpr=nextDpr
      canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr)
      canvas.style.width=`${width}px`;canvas.style.height=`${height}px`
      nodes.forEach(node=>{node.radius=graphSettings.size})
      categoryCenters=constellationCenters(activeCategories,width,height)
      linkForce.distance(linkForce.distance())
      if(resized||becameVisible)simulation.alpha(Math.max(simulation.alpha(),.3)).alphaTarget(.14).restart()
      draw()
    }
    const observer=new ResizeObserver(resize);observer.observe(stage);resize()
    document.addEventListener('visibilitychange',resize)
    const selection=select<HTMLCanvasElement,AtlasGraphNode>(canvas)
    const zoomBehavior=zoom<HTMLCanvasElement,AtlasGraphNode>().scaleExtent([MIN_ATLAS_GRAPH_SCALE,4]).filter(event=>event.type==='wheel'||(!selectionModeRef.current&&!event.button&&!nodeAt(event.offsetX,event.offsetY))).on('zoom',event=>{transformRef.current=event.transform;draw()})
    selection.call(zoomBehavior).on('dblclick.zoom',null)
    selection.call(zoomBehavior.transform,transformRef.current)
    const savedDrag=pointerDragRef.current
    let activePointerId:number|null=savedDrag?.pointerId??null,activeNode:AtlasGraphNode|null=savedDrag?nodes.find(node=>node.id===savedDrag.nodeId)??null:null,dragOffsetX=savedDrag?.offsetX??0,dragOffsetY=savedDrag?.offsetY??0,pointerStartX=savedDrag?.startX??0,pointerStartY=savedDrag?.startY??0,dragMoved=savedDrag?.moved??false,skipPointerClick=false
    if(savedDrag&&!activeNode){pointerDragRef.current=null;activePointerId=null}
    if(activeNode&&dragMoved)draggedNodeRef.current=activeNode
    const pointerPosition=(event:PointerEvent):[number,number]=>{const rect=canvas.getBoundingClientRect();return [(event.clientX-rect.left)*width/rect.width,(event.clientY-rect.top)*height/rect.height]}
    const finishPointerDrag=(event?:PointerEvent)=>{
      if(activePointerId===null||!activeNode||(event&&event.pointerId!==activePointerId))return
      const node=activeNode
      if(dragMoved){skipPointerClick=true;window.setTimeout(()=>{skipPointerClick=false},0)}
      if(dragMoved){node.fx=null;node.fy=null;draggedNodeRef.current=null;simulation.alphaTarget(.14)}
      activePointerId=null;activeNode=null;pointerDragRef.current=null;canvas.style.cursor='grab'
    }
    const onPointerDown=(event:PointerEvent)=>{
      if(event.pointerType==='mouse'&&event.button!==0)return
      if(selectionModeRef.current){
        event.preventDefault();event.stopPropagation()
        const [screenX,screenY]=pointerPosition(event)
        graphSelectionRef.current={pointerId:event.pointerId,startX:screenX,startY:screenY,x:screenX,y:screenY,shift:event.shiftKey,moved:false}
        if(canvas.setPointerCapture)canvas.setPointerCapture(event.pointerId)
        draw();return
      }
      const [screenX,screenY]=pointerPosition(event),node=nodeAt(screenX,screenY)
      if(!node)return
      event.preventDefault();event.stopPropagation()
      activePointerId=event.pointerId;activeNode=node;pointerStartX=screenX;pointerStartY=screenY;dragMoved=false
      const [worldX,worldY]=transformRef.current.invert([screenX,screenY])
      dragOffsetX=node.x!-worldX;dragOffsetY=node.y!-worldY
      pointerDragRef.current={pointerId:event.pointerId,nodeId:node.id,offsetX:dragOffsetX,offsetY:dragOffsetY,startX:pointerStartX,startY:pointerStartY,moved:false}
      if(canvas.setPointerCapture)canvas.setPointerCapture(event.pointerId)
    }
    const onPointerMove=(event:PointerEvent)=>{
      const selecting=graphSelectionRef.current
      if(selecting&&selecting.pointerId===event.pointerId){
        event.preventDefault()
        const [screenX,screenY]=pointerPosition(event)
        selecting.x=screenX;selecting.y=screenY;selecting.moved=selecting.moved||Math.hypot(screenX-selecting.startX,screenY-selecting.startY)>3
        draw();return
      }
      if(activePointerId!==event.pointerId||!activeNode)return
      event.preventDefault()
      const [screenX,screenY]=pointerPosition(event),[worldX,worldY]=transformRef.current.invert([screenX,screenY])
      if(!dragMoved){
        if(Math.hypot(screenX-pointerStartX,screenY-pointerStartY)<=3)return
        dragMoved=true;draggedNodeRef.current=activeNode
        simulation.alphaTarget(.14).restart();canvas.style.cursor='grabbing'
      }
      if(pointerDragRef.current)pointerDragRef.current.moved=true
      const node=activeNode,[nextX,nextY]=boundedPoint(node,worldX+dragOffsetX,worldY+dragOffsetY)
      const previousX=node.fx??node.x??nextX,previousY=node.fy??node.y??nextY
      physics.follow(node,nextX-previousX,nextY-previousY)
      node.fx=nextX;node.fy=nextY;node.x=nextX;node.y=nextY
    }
    const onPointerUp=(event:PointerEvent)=>{
      const selecting=graphSelectionRef.current
      if(selecting&&selecting.pointerId===event.pointerId){
        event.preventDefault()
        const [screenX,screenY]=pointerPosition(event),left=Math.min(selecting.startX,screenX),right=Math.max(selecting.startX,screenX),top=Math.min(selecting.startY,screenY),bottom=Math.max(selecting.startY,screenY)
        const found=selecting.moved&&right-left>5&&bottom-top>5?nodes.filter(node=>{
          const p=renderedNode(node),[x,y]=transformRef.current.apply([p.x,p.y])
          return p.progress>.8&&x>=left&&x<=right&&y>=top&&y<=bottom
        }).map(node=>node.id):(()=>{const node=nodeAt(screenX,screenY);return node?[node.id]:[]})()
        callbacksRef.current.onSelectionChange([...new Set([...(selecting.shift?selectedIdsRef.current:[]),...found])])
        graphSelectionRef.current=null;draw();return
      }
      finishPointerDrag(event)
    }
    const onPointerCancel=(event:PointerEvent)=>{if(graphSelectionRef.current?.pointerId===event.pointerId){graphSelectionRef.current=null;draw();return}finishPointerDrag(event)}
    canvas.addEventListener('pointerdown',onPointerDown);canvas.addEventListener('pointermove',onPointerMove);canvas.addEventListener('pointerup',onPointerUp);canvas.addEventListener('pointercancel',onPointerCancel);canvas.addEventListener('lostpointercapture',onPointerCancel)
    selection.on('mousemove.atlas',event=>{const node=nodeAt(event.offsetX,event.offsetY);if(node!==hoveredRef.current){hoveredRef.current=node;canvas.title=node?placeDisplayName(node.place,languageRef.current)+(hasPlaceNote(node.place)?' \u00b7 '+(languageRef.current==='ru'?'\u0417\u0430\u043f\u0438\u0441\u044c: ':'Note: ')+noteExcerpt(node.place.note,80):''):'';canvas.style.cursor=selectionModeRef.current?'crosshair':node?'pointer':'grab';draw()}}).on('mouseleave.atlas',()=>{hoveredRef.current=null;canvas.title='';canvas.style.cursor=selectionModeRef.current?'crosshair':'grab';draw()}).on('click.atlas',event=>{if(selectionModeRef.current)return;const hit=hitAt(event.offsetX,event.offsetY),node=hit?.node;if(!node)return;if(skipPointerClick){skipPointerClick=false;return}if(clickTimerRef.current!==null)window.clearTimeout(clickTimerRef.current);const isNote=Boolean(hit?.isNote);clickTimerRef.current=window.setTimeout(()=>{if(isNote)callbacksRef.current.onOpenNote(node.place);else callbacksRef.current.onSelect(node.place)},220)}).on('dblclick.favorite',event=>{if(selectionModeRef.current)return;const hit=hitAt(event.offsetX,event.offsetY),node=hit?.node;if(!node)return;if(skipPointerClick){skipPointerClick=false;return}if(clickTimerRef.current!==null){window.clearTimeout(clickTimerRef.current);clickTimerRef.current=null}if(hit?.isNote)callbacksRef.current.onOpenNote(node.place);else toggleFavoriteManually(node)})
    canvas.style.cursor=selectionModeRef.current?'crosshair':'grab'
    for(const place of places){const code=countryFlagCode(place.country||place.name);if(code&&!flagImagesRef.current[code]){const image=new Image();image.crossOrigin='anonymous';image.onload=()=>drawRef.current();image.onerror=()=>{if(image.src.endsWith('/w160/'+code.toLowerCase()+'.png'))image.src=`https://flagcdn.com/w80/${code.toLowerCase()}.png`};image.src=`https://flagcdn.com/w160/${code.toLowerCase()}.png`;flagImagesRef.current[code]=image}}
    draw()
    return()=>{observer.disconnect();document.removeEventListener('visibilitychange',resize);if(favoriteAnimationFrame!==null)window.cancelAnimationFrame(favoriteAnimationFrame);layoutPositions.clear();nodes.forEach(node=>layoutPositions.set(node.id,{x:(node.x??width/2)*DEFAULT_ATLAS_GRAPH_SCALE/Math.max(width,1),y:(node.y??height/2)*DEFAULT_ATLAS_GRAPH_SCALE/Math.max(height,1)}));try{const {k,x,y}=transformRef.current;storage.setItem('world-atlas-graph-camera',JSON.stringify({k,x,y}))}catch{};simulation.stop();canvas.removeEventListener('pointerdown',onPointerDown);canvas.removeEventListener('pointermove',onPointerMove);canvas.removeEventListener('pointerup',onPointerUp);canvas.removeEventListener('pointercancel',onPointerCancel);canvas.removeEventListener('lostpointercapture',onPointerCancel);selection.on('.zoom',null).on('.atlas',null).on('.favorite',null);if(clickTimerRef.current!==null)window.clearTimeout(clickTimerRef.current);simulationRef.current=null}
  },[graphStructureKey,graphSettings,categoryColors,layoutPositions])

  return <section className="atlas-constellation" aria-label={language==='ru'?'Сохранённые места на карте связей':'Saved places constellation'}>
    <div className="constellation-heading"><div className="constellation-legend" aria-label={language==='ru'?'Цвета категорий':'Category colors'}>{categories.map(category=><span className="constellation-legend-item" key={category} title={categoryDisplayName(category)}><i style={{background:colorForCategory(category,categoryColors)}}/><span className="constellation-legend-copy"><b>{categoryDisplayName(category)}</b><small>{categoryCounts[category]??0} {language==='ru'?'мест':'places'}</small></span></span>)}</div><small className="constellation-note">{language==='ru'?'Показываются только выбранные страны. Города и другие места в обзоре не отображаются.':'Only selected countries appear here. Cities and other places are not shown in Overview.'}</small></div>
    <div className="constellation-stat-rail">
      <button type="button" className="constellation-settings-toggle" onClick={()=>setSettingsOpen(value=>!value)} aria-expanded={settingsOpen} aria-label={language==='ru'?'Настройки графа':'Graph settings'} title={language==='ru'?'Настройки графа':'Graph settings'}><Settings2 size={15}/></button>
      <div title={language==='ru'?'Места':'Places'}><MapPinned size={15}/><b>{String(visitedCount).padStart(2,'0')}</b></div>
      <div className="favorite-stat" title={language==='ru'?'Избранное':'Favorites'}><Star size={15} fill="currentColor"/><b>{String(favoriteCount).padStart(2,'0')}</b></div>
      <div title={language==='ru'?'Средняя оценка':'Average rating'}><ChartsIcon size={15}/><b>{avgScore}<em>/10</em></b></div>
    </div>
    <div className="constellation-stage" ref={stageRef}>
      <canvas className="constellation-canvas" ref={canvasRef} aria-label={language==='ru'?'Интерактивный граф сохранённых мест':'Interactive saved places graph'}/>
      {places.length===0&&<div className="constellation-empty"><Globe2 size={22}/><b>{language==='ru'?'Выбранные страны появятся здесь':'Your selected countries will appear here'}</b><small>{language==='ru'?'Добавьте страну в атлас, чтобы создать первый узел.':'Add a country to the atlas to create the first node.'}</small></div>}
      {settingsOpen&&createPortal(<div className="graph-settings" style={{top:settingsTop,maxHeight:settingsMaxHeight}} onPointerDown={event=>event.stopPropagation()}>
        <div className="graph-settings-title"><b>{language==='ru'?'Настройки графа':'Graph settings'}</b><button type="button" onClick={()=>setSettingsOpen(false)} aria-label={language==='ru'?'Закрыть':'Close'}><X size={13}/></button></div>
        <label><span>{language==='ru'?'Размер шариков':'Node size'}<b>{graphSettings.size}</b></span><input type="range" min="3" max="16" step="1" value={graphSettings.size} onChange={event=>updateGraphSettings({size:Number(event.target.value)})}/></label>
        <label><span>{language==='ru'?'Длина связей':'Link length'}<b>{graphSettings.dist}</b></span><input type="range" min="16" max="320" step="2" value={graphSettings.dist} onChange={event=>updateGraphSettings({dist:Number(event.target.value)})}/></label>
        <label><span>{language==='ru'?'Расстояние между шариками':'Node spacing'}<b>{graphSettings.gap}</b></span><input type="range" min="0" max="90" step="1" value={graphSettings.gap} onChange={event=>updateGraphSettings({gap:Number(event.target.value)})}/></label>
        <label><span>{language==='ru'?'Отталкивание внутри группы':'Within-group repulsion'}<b>{graphSettings.rep}</b></span><input type="range" min="0" max="800" step="10" value={graphSettings.rep} onChange={event=>updateGraphSettings({rep:Number(event.target.value)})}/></label>
        <label><span>{language==='ru'?'Отталкивание групп':'Between-group repulsion'}<b>{graphSettings.cross}</b></span><input type="range" min="0" max="3000" step="25" value={graphSettings.cross} onChange={event=>updateGraphSettings({cross:Number(event.target.value)})}/></label>
        <button type="button" className="graph-settings-reset" onClick={()=>{setGraphSettings(defaultAtlasGraphSettings);try{storage.setItem('world-atlas-graph-settings',JSON.stringify(defaultAtlasGraphSettings))}catch{}}}>{language==='ru'?'Сбросить настройки':'Reset settings'}</button>
      </div>,document.body)}
    </div>
  </section>
}

function countryFlagCode(country:string){
  const normalized=normalizeSearchText(country)
  const aliases:Record<string,string>={'usa':'US','united states of america':'US','uk':'GB','united kingdom':'GB','south korea':'KR','north korea':'KP','czechia':'CZ','czech republic':'CZ','turkiye':'TR','uae':'AE','united arab emirates':'AE'}
  if(aliases[normalized])return aliases[normalized]
  const localCode=countryFlagAliases[normalized as keyof typeof countryFlagAliases]
  if(localCode)return localCode
  if(/^[a-z]{2}$/i.test(country.trim()))return country.trim().toUpperCase()
  return getCountryNames().find(item=>normalizeSearchText(item.ru)===normalized||normalizeSearchText(item.en)===normalized)?.code||''
}

type GeoSuggestion = { type: 'Feature'; geometry: { type: 'Point'; coordinates: [number, number] }; properties: Record<string, any> }
function normalizeSearchText(value: string) { return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\u0451/g,'\u0435').toLocaleLowerCase().trim() }
function countryCodeFromName(value: string) {
  const normalized=normalizeSearchText(value)
  if(/^[a-z]{2}$/i.test(value.trim()))return value.trim().toUpperCase()
  const aliases:Record<string,string>={'китайская народная республика':'CN','people\'s republic of china':'CN'}
  if(aliases[normalized])return aliases[normalized]
  const alias=countryFlagAliases[normalized as keyof typeof countryFlagAliases]
  if(alias)return alias
  return getCountryNames().find(country=>normalizeSearchText(country.ru)===normalized||normalizeSearchText(country.en)===normalized)?.code||''
}
function localizedCountryName(value: string, language: 'ru' | 'en') {
  const code=countryCodeFromName(value)
  return localizedCountryFromCode(code,language)||value
}
function placeNameLabel(place: Pick<Place, 'name' | 'country'>) {
  if(!place.name)return ''
  if(normalizeSearchText(place.name)===normalizeSearchText(place.country||''))return ''
  const nameCode=countryCodeFromName(place.name),countryCode=countryCodeFromName(place.country||'')
  return nameCode&&(!countryCode||nameCode===countryCode)?'':place.name
}
function placeDisplayName(place: Pick<Place, 'name' | 'country'>, language?: 'ru' | 'en') {
  const label=placeNameLabel(place)
  if(label)return label
  const country=place.country||place.name||''
  return language?localizedCountryName(country,language):country
}
function localizedCountryFromCode(code: unknown, language: 'ru' | 'en') {
  const normalizedCode = String(code || '').toUpperCase().replace(/^[-_]/,'')
  return getCountryNames().find(country => country.code === normalizedCode)?.[language] || ''
}
function countryFromMapProperties(properties: Record<string, any> | undefined, language: 'ru' | 'en', selectedName: string) {
  if (!properties) return ''
  const code = properties.countrycode || properties.country_code || properties.iso_a2 || properties.iso_3166_1
  const codedCountry = localizedCountryFromCode(code, language)
  const level = Number(properties.admin_level || properties.adminLevel)
  const kind = [properties.class,properties.place,properties.type,properties.kind].filter(Boolean).join(' ').toLowerCase()
  const isCountry = kind.includes('country') || level === 2
  if (isCountry) return codedCountry || selectedName || String(properties.country || '')
  return String(properties.country || properties.country_name || codedCountry || '')
}
function isCountryMapLabel(properties: Record<string, any> | undefined, name: string, language: 'ru' | 'en') {
  if (!properties) return getCountryNames().some(country => normalizeSearchText(country[language]) === normalizeSearchText(name))
  const level = Number(properties.admin_level || properties.adminLevel)
  const kind = [properties.class,properties.place,properties.type,properties.kind].filter(Boolean).join(' ').toLowerCase()
  return kind.includes('country') || level === 2 || getCountryNames().some(country => normalizeSearchText(country[language]) === normalizeSearchText(name))
}
function pointInRing(lon:number, lat:number, ring:number[][]) {
  let inside = false
  for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [xi,yi]=ring[i], [xj,yj]=ring[j]
    if ((yi>lat)!==(yj>lat) && lon < ((xj-xi)*(lat-yi))/(yj-yi)+xi) inside=!inside
  }
  return inside
}
function pointInPolygon(lon:number, lat:number, polygon:number[][][]) {
  return Boolean(polygon.length && pointInRing(lon,lat,polygon[0]) && !polygon.slice(1).some(ring=>pointInRing(lon,lat,ring)))
}
async function findCountryAt(lon:number, lat:number, language:'ru'|'en') {
  const {default: world} = await import('./data/country-boundaries.json')
  for (const feature of world.features as any[]) {
    const geometry=feature.geometry
    const contains=geometry.type==='Polygon'
      ? pointInPolygon(lon,lat,geometry.coordinates)
      : geometry.type==='MultiPolygon' && geometry.coordinates.some((polygon:number[][][])=>pointInPolygon(lon,lat,polygon))
    if (contains) return language==='ru' ? feature.properties.name_ru || feature.properties.name_en : feature.properties.name_en || feature.properties.name_ru
  }
  return ''
}
async function forwardGeocodeContext(query: string, lon: number, lat: number, language: 'ru' | 'en') {
  if (!query.trim()) return null
  const params = new URLSearchParams({q:query,limit:'5',lon:String(lon),lat:String(lat)})
  const response = await fetch(`https://photon.komoot.io/api/?${params}`, {headers:{'Accept-Language':language}})
  if (!response.ok) return null
  const body = await response.json()
  const features = (body.features || []) as GeoSuggestion[]
  const wanted = normalizeSearchText(query)
  features.sort((a,b) => {
    const rank = (feature:GeoSuggestion) => {
      const name = normalizeSearchText(String(feature.properties.name || ''))
      return name === wanted ? 0 : name.startsWith(wanted) ? 1 : name.includes(wanted) ? 2 : 3
    }
    return rank(a)-rank(b)
  })
  return features[0]?.properties || null
}
let countryFeaturesPromise: Promise<any[]> | null = null
function countryFeatures() {
  countryFeaturesPromise ||= import('./data/country-boundaries.json').then(({default:world}) => world.features as any[])
  return countryFeaturesPromise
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
function coordinatesCenter(geometry: any): [number,number] {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  let best: number[][] = []
  for (const polygon of polygons || []) if ((polygon[0]?.length || 0) > best.length) best = polygon[0]
  if (!best.length) return [0,0]
  const radians=best.map(p=>p[0]*Math.PI/180)
  const lon=Math.atan2(radians.reduce((sum,value)=>sum+Math.sin(value),0),radians.reduce((sum,value)=>sum+Math.cos(value),0))*180/Math.PI
  const ys=best.map(p=>p[1])
  return [lon,(Math.min(...ys)+Math.max(...ys))/2]
}
async function findLocalCountrySuggestions(query: string, language: 'ru'|'en'): Promise<GeoSuggestion[]> {
  const intl=getCountryNames()
  const features=await countryFeatures()
  const ranked=features.map(feature=>{
    const p=feature.properties, country=intl.find(item=>item.code===String(p.iso_a2||'').toUpperCase())
    const en=country?.en || p.name_en || '', ru=country?.ru || p.name_ru || ''
    const rank=Math.min(fuzzyNameRank(en,query),fuzzyNameRank(ru,query),fuzzyNameRank(String(p.iso_a2||''),query))
    return {feature, en, ru, rank}
  }).filter(item=>item.rank<99).sort((a,b)=>a.rank-b.rank).slice(0,6)
  return ranked.map(({feature,en,ru})=>{
    const [lon,lat]=coordinatesCenter(feature.geometry), code=feature.properties.iso_a2
    const name=language==='ru'?ru:en
    return {type:'Feature',geometry:{type:'Point',coordinates:[lon,lat]},properties:{name,country:name,countrycode:code,type:'country',osm_type:'local-country',osm_id:code,name_en:en,name_ru:ru}} as GeoSuggestion
  })
}
async function findPlaceSuggestions(query: string, language: 'ru' | 'en', location: {lat?:number;lon?:number} = {}, signal?: AbortSignal, onPartial?: (features:GeoSuggestion[])=>void): Promise<GeoSuggestion[]> {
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
    remote=(body.features||[]) as GeoSuggestion[]
  } catch(error) {
    if(signal?.aborted) throw error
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
      if(country) names.push(country.ru,country.en)
      return Math.min(...names.map(name=>fuzzyNameRank(name,normalized)))+(p.type==='country'?-0.15:0)
    }
    return rank(a)-rank(b)
  }).slice(0,8)
}
function intlCountry(code: unknown) { return getCountryNames().find(item=>item.code===String(code||'').toUpperCase()) }

function GeoAutocomplete({ value, language, location, placeholder, onChange, onSelect }: { value:string; language:'ru'|'en'; location:{lat?:number;lon?:number}; placeholder:string; onChange:(value:string)=>void; onSelect:(feature:GeoSuggestion)=>void }) {
  const [text,setText] = useState(value)
  const [features,setFeatures] = useState<GeoSuggestion[]>([])
  const [loading,setLoading] = useState(false)
  const [open,setOpen] = useState(false)
  useEffect(() => setText(value), [value])
  useEffect(() => {
    const value=text.trim()
    if (value.length < 2) { setFeatures([]); setLoading(false); return }
    let active=true
    const controller=new AbortController()
    setFeatures([])
    setLoading(true)
    const timer=window.setTimeout(async()=>{
      try {
        const found=await findPlaceSuggestions(value,language,location,controller.signal,partial=>{if(active&&partial.length)setFeatures(partial)})
        if(active) setFeatures(found)
      } catch { if(active&&!controller.signal.aborted) setFeatures([]) }
      finally { if(active) setLoading(false) }
    },160)
    return ()=>{active=false;window.clearTimeout(timer);controller.abort()}
  }, [text, language, location.lat, location.lon])
  return <div className="geo-autocomplete"><input value={text} onChange={e => {setText(e.target.value);onChange(e.target.value)}} onFocus={() => setOpen(true)} onBlur={() => window.setTimeout(() => setOpen(false),120)} placeholder={placeholder} autoComplete="off"/><div className="geo-autocomplete-results" hidden={!open || text.trim().length < 2}>{loading && !features.length ? <div className="geo-autocomplete-state">{language==='ru'?'Ищу места…':'Searching places…'}</div> : features.length ? features.map((feature,i) => { const p=feature.properties; return <button type="button" key={`${p.osm_type}:${p.osm_id}:${i}`} onMouseDown={e=>e.preventDefault()} onClick={()=>{onSelect(feature);setOpen(false);setFeatures([])}}><MapPinned size={14}/><span><b>{p.name||p.city||p.state||p.country}</b><small>{[p.city,p.state,p.country].filter((v:any,i:number,a:any[])=>v&&a.indexOf(v)===i).join(' · ')||p.type}</small></span></button> }) : <div className="geo-autocomplete-state">{language==='ru'?'Ничего не найдено':'No places found'}</div>}</div></div>
}

async function reverseGeocode(lon: number, lat: number, language: 'ru' | 'en', signal?: AbortSignal) {
  const params = new URLSearchParams({ lon: lon.toFixed(5), lat: lat.toFixed(5) })
  const response = await fetch(`https://photon.komoot.io/reverse?${params}`, { signal, headers: { 'Accept-Language': language } })
  if (!response.ok) return null
  const json = await response.json()
  return json.features?.[0]?.properties || null
}

function applyMapLanguage(map: MapLibreMap, language: 'ru' | 'en') {
  for (const layer of map.getStyle()?.layers || []) {
    if (layer.type !== 'symbol') continue
    let textField: unknown
    try { textField = map.getLayoutProperty(layer.id, 'text-field') } catch { continue }
    const field = JSON.stringify(textField || '')
    if (!/name/i.test(field)) continue
    const localized = mapNameExpression(language)
    try { map.setLayoutProperty(layer.id, 'text-field', localized as any) } catch {}
  }
}

const englishUi: Record<string, string> = {
  'Помощь':'Help','Сменить тему интерфейса':'Toggle interface theme','Карта':'Map','Избранное':'Favorites','Сравнение':'Compare','Слои':'Layers','Настройки':'Settings','Закрепить атлас':'Pin atlas',
  'Приблизить':'Zoom in','Отдалить':'Zoom out','Сбросить направление':'Reset bearing','Показать мир':'Show world','Полный экран':'Fullscreen',
  'Слои карты':'Map layers','Границы стран':'Country borders','Подписи и города':'Labels and cities','Океанические течения':'Ocean currents','Мои места':'My places','Сетка координат':'Coordinate grid','Настройки карты сохраняются автоматически':'Map settings are saved automatically',
  'Моя оценка':'My rating','Заметка об этом месте…':'Note about this place…','Удалить из атласа':'Remove from atlas',
  'Ваш атлас':'Your atlas','Ваши места и идеи':'Your places and ideas','Планируйте следующий шаг':'Plan your next step','Сохраняйте города, сравнивайте страны и отмечайте то, что важно именно вам.':'Save cities, compare countries, and keep track of what matters to you.','Добавить место':'Add a place',
  'МЕСТ В АТЛАСЕ':'PLACES IN ATLAS','всего добавлено':'added in total','В ИЗБРАННОМ':'FAVORITES','хочу переехать':'want to move','СРЕДНЯЯ ОЦЕНКА':'AVERAGE RATING','по вашим заметкам':'from your notes',
  'Ваш список':'Your list','Места, которые вы изучаете':'Places you are exploring','Здесь пока пусто':'Nothing here yet','Добавьте город на карте — и он появится в этом списке.':'Add a city on the map and it will appear here.',
  'Отображение карты':'Map display','Соберите удобный вид под свою задачу':'Choose a map style for your needs','Страны и границы':'Countries and borders','Рельеф и высоты':'Terrain and elevation','Группы стран':'Country groups','Доп. слои':'More layers','Сетка, подписи, метки':'Grid, labels, markers',
  'Хочу переехать':'Want to move','Рассматриваю':'Considering','Отпало':'Not interested','Был':'Visited','Свои места':'Custom places','Метки на карте окрашены по вашей категории.':'Map markers use your selected category.',
  'МЕСТО':'PLACE','СТРАНА':'COUNTRY','КАТЕГОРИЯ':'CATEGORY','ОЦЕНКА':'RATING','КООРДИНАТЫ':'COORDINATES','Добавьте место на карте, чтобы увидеть данные здесь.':'Add a place on the map to see it here.',
  'Сравните кандидатов':'Compare places','Добавьте несколько мест в атлас, чтобы сопоставить их оценки и заметки рядом.':'Add places to compare their ratings and notes side by side.','Добавить место для сравнения':'Add a place to compare',
  'Оценки мест':'Place ratings','Ваша оценка от 0 до 10':'Your rating from 0 to 10','Добавьте места, чтобы построить график оценок':'Add places to create a rating chart',
  'НОВОЕ МЕСТО':'NEW PLACE','Добавить в атлас':'Add to atlas','Название':'Name','Страна или регион':'Country or region','Категория':'Category','Заметка':'Note','Отмена':'Cancel','Сохранить место':'Save place',
  'Место сохранено в атлас':'Place saved to atlas','Место удалено':'Place removed','Введите название места':'Enter a place name','Мир':'World','Тёмная':'Dark','Политическая':'Political','Физическая':'Physical','Регионы':'Regions','Категории':'Categories'
}

function translateTree(node: ReactNode): ReactNode {
  if (typeof node === 'string') return englishUi[node] || node
  if (Array.isArray(node)) return node.map(translateTree)
  if (!isValidElement<{ children?: ReactNode }>(node) || node.props.children === undefined) return node
  const translated = translateTree(node.props.children)
  return cloneElement(node, { ...node.props, children: translated })
}

function createGraticule() {
  const features: any[] = []
  for (let lon = -180; lon < 180; lon += 15) features.push({ type: 'Feature', properties: { axis: 'longitude' }, geometry: { type: 'LineString', coordinates: [[lon, -75], [lon, 75]] } })
  for (let lat = -75; lat <= 75; lat += 15) features.push({ type: 'Feature', properties: { axis: 'latitude' }, geometry: { type: 'LineString', coordinates: [[-180, lat], [180, lat]] } })
  return { type: 'FeatureCollection' as const, features }
}

function syncPins(map: MapLibreMap, places: Place[], categoryColors: Record<string,string> = {}, selectedIds: string[] = [], language: 'ru' | 'en' = 'ru') {
  const source = map.getSource('atlas-pins') as maplibregl.GeoJSONSource | undefined
  if (!source) return
  const selected = new Set(selectedIds)
  source.setData({ type: 'FeatureCollection', features: places.map(p => {
    const color=colorForCategory(p.category,categoryColors),isSelected=selected.has(p.id)
    return { type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [p.lon, p.lat] }, properties: { id: p.id, name: placeDisplayName(p,language), country: localizedCountryName(p.country,language), color, selected:isSelected, favorite:Boolean(p.favorite),markIcon:p.favorite?'':mapMarkImage(map,color,isSelected) } }
  }) })
}
