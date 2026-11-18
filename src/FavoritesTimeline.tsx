import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Flag, Star } from 'lucide-react'
import { additionTimeline } from './chartModel'
import type { Place } from './App'
import { FlagImage } from './FlagImage'

type Props = {
  places: Place[]
  categories: string[]
  categoryPlaceCounts: Record<string,number>
  language: 'ru' | 'en'
  getCategoryLabel: (category:string) => string
  getCategoryColor: (category:string) => string
  getLabel: (place:Place) => string
  getFlagCode: (place:Place) => string
  countryCount: number
  formatRating: (score:number) => string
  onSelect: (place:Place) => void
}

export function FavoritesTimeline({places,categories,categoryPlaceCounts,language,getCategoryLabel,getCategoryColor,getLabel,getFlagCode,countryCount,formatRating,onSelect}:Props) {
  const [category,setCategory]=useState<string|null>(null)
  const [hoveredCategory,setHoveredCategory]=useState<string|null>(null)
  const [hovered,setHovered]=useState<{id:string;target:HTMLButtonElement}|null>(null)
  const [focused,setFocused]=useState<{id:string;target:HTMLButtonElement}|null>(null)
  const viewport=useRef<HTMLDivElement>(null)
  const root=useRef<HTMLElement>(null)
  const [bounds,setBounds]=useState({width:0,height:0})
  const starId=useId()
  const hasPlaces=places.length>0
  useEffect(()=>{
    const element=viewport.current
    if(!element) return
    const measure=()=>{
      const {clientWidth:width,clientHeight:height}=element
      setBounds(previous=>previous.width===width&&previous.height===height?previous:{width,height})
    }
    measure()
    const observer=new ResizeObserver(measure)
    observer.observe(element)
    return ()=>observer.disconnect()
  },[hasPlaces])
  const ru=language==='ru'
  const dateFormat=useMemo(()=>new Intl.DateTimeFormat(language,{day:'numeric',month:'short',year:'numeric'}),[language])
  const groups=useMemo(()=>{
    const {days,undated}=additionTimeline(places,'oldest')
    const placeById=new Map(places.map(place=>[place.id,place]))
    const result=new Map(categories.map(name=>[name,[] as {place:Place;date:string}[]]))
    for(const {place,time} of [...days.flatMap(day=>day.entries),...undated]){
      const entries=result.get(place.category)??[]
      entries.push({
        place:placeById.get(place.id)!,
        date:time?(`${place.addedAtEstimated?'≈ ':''}${dateFormat.format(time)}`):ru?'Дата добавления неизвестна':'Date added unknown',
      })
      result.set(place.category,entries)
    }
    return [...result].map(([name,entries])=>({name,entries}))
  },[places,categories,dateFormat,ru])
  const layout=useMemo(()=>{
    const width=Math.max(bounds.width,groups.length*84)
    const minimum=Math.min(112,width/Math.max(1,groups.length))
    const free=width-minimum*groups.length
    const bands=groups.map(group=>{
      const bandWidth=minimum+free*group.entries.length/Math.max(1,places.length)
      const columns=Math.max(1,Math.floor((bandWidth-8)/24))
      return {...group,width:bandWidth,columns}
    })
    const rows=Math.max(1,...bands.map(band=>Math.ceil(band.entries.length/band.columns)))
    const height=Math.max(bounds.height,82+(rows-1)*19)
    return {bands,height,width,linkHeight:height-56}
  },[groups,places.length,bounds])
  const totalColors=categories.filter(name=>categoryPlaceCounts[name]>0).map(getCategoryColor)
  const activeTarget=hoveredCategory===null?(hovered??focused):null
  const active=activeTarget && groups.flatMap(group=>group.entries).find(({place})=>place.id===activeTarget.id)
  const highlighted=hoveredCategory??active?.place.category??category
  const frame=active&&root.current?.getBoundingClientRect()
  const anchor=active&&activeTarget?.target.isConnected&&activeTarget.target.getBoundingClientRect()

  if(!hasPlaces) return <section className="favorites-panel"><div className="favorites-empty">
    <Star size={20}/><b>{ru?'Пока нет избранных мест':'No favorites yet'}</b>
    <small>{ru?'Откройте карточку места на карте и нажмите звезду.':'Open a place card on the map and tap the star icon.'}</small>
  </div></section>

  return <section className="favorites-panel" ref={root} aria-label={ru?'Избранные места по категориям':'Favorite places by category'}>
    <div className="favorites-history" ref={viewport} onScroll={()=>{setHovered(null);setFocused(null)}}>
      <div className="favorites-history-row" style={{height:layout.height,width:layout.width}}>
        {layout.bands.map(({name,entries,width,columns})=>{
          const dimmed=highlighted!==null&&highlighted!==name
          const nodes=entries.map((entry,index)=>{
            const row=Math.floor(index/columns)
            const rowCount=Math.min(columns,entries.length-row*columns)
            return {...entry,x:50+100*((index%columns)+.5-rowCount/2)/columns,y:row*19}
          })
          return <div className="favorites-history-group" key={name} data-dimmed={dimmed}
            style={{width,'--favorite-accent':getCategoryColor(name)} as CSSProperties}>
            <div className="favorites-history-links">
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                {nodes.map(({place,x,y})=>{
                  const start=y/layout.linkHeight*100
                  return <path key={place.id} d={`M ${x} ${start} C ${x} ${start+(100-start)*.44}, 50 ${start+(100-start)*.56}, 50 100`}
                    vectorEffect="non-scaling-stroke" data-active={active?.place.id===place.id}/>
                })}
              </svg>
              {nodes.map(({place,date,x,y})=>{
                const flag=getFlagCode(place)
                return <button key={place.id} type="button" className="favorites-history-node" style={{left:`${x}%`,top:y}}
                  aria-label={`${getLabel(place)} · ${formatRating(place.score)} / 10 · ${date}`}
                  data-active={active?.place.id===place.id}
                  onMouseEnter={event=>setHovered({id:place.id,target:event.currentTarget})} onMouseLeave={()=>setHovered(null)}
                  onFocus={event=>setFocused({id:place.id,target:event.currentTarget})} onBlur={()=>setFocused(null)} onClick={()=>onSelect(place)}>
                  {flag?<FlagImage code={flag} alt="" width="16" height="11" hideTooltip/>:<Flag size={13} aria-hidden="true"/>}
                </button>
              })}
            </div>
            <button className="favorites-history-category" type="button" disabled={!entries.length}
              aria-pressed={category===name} onMouseEnter={()=>setHoveredCategory(name)} onMouseLeave={()=>setHoveredCategory(null)}
              onClick={()=>setCategory(category===name?null:name)}>
              <Star size={13} fill={entries.length?'currentColor':'none'} aria-hidden="true"/>
              <span>{getCategoryLabel(name)}</span><b>{entries.length}</b>
            </button>
          </div>
        })}
      </div>
    </div>
    {active&&anchor&&frame&&<div className="favorites-history-detail" aria-hidden="true"
      data-above={frame.bottom-anchor.bottom<50}
      style={{left:`clamp(104px, ${anchor.left+anchor.width/2-frame.left}px, calc(100% - 104px))`,
        top:frame.bottom-anchor.bottom<50?anchor.top-frame.top-3:anchor.bottom-frame.top+3}}>
      <div><b>{getLabel(active.place)}</b><strong>{formatRating(active.place.score)} / 10</strong></div>
      <span>{active.date}</span>
    </div>}
    <div className="favorites-history-total" title={ru?'Всего стран в избранном':'Total favorite countries'}>
      <Star size={15} fill={totalColors.length?`url(#${starId})`:'currentColor'} stroke="none" aria-hidden="true">
        {totalColors.length>0&&<defs><linearGradient id={starId} x1="0%" y1="100%" x2="0%" y2="0%">
          {totalColors.flatMap((color,index)=>[
            <stop key={`${index}-start`} offset={index/totalColors.length} stopColor={color}/>,
            <stop key={`${index}-end`} offset={(index+1)/totalColors.length} stopColor={color}/>,
          ])}
        </linearGradient></defs>}
      </Star>
      <b aria-label={ru?`Стран в избранном: ${countryCount}`:`Favorite countries: ${countryCount}`}>{countryCount}</b>
    </div>
  </section>
}
