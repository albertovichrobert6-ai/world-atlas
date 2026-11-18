import { CountTooltip } from './CountTooltip'
import { FlagImage } from './FlagImage'
import { CountryCountIcon } from './CountryCountIcon'
import { UN_STATE_CODES } from './countryCatalog'
import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { arc, area, curveMonotoneX, line } from 'd3'
import { ChevronLeft, ChevronRight, Search, Settings2, Star, X } from 'lucide-react'
import { CHART_TYPES, cartesianLayout, ratingRing, readChartSettings, selectChartPlaces, type ChartPlace, type ChartSettings } from './chartModel'
import { ChartsIcon } from './ChartsIcon'
import RatingTerrain from './RatingTerrain'
import AdditionTimeline from './AdditionTimeline'
import { useWorkspace } from './WorkspaceContext'
import { ringMusicBands, useRingMusic } from './useRingMusic'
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
  return <span className="ac-country-name">{code && <FlagImage code={code} alt="" width="20" height="14" loading="lazy" hideTooltip/>}{names && <span>{props.getLabel(place)}</span>}{favorite && place.favorite && <Star className="ac-favorite" style={{color:props.getCategoryColor(place.category)}} size={11} fill="currentColor" aria-hidden="true"/>}</span>
}
type ViewProps = { places:ChartPlace[]; settings:ChartSettings; props:Props; color:(place:ChartPlace)=>string; number:(value:number)=>string }

type PlotPoint = {x:number; y:number}
const waveSeries = [
  {radius:3, ru:'Средняя по 7 странам', en:'7-country average'},
  {radius:1, ru:'Средняя по 3 странам', en:'3-country average'},
  {radius:0, ru:'Оценка страны', en:'Country rating'},
]
const waveLine = line<PlotPoint>().x(point=>point.x).y(point=>point.y).curve(curveMonotoneX)

function RatingWaves({points,bottom,width}:{points:PlotPoint[];bottom:number;width:number}) {
  const id = useId()
  const waveArea = area<PlotPoint>().x(point=>point.x).y0(bottom).y1(point=>point.y).curve(curveMonotoneX)
  return waveSeries.map(({radius})=>{
    if (radius&&points.length<3) return null
    const series = points.map((point,index)=>{
      const window = points.slice(Math.max(0,index-radius),index+radius+1)
      return {x:point.x,y:window.reduce((total,neighbor)=>total+neighbor.y,0)/window.length}
    })
    // Extend the edge values across the remaining halves of the country slots.
    const wave = series.length>1 ? [
      {x:0,y:series[0].y},
      ...series,
      {x:width,y:series[series.length-1].y},
    ] : series
    const gradient = `wave-${id}-${radius}`
    return <g key={radius} className="ac-wave-series" data-radius={radius}>
      <defs><linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="20" y2={bottom}>
        <stop offset="0%" stopColor="currentColor" stopOpacity=".3"/>
        <stop offset="100%" stopColor="currentColor" stopOpacity="0"/>
      </linearGradient></defs>
      <path d={waveArea(wave)??undefined} fill={`url(#${gradient})`}/>
      <path className="ac-wave-curve" d={waveLine(wave)??undefined}/>
    </g>
  })
}

function ratingPeak({x,y}:PlotPoint,bottom:number,slot:number) {
  const halfWidth = Math.min(95,slot*.62)
  const shoulder = Math.min(23,halfWidth*.48)
  const height = bottom-y
  return `M ${x-halfWidth} ${bottom}
    C ${x-shoulder} ${bottom} ${x-shoulder} ${y} ${x} ${y}
    C ${x+shoulder*.7} ${y} ${x+shoulder*.58} ${bottom-height*.12} ${x+halfWidth*.75} ${bottom-height*.05}
    Q ${x+halfWidth*.93} ${bottom-height*.03} ${x+halfWidth} ${bottom} Z`
}

const ridgeSlots = 8
const ridgePageSize = ridgeSlots*12

function RatingRidges({places,settings,props,color,number}:ViewProps) {
  const plot = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const box = useBox(plot)
  const [page,setPage] = useState(0)
  const [active,setActive] = useState<string|null>(null)
  const pageCount = Math.ceil(places.length/ridgePageSize)
  const offset = Math.min(page,pageCount-1)*ridgePageSize
  const shown = places.slice(offset,offset+ridgePageSize)
  const rows = Array.from({length:Math.ceil(shown.length/ridgeSlots)},(_,row)=>shown.slice(row*ridgeSlots,(row+1)*ridgeSlots))
  const width = Math.max(340,box.width)
  const height = Math.max(150,box.height)
  const plotWidth = width-48
  const plotHeight = height-30
  const project = (x:number,depth:number,score=0):PlotPoint => ({
    x:36+plotWidth*(.67*x+.33*depth),
    y:8+plotHeight*(.8+.2*x-.28*depth-.052*score),
  })
  const baselineSlope = .2*plotHeight/(.67*plotWidth)
  const slotPosition = (index:number) => (index+.5)/ridgeSlots
  const depthPosition = (row:number) => (row+.45)/rows.length
  const activeIndex = shown.findIndex(place=>place.id===active)
  const activePlace = shown[activeIndex]
  const activePoint = activePlace ? project(slotPosition(activeIndex%ridgeSlots),depthPosition(Math.floor(activeIndex/ridgeSlots)),Math.max(0,Math.min(10,activePlace.score))) : null
  const coords = (point:PlotPoint) => `${point.x},${point.y}`
  const guide = (points:PlotPoint[]) => points.map(coords).join(' ')
  const ticks = height<220 ? [0,5,10] : [0,2,4,6,8,10]
  const language = props.language
  const scoreLabel = language==='ru'?'Оценка':'Rating'
  useEffect(()=>{setPage(0);setActive(null)},[places])
  useEffect(()=>{if(list.current) list.current.scrollTop=0},[offset])
  return <div className="ac-ridges">
    <div className="ac-ridges-plot" ref={plot}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${scoreLabel} 0–10`}>
        <polygon className="ac-ridge-floor" points={guide([project(0,0),project(1,0),project(1,1),project(0,1)])}/>
        <g className="ac-ridge-grid">
          {ticks.map(score=><g key={score}>
            <polyline points={guide([project(0,0,score),project(0,1,score),project(1,1,score)])}/>
            <text x={project(0,0,score).x-7} y={project(0,0,score).y+3} textAnchor="end">{score}</text>
          </g>)}
          {Array.from({length:ridgeSlots+1},(_,i)=>{
            const x=i/ridgeSlots
            return <polyline key={i} points={guide([project(x,0),project(x,1),project(x,1,10)])}/>
          })}
          {rows.map((_,row)=>{
            const depth=depthPosition(row)
            return <polyline key={row} points={guide([project(0,depth,10),project(0,depth),project(1,depth)])}/>
          })}
        </g>
        {[...rows].reverse().map((row,index)=>{
          const rowIndex=rows.length-index-1
          const depth=depthPosition(rowIndex)
          const points=row.map((place,i)=>project(slotPosition(i),depth,Math.max(0,Math.min(10,place.score))))
          const finish=(row.length)/ridgeSlots
          const baseline=project(0,depth)
          const samples=[baseline,...points,project(finish,depth)]
          const ridge=area<PlotPoint>().x(p=>p.x).y1(p=>p.y)
            .y0(p=>baseline.y+(p.x-baseline.x)*baselineSlope)
            .curve(curveMonotoneX)
          const rowActive=row.some(place=>place.id===active)
          return <g key={row[0].id} className="ac-ridge-row" data-active={rowActive}
            style={{'--ac-ridge-color':settings.categoryColors?`hsl(${255-104*depth} 73% ${53+9*depth}%)`:'var(--ac-muted)'} as CSSProperties}>
            <path d={ridge(samples)??undefined}/>
            {points.map(({x,y},i)=>{
              const place=row[i]
              return <g key={place.id} className="ac-ridge-point" data-active={active===place.id}
                style={{'--ac-item-color':color(place)} as CSSProperties}
                onMouseEnter={()=>setActive(place.id)} onMouseLeave={()=>setActive(null)} onClick={()=>props.onSelect(place)}>
                <title>{`${props.getLabel(place)} · ${number(place.score)}/10`}</title>
                <circle cx={x} cy={y} r="9" fill="transparent"/>
                <circle className="ac-ridge-marker" cx={x} cy={y} r={place.favorite?3.7:2.6}/>
              </g>
            })}
          </g>
        })}
        {activePlace&&activePoint&&<g className="ac-ridge-selection" pointerEvents="none">
          <circle cx={activePoint.x} cy={activePoint.y} r="4" fill={color(activePlace)}/>
          {settings.showValues&&<text x={activePoint.x} y={activePoint.y-8} textAnchor="middle">{number(activePlace.score)}</text>}
        </g>}
        <g className="ac-ridge-grid">
          {Array.from({length:Math.min(ridgeSlots,shown.length)},(_,i)=>{
            const p=project(slotPosition(i),0)
            return <text key={i} x={p.x} y={p.y+12} textAnchor="middle">{i+1}</text>
          })}
          <text x={project(0,0).x} y={project(0,0,10).y-10}>{scoreLabel}</text>
        </g>
      </svg>
    </div>
    <div className="ac-ridges-side">
      <div className="ac-ridges-list" ref={list} data-chart-scroll="vertical">
        {shown.map(place=><button key={place.id} type="button" data-active={active===place.id}
          onMouseEnter={()=>setActive(place.id)} onMouseLeave={()=>setActive(null)}
          onFocus={()=>setActive(place.id)} onBlur={()=>setActive(null)} onClick={()=>props.onSelect(place)}
          aria-label={`${props.getLabel(place)} · ${number(place.score)}/10`}>
          <CountryName place={place} props={props} names={settings.showNames}/>
          {settings.showValues&&<strong style={{color:color(place)}}>{number(place.score)}</strong>}
        </button>)}
      </div>
      <div className="ac-chart-navigation">
        <span>{offset+1}–{offset+shown.length} / {places.length}</span>
        {pageCount>1&&<>
          <button type="button" disabled={offset===0} onClick={()=>setPage(offset/ridgePageSize-1)} aria-label={language==='ru'?'Предыдущие страны':'Previous countries'}><ChevronLeft size={14}/></button>
          <button type="button" disabled={offset+shown.length===places.length} onClick={()=>setPage(offset/ridgePageSize+1)} aria-label={language==='ru'?'Следующие страны':'Next countries'}><ChevronRight size={14}/></button>
        </>}
      </div>
    </div>
  </div>
}

function CartesianChart({places,settings,props,color,number}:ViewProps) {
  const viewport = useRef<HTMLDivElement>(null)
  const box = useBox(viewport)
  const gradientId = useId()
  const [scroll,setScroll] = useState(0)
  const layout = cartesianLayout(places.length,box.width,box.height,settings.showNames)
  const {slot,width,svgHeight,labelHeight,bottom,plotHeight,ticks} = layout
  const point = (place:ChartPlace,index:number) => ({x:(index+.5)*slot,y:bottom-Math.max(0,Math.min(10,place.score))/10*plotHeight})
  const points = places.map(point)
  const waves = settings.type==='line'
  const peaks = settings.type==='column'
  const peakColors = peaks ? new Map([...new Set(places.map(color))].map((hue,index)=>[hue,`peak-${gradientId}-${index}`])) : null
  const overflow = width > box.width + 1
  const start = Math.min(places.length,Math.floor(scroll/slot)+1), end = Math.min(places.length,Math.ceil((scroll+box.width)/slot))
  const move = (direction:number) => viewport.current?.scrollBy({left:direction*Math.max(slot,Math.floor(box.width/slot)*slot),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
  useEffect(() => { if (viewport.current) { viewport.current.scrollLeft=0; setScroll(0) } },[places,settings.type])
  return <div className="ac-cartesian" data-waves={waves} data-peaks={peaks}>
    <div className="ac-cartesian-main">
      <svg className="ac-axis" width="30" height={svgHeight} aria-hidden="true">{ticks.map(tick=><text key={tick} x="24" y={bottom-tick/10*plotHeight+4} textAnchor="end">{tick}</text>)}</svg>
      <div ref={viewport} className="ac-plot-scroll" data-chart-scroll="horizontal" onScroll={event=>setScroll(event.currentTarget.scrollLeft)}>
        <div className="ac-plot-content" style={{width}}>
          <svg className="ac-plot" width={width} height={svgHeight} viewBox={`0 0 ${width} ${svgHeight}`} aria-hidden="true">
            {ticks.map(tick=><line className="ac-grid-line" key={tick} x1="0" x2={width} y1={bottom-tick/10*plotHeight} y2={bottom-tick/10*plotHeight}/>)}
            {waves && <RatingWaves points={points} bottom={bottom} width={width}/>}
            {peakColors && <>
              <defs>{[...peakColors].map(([hue,id])=><linearGradient key={id} id={id} x1="0%" x2="0%" y1="0%" y2="100%">
                <stop offset="0%" stopColor={hue} stopOpacity=".63"/>
                <stop offset="68%" stopColor={hue} stopOpacity=".18"/>
                <stop offset="100%" stopColor={hue} stopOpacity=".6"/>
              </linearGradient>)}</defs>
              <path className="ac-peak-platform" d={`M 12 ${bottom-4} H ${width-12} L ${width} ${bottom+3} H 0 Z`}/>
              <line className="ac-peak-platform-front" x1="0" x2={width} y1={bottom+4} y2={bottom+4}/>
              <polyline className="ac-peak-trend" points={points.map(({x,y})=>`${x},${y}`).join(' ')}/>
            </>}
            {places.map((place,index)=>{
              const {x,y}=points[index], height=bottom-y
              const hue = color(place)
              return <g key={place.id} className="ac-plot-item" data-place={place.id} onClick={()=>props.onSelect(place)} style={{'--ac-item-color':hue} as CSSProperties}>
                <rect x={x-slot*(peaks?.5:.34)} y={Math.max(0,y-15)} width={slot*(peaks?1:.68)} height={Math.max(21,height+15)} fill="transparent"/>
                {waves ? <>
                  <title>{`${props.getLabel(place)} · ${number(place.score)}/10`}</title>
                  {place.favorite
                    ? <Star x={x-6} y={y-6} width={12} height={12} fill={color(place)} stroke="none"/>
                    : <circle className="ac-plot-dot" cx={x} cy={y} r="3.5"/>}
                </> : peakColors ? <>
                  <title>{`${props.getLabel(place)} · ${number(place.score)}/10`}</title>
                  {height>0&&<path className="ac-rating-peak" d={ratingPeak(points[index],bottom,slot)} fill={`url(#${peakColors.get(hue)})`}/>}
                  <circle className="ac-peak-marker" cx={x} cy={y} r="3.5"/>
                </> : null}
                {!waves&&place.favorite&&<Star className="ac-plot-favorite" x={x+9} y={Math.max(0,y-16)} width={11} height={11} fill={color(place)} stroke="none"/>}
                {settings.showValues && <text x={x} y={Math.max(11,y-9)} className="ac-value" textAnchor="middle">{number(place.score)}</text>}
              </g>
            })}
          </svg>
          <div className="ac-label-rail" style={{height:labelHeight,gridTemplateColumns:`repeat(${places.length},${slot}px)`}}>{places.map(place=><button type="button" key={place.id} onClick={()=>props.onSelect(place)} aria-label={`${props.getLabel(place)} · ${number(place.score)}/10`}><CountryName place={place} props={props} names={settings.showNames} favorite={false}/></button>)}</div>
        </div>
      </div>
    </div>
    <div className="ac-chart-navigation">
      {waves && <div className="ac-wave-legend">{waveSeries.filter(({radius})=>!radius||places.length>=3).reverse().map(series=><span key={series.radius} data-radius={series.radius}>{series[props.language]}</span>)}</div>}
      <span>{start}–{Math.max(start,end)} / {places.length}</span>
      {overflow && <><button type="button" onClick={()=>move(-1)} disabled={scroll<1} aria-label={props.language==='ru'?'Предыдущие страны':'Previous countries'}><ChevronLeft size={14}/></button><button type="button" onClick={()=>move(1)} disabled={scroll+box.width>=width-2} aria-label={props.language==='ru'?'Следующие страны':'Next countries'}><ChevronRight size={14}/></button></>}
    </div>
  </div>
}

const ringSector = arc().cornerRadius(4)
const ringInnerRadius = 45
const ringOuterRadius = 96

function ringTilePeak(angle:number) {
  const position = angle/(2*Math.PI)*(ringMusicBands-1)
  const band = Math.floor(position)
  const next = Math.min(band+1,ringMusicBands-1)
  const mix = position-band
  // Blend the immediate hit with a slower response and stagger their balance
  // around the ring so nearby bars move together without moving in lockstep.
  const attack = .55+.27*Math.sin(angle*17)+.12*Math.cos(angle*43)
  const strength = .90+.10*Math.sin(angle*23+.65)
  const weights = [(1-mix)*attack,mix*attack,(1-mix)*(1-attack),mix*(1-attack)]
  const signals = [`band-${band}`,`band-${next}`,`tail-${band}`,`tail-${next}`]
  const blended = signals.map((signal,index)=>`(var(--ac-ring-${signal},1) - 1) * ${(weights[index]*strength*.88).toFixed(3)}`)
  return `calc(1 + ${blended.join(' + ')} + var(--ac-ring-pulse,0) * ${(.12*strength).toFixed(3)})`
}

function RingChart(view:ViewProps & {disc:RefObject<SVGGElement | null>; musicActive:boolean; coverUrl:string; bounds:{width:number;height:number}}) {
  const {places,settings,props,color,number}=view
  const root=useRef<HTMLDivElement>(null)
  const russian=props.language==='ru'
  const size=Math.max(40,Math.min(380,view.bounds.height-14,(view.bounds.width-8)*.35))
  const {mean,sectors} = useMemo(()=>ratingRing(places),[places])
  const average = props.language==='ru'?'Средняя':'Average'
  const hovered = useRef<string|null>(null)
  const focused = useRef<string|null>(null)
  const highlight = useRef<{id:string|null; nodes:Element[]}>({id:null,nodes:[]})
  // Hover only changes the highlight on the row and its matching tick.
  const updateHighlight = useCallback((refresh=false)=>{
    const id = hovered.current ?? focused.current
    if (!refresh && id===highlight.current.id) return
    for (const node of highlight.current.nodes) node.removeAttribute('data-active')
    const nodes = id===null ? [] : [...(root.current?.querySelectorAll(`[data-ring-place="${CSS.escape(id)}"]`)??[])]
    for (const node of nodes) node.setAttribute('data-active','true')
    highlight.current = {id,nodes}
  },[])
  useEffect(()=>updateHighlight(true),[places,updateHighlight])
  const placeAt = (target:EventTarget|null) => target instanceof Element
    ? target.closest('[data-ring-place]')?.getAttribute('data-ring-place')??null
    : null
  const coverClip = useId()
  return <div className="ac-ring-layout" ref={root}
    onPointerOver={event=>{hovered.current=placeAt(event.target);updateHighlight()}}
    onPointerLeave={()=>{hovered.current=null;updateHighlight()}}
    onFocus={event=>{focused.current=placeAt(event.target);updateHighlight()}}
    onBlur={event=>{focused.current=placeAt(event.relatedTarget);updateHighlight()}}>
    <div className="ac-ring" style={{width:size,height:size}}>
      <svg viewBox={view.musicActive?'-150 -150 300 300':'-126 -126 252 252'} width={size} height={size} role="img" aria-label={settings.showValues?`${average} · ${number(mean)}/10`:russian?'Кольцо оценок':'Rating ring'}>
        <g className="ac-ring-disc" ref={view.disc}>
        {sectors.map(({category,start,end,step,mean,tiles})=>{
          const limits={innerRadius:ringInnerRadius,startAngle:start,endAngle:end}
          const fillRadius=ringInnerRadius+(ringOuterRadius-ringInnerRadius)*mean/10
          const tileHalfWidth=Math.min(6,103*step*.38)
          const tileBase=-101
          return <g key={category} style={{'--ac-item-color':color(tiles[0].place)} as CSSProperties}>
            <g className="ac-ring-category">
              <title>{`${props.getCategoryLabel(category)}${settings.showValues?` · ${average} ${number(mean)}/10`:''}`}</title>
              <path className="ac-ring-category-track" d={ringSector({...limits,outerRadius:ringOuterRadius})??undefined}/>
              {mean>0&&<path className="ac-ring-category-fill" d={ringSector({...limits,outerRadius:fillRadius})??undefined}/>}
            </g>
            {tiles.map(({place,rating,angle})=>{
              const length=4+13*rating/10
              const capHeight=Math.min(tileHalfWidth,length*.65)
              const shoulder=tileBase-length+capHeight
              const tilePath=`M ${-tileHalfWidth} ${tileBase} V ${shoulder} A ${tileHalfWidth} ${capHeight} 0 0 1 ${tileHalfWidth} ${shoulder} V ${tileBase} Z`
              return <g key={place.id} transform={`rotate(${angle*180/Math.PI})`}><path className="ac-ring-tile" data-ring-place={place.id} d={tilePath} style={{'--ac-ring-peak':ringTilePeak(angle)} as CSSProperties}
                onClick={()=>props.onSelect(place)}>
                <title>{`${props.getLabel(place)} · ${number(rating)}/10`}</title>
              </path></g>
            })}
          </g>
        })}
        </g>
        {view.coverUrl&&<g className="ac-ring-cover" aria-hidden="true">
          <defs><clipPath id={coverClip}><circle r={ringInnerRadius-1}/></clipPath></defs>
          <image href={view.coverUrl} x={-ringInnerRadius} y={-ringInnerRadius} width={ringInnerRadius*2} height={ringInnerRadius*2} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${coverClip})`}/>
          {settings.showValues&&<circle r={ringInnerRadius-1} className="ac-ring-cover-shade"/>}
        </g>}
        {settings.showValues&&<text className="ac-ring-center" textAnchor="middle" y="5">{number(mean)}<tspan x="0" dy="16">{average}</tspan></text>}
      </svg>
    </div>
    <div className="ac-ring-list" data-chart-scroll="vertical">{places.map(place=><button type="button" key={place.id} data-ring-place={place.id} onClick={()=>props.onSelect(place)} aria-label={`${props.getLabel(place)} · ${number(place.score)}/10`}>{place.favorite?<Star className="ac-ring-favorite" size={10} fill="currentColor" style={{color:color(place)}} aria-hidden="true"/>:<i style={{background:color(place)}}/>}<CountryName place={place} props={props} names={settings.showNames} favorite={false}/>{settings.showValues&&<strong>{number(place.score)}</strong>}</button>)}</div>
  </div>
}
function CategoryMesh({places,settings,props,color,number,bounds}:ViewProps & {bounds:{width:number;height:number}}) {
  const [hovered,setHovered] = useState<string|null>(null)
  const [focused,setFocused] = useState<string|null>(null)
  const width = Math.max(1,bounds.width)
  const height = Math.max(1,bounds.height)
  const {points,nodes} = useMemo(()=>{
    const span = Math.min(width*.91,height*1.7)
    const innerColumns = Math.ceil(Math.sqrt(places.length))
    const innerRows = Math.ceil(places.length/innerColumns)
    const columns = innerColumns+2, rows = innerRows+2
    const project = (column:number,row:number,score=0):PlotPoint => {
      const x = column/(columns-1)
      const z = row/(rows-1)
      return {
        x:width/2+span*(.45*x-.55*z+.05),
        y:height*(.49+.44*(.43*x+.57*z)-.5*score/10),
      }
    }
    const grid = Array.from({length:rows},()=>Array<ChartPlace|undefined>(columns).fill(undefined))
    const cells = Array.from({length:innerRows*innerColumns},(_,index)=>{
      const x=index%innerColumns+1
      const z=Math.floor(index/innerColumns)+1
      const radius=Math.hypot(x/(columns-1)-.5,z/(rows-1)-.5)
      return {x,z,radius}
    }).sort((a,b)=>a.radius-b.radius)
    // Put high scores in the interior and keep an unscored rim at ground level.
    const ranked=[...places].sort((a,b)=>b.score-a.score)
    ranked.forEach((place,index)=>{
      const {x,z}=cells[index]
      grid[z][x]=place
    })
    const points=grid.map((row,z)=>row.map((place,x)=>({
      ...project(x,z,place?Math.max(0,Math.min(10,place.score)):0),
      base:project(x,z),place,
    })))
    const nodes=points.flat().flatMap(node=>node.place ? [{...node,place:node.place}] : [])
    return {points,nodes}
  },[places,width,height])
  const active=nodes.find(node=>node.place.id===(hovered??focused))
  const label=active&&[
    settings.showNames?props.getLabel(active.place):'',
    props.getCategoryLabel(active.place.category),
    settings.showValues?`${number(active.place.score)}/10`:'',
  ].filter(Boolean).join(' · ')
  const peaks:typeof nodes=[]
  if(settings.showValues&&!active&&height>=155) {
    for(const node of [...nodes].sort((a,b)=>b.place.score-a.place.score)) {
      if(node.place.score<=0||peaks.length===8) break
      if(peaks.every(peak=>Math.abs(node.x-peak.x)>32||Math.abs(node.y-peak.y)>17)) peaks.push(node)
    }
  }
  return <div className="ac-mesh">
    <svg viewBox={`0 0 ${width} ${height}`} role="group" aria-label={props.language==='ru'?'Сетка оценок по категориям':'Category rating mesh'}>
      <g className="ac-mesh-wire" aria-hidden="true">
        {points.map((row,z)=>row.map((node,x)=>[row[x+1],points[z+1]?.[x]].map((neighbor,direction)=>{
          if(!neighbor) return null
          const place=node.place??neighbor.place
          const sameCategory=!node.place||!neighbor.place||node.place.category===neighbor.place.category
          return <line key={`${z}-${x}-${direction}`} x1={node.x} y1={node.y} x2={neighbor.x} y2={neighbor.y}
            stroke={place&&sameCategory?color(place):undefined} data-rim={!node.place&&!neighbor.place}/>
        })))}
        {points.map((row,z)=>row.map((node,x)=>!node.place&&<circle key={`${z}-${x}`} cx={node.x} cy={node.y} r="1.6"/>))}
      </g>
      {nodes.map(({x,y,place})=>{
        const name=props.getLabel(place)
        const title=[settings.showNames?name:'',props.getCategoryLabel(place.category),settings.showValues?`${number(place.score)}/10`:''].filter(Boolean).join(' · ')
        return <g className="ac-mesh-node" key={place.id} data-active={active?.place.id===place.id}
          tabIndex={0} role="button" aria-label={name}
          style={{'--ac-item-color':color(place)} as CSSProperties}
          onMouseEnter={()=>setHovered(place.id)} onMouseLeave={()=>setHovered(null)}
          onFocus={()=>setFocused(place.id)} onBlur={()=>setFocused(null)}
          onClick={()=>props.onSelect(place)} onKeyDown={event=>{
            if(event.key==='Enter'||event.key===' '){event.preventDefault();props.onSelect(place)}
          }}>
          <title>{title}</title>
          <circle cx={x} cy={y} r="8" fill="transparent"/>
          <circle className="ac-mesh-halo" cx={x} cy={y} r={place.favorite?5.7:4.5}/>
          <circle className="ac-mesh-dot" cx={x} cy={y} r={place.favorite?3.5:2.5}/>
        </g>
      })}
      {peaks.map(({x,y,place})=><text className="ac-mesh-value" key={place.id} x={x} y={y-9} textAnchor="middle">{number(place.score)}</text>)}
      {active&&<g className="ac-mesh-selection" aria-hidden="true">
        <line x1={active.x} y1={active.y} x2={active.base.x} y2={active.base.y}/>
        <circle cx={active.x} cy={active.y} r="6"/>
      </g>}
    </svg>
    {active&&label&&<div className="ac-mesh-tooltip" style={{left:Math.min(width-100,Math.max(100,active.x)),top:Math.max(24,active.y-12)}}>{label}</div>}
  </div>
}

export default function ChartsPanel(props:Props) {
  const {storage}=useWorkspace()
  const {places,categories:availableCategories,language,lightMode,getCategoryColor,getCategoryLabel,getLabel}=props
  const text=(ru:string,en:string)=>language==='ru'?ru:en
  const number=useMemo(()=>new Intl.NumberFormat(language==='ru'?'ru-RU':'en-US',{maximumFractionDigits:2}).format,[language])
  const [settings,setSettings]=useState<ChartSettings>(()=>{try{return readChartSettings(JSON.parse(storage.getItem('world-atlas-chart-settings')||'{}'))}catch{return readChartSettings(null)}})
  const [settingsOpen,setSettingsOpen]=useState(false), [query,setQuery]=useState('')
  const root=useRef<HTMLElement>(null), stage=useRef<HTMLDivElement>(null), toggle=useRef<HTMLButtonElement>(null), popup=useRef<HTMLElement>(null)
  const dimensions=useBox(root), compact=dimensions.height>0&&dimensions.height<260
  const stageBox=useBox(stage)
  const shown=useMemo(()=>selectChartPlaces(places,settings),[places,settings.visibleIds,settings.sort,settings.filter,settings.categoryFilter])
  const music=useRingMusic(settings.type==='donut'&&settings.ringEqualizer&&shown.length>0)
  const [coverUrl,setCoverUrl]=useState('')
  const cover=music.artwork
  useEffect(()=>{
    if(!cover){setCoverUrl('');return}
    const url=URL.createObjectURL(cover)
    setCoverUrl(url)
    return ()=>URL.revokeObjectURL(url)
  },[cover])
  const categoryCounts=useMemo(()=>{
    const counts=new Map<string,number>()
    for(const place of shown) counts.set(place.category,(counts.get(place.category)??0)+1)
    return [...counts]
  },[shown])
  useEffect(()=>{if(settings.categoryFilter&&!availableCategories.includes(settings.categoryFilter))setSettings(previous=>({...previous,categoryFilter:null}))},[settings.categoryFilter,availableCategories])
  const filtered=useMemo(()=>{
    if(!settingsOpen) return []
    const search=query.trim().toLocaleLowerCase()
    return search?places.filter(place=>getLabel(place).toLocaleLowerCase().includes(search)):places
  },[settingsOpen,places,getLabel,query])
  const neutralColor=lightMode?'#526963':'#c3d1cc'
  const color=(place:ChartPlace)=>settings.categoryColors?getCategoryColor(place.category):neutralColor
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
  const timeline=settings.type==='bar'
  return <section className="ac-root" ref={root} data-compact={compact} data-chart-type={settings.type}>
    <header className="ac-header"><div className="ac-heading"><CountTooltip text={text('Отмеченные государства из 195: члены ООН и государства-наблюдатели. Территории не учитываются.','Saved states out of 195: UN members and observer states. Territories are excluded.')}><CountryCountIcon size={17}/><span className="ac-country-count">{props.markedCountryCount}/{UN_STATE_CODES.size}</span></CountTooltip></div>
      {shown.length>0&&<div className="ac-legend" aria-label={text('Категории показанных мест','Categories of displayed places')}>{categoryCounts.map(([category,count])=><span key={category}><i style={{background:settings.categoryColors?getCategoryColor(category):neutralColor}}/>{getCategoryLabel(category)} <small>{count}</small></span>)}</div>}
      <div className="ac-toolbar">
        <select aria-label={text('Тип графика','Chart type')} value={settings.type} onChange={event=>patch({type:event.target.value as ChartSettings['type']})}>{CHART_TYPES.map(type=><option key={type.id} value={type.id}>{language==='ru'?type.ru:type.en}</option>)}</select>
        <select aria-label={text('Сортировка и категория','Sort and category')} value={settings.categoryFilter?`category:${settings.categoryFilter}`:timeline?settings.timelineOrder:settings.sort} onChange={event=>{
          const value=event.target.value
          if(value.startsWith('category:'))patch({categoryFilter:value.slice(9)})
          else if(timeline)patch({timelineOrder:value==='oldest'?'oldest':'newest',categoryFilter:null})
          else patch({sort:value as ChartSettings['sort'],categoryFilter:null})
        }}>
          {timeline?<><option value="newest">{text('Сначала новые','Newest first')}</option><option value="oldest">{text('Сначала старые','Oldest first')}</option></>:<><option value="saved">{text('Порядок атласа','Atlas order')}</option><option value="high">{text('Сначала лучшие','Highest ratings')}</option><option value="low">{text('Сначала низкие','Lowest ratings')}</option></>}
          <optgroup label={text('Категории','Categories')}>{availableCategories.map(category=><option key={category} value={`category:${category}`}>{getCategoryLabel(category)}</option>)}</optgroup>
        </select>
        <button type="button" className="ac-settings-toggle" ref={toggle} aria-label={text('Настройки графика','Chart settings')} aria-expanded={settingsOpen} aria-haspopup="dialog" onClick={()=>setSettingsOpen(open=>!open)}><Settings2 size={15}/>{text('Настройки','Settings')}</button>
      </div>
    </header>
    <div className="ac-stage" ref={stage}>{stageBox.width===0?null:!shown.length?<div className="ac-empty"><ChartsIcon size={22}/><b>{places.length?text('Нет мест для выбранного фильтра','No places match this filter'):text('Здесь появятся ваши оценки','Your ratings will appear here')}</b><span>{places.length?text('Измените фильтр или выбор мест в настройках.','Change the filter or selected places in settings.'):text('Добавьте место в атлас и укажите оценку.','Add a place to the atlas and rate it.')}</span></div>:timeline?<AdditionTimeline {...props} places={shown} settings={settings} width={stageBox.width} color={color} number={number}/>:settings.type==='donut'?<RingChart {...view} bounds={stageBox} disc={music.disc} musicActive={Boolean(music.track||music.deviceAudio)} coverUrl={settings.ringEqualizer?coverUrl:''}/>:settings.type==='treemap'?<CategoryMesh {...view} bounds={stageBox}/>:settings.type==='terrain'?<RatingTerrain {...props} places={shown} settings={settings} width={stageBox.width} height={stageBox.height} color={color} number={number}/>:settings.type==='column3d'?<RatingRidges {...view}/>:<CartesianChart {...view}/>}</div>
    {settingsOpen&&createPortal(<aside ref={popup} className={`ac-settings-pop${lightMode?' is-light':''}`} style={popupStyle} role="dialog" aria-label={text('Настройки графика','Chart settings')} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeSettings()}}}>
      <header><h3>{text('Настройки графика','Chart settings')}</h3><button type="button" onClick={closeSettings} aria-label={text('Закрыть настройки графика','Close chart settings')}><X size={16}/></button></header>
      <div className="ac-type-grid">{CHART_TYPES.map(type=><button key={type.id} type="button" aria-pressed={settings.type===type.id} onClick={()=>patch({type:type.id})}>{language==='ru'?type.ru:type.en}</button>)}</div>
      <label className="ac-settings-select">{text('Показать','Show')}<select aria-label={text('Фильтр графика','Chart filter')} value={settings.filter} onChange={event=>patch({filter:event.target.value as ChartSettings['filter']})}><option value="all">{text('Все места','All places')}</option><option value="low">{text('Низкие оценки · до 4','Low ratings · below 4')}</option><option value="mid">{text('Средние оценки · 4–7','Medium ratings · 4–7')}</option><option value="high">{text('Высокие оценки · от 7','High ratings · 7 and up')}</option><option value="favorites">{text('Только избранное','Favorites only')}</option></select></label>
      {(['showNames','showValues','categoryColors'] as const).map((key,index)=><label className="ac-checkbox" key={key}><input type="checkbox" checked={settings[key]} onChange={()=>patch({[key]:!settings[key]})}/>{[text('Названия мест','Place names'),text('Оценки','Rating values'),text('Цвета категорий','Category colors')][index]}</label>)}
      {settings.type==='donut'&&<label className="ac-checkbox"><input type="checkbox" checked={settings.ringEqualizer} onChange={event=>patch({ringEqualizer:event.target.checked})}/>{text('Музыкальный эквалайзер','Music equalizer')}</label>}
      {settings.type==='donut'&&settings.ringEqualizer&&shown.length>0&&<div className="ac-ring-player">
        {!music.deviceAudio&&<button type="button" disabled={music.connecting} onClick={()=>void music.play()}>
          {music.connecting?text('Ожидание выбора источника…','Waiting for audio source…'):text('Подключить звук устройства','Connect device audio')}
        </button>}
        <label>{text('Выбрать аудиофайл','Choose an audio file')}<input type="file" accept="audio/*" disabled={music.connecting} onChange={event=>{
          const file=event.currentTarget.files?.[0]
          if(file) void music.play(file)
          event.currentTarget.value=''
        }}/></label>
        {(music.track||music.deviceAudio)&&<div><span title={music.track}>{music.track||text('Звук устройства подключён','Device audio connected')}</span><button type="button" onClick={music.stop}>{music.deviceAudio?text('Отключить','Disconnect'):text('Остановить','Stop')}</button></div>}
        {music.error&&<span role="status">{{
          file:text('Не удалось воспроизвести файл','Could not play the file'),
          capture:text('Не удалось подключить звук устройства','Could not connect device audio'),
          noAudio:text('Выбери весь экран и включи передачу системного звука','Choose the entire screen and enable system audio sharing'),
          unsupported:text('В этом браузере захват звука недоступен','Audio capture is unavailable in this browser'),
        }[music.error]}</span>}
      </div>}
      <div className="ac-selection-heading"><b>{text('Места на графике','Places in chart')}</b><button type="button" onClick={()=>patch({visibleIds:null})}>{text('Все','All')}</button><button type="button" onClick={()=>patch({visibleIds:[]})}>{text('Снять выбор','Clear')}</button></div>
      <label className="ac-place-search"><Search size={14}/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder={text('Найти страну или место','Find a country or place')} aria-label={text('Поиск мест в настройках графика','Search places in chart settings')}/></label>
      <div className="ac-place-checks">{filtered.map(place=><label key={place.id}><input type="checkbox" checked={settings.visibleIds===null||settings.visibleIds.includes(place.id)} onChange={event=>setVisible(place.id,event.target.checked)}/><CountryName place={place} props={props}/><strong>{number(place.score)}</strong></label>)}</div>
    </aside>,document.body)}
  </section>
}
