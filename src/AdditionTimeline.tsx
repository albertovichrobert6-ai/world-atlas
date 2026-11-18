import { useMemo, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { FlagImage } from './FlagImage'
import { additionMosaic, groupTimeline, type ChartPlace, type ChartSettings, type TimelineEntry } from './chartModel'
import type { PlaceActivity } from './placeActivity'

type Props = {
  places: ChartPlace[]
  events: PlaceActivity[]
  settings: ChartSettings
  language: 'en' | 'ru'
  lightMode: boolean
  width: number
  number: (value:number) => string
  color: (place:ChartPlace) => string
  getLabel: (place:ChartPlace) => string
  getFlagCode: (place:ChartPlace) => string
  getCategoryLabel: (category:string) => string
  onSelect: (place:ChartPlace) => void
}

type ActivityEntry = PlaceActivity & TimelineEntry

export default function AdditionTimeline({places,events,settings,language,lightMode,width,number,color,getLabel,getFlagCode,getCategoryLabel,onSelect}:Props) {
  const ru = language==='ru'
  const {days,undated,estimated} = useMemo(()=>groupTimeline(events,settings.timelineOrder),[events,settings.timelineOrder])
  const currentPlaces = useMemo(()=>new Map(places.map(place=>[place.id,place])),[places])
  const dateWidth = 118
  const columns = Math.max(1,Math.floor((width-dateWidth-36)/11))
  const [hover,setDetail] = useState<{entry:ActivityEntry; left:number; top:number; below:boolean}|null>(null)
  const detail = hover && events.some(event=>event.id===hover.entry.id) ? hover : null
  const format = useMemo(()=>({
    day: new Intl.DateTimeFormat(language,{weekday:'long'}),
    date: new Intl.DateTimeFormat(language,{day:'numeric',month:'short',year:'numeric'}),
    time: new Intl.DateTimeFormat(language,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}),
  }),[language])
  const unknown = ru ? 'Дата неизвестна' : 'Date unavailable'
  const addedLabel = ru ? 'Добавлено' : 'Added'
  const removedLabel = ru ? 'Удалено' : 'Removed'
  const actionLabel = (kind:PlaceActivity['kind']) => kind==='added' ? addedLabel : removedLabel
  const timestamp = (place:ChartPlace,time?:Date) => time ? `${place.addedAtEstimated?'≈ ':''}${format.date.format(time)} · ${format.time.format(time)}` : unknown
  function inspect(target:HTMLElement,entry:ActivityEntry) {
    const rect = target.getBoundingClientRect()
    const below = rect.top<110
    setDetail({entry,left:rect.left+rect.width/2,top:below?rect.bottom:rect.top,below})
  }
  function dayRow(key:string,entries:ActivityEntry[],date?:Date) {
    const {rows,tiles} = additionMosaic(entries,columns,date ? date.getDate()*.7 : 0)
    const added = entries.filter(entry=>entry.kind==='added').length
    return <section className="ac-timeline-day" key={key}>
      <div className="ac-timeline-date">
        <strong>{date ? format.day.format(date) : unknown}</strong>
        {date&&<small>{format.date.format(date)}</small>}
        <span className="ac-timeline-count" data-kind="added">{addedLabel} <b>+{number(added)}</b></span>
        <span className="ac-timeline-count" data-kind="removed">{removedLabel} <b>−{number(entries.length-added)}</b></span>
      </div>
      <div className="ac-timeline-tiles" style={{'--ac-columns':columns,'--ac-rows':rows} as CSSProperties}>
        {tiles.map(entry=>{
          const {id,kind,place,time,column,row} = entry
          const current = currentPlaces.get(place.id)
          const rating = Number.isFinite(place.score) ? Math.max(0,Math.min(10,place.score)) : 0
          return <button key={id} type="button" className="ac-timeline-tile" data-favorite={!!place.favorite} data-place={place.id}
            data-kind={kind} aria-disabled={!current} aria-label={`${getLabel(place)} · ${actionLabel(kind)} · ${timestamp(place,time)} · ${number(place.score)}/10`}
            style={{gridColumn:column,gridRow:row,'--ac-item-color':color(place),'--ac-tile-brightness':`${29+rating*7.1}%`} as CSSProperties}
            onMouseEnter={event=>inspect(event.currentTarget,entry)} onMouseLeave={()=>setDetail(null)}
            onFocus={event=>inspect(event.currentTarget,entry)} onBlur={()=>setDetail(null)}
            onClick={()=>{if(current){setDetail(null);onSelect(current)}}}><i aria-hidden="true"/></button>
        })}
      </div>
    </section>
  }

  const flag = detail && getFlagCode(detail.entry.place)
  return <div className="ac-timeline" role="group" data-chart-scroll="vertical" style={{'--ac-date-width':`${dateWidth}px`} as CSSProperties} onScroll={()=>setDetail(null)} aria-label={ru?'История добавлений':'Addition timeline'}>
    {days.map(day=>dayRow(day.key,day.entries,day.date))}
    {undated.length>0&&dayRow('undated',undated)}
    {estimated&&<p className="ac-timeline-source">{ru?'≈ Для старых записей показано время первого сохранения в базе.':'≈ Older entries use the time they were first saved to the database.'}</p>}
    {detail&&createPortal(<div className={`ac-timeline-tooltip${lightMode?' is-light':''}`} role="tooltip" data-below={detail.below}
      style={{left:`clamp(122px, ${detail.left}px, calc(100vw - 122px))`,top:detail.top}}>
      <div>{flag&&<FlagImage code={flag} alt="" width="16" height="11" hideTooltip/>}{settings.showNames&&<strong>{getLabel(detail.entry.place)}</strong>}{settings.showValues&&<b>{number(detail.entry.place.score)} / 10</b>}</div>
      <span>{actionLabel(detail.entry.kind)} · {timestamp(detail.entry.place,detail.entry.time)}</span><small>{getCategoryLabel(detail.entry.place.category)}</small>
    </div>,document.body)}
  </div>
}
