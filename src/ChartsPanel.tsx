import { FlagImage } from './FlagImage'
import { CountryCountIcon } from './CountryCountIcon'
import { UN_STATE_CODES } from './countryCatalog'
import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Search, Settings2, Star, X } from 'lucide-react'
import { CHART_TYPES, cartesianLayout, readChartSettings, ringSlices, selectChartPlaces, type ChartPlace, type ChartSettings } from './chartModel'
import { ChartsIcon } from './ChartsIcon'
import { useWorkspace } from './WorkspaceContext'
import './charts.css'

type Props = { places: ChartPlace[]; markedCountryCount:number; categories:string[]; language: 'ru' | 'en'; lightMode: boolean; getLabel: (place: ChartPlace) => string; getFlagCode: (place: ChartPlace) => string; getCategoryLabel: (category: string) => string; getCategoryColor: (category: string) => string; onSelect: (place: ChartPlace) => void }
function useBox(ref: RefObject<HTMLElement | null>) {
  const [box,setBox] = useState({width:0,height:0})
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const update = () => setBox(previous => previous.width === element.clientWidth && previous.height === element.clientHeight ? previous : {width:element.clientWidth,height:element.clientHeight})
    const observer = new ResizeObserver(update)
    observer.observe(element); update()
    return () => observer.disconnect()
  },[ref])
  return box
}
function CountryName({place,props,names=true,favorite=true}: {place:ChartPlace;props:Props;names?:boolean;favorite?:boolean}) {
  const code = props.getFlagCode(place)
  return <span className="ac-country-name">{code && <FlagImage code={code} alt="" width="20" height="14" loading="lazy"/>}{names && <span>{props.getLabel(place)}</span>}{favorite && place.favorite && <Star className="ac-favorite" style={{color:props.getCategoryColor(place.category)}} size={11} fill="currentColor" aria-hidden="true"/>}</span>
}
type ViewProps = { places:ChartPlace[]; settings:ChartSettings; props:Props; color:(place:ChartPlace)=>string; number:(value:number)=>string }

function CartesianChart({places,settings,props,color,number}:ViewProps) {
  const viewport = useRef<HTMLDivElement>(null)
  const box = useBox(viewport)
  const [scroll,setScroll] = useState(0)
  const id = useId().replace(/:/g,'')
  const layout = cartesianLayout(places.length,box.width,box.height,settings.showNames)
  const {slot,width,svgHeight,labelHeight,bottom,plotHeight,ticks} = layout
  const point = (place:ChartPlace,index:number) => ({x:(index+.5)*slot,y:bottom-Math.max(0,Math.min(10,place.score))/10*plotHeight})
  const points = places.map(point)
  const overflow = width > box.width + 1
  const start = Math.min(places.length,Math.floor(scroll/slot)+1), end = Math.min(places.length,Math.ceil((scroll+box.width)/slot))
  const move = (direction:number) => viewport.current?.scrollBy({left:direction*Math.max(slot,Math.floor(box.width/slot)*slot),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
  useEffect(() => { if (viewport.current) { viewport.current.scrollLeft=0; setScroll(0) } },[places,settings.type])
  return <div className="ac-cartesian">
    <div className="ac-cartesian-main">
      <svg className="ac-axis" width="30" height={svgHeight} aria-hidden="true">{ticks.map(tick=><text key={tick} x="24" y={bottom-tick/10*plotHeight+4} textAnchor="end">{tick}</text>)}</svg>
      <div ref={viewport} className="ac-plot-scroll" data-chart-scroll="horizontal" onScroll={event=>setScroll(event.currentTarget.scrollLeft)}>
        <div className="ac-plot-content" style={{width}}>
          <svg className="ac-plot" width={width} height={svgHeight} viewBox={`0 0 ${width} ${svgHeight}`} role="img" aria-label={props.language==='ru'?'Оценки мест от 0 до 10':'Country ratings from 0 to 10'}>
            <defs><linearGradient id={`ac-area-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--ac-accent)" stopOpacity=".16"/><stop offset="1" stopColor="var(--ac-accent)" stopOpacity=".01"/></linearGradient></defs>
            {ticks.map(tick=><line className="ac-grid-line" key={tick} x1="0" x2={width} y1={bottom-tick/10*plotHeight} y2={bottom-tick/10*plotHeight}/>)}
            {settings.type==='line' && <>
              {points.length>1 && <path d={`M${points[0].x},${bottom} ${points.map(p=>`L${p.x},${p.y}`).join(' ')} L${points[points.length-1].x},${bottom} Z`} fill={`url(#ac-area-${id})`}/>}
              <polyline points={points.map(p=>`${p.x},${p.y}`).join(' ')} fill="none" stroke="var(--ac-accent)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round"/>
            </>}
            {places.map((place,index)=>{
              const {x,y}=points[index], barWidth=32, height=bottom-y, depth=settings.type==='column3d'?(svgHeight<140?3:6):0
              return <g key={place.id} className="ac-plot-item" data-place={place.id} onClick={()=>props.onSelect(place)} style={{'--ac-item-color':color(place)} as CSSProperties}>
                <title>{`${props.getLabel(place)} · ${number(place.score)}/10 · ${props.getCategoryLabel(place.category)}`}</title>
                {settings.type==='line' ? <><circle cx={x} cy={y} r="9" fill="transparent"/>{place.favorite?<Star className="ac-plot-favorite" x={x-8} y={y-8} width={16} height={16} fill={props.getCategoryColor(place.category)} stroke="var(--ac-bg)" strokeWidth={1.5}/>:<circle className="ac-plot-dot" cx={x} cy={y} r="4.5" fill={color(place)} stroke="var(--ac-bg)" strokeWidth="1.5"/>}</> : <>
                  {depth>0 && <><path d={`M${x+barWidth/2},${y} l${depth},-${depth} v${Math.max(1,height)} l-${depth},${depth} Z`} className="ac-bar-side"/><path d={`M${x-barWidth/2},${y} l${depth},-${depth} h${barWidth} l-${depth},${depth} Z`} className="ac-bar-top"/></>}
                  <rect x={x-barWidth/2} y={y} width={barWidth} height={Math.max(1.5,height)} rx={depth?1:3} fill={color(place)} opacity=".9"/>
                </>}
                {settings.type!=='line'&&place.favorite&&<Star className="ac-plot-favorite" x={x-(settings.showValues?17:7)} y={y-depth-(depth?14:17)} width={14} height={14} fill={props.getCategoryColor(place.category)} stroke={props.getCategoryColor(place.category)} strokeWidth={1}/>}
                {settings.showValues && <text x={x+(settings.type!=='line'&&place.favorite?3:0)} y={Math.max(12,y-(settings.type==='line'?12:depth?10:9))} className="ac-value" textAnchor={settings.type!=='line'&&place.favorite?'start':'middle'}>{number(place.score)}</text>}
              </g>
            })}
          </svg>
          <div className="ac-label-rail" style={{height:labelHeight,gridTemplateColumns:`repeat(${places.length},${slot}px)`}}>{places.map(place=><button type="button" key={place.id} onClick={()=>props.onSelect(place)} title={`${props.getLabel(place)} · ${number(place.score)}/10`}><CountryName place={place} props={props} names={settings.showNames} favorite={false}/></button>)}</div>
        </div>
      </div>
    </div>
    <div className="ac-chart-navigation"><span>{start}–{Math.max(start,end)} / {places.length}</span>{overflow && <><button type="button" onClick={()=>move(-1)} disabled={scroll<1} aria-label={props.language==='ru'?'Предыдущие страны':'Previous countries'}><ChevronLeft size={14}/></button><button type="button" onClick={()=>move(1)} disabled={scroll+box.width>=width-2} aria-label={props.language==='ru'?'Следующие страны':'Next countries'}><ChevronRight size={14}/></button></>}</div>
  </div>
}

function HorizontalBars({places,settings,props,color,number}:ViewProps) {
  return <div className="ac-bars" data-chart-scroll="vertical">{places.map(place=><button type="button" className="ac-bar-row" key={place.id} onClick={()=>props.onSelect(place)} aria-label={`${props.getLabel(place)} · ${number(place.score)}/10`} title={`${props.getLabel(place)} · ${number(place.score)}/10`}>
    <CountryName place={place} props={props} names={settings.showNames}/><span className="ac-rating-track"><i style={{width:`${Math.max(0,Math.min(10,place.score))*10}%`,background:color(place)}}/><span className="ac-rating-ticks" aria-hidden="true"/>{settings.showValues&&<strong className={place.score<=1?'is-first':undefined} style={{left:`${Math.max(0,Math.min(9,Math.ceil(place.score)-1))*10}%`,color:`color-mix(in srgb, ${color(place)} 15%, white)`,background:`color-mix(in srgb, ${color(place)} 38%, #111820)`}}>{number(place.score)}</strong>}</span>
  </button>)}</div>
}
function RingChart(view:ViewProps) {
  const {places,settings,props,color,number}=view
  const root=useRef<HTMLDivElement>(null), box=useBox(root)
  const size=Math.max(62,Math.min(380,box.height-8,box.width*.32))
  const mean=places.reduce((sum,place)=>sum+place.score,0)/places.length
  const circumference=2*Math.PI*46
  return <div className="ac-ring-layout" ref={root}>
    <div className="ac-ring" style={{width:size,height:size}}>
      <svg viewBox="0 0 120 120" width={size} height={size} aria-label={props.language==='ru'?'Доли оценок мест':'Place rating shares'}><circle cx="60" cy="60" r="46" fill="none" stroke="var(--ac-line)" strokeWidth="15"/>{ringSlices(places).filter(slice=>slice.fraction>0).map(({place,fraction,offset})=><circle key={place.id} className="ac-ring-slice" cx="60" cy="60" r="46" fill="none" stroke={color(place)} strokeWidth="15" strokeDasharray={`${Math.max(.2,fraction*circumference-1)} ${circumference}`} strokeDashoffset={-offset*circumference} transform="rotate(-90 60 60)" onClick={()=>props.onSelect(place)}><title>{`${props.getLabel(place)} · ${number(place.score)}/10`}</title></circle>)}</svg>
      <div className="ac-ring-center"><strong>{number(mean)}</strong></div>
    </div>
    <div className="ac-ring-list" data-chart-scroll="vertical">{places.map(place=><button type="button" key={place.id} onClick={()=>props.onSelect(place)} title={`${props.getLabel(place)} · ${number(place.score)}/10`}>{place.favorite?<Star className="ac-ring-favorite" size={10} fill="currentColor" style={{color:color(place)}} aria-hidden="true"/>:<i style={{background:color(place)}}/>}<CountryName place={place} props={props} names={settings.showNames} favorite={false}/></button>)}</div>
  </div>
}
function CategoryTree({places,settings,props,color,number}:ViewProps) {
  const categories=[...new Set(places.map(place=>place.category))]
  return <div className="ac-tree" data-chart-scroll="vertical">{categories.map(category=>{
    const children=places.filter(place=>place.category===category)
    return <section className="ac-tree-branch" key={category} style={{'--ac-branch-color':color(children[0])} as CSSProperties}>
      <header><i/><b>{props.getCategoryLabel(category)}</b><span>{children.length}</span></header>
      <div className="ac-tree-children">{children.map(place=><button className="ac-tree-leaf" type="button" key={place.id} onClick={()=>props.onSelect(place)} title={`${props.getLabel(place)} · ${number(place.score)}/10`}><CountryName place={place} props={props} names={settings.showNames}/><strong>{settings.showValues?number(place.score):''}</strong><i style={{width:`${Math.max(0,Math.min(10,place.score))*10}%`}}/></button>)}</div>
    </section>
  })}</div>
}

export default function ChartsPanel(props:Props) {
  const {storage}=useWorkspace()
  const {places,categories:availableCategories,language,lightMode,getCategoryColor,getCategoryLabel,getLabel}=props
  const text=(ru:string,en:string)=>language==='ru'?ru:en
  const number=(value:number)=>value.toLocaleString(language==='ru'?'ru-RU':'en-US',{maximumFractionDigits:2})
  const [settings,setSettings]=useState<ChartSettings>(()=>{try{return readChartSettings(JSON.parse(storage.getItem('world-atlas-chart-settings')||'{}'))}catch{return readChartSettings(null)}})
  const [settingsOpen,setSettingsOpen]=useState(false), [query,setQuery]=useState('')
  const root=useRef<HTMLElement>(null), stage=useRef<HTMLDivElement>(null), toggle=useRef<HTMLButtonElement>(null), popup=useRef<HTMLElement>(null)
  const dimensions=useBox(root), compact=dimensions.height>0&&dimensions.height<260
  const shown=useMemo(()=>selectChartPlaces(places,settings),[places,settings.visibleIds,settings.sort,settings.filter,settings.categoryFilter])
  const categories=[...new Set(shown.map(place=>place.category))]
  useEffect(()=>{if(settings.categoryFilter&&!availableCategories.includes(settings.categoryFilter))setSettings(previous=>({...previous,categoryFilter:null}))},[settings.categoryFilter,availableCategories])
  const filtered=places.filter(place=>getLabel(place).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const color=(place:ChartPlace)=>settings.categoryColors?getCategoryColor(place.category):'#65d9ac'
  const [popupStyle,setPopupStyle]=useState<CSSProperties>({})
  useEffect(()=>{
    const element=stage.current
    if(!element)return
    const wheel=(event:WheelEvent)=>{
      if(event.ctrlKey||event.metaKey)return
      const viewport=element.querySelector<HTMLElement>('[data-chart-scroll]')
      if(!viewport)return
      const vertical=viewport.dataset.chartScroll==='vertical'
      const extent=vertical?viewport.scrollHeight-viewport.clientHeight:viewport.scrollWidth-viewport.clientWidth
      if(extent<=1)return
      const delta=vertical?event.deltaY:Math.abs(event.deltaX)>Math.abs(event.deltaY)?event.deltaX:event.deltaY
      if(!delta)return
      event.preventDefault();event.stopPropagation()
      const unit=event.deltaMode===1?16:event.deltaMode===2?(vertical?viewport.clientHeight:viewport.clientWidth):1
      if(vertical)viewport.scrollTop+=delta*unit
      else viewport.scrollLeft+=delta*unit
    }
    element.addEventListener('wheel',wheel,{passive:false})
    return()=>element.removeEventListener('wheel',wheel)
  },[])
  useEffect(()=>{try{storage.setItem('world-atlas-chart-settings',JSON.stringify(settings))}catch{}},[settings])
  useEffect(()=>{if(dimensions.height>0&&dimensions.height<70)setSettingsOpen(false)},[dimensions.height])
  const closeSettings=useCallback(()=>{setSettingsOpen(false);toggle.current?.focus()},[])
  useEffect(()=>{
    if(!settingsOpen)return
    const position=()=>{
      const rect=toggle.current?.getBoundingClientRect()
      if(!rect)return
      const below=window.innerHeight-rect.bottom-20, above=rect.top-20, up=below<300&&above>below
      const width=Math.min(340,window.innerWidth-24)
      setPopupStyle({width,left:Math.max(12,Math.min(rect.right-width,window.innerWidth-width-12)),top:up?rect.top-8:rect.bottom+8,maxHeight:Math.max(120,Math.min(520,up?above:below)),transform:up?'translateY(-100%)':undefined})
    }
    const outside=(event:PointerEvent)=>{if(!popup.current?.contains(event.target as Node)&&!toggle.current?.contains(event.target as Node))setSettingsOpen(false)}
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeSettings()}}
    position();window.addEventListener('resize',position);document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape,true)
    const observer=new ResizeObserver(position);if(root.current)observer.observe(root.current)
    return()=>{observer.disconnect();window.removeEventListener('resize',position);document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape,true)}
  },[settingsOpen,closeSettings])
  const patch=(value:Partial<ChartSettings>)=>setSettings(previous=>({...previous,...value}))
  const setVisible=(id:string,checked:boolean)=>setSettings(previous=>{
    const ids=new Set(previous.visibleIds===null?places.map(place=>place.id):previous.visibleIds)
    if(checked)ids.add(id);else ids.delete(id)
    return {...previous,visibleIds:ids.size===places.length?null:[...ids]}
  })
  const view:ViewProps={places:shown,settings,props,color,number}
  return <section className="ac-root" ref={root} data-compact={compact} data-chart-type={settings.type}>
    <header className="ac-header"><div className="ac-heading"><CountryCountIcon size={17}/><div><h2><span title={text('Отмечено государств из 195: члены ООН и государства-наблюдатели. Территории в это число не входят.','Saved states out of 195: UN members and observer states. Territories are excluded.')}>{props.markedCountryCount}/{UN_STATE_CODES.size}</span></h2></div></div>
      {settings.type!=='treemap'&&shown.length>0&&<div className="ac-legend" aria-label={text('Категории показанных мест','Categories of displayed places')}>{categories.map(category=><span key={category}><i style={{background:settings.categoryColors?getCategoryColor(category):'#65d9ac'}}/>{getCategoryLabel(category)} <small>{shown.filter(place=>place.category===category).length}</small></span>)}</div>}
      <div className="ac-toolbar"><select aria-label={text('Тип графика','Chart type')} value={settings.type} onChange={event=>patch({type:event.target.value as ChartSettings['type']})}>{CHART_TYPES.map(type=><option key={type.id} value={type.id}>{language==='ru'?type.ru:type.en}</option>)}</select><select aria-label={text('Сортировка и категория','Sort and category')} value={settings.categoryFilter?`category:${settings.categoryFilter}`:settings.sort} onChange={event=>{const value=event.target.value;if(value.startsWith('category:'))patch({categoryFilter:value.slice(9)});else patch({sort:value as ChartSettings['sort'],categoryFilter:null})}}><option value="saved">{text('Порядок атласа','Atlas order')}</option><option value="high">{text('Сначала лучшие','Highest ratings')}</option><option value="low">{text('Сначала низкие','Lowest ratings')}</option><optgroup label={text('Категории','Categories')}>{availableCategories.map(category=><option key={category} value={`category:${category}`}>{getCategoryLabel(category)}</option>)}</optgroup></select><button type="button" className="ac-settings-toggle" ref={toggle} aria-label={text('Настройки графика','Chart settings')} aria-expanded={settingsOpen} aria-haspopup="dialog" onClick={()=>setSettingsOpen(open=>!open)}><Settings2 size={15}/>{text('Настройки','Settings')}</button></div>
    </header>
    <div className="ac-stage" ref={stage}>{!shown.length?<div className="ac-empty"><ChartsIcon size={22}/><b>{places.length?text('Нет мест для выбранного фильтра','No places match this filter'):text('Здесь появятся ваши оценки','Your ratings will appear here')}</b><span>{places.length?text('Измените фильтр или выбор мест в настройках.','Change the filter or selected places in settings.'):text('Добавьте место в атлас и укажите оценку.','Add a place to the atlas and rate it.')}</span></div>:settings.type==='bar'?<HorizontalBars {...view}/>:settings.type==='donut'?<RingChart {...view}/>:settings.type==='treemap'?<CategoryTree {...view}/>:<CartesianChart {...view}/>}</div>
    {settingsOpen&&createPortal(<aside ref={popup} className={`ac-settings-pop${lightMode?' is-light':''}`} style={popupStyle} role="dialog" aria-label={text('Настройки графика','Chart settings')} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeSettings()}}}>
      <header><h3>{text('Настройки графика','Chart settings')}</h3><button type="button" onClick={closeSettings} aria-label={text('Закрыть настройки графика','Close chart settings')}><X size={16}/></button></header>
      <div className="ac-type-grid">{CHART_TYPES.map(type=><button key={type.id} type="button" aria-pressed={settings.type===type.id} onClick={()=>patch({type:type.id})}>{language==='ru'?type.ru:type.en}</button>)}</div>
      <label className="ac-settings-select">{text('Показать','Show')}<select aria-label={text('Фильтр графика','Chart filter')} value={settings.filter} onChange={event=>patch({filter:event.target.value as ChartSettings['filter']})}><option value="all">{text('Все места','All places')}</option><option value="low">{text('Низкие оценки · до 4','Low ratings · below 4')}</option><option value="mid">{text('Средние оценки · 4–7','Medium ratings · 4–7')}</option><option value="high">{text('Высокие оценки · от 7','High ratings · 7 and up')}</option><option value="favorites">{text('Только избранное','Favorites only')}</option></select></label>
      {(['showNames','showValues','categoryColors'] as const).map((key,index)=><label className="ac-checkbox" key={key}><input type="checkbox" checked={settings[key]} onChange={()=>patch({[key]:!settings[key]})}/>{[text('Названия мест','Place names'),text('Оценки','Rating values'),text('Цвета категорий','Category colors')][index]}</label>)}
      <div className="ac-selection-heading"><b>{text('Места на графике','Places in chart')}</b><button type="button" onClick={()=>patch({visibleIds:null})}>{text('Все','All')}</button><button type="button" onClick={()=>patch({visibleIds:[]})}>{text('Снять выбор','Clear')}</button></div>
      <label className="ac-place-search"><Search size={14}/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder={text('Найти страну или место','Find a country or place')} aria-label={text('Поиск мест в настройках графика','Search places in chart settings')}/></label>
      <div className="ac-place-checks">{filtered.map(place=><label key={place.id}><input type="checkbox" checked={settings.visibleIds===null||settings.visibleIds.includes(place.id)} onChange={event=>setVisible(place.id,event.target.checked)}/><CountryName place={place} props={props}/><strong>{number(place.score)}</strong></label>)}</div>
    </aside>,document.body)}
  </section>
}
