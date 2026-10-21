import { cloneElement, isValidElement, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { Map as MapLibreMap } from 'maplibre-gl'
import {
  Activity, ArrowDownUp, BookOpen, Bookmark, ChartNoAxesCombined, Check, ChevronDown,
  ChevronLeft, ChevronRight, CircleHelp, Compass, Crosshair, Download, Expand,
  Eye, Globe2, Layers2, LocateFixed, Map as MapIcon, MapPinned, Maximize2,
  Minus, MoreHorizontal, Mountain, Navigation, PanelBottom, Pin, Plus, Search,
  Settings2, SlidersHorizontal, Sparkles, Star, Sun, Table2, Target, Thermometer,
  Upload, Waves, X
} from 'lucide-react'

type Place = { id: string; name: string; country: string; lon: number; lat: number; category: string; note: string; score: number }
type AtlasData = { places: Place[]; selected: string | null; category: string; theme: string; projection: string; dockTab: string; dockOpen: boolean; dockHeight: number; pinned: boolean; dark: boolean; language: 'ru' | 'en' }
const defaults: AtlasData = { places: [], selected: null, category: 'Рассматриваю', theme: 'Политическая', projection: 'globe', dockTab: 'Обзор', dockOpen: true, dockHeight: 226, pinned: false, dark: true, language: 'ru' }
const keys = ['Обзор', 'Слои', 'Легенда', 'Таблица', 'Сравнение', 'Графики']
const categories = ['Хочу переехать', 'Рассматриваю', 'Отпало', 'Был', 'Свои']
const categoryColors: Record<string, string> = { 'Хочу переехать': '#55d6a2', 'Рассматриваю': '#f3bd62', 'Отпало': '#f07575', 'Был': '#7ba9ff', 'Свои': '#ba8df4' }
function load(): AtlasData {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem('world-atlas-v1') || '{}') } } catch { return defaults }
}

export default function App() {
  const [data, setData] = useState<AtlasData>(load)
  const [apiReady, setApiReady] = useState(false)
  const [map, setMap] = useState<MapLibreMap | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const [mapError, setMapError] = useState('')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<any[]>([])
  const [searching, setSearching] = useState(false)
  const [activeResult, setActiveResult] = useState(-1)
  const [coords, setCoords] = useState({ lon: 33.6, lat: -0.9 })
  const [hoverName, setHoverName] = useState('')
  const [hoverDetail, setHoverDetail] = useState<any>(null)
  const [reverseBusy, setReverseBusy] = useState(false)
  const [showLayers, setShowLayers] = useState(false)
  const [showEditor, setShowEditor] = useState(false)
  const [draft, setDraft] = useState<Partial<Place>>({})
  const [notice, setNotice] = useState('')
  const [layers, setLayers] = useState({ borders: true, labels: true, currents: true, markers: true, grid: false })
  const mapNode = useRef<HTMLDivElement>(null)
  const importNode = useRef<HTMLInputElement>(null)
  const debounce = useRef<number | undefined>(undefined)
  const hoverTimer = useRef<number | undefined>(undefined)
  const reverseAbort = useRef<AbortController | null>(null)
  const searchAbort = useRef<AbortController | null>(null)
  const currentHoverName = useRef('')
  const geoCache = useRef(new Map<string, any>())
  const editToken = useRef(0)
  const lastCoordsUpdate = useRef(0)
  const mapView = useRef<{ center: [number, number]; zoom: number; bearing: number; pitch: number } | null>(null)
  const t = (ru: string, en: string) => data.language === 'ru' ? ru : en
  const categoryLabel = (value: string) => data.language === 'ru' ? value : ({ 'Хочу переехать':'Move here', 'Рассматриваю':'Considering', 'Отпало':'Not interested', 'Был':'Visited', 'Свои':'Custom' }[value] || value)
  const tabLabel = (value: string) => data.language === 'ru' ? value : ({ 'Обзор':'Overview', 'Слои':'Layers', 'Легенда':'Legend', 'Таблица':'Table', 'Сравнение':'Compare', 'Графики':'Charts' }[value] || value)
  const currentPlace = data.places.find(p => p.id === data.selected)
  const visitedCount = data.places.length
  const selectedCount = data.places.filter(p => p.category === 'Хочу переехать').length
  const avgScore = data.places.length ? (data.places.reduce((a, p) => a + p.score, 0) / data.places.length).toFixed(1) : '—'

  const save = useCallback((patch: Partial<AtlasData>) => setData(old => {
    const next = { ...old, ...patch }
    localStorage.setItem('world-atlas-v1', JSON.stringify(next))
    return next
  }), [])

  useEffect(() => {
    fetch('/api/places').then(r => { if (!r.ok) throw new Error('API unavailable'); return r.json() }).then((remote: Place[]) => {
      const local = load().places
      if (local.length === 0 && remote.length > 0) {
        const next = { ...load(), places: remote }
        localStorage.setItem('world-atlas-v1', JSON.stringify(next)); setData(next)
      }
      setApiReady(true)
    }).catch(() => setApiReady(true))
  }, [])
  useEffect(() => {
    if (!apiReady) return
    const timer = window.setTimeout(() => { fetch('/api/places', { method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ places:data.places }) }).catch(() => {}) }, 300)
    return () => window.clearTimeout(timer)
  }, [data.places, apiReady])

  useEffect(() => {
    if (!mapNode.current) return
    const instance = new maplibregl.Map({
      container: mapNode.current,
      style: data.theme === 'Тёмная'
        ? 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'
        : 'https://tiles.openfreemap.org/styles/liberty',
      center: mapView.current?.center || [33.6, -0.9], zoom: mapView.current?.zoom || 2.2, bearing: mapView.current?.bearing || 0, pitch: mapView.current?.pitch || 0,
      attributionControl: false, renderWorldCopies: false, maxPitch: 70,
      fadeDuration: 0, pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5), maxTileCacheZoomLevels: 4,
    })
    instance.on('error', e => {
      const message = e.error?.message || 'Не удалось загрузить слой карты'
      setMapError(message)
      console.error('[World Atlas map]', e.error || e)
    })
    instance.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right')
    instance.on('style.load', () => {
      try { instance.setProjection({ type: data.projection as any }) } catch {}
      applyMapLanguage(instance, data.language)
    })
    instance.on('load', () => {
      setMapReady(true)
      setMapError('')
      try {
        instance.addSource('atlas-pins', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
        instance.addLayer({ id: 'atlas-pin-dots', type: 'circle', source: 'atlas-pins', paint: { 'circle-radius': 7, 'circle-color': ['get', 'color'], 'circle-stroke-width': 2, 'circle-stroke-color': '#10151b' } })
        instance.addLayer({ id: 'atlas-pin-labels', type: 'symbol', source: 'atlas-pins', layout: { 'text-field': ['get', 'name'], 'text-size': 12, 'text-offset': [0, 1.3], 'text-font': ['Noto Sans Regular'] }, paint: { 'text-color': '#f7f6ef', 'text-halo-color': '#10151b', 'text-halo-width': 1.5 } })
        instance.addSource('atlas-terrain', { type: 'raster-dem', tiles: ['https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png'], tileSize: 256, encoding: 'terrarium', maxzoom: 15 })
        instance.addLayer({ id: 'atlas-hillshade', type: 'hillshade', source: 'atlas-terrain', paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#263a32', 'hillshade-highlight-color': '#e6d5a8' }, layout: { visibility: data.theme === 'Физическая' ? 'visible' : 'none' } })
        instance.addSource('atlas-currents', { type: 'geojson', data: { type: 'FeatureCollection', features: [
          { type: 'Feature', properties: { name: 'Гольфстрим', kind: 'warm' }, geometry: { type: 'LineString', coordinates: [[-80,25],[-71,32],[-63,39],[-52,45],[-40,49],[-30,53]] } },
          { type: 'Feature', properties: { name: 'Перуанское течение', kind: 'cold' }, geometry: { type: 'LineString', coordinates: [[-78,-5],[-80,-15],[-79,-25],[-77,-36],[-74,-45]] } },
          { type: 'Feature', properties: { name: 'Куросио', kind: 'warm' }, geometry: { type: 'LineString', coordinates: [[125,25],[131,31],[138,37],[145,42],[153,45]] } },
          { type: 'Feature', properties: { name: 'Бенгельское течение', kind: 'cold' }, geometry: { type: 'LineString', coordinates: [[15,-5],[13,-15],[12,-25],[14,-35]] } },
        ] } })
        instance.addLayer({ id: 'atlas-current-lines', type: 'line', source: 'atlas-currents', paint: { 'line-color': ['match', ['get','kind'], 'warm', '#ec8b93', '#62b8ed'], 'line-width': 2, 'line-opacity': 0.8, 'line-dasharray': [2,1.5] }, layout: { visibility: layers.currents ? 'visible' : 'none', 'line-cap': 'round' } })
        instance.addLayer({ id: 'atlas-current-labels', type: 'symbol', source: 'atlas-currents', layout: { 'symbol-placement': 'line-center', 'text-field': ['get','name'], 'text-size': 10, 'text-font': ['Noto Sans Regular'], visibility: layers.currents ? 'visible' : 'none' }, paint: { 'text-color': '#e4e8e7', 'text-halo-color': '#101820', 'text-halo-width': 1.5 } })
      } catch { /* style can be temporarily unavailable offline */ }
      syncPins(instance, data.places)
    })
    instance.on('mousemove', e => {
      const lon = e.lngLat.lng, lat = e.lngLat.lat
      if (performance.now() - lastCoordsUpdate.current > 200) {
        lastCoordsUpdate.current = performance.now()
        setCoords({ lon, lat })
      }
      const f = instance.queryRenderedFeatures(e.point)
      const properties = f[0]?.properties
      const vectorName = String(properties?.[`name:${data.language}`] || properties?.[data.language === 'en' ? 'name_en' : 'name_ru'] || properties?.name || '')
      if (vectorName) {
        window.clearTimeout(hoverTimer.current)
        reverseAbort.current?.abort()
        setReverseBusy(false)
        if (currentHoverName.current !== vectorName) {
          currentHoverName.current = vectorName
          setHoverName(vectorName)
          setHoverDetail({ ...properties, name: vectorName })
        }
        return
      }
      if (currentHoverName.current) { setHoverName(''); setHoverDetail(null) }
      currentHoverName.current = ''
      window.clearTimeout(hoverTimer.current)
      reverseAbort.current?.abort()
      hoverTimer.current = window.setTimeout(async () => {
        const key = `${Math.round(lat * 3) / 3}:${Math.round(lon * 3) / 3}:${data.language}`
        const cached = geoCache.current.get(key)
        if (cached) { const name = cached.name || cached.city || cached.country || ''; currentHoverName.current = name; setHoverDetail({ ...cached, name }); setHoverName(name); return }
        const controller = new AbortController(); reverseAbort.current = controller; setReverseBusy(true)
        try {
          const place = await reverseGeocode(lon, lat, data.language, controller.signal)
          if (place) { const name = place.name || place.city || place.country || ''; geoCache.current.set(key, place); currentHoverName.current = name; setHoverDetail({ ...place, name }); setHoverName(name) }
        } catch {} finally { if (!controller.signal.aborted) setReverseBusy(false) }
      }, 500)
    })
    instance.on('mouseout', () => { window.clearTimeout(hoverTimer.current); reverseAbort.current?.abort(); currentHoverName.current = ''; setHoverDetail(null); setHoverName(''); setReverseBusy(false) })
    instance.on('click', e => {
      const found = instance.queryRenderedFeatures(e.point, { layers: ['atlas-pin-dots'] })[0]
      if (found?.properties?.id) { save({ selected: String(found.properties.id) }); return }
      void startDraftAt(e.lngLat.lng, e.lngLat.lat)
    })
    setMap(instance)
    setMapReady(false)
    return () => { if (instance.loaded()) mapView.current = { center: instance.getCenter().toArray() as [number,number], zoom: instance.getZoom(), bearing: instance.getBearing(), pitch: instance.getPitch() }; window.clearTimeout(hoverTimer.current); instance.remove(); setMap(null); setMapReady(false) }
    // map is recreated only when base style changes
  }, [data.theme])

  useEffect(() => { if (map && mapReady) applyMapLanguage(map, data.language) }, [map, mapReady, data.language])

  useEffect(() => { if (map && mapReady) { try { map.setProjection({ type: data.projection as any }); map.resize() } catch {} } }, [map, mapReady, data.projection])
  useEffect(() => { if (map && mapReady && map.getSource('atlas-pins')) syncPins(map, data.places) }, [map, mapReady, data.places])
  useEffect(() => { if (map && mapReady && map.getLayer('atlas-hillshade')) map.setLayoutProperty('atlas-hillshade', 'visibility', data.theme === 'Физическая' ? 'visible' : 'none') }, [map, mapReady, data.theme])
  useEffect(() => { if (map && mapReady) for (const id of ['atlas-current-lines','atlas-current-labels']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', layers.currents && data.theme === 'Физическая' ? 'visible' : 'none') }, [map, mapReady, layers.currents, data.theme])
  useEffect(() => {
    if (!map || !mapReady) return
    const style = map.getStyle()
    for (const layer of style?.layers || []) {
      if (layer.id.toLowerCase().includes('boundary') || layer.id.toLowerCase().includes('admin')) map.setLayoutProperty(layer.id, 'visibility', layers.borders ? 'visible' : 'none')
      if (layer.type === 'symbol' && !layer.id.includes('atlas-pin')) map.setLayoutProperty(layer.id, 'visibility', layers.labels ? 'visible' : 'none')
    }
  }, [map, mapReady, layers])
  useEffect(() => { map?.resize() }, [map, data.dockHeight, data.dockOpen])
  useEffect(() => {
    if (!query.trim()) { setResults([]); setSearching(false); return }
    window.clearTimeout(debounce.current)
    searchAbort.current?.abort()
    setSearching(true)
    debounce.current = window.setTimeout(async () => {
      const controller = new AbortController(); searchAbort.current = controller
      try {
        const zoom = map?.getZoom() ?? 2
        const params = new URLSearchParams({ q: query.trim(), limit: '8', lang: data.language, lat: String(coords.lat), lon: String(coords.lon), zoom: String(Math.round(zoom)) })
        const r = await fetch(`https://photon.komoot.io/api/?${params}`, { signal: controller.signal })
        if (!r.ok) throw new Error('Search unavailable')
        const j = await r.json(); setResults(j.features || []); setActiveResult(-1)
      } catch { if (!controller.signal.aborted) setResults([]) }
      finally { if (!controller.signal.aborted) setSearching(false) }
    }, 320)
    return () => { window.clearTimeout(debounce.current); searchAbort.current?.abort() }
  }, [query, data.language])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setShowEditor(false); setResults([]); setShowLayers(false) }
      if (e.key === '/' && !['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)) { e.preventDefault(); document.querySelector<HTMLInputElement>('.search-input')?.focus() }
      if (e.key.toLowerCase() === 'b' && !['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)) save({ dockOpen: !data.dockOpen })
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [data.dockOpen, save])
  useEffect(() => { if (!notice) return; const t = window.setTimeout(() => setNotice(''), 2200); return () => window.clearTimeout(t) }, [notice])

  function fly(lon: number, lat: number, zoom = 5) { map?.flyTo({ center: [lon, lat], zoom, duration: 1600 }); setResults([]); setQuery('') }
  async function startDraftAt(lon: number, lat: number) {
    const token = ++editToken.current
    setDraft({ lon: +lon.toFixed(4), lat: +lat.toFixed(4), category: data.category, score: 5, name: '', country: '' })
    setShowEditor(true)
    try {
      const place = await reverseGeocode(lon, lat, data.language)
      if (token !== editToken.current || !place) return
      setDraft(old => ({ ...old, name: old.name || place.name || place.city || place.state || '', country: old.country || place.country || place.state || '' }))
    } catch {}
  }
  function chooseResult(f: any) {
    const [lon, lat] = f.geometry.coordinates; const p = f.properties
    ++editToken.current
    setDraft({ name: p.name || p.city || p.state || '', country: p.country || '', lon, lat, category: data.category, score: 5 })
    fly(lon, lat, 5); setShowEditor(true)
  }
  function addPlace() {
    if (!draft.name?.trim()) { setNotice('Введите название места'); return }
    const place: Place = { id: crypto.randomUUID(), name: draft.name.trim(), country: draft.country || hoverName || '', lon: Number(draft.lon ?? coords.lon), lat: Number(draft.lat ?? coords.lat), category: draft.category || data.category, note: draft.note || '', score: Number(draft.score || 5) }
    save({ places: [...data.places, place], selected: place.id }); setShowEditor(false); setNotice('Место сохранено в атлас')
  }
  function updatePlace(patch: Partial<Place>) { if (currentPlace) save({ places: data.places.map(p => p.id === currentPlace.id ? { ...p, ...patch } : p) }) }
  function exportAtlas() {
    const content = data.dockTab === 'Таблица'
      ? ['Название,Страна,Категория,Оценка,Широта,Долгота,Заметка', ...data.places.map(p => [p.name,p.country,p.category,p.score,p.lat,p.lon,p.note].map(v => `"${String(v ?? '').replace(/"/g,'""')}"`).join(','))].join('\r\n')
      : JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), places: data.places }, null, 2)
    const file = new Blob([content], { type: data.dockTab === 'Таблица' ? 'text/csv;charset=utf-8' : 'application/json' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = data.dockTab === 'Таблица' ? 'world-atlas.csv' : 'world-atlas.json'; a.click(); URL.revokeObjectURL(a.href)
    setNotice(data.dockTab === 'Таблица' ? 'Таблица экспортирована в CSV' : 'Резервная копия атласа скачана')
  }
  async function importAtlas(file?: File) {
    if (!file) return
    try {
      const parsed = JSON.parse(await file.text())
      const places = Array.isArray(parsed) ? parsed : parsed.places
      if (!Array.isArray(places) || places.some(p => !p.name || !Number.isFinite(Number(p.lon)) || !Number.isFinite(Number(p.lat)))) throw new Error('invalid')
      save({ places, selected: null }); setNotice(`Импортировано мест: ${places.length}`)
    } catch { setNotice('Не удалось прочитать JSON атласа') }
  }
  const filteredPlaces = useMemo(() => data.places.filter(p => p.category === data.category), [data.places, data.category])

  const appView = <main className={data.dark ? 'app dark' : 'app light'} data-map-style={data.theme}>
    <div className="map" ref={mapNode} />
    <div className="map-vignette" />
    {mapError && <div className="map-problem"><b>Не загрузилась подложка карты</b><span>{mapError}</span></div>}
    <header className="topbar">
      <div className="searchbox"><Search size={17}/><input className="search-input" value={query} onChange={e => { setQuery(e.target.value); setActiveResult(-1) }} onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setActiveResult(i => Math.min(results.length - 1, i + 1)) } else if (e.key === 'ArrowUp') { e.preventDefault(); setActiveResult(i => Math.max(0, i - 1)) } else if (e.key === 'Enter' && results[activeResult]) { e.preventDefault(); chooseResult(results[activeResult]) } else if (e.key === 'Escape') setResults([]) }} placeholder={t('Страна, город или место…', 'Country, city, or place…')} aria-autocomplete="list" aria-expanded={Boolean(query)}/><kbd>/</kbd>{query && <button className="search-clear" onClick={() => { setQuery('');setResults([]) }}><X size={15}/></button>}
        {(results.length > 0 || (query.trim().length > 1 && (searching || !results.length))) && <div className="search-results">{searching && !results.length ? <div className="search-state">{t('Ищу места…','Searching places…')}</div> : results.length ? results.map((f, i) => <button className={activeResult === i ? 'active' : ''} key={`${f.properties.osm_id || ''}-${i}`} onMouseEnter={() => setActiveResult(i)} onClick={() => chooseResult(f)}><MapPinned size={16}/><span><b>{f.properties.name || f.properties.city || f.properties.state}</b><small>{[f.properties.city, f.properties.state, f.properties.country].filter(Boolean).join(' · ')}</small></span><ChevronRight size={15}/></button>) : <div className="search-state">{t('Ничего не найдено','No places found')}</div>}</div>}
      </div>
      <div className="header-actions"><button className="lang-toggle" onClick={() => save({ language: data.language === 'ru' ? 'en' : 'ru' })} title="Русский / English">{data.language === 'ru' ? 'RU' : 'EN'}</button><button className="icon-btn" title={t('Помощь','Help')}><CircleHelp size={18}/></button><button className="icon-btn" onClick={() => save({ dark: !data.dark })} title={t('Сменить тему интерфейса','Toggle interface theme')}>{data.dark ? <Sun size={18}/> : <Sparkles size={18}/>}</button><button className="avatar">R</button></div>
    </header>

    <aside className="left-rail">
      <button className="rail-active" title="Карта"><MapIcon size={19}/></button><button title="Избранное" onClick={() => save({ dockTab: 'Таблица', dockOpen: true })}><Bookmark size={19}/></button><button title="Сравнение" onClick={() => save({ dockTab: 'Сравнение', dockOpen: true })}><ArrowDownUp size={19}/></button><span className="rail-divider"/><button title="Слои" onClick={() => setShowLayers(!showLayers)}><Layers2 size={19}/></button><button title="Настройки"><Settings2 size={19}/></button>
      <div className="rail-spacer"/><button title="Закрепить атлас" className={data.pinned ? 'pin-on' : ''} onClick={() => save({ pinned: !data.pinned })}><Pin size={18}/></button>
    </aside>

    <div className="mode-switch"><button onClick={() => save({ projection: 'globe' })} className={data.projection === 'globe' ? 'active' : ''}><Globe2 size={15}/> {t('Глобус','Globe')}</button><button onClick={() => save({ projection: 'mercator' })} className={data.projection === 'mercator' ? 'active' : ''}><MapIcon size={15}/> {t('Плоская карта','Flat map')}</button></div>
    <div className="map-controls"><button onClick={() => map?.zoomIn()} aria-label="Приблизить"><Plus size={18}/></button><button onClick={() => map?.zoomOut()} aria-label="Отдалить"><Minus size={18}/></button><i/><button onClick={() => map?.easeTo({ bearing: 0, pitch: 0, duration: 800 })} aria-label="Сбросить направление"><Compass size={18}/></button><button onClick={() => { map?.fitBounds([[-168, -54], [180, 76]], { padding: 60, duration: 1200 }) }} aria-label="Показать мир"><LocateFixed size={18}/></button><i/><button onClick={() => { const el = document.documentElement; if (!document.fullscreenElement) el.requestFullscreen?.(); else document.exitFullscreen?.() }} aria-label="Полный экран"><Expand size={17}/></button></div>
    <div className="theme-pill"><span>{t('ТЕМА КАРТЫ','MAP STYLE')}</span><select value={data.theme} onChange={e => { save({ theme: e.target.value }); setNotice(e.target.value === 'Физическая' ? t('Физическая подложка: рельеф включён','Physical map: terrain enabled') : t('Тема карты обновлена','Map style updated')) }}><option value="Политическая">{t('Политическая','Political')}</option><option value="Физическая">{t('Физическая','Physical')}</option><option value="Регионы">{t('Регионы','Regions')}</option><option value="Категории">{t('Категории','Categories')}</option><option value="Тёмная">{t('Тёмная','Dark')}</option></select><ChevronDown size={14}/></div>

    {showLayers && <div className="layers-pop"><div className="pop-title"><b>Слои карты</b><button onClick={() => setShowLayers(false)}><X size={15}/></button></div>{[['borders','Границы стран'],['labels','Подписи и города'],['currents','Океанические течения'],['markers','Мои места'],['grid','Сетка координат']].map(([key,label])=><label className="check-row" key={key}><span>{label}</span><input type="checkbox" checked={layers[key as keyof typeof layers]} onChange={e => setLayers({ ...layers, [key]: e.target.checked })}/></label>)}<div className="layer-note">Настройки карты сохраняются автоматически</div></div>}

    {hoverDetail && <div className="geo-hover"><div className="geo-hover-icon"><MapPinned size={16}/></div><div><b>{hoverDetail.name || hoverDetail.city || hoverName || t('Морская область','Ocean area')}</b><small>{[hoverDetail.city, hoverDetail.state, hoverDetail.country].filter((v: string, i: number, a: string[]) => v && a.indexOf(v) === i).join(' · ') || (reverseBusy ? t('Определяю место…','Identifying place…') : t('Морская область','Ocean area'))}</small><small>{coords.lat.toFixed(3)}°, {coords.lon.toFixed(3)}°</small></div></div>}
    <div className="map-footer"><span><Crosshair size={13}/> {coords.lat.toFixed(2)}°, {coords.lon.toFixed(2)}°</span><span className="scale">{hoverName || t('Мир','World')} <i/> 1 000 {t('км','km')}</span></div>

    {currentPlace && <aside className="place-card"><button className="close-card" onClick={() => save({ selected: null })}><X size={16}/></button><span className="eyebrow">{categoryLabel(currentPlace.category).toUpperCase()}</span><h2>{currentPlace.name}</h2><p>{currentPlace.country || `${currentPlace.lat.toFixed(2)}°, ${currentPlace.lon.toFixed(2)}°`}</p><div className="score-row"><span>Моя оценка</span><div className="stars">{[1,2,3,4,5].map(x=><button key={x} onClick={() => updatePlace({ score: x * 2 })}><Star size={14} fill={x * 2 <= currentPlace.score ? 'currentColor' : 'none'}/></button>)}</div><b>{currentPlace.score}/10</b></div><textarea value={currentPlace.note} onChange={e => updatePlace({ note: e.target.value })} placeholder={t('Заметка об этом месте…','Note about this place…')}/><select value={currentPlace.category} onChange={e => updatePlace({ category: e.target.value })}>{categories.map(c=><option key={c}>{categoryLabel(c)}</option>)}</select><button className="delete-place" onClick={() => { save({ places: data.places.filter(p => p.id !== currentPlace.id), selected: null }); setNotice(t('Место удалено','Place removed')) }}>{t('Удалить из атласа','Remove from atlas')}</button></aside>}

    <div className="dock" style={{ height: data.dockOpen ? data.dockHeight : 43 }}>
      <div className="dock-grip" onPointerDown={e => { if (!data.dockOpen) return; e.currentTarget.setPointerCapture(e.pointerId); const y = e.clientY; const h = data.dockHeight; const move = (ev: PointerEvent) => save({ dockHeight: Math.max(160, Math.min(window.innerHeight * .68, h + y - ev.clientY)) }); const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }; window.addEventListener('pointermove', move); window.addEventListener('pointerup', up) }}><span/></div>
      <input ref={importNode} type="file" accept="application/json,.json" hidden onChange={e => { void importAtlas(e.target.files?.[0]); e.currentTarget.value = '' }}/>
      <div className="dock-head"><div className="dock-heading"><span className="dock-icon"><ChartNoAxesCombined size={17}/></span><div><b>Ваш атлас</b><small>{visitedCount ? `${visitedCount} мест сохранено` : 'Ваши места и идеи'}</small></div></div><div className="dock-tabs">{keys.map((key, i)=><button key={key} onClick={() => save({ dockTab:key, dockOpen:true })} className={data.dockTab === key ? 'active' : ''}>{key === 'Обзор' ? <Activity size={14}/> : key === 'Слои' ? <SlidersHorizontal size={14}/> : key === 'Легенда' ? <Eye size={14}/> : key === 'Таблица' ? <Table2 size={14}/> : key === 'Сравнение' ? <ArrowDownUp size={14}/> : <ChartNoAxesCombined size={14}/>}<span>{tabLabel(key)}</span></button>)}</div><div className="dock-actions"><button title="Импортировать JSON" onClick={() => importNode.current?.click()}><Upload size={15}/></button><button title={data.dockTab === 'Таблица' ? 'Экспортировать CSV' : 'Скачать резервную копию JSON'} onClick={exportAtlas}><Download size={15}/></button><button title="Закрепить" className={data.pinned ? 'selected' : ''} onClick={() => save({ pinned: !data.pinned })}><Pin size={15}/></button><button title="Развернуть" onClick={() => save({ dockHeight: data.dockHeight > 400 ? 226 : Math.round(window.innerHeight * .62) })}><Maximize2 size={15}/></button><button title={data.dockOpen ? 'Свернуть' : 'Развернуть'} onClick={() => save({ dockOpen: !data.dockOpen })}>{data.dockOpen ? <ChevronDown size={17}/> : <ChevronLeft size={17}/>}</button></div></div>
      {data.dockOpen && <div className="dock-body">{data.dockTab === 'Обзор' ? <>
        <div className="overview-left"><div className="overview-intro"><b>Планируйте следующий шаг</b><p>Сохраняйте города, сравнивайте страны и отмечайте то, что важно именно вам.</p><button className="primary-btn" onClick={() => { void startDraftAt(coords.lon, coords.lat) }}><Plus size={15}/> Добавить место</button></div><div className="stats"><div><span>МЕСТ В АТЛАСЕ</span><b>{String(visitedCount).padStart(2,'0')}</b><small>всего добавлено</small></div><div><span>В ИЗБРАННОМ</span><b>{String(selectedCount).padStart(2,'0')}</b><small>хочу переехать</small></div><div><span>СРЕДНЯЯ ОЦЕНКА</span><b>{avgScore}<em>/10</em></b><small>по вашим заметкам</small></div></div></div>
        <div className="places-area"><div className="places-title"><div><b>Ваш список</b><small>Места, которые вы изучаете</small></div><select value={data.category} onChange={e => save({ category:e.target.value })}>{categories.map(c=><option key={c}>{categoryLabel(c)}</option>)}</select></div><div className="place-list">{filteredPlaces.length ? filteredPlaces.slice(0, 6).map(p=><button className="place-row" key={p.id} onClick={() => { save({ selected:p.id }); fly(p.lon,p.lat,5) }}><span className="place-dot" style={{ background:categoryColors[p.category] }}/><span className="place-info"><b>{p.name}</b><small>{p.country || `${p.lat.toFixed(1)}°, ${p.lon.toFixed(1)}°`}</small></span><span className="place-score"><Star size={12} fill="currentColor"/> {p.score}</span><ChevronRight size={14}/></button>) : <div className="empty-places"><span className="empty-icon"><MapPinned size={18}/></span><span><b>Здесь пока пусто</b><small>Добавьте город на карте — и он появится в этом списке.</small></span><button onClick={() => { void startDraftAt(coords.lon, coords.lat) }}><Plus size={17}/></button></div>}</div></div>
      </> : data.dockTab === 'Слои' ? <div className="dock-settings"><div><b>Отображение карты</b><small>Соберите удобный вид под свою задачу</small></div><div className="setting-cards"><button onClick={() => save({ theme:'Политическая' })}><Globe2 size={18}/><b>Политическая</b><small>Страны и границы</small></button><button onClick={() => save({ theme:'Физическая' })}><Mountain size={18}/><b>Физическая</b><small>Рельеф и высоты</small></button><button onClick={() => save({ theme:'Регионы' })}><Layers2 size={18}/><b>Регионы</b><small>Группы стран</small></button><button onClick={() => setShowLayers(!showLayers)}><Waves size={18}/><b>Доп. слои</b><small>Сетка, подписи, метки</small></button></div></div> : data.dockTab === 'Легенда' ? <div className="legend-content"><div><span className="legend-chip" style={{background:'#55d6a2'}}/>Хочу переехать</div><div><span className="legend-chip" style={{background:'#f3bd62'}}/>Рассматриваю</div><div><span className="legend-chip" style={{background:'#f07575'}}/>Отпало</div><div><span className="legend-chip" style={{background:'#7ba9ff'}}/>Был</div><div><span className="legend-chip" style={{background:'#ba8df4'}}/>Свои места</div><small>Метки на карте окрашены по вашей категории.</small></div> : data.dockTab === 'Таблица' ? <div className="table-wrap"><table><thead><tr><th>МЕСТО</th><th>СТРАНА</th><th>КАТЕГОРИЯ</th><th>ОЦЕНКА</th><th>КООРДИНАТЫ</th></tr></thead><tbody>{data.places.map(p=><tr key={p.id} onClick={() => {save({selected:p.id});fly(p.lon,p.lat,5)}}><td>{p.name}</td><td>{p.country || '—'}</td><td><span className="table-tag" style={{color:categoryColors[p.category]}}>{categoryLabel(p.category)}</span></td><td>{p.score}/10</td><td>{p.lat.toFixed(2)}°, {p.lon.toFixed(2)}°</td></tr>)}</tbody></table>{!data.places.length && <div className="table-empty">Добавьте место на карте, чтобы увидеть данные здесь.</div>}</div> : data.dockTab === 'Сравнение' ? <div className="comparison"><div><span className="comparison-mark"><ArrowDownUp size={18}/></span><b>Сравните кандидатов</b><small>Добавьте несколько мест в атлас, чтобы сопоставить их оценки и заметки рядом.</small></div>{data.places.length >= 2 ? <div className="compare-cards">{data.places.slice(0,4).map(p=><button key={p.id} onClick={() => {save({selected:p.id});fly(p.lon,p.lat,5)}}><b>{p.name}</b><small>{p.country || categoryLabel(p.category)}</small><strong>{p.score}<em>/10</em></strong></button>)}</div> : <button className="outline-btn" onClick={() => { void startDraftAt(coords.lon,coords.lat) }}><Plus size={14}/> Добавить место для сравнения</button>}</div> : <div className="chart-panel"><div className="chart-copy"><span className="chart-icon"><ChartNoAxesCombined size={18}/></span><b>Оценки мест</b><small>Ваша оценка от 1 до 10</small><div className="chart-legend"><span/><small>Моя оценка</small></div></div><div className="bar-chart">{data.places.slice(0,9).map((p,i)=><button key={p.id} onClick={() => {save({selected:p.id});fly(p.lon,p.lat,5)}} title={`${p.name}: ${p.score}/10`}><span className="bar-value">{p.score}</span><i style={{height:`${p.score*9}%`,background:categoryColors[p.category]}}/><small>{p.name}</small></button>)}{!data.places.length && <span className="chart-empty">Добавьте места, чтобы построить график оценок</span>}</div></div>}</div>}
    </div>

    {showEditor && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setShowEditor(false) }}><section className="edit-modal"><div className="modal-head"><span className="modal-icon"><MapPinned size={18}/></span><div><span className="eyebrow">НОВОЕ МЕСТО</span><h2>Добавить в атлас</h2></div><button onClick={() => setShowEditor(false)}><X size={17}/></button></div><label>Название<input autoFocus value={draft.name || ''} onChange={e => setDraft({...draft,name:e.target.value})} placeholder={t('Например, Лиссабон','For example, Lisbon')}/></label><label>Страна или регион<input value={draft.country || ''} onChange={e => setDraft({...draft,country:e.target.value})} placeholder={t('Португалия','Portugal')}/></label><div className="form-row"><label>Категория<select value={draft.category || data.category} onChange={e=>setDraft({...draft,category:e.target.value})}>{categories.map(c=><option key={c}>{categoryLabel(c)}</option>)}</select></label><label>Моя оценка<select value={draft.score || 5} onChange={e=>setDraft({...draft,score:+e.target.value})}>{[2,4,6,8,10].map(n=><option value={n} key={n}>{n} / 10</option>)}</select></label></div><label>Заметка<textarea value={draft.note || ''} onChange={e=>setDraft({...draft,note:e.target.value})} placeholder={t('Что хотите запомнить об этом месте?','What do you want to remember about this place?')}/></label><div className="coordinates">КООРДИНАТЫ <span>{Number(draft.lat ?? coords.lat).toFixed(4)}°, {Number(draft.lon ?? coords.lon).toFixed(4)}°</span></div><div className="modal-actions"><button className="cancel-btn" onClick={()=>setShowEditor(false)}>Отмена</button><button className="primary-btn" onClick={addPlace}><Check size={15}/> Сохранить место</button></div></section></div>}
    {notice && <div className="toast"><Check size={15}/>{notice}</div>}
    <div className="attribution">Map data © OpenStreetMap · OpenFreeMap</div>
  </main>
  return data.language === 'en' ? translateTree(appView) : appView
}

async function reverseGeocode(lon: number, lat: number, language: 'ru' | 'en', signal?: AbortSignal) {
  const params = new URLSearchParams({ lon: lon.toFixed(5), lat: lat.toFixed(5), lang: language })
  const response = await fetch(`https://photon.komoot.io/reverse?${params}`, { signal })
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
    const localized = [
      'coalesce',
      ['get', `name:${language}`],
      ['get', language === 'en' ? 'name_en' : 'name_ru'],
      ['get', 'name'],
    ]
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
  'Оценки мест':'Place ratings','Ваша оценка от 1 до 10':'Your rating from 1 to 10','Добавьте места, чтобы построить график оценок':'Add places to create a rating chart',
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

function syncPins(map: MapLibreMap, places: Place[]) {
  const source = map.getSource('atlas-pins') as maplibregl.GeoJSONSource | undefined
  if (!source) return
  source.setData({ type: 'FeatureCollection', features: places.map(p => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [p.lon, p.lat] }, properties: { id: p.id, name: p.name, country: p.country, color: categoryColors[p.category] || '#55d6a2' } })) })
}
