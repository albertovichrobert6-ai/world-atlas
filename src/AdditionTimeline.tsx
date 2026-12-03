import { translate } from './translate'
import { type Language } from './language'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { FlagImage } from './FlagImage'
import { additionMosaic, additionTimelineLayout, type groupTimeline, type ChartPlace, type ChartSettings, type TimelineEntry } from './chartModel'
import type { PlaceActivity } from './placeActivity'
import { activityCounts, type activityBalances, type TimelinePeriod } from './timelinePeriod'

type Props = {
  places: ChartPlace[]
  timeline: ReturnType<typeof groupTimeline<PlaceActivity>>
  period: TimelinePeriod|null
  balanceAt: ReturnType<typeof activityBalances>
  settings: ChartSettings
  language: Language
  lightMode: boolean
  width: number
  height: number
  number: (value:number) => string
  color: (place:ChartPlace) => string
  getLabel: (place:ChartPlace) => string
  getFlagCode: (place:ChartPlace) => string
  getCategoryLabel: (category:string) => string
  onSelect: (place:ChartPlace) => void
}

type ActivityEntry = PlaceActivity & TimelineEntry

export default function AdditionTimeline({places,timeline,period,balanceAt,settings,language,lightMode,width,height,number,color,getLabel,getFlagCode,getCategoryLabel,onSelect}:Props) {
  const days=period?timeline.days.filter(({date})=>date.getTime()>=period.start&&date.getTime()<=period.end):timeline.days
  const undated=period?[]:timeline.undated
  const currentPlaces = useMemo(()=>new Map(places.map(place=>[place.id,place])),[places])
  const layout=additionTimelineLayout(width,height)
  const timelineStyle={
    '--ac-date-width':`${layout.dateWidth}px`,
    '--ac-tile-pitch':`${layout.pitch}px`,
    '--ac-tile-size':`${layout.tileSize}px`,
    '--ac-timeline-inset':`${layout.inset}px`,
    '--ac-timeline-row-inset':`${layout.rowInset}px`,
    '--ac-timeline-font':`${layout.fontSize}px`,
  } as CSSProperties
  const scroll=useRef<HTMLDivElement>(null)
  const [detail,setDetail] = useState<{entry:ActivityEntry; left:number; top:number; below:boolean}|null>(null)
  useEffect(()=>{
    if(scroll.current)scroll.current.scrollTop=0
  },[period,timeline])
  useEffect(()=>setDetail(null),[period,timeline,width,height])
  const format = useMemo(()=>({
    day: new Intl.DateTimeFormat(language,{weekday:'long'}),
    date: new Intl.DateTimeFormat(language,{day:'numeric',month:'short',year:'numeric'}),
    time: new Intl.DateTimeFormat(language,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}),
  }),[language])
  const unknown = translate(language, "Дата неизвестна", "Date unavailable")
  const addedLabel = translate(language, "Добавлено", "Added")
  const removedLabel = translate(language, "Удалено", "Removed")
  const totalLabel = translate(language, "Всего", "Total")
  const balanceLabel = translate(language, "Мест во всём атласе на конец дня", "Places in the atlas at the end of the day")
  const showBalance=(balance:ReturnType<typeof balanceAt>)=>`${balance.approximate?'≈ ':''}${number(balance.total)}`
  const actionLabel = (kind:PlaceActivity['kind']) => kind==='added' ? addedLabel : removedLabel
  const timestamp = (place:ChartPlace,time?:Date) => time ? `${place.addedAtEstimated?'≈ ':''}${format.date.format(time)} · ${format.time.format(time)}` : unknown
  function inspect(target:HTMLElement,entry:ActivityEntry) {
    const rect = target.getBoundingClientRect()
    const below = rect.top<110
    setDetail({entry,left:rect.left+rect.width/2,top:below?rect.bottom:rect.top,below})
  }
  function dayRow(key:string,entries:ActivityEntry[],date?:Date) {
    const {rows,tiles} = additionMosaic(entries,layout.columns,date ? date.getDate()*.7 : 0)
    const {added,removed}=activityCounts(entries)
    const timedAdds=entries.filter(entry=>entry.kind==='added'&&entry.time)
    const first=timedAdds[0], last=timedAdds[timedAdds.length-1]
    const startTime=first?.time&&format.time.format(first.time)
    const endTime=last?.time&&format.time.format(last.time)
    const estimatedTime=first?.place.addedAtEstimated||last?.place.addedAtEstimated
    const balance=date?balanceAt(date.getTime()):null
    const balanceTitle=balance?.approximate
      ? (translate(language, "Примерный итог: у части старых записей нет точной даты.", "Estimated total: some older entries have no exact date."))
      : balanceLabel
    return <section className="ac-timeline-day" key={key}>
      <div className="ac-timeline-date">
        <strong>{date ? format.day.format(date) : unknown}</strong>
        {date&&<span className="ac-timeline-date-label">{format.date.format(date)}</span>}
        <div className="ac-timeline-count">
          {added>0&&<b data-kind="added" title={`${addedLabel} ${number(added)}`} aria-label={`${addedLabel} ${number(added)}`}>+{number(added)}</b>}
          {removed>0&&<b data-kind="removed" title={`${removedLabel} ${number(removed)}`} aria-label={`${removedLabel} ${number(removed)}`}>−{number(removed)}</b>}
          {balance&&<span title={balanceTitle}>{totalLabel} <b>{showBalance(balance)}</b></span>}
        </div>
        {startTime&&<span className="ac-timeline-time-range" title={estimatedTime
          ? (translate(language, "Примерное время добавлений", "Approximate addition times"))
          : (translate(language, "Время добавлений", "Addition times"))}>
          {estimatedTime&&(translate(language, "Примерно ", "Approx. "))}{startTime}{endTime!==startTime&&`–${endTime}`}
        </span>}
      </div>
      <div className="ac-timeline-tiles" style={{'--ac-columns':layout.columns,'--ac-rows':rows} as CSSProperties}>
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
  return <div className="ac-timeline" ref={scroll} role="group" data-chart-scroll="vertical" style={timelineStyle} onScroll={()=>setDetail(null)} aria-label={translate(language, "История добавлений", "Addition timeline")}>
    {days.map(day=>dayRow(day.key,day.entries,day.date))}
    {undated.length>0&&dayRow('undated',undated)}
    {period&&!days.length&&<div className="ac-empty">
      <b>{translate(language, "Нет операций за этот период", "No activity in this period")}</b>
      <span>{translate(language, "На конец периода", "At period end")} · {showBalance(balanceAt(period.end))}</span>
    </div>}
    {detail&&createPortal(<div className={`ac-timeline-tooltip${lightMode?' is-light':''}`} role="tooltip" data-below={detail.below}
      style={{left:`clamp(122px, ${detail.left}px, calc(100vw - 122px))`,top:detail.top}}>
      <div>{flag&&<FlagImage code={flag} alt="" width={15} hideTooltip/>}{settings.showNames&&<strong>{getLabel(detail.entry.place)}</strong>}{settings.showValues&&<b>{number(detail.entry.place.score)} / 10</b>}</div>
      <span>{actionLabel(detail.entry.kind)} · {timestamp(detail.entry.place,detail.entry.time)}</span><small>{getCategoryLabel(detail.entry.place.category)}</small>
    </div>,document.body)}
  </div>
}
