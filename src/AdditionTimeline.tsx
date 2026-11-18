import { useMemo, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { FlagImage } from './FlagImage'
import { additionMosaic, additionTimeline, type ChartPlace, type ChartSettings, type TimelineEntry } from './chartModel'

type Props = {
  places: ChartPlace[]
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

export default function AdditionTimeline({places,settings,language,lightMode,width,number,color,getLabel,getFlagCode,getCategoryLabel,onSelect}:Props) {
  const ru = language==='ru'
  const {days,undated,estimated} = useMemo(()=>additionTimeline(places,settings.timelineOrder),[places,settings.timelineOrder])
  const dateWidth = 118
  const columns = Math.max(1,Math.floor((width-dateWidth-36)/11))
  const [detail,setDetail] = useState<{place:ChartPlace; time?:Date; left:number; top:number; below:boolean}|null>(null)
  const format = useMemo(()=>({
    day: new Intl.DateTimeFormat(language,{weekday:'long'}),
    date: new Intl.DateTimeFormat(language,{day:'numeric',month:'short',year:'numeric'}),
    time: new Intl.DateTimeFormat(language,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}),
  }),[language])
  const unknown = ru ? 'Дата неизвестна' : 'Date unavailable'
  const timestamp = (place:ChartPlace,time?:Date) => time ? `${place.addedAtEstimated?'≈ ':''}${format.date.format(time)} · ${format.time.format(time)}` : unknown
  function inspect(target:HTMLElement,place:ChartPlace,time?:Date) {
    const rect = target.getBoundingClientRect()
    const below = rect.top<110
    setDetail({place,time,left:rect.left+rect.width/2,top:below?rect.bottom:rect.top,below})
  }
  function dayRow(key:string,entries:TimelineEntry[],date?:Date) {
    const {rows,tiles} = additionMosaic(entries,columns,date ? date.getDate()*.7 : 0)
    return <section className="ac-timeline-day" key={key}>
      <div className="ac-timeline-date">
        <strong>{date ? format.day.format(date) : unknown}</strong>
        {date&&<small>{format.date.format(date)}</small>}
        <span aria-label={ru?'Количество добавлений':'Number of additions'}>{entries.length}</span>
      </div>
      <div className="ac-timeline-tiles" style={{'--ac-columns':columns,'--ac-rows':rows} as CSSProperties}>
        {tiles.map(({place,time,column,row})=>{
          const rating = Number.isFinite(place.score) ? Math.max(0,Math.min(10,place.score)) : 0
          return <button key={place.id} type="button" className="ac-timeline-tile" data-favorite={!!place.favorite} data-place={place.id}
            aria-label={`${getLabel(place)} · ${timestamp(place,time)} · ${number(place.score)}/10`}
            style={{gridColumn:column,gridRow:row,'--ac-item-color':color(place),'--ac-tile-brightness':`${29+rating*7.1}%`} as CSSProperties}
            onMouseEnter={event=>inspect(event.currentTarget,place,time)} onMouseLeave={()=>setDetail(null)}
            onFocus={event=>inspect(event.currentTarget,place,time)} onBlur={()=>setDetail(null)}
            onClick={()=>{setDetail(null);onSelect(place)}}><i aria-hidden="true"/></button>
        })}
      </div>
    </section>
  }

  const flag = detail && getFlagCode(detail.place)
  return <div className="ac-timeline" role="group" data-chart-scroll="vertical" style={{'--ac-date-width':`${dateWidth}px`} as CSSProperties} onScroll={()=>setDetail(null)} aria-label={ru?'История добавлений':'Addition timeline'}>
    {days.map(day=>dayRow(day.key,day.entries,day.date))}
    {undated.length>0&&dayRow('undated',undated)}
    {estimated&&<p className="ac-timeline-source">{ru?'≈ Для старых записей показано время первого сохранения в базе.':'≈ Older entries use the time they were first saved to the database.'}</p>}
    {detail&&createPortal(<div className={`ac-timeline-tooltip${lightMode?' is-light':''}`} role="tooltip" data-below={detail.below}
      style={{left:`clamp(122px, ${detail.left}px, calc(100vw - 122px))`,top:detail.top}}>
      <div>{flag&&<FlagImage code={flag} alt="" width="16" height="11" hideTooltip/>}{settings.showNames&&<strong>{getLabel(detail.place)}</strong>}{settings.showValues&&<b>{number(detail.place.score)} / 10</b>}</div>
      <span>{timestamp(detail.place,detail.time)}</span><small>{getCategoryLabel(detail.place.category)}</small>
    </div>,document.body)}
  </div>
}
