import { translate } from './translate'
import { type Language } from './language'
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { dayStamp, monthPeriod, type activityBalances, type activityCounts, type TimelinePeriod } from './timelinePeriod'

type Props = {
  period:TimelinePeriod|null
  onChange:(period:TimelinePeriod|null)=>void
  days:Map<number,ReturnType<typeof activityCounts>>
  balanceAt:ReturnType<typeof activityBalances>
  language:Language
  lightMode:boolean
  number:(value:number)=>string
}

export default function TimelineCalendar({period,onChange,days,balanceAt,language,lightMode,number}:Props) {
  const [open,setOpen]=useState(false)
  const [month,setMonth]=useState(()=>new Date())
  const [anchor,setAnchor]=useState<number|null>(null)
  const [position,setPosition]=useState<CSSProperties>({})
  const trigger=useRef<HTMLButtonElement>(null)
  const popup=useRef<HTMLDivElement>(null)
  const id=useId()
  const fullDate=new Intl.DateTimeFormat(language,{dateStyle:'full'})
  const shortDate=new Intl.DateTimeFormat(language,{day:'numeric',month:'short'})
  const monthLabel=new Intl.DateTimeFormat(language,{month:'long',year:'numeric'})
  const weekday=new Intl.DateTimeFormat(language,{weekday:'short'})
  const {start,end}=monthPeriod(month)
  const balance=balanceAt(period?.end??end)
  const blanks=(new Date(start).getDay()+6)%7
  const lastDay=new Date(end).getDate()
  const periodLabel=period
    ? period.start===period.end ? shortDate.format(period.start) : `${shortDate.format(period.start)} – ${shortDate.format(period.end)}`
    : translate(language, "Период", "Period")
  const description=translate(language, "Календарь активности", "Activity calendar")
  const close=()=>{setOpen(false);trigger.current?.focus()}
  useEffect(()=>{
    if(!open)return
    const positionPopup=()=>{
      const rect=trigger.current?.getBoundingClientRect()
      if(!rect)return
      const below=window.innerHeight-rect.bottom-12, above=rect.top-12
      const up=below<305&&above>below
      setPosition({left:Math.max(8,Math.min(rect.right-258,window.innerWidth-266)),top:up?rect.top-6:rect.bottom+6,
        maxHeight:Math.max(40,(up?above:below)-6),transform:up?'translateY(-100%)':undefined})
    }
    const outside=(event:PointerEvent)=>{
      const target=event.target as Node
      if(!popup.current?.contains(target)&&!trigger.current?.contains(target))setOpen(false)
    }
    const escape=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close()}
    }
    positionPopup()
    const dayToFocus=popup.current?.querySelector<HTMLButtonElement>('[data-selected=true]')
      ?? popup.current?.querySelector<HTMLButtonElement>('[data-day]')
    dayToFocus?.focus({preventScroll:true})
    const observer=new ResizeObserver(positionPopup)
    const bounds=trigger.current?.closest('.ac-root')
    if(bounds)observer.observe(bounds)
    window.addEventListener('resize',positionPopup)
    document.addEventListener('pointerdown',outside)
    document.addEventListener('keydown',escape,true)
    return ()=>{
      observer.disconnect()
      window.removeEventListener('resize',positionPopup)
      document.removeEventListener('pointerdown',outside)
      document.removeEventListener('keydown',escape,true)
    }
  },[open])

  function selectDay(day:number) {
    onChange(anchor===null?{start:day,end:day}:{start:Math.min(anchor,day),end:Math.max(anchor,day)})
    setAnchor(anchor===null?day:null)
  }

  return <>
    <button className="ac-period-trigger" type="button" ref={trigger} aria-label={description} aria-haspopup="dialog" aria-expanded={open}
      aria-controls={open?id:undefined} title={periodLabel} data-filtered={period!==null} onClick={()=>{
        if(!open){
          const latest=days.size?Math.max(...days.keys()):Date.now()
          setMonth(new Date(period?.end??latest))
          setAnchor(null)
        }
        setOpen(!open)
      }}><CalendarDays size={15}/><span>{periodLabel}</span></button>
    {open&&createPortal(<div ref={popup} id={id} className={`ac-calendar ac-settings-pop${lightMode?' is-light':''}`} style={position} role="dialog" aria-label={description}>
      <header>
        <button type="button" onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()-1,1))} aria-label={translate(language, "Предыдущий месяц", "Previous month")}><ChevronLeft size={15}/></button>
        <strong aria-live="polite">{monthLabel.format(month)}</strong>
        <button type="button" onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()+1,1))} aria-label={translate(language, "Следующий месяц", "Next month")}><ChevronRight size={15}/></button>
      </header>
      <div className="ac-calendar-grid">
        {Array.from({length:7},(_,i)=><span key={i} className="ac-calendar-weekday">{weekday.format(new Date(2024,0,i+1))}</span>)}
        {Array.from({length:blanks},(_,i)=><span key={`blank-${i}`}/>)}
        {Array.from({length:lastDay},(_,i)=>{
          const day=dayStamp(new Date(month.getFullYear(),month.getMonth(),i+1))
          const counts=days.get(day)
          const selected=Boolean(period&&day>=period.start&&day<=period.end)
          const changes=[counts?.added?`+${number(counts.added)}`:'',counts?.removed?`−${number(counts.removed)}`:''].filter(Boolean).join(' ')
          const label=`${fullDate.format(day)} · ${changes||(translate(language, "Нет операций", "No activity"))}`
          return <button key={day} type="button" data-day={day} aria-pressed={selected} data-selected={selected}
            title={label} aria-label={label} onClick={()=>selectDay(day)}>
            {i+1}<span aria-hidden="true">{!!counts?.added&&<i data-kind="added"/>}{!!counts?.removed&&<i data-kind="removed"/>}</span>
          </button>
        })}
      </div>
      <small className="ac-calendar-hint">{anchor===null?(translate(language, "Выберите день или начало периода", "Choose a day or the start of a range")):(translate(language, "Выберите второй день для периода", "Choose a second day to set the range"))}</small>
      <div className="ac-calendar-balance">{translate(language, "На конец периода", "At period end")} <b>{balance.approximate?'≈ ':''}{number(balance.total)}</b></div>
      <footer>
        <button type="button" onClick={()=>{onChange(null);close()}}>{translate(language, "Всё время", "All time")}</button>
        <button type="button" onClick={()=>{onChange({start,end});close()}}>{translate(language, "Весь месяц", "Whole month")}</button>
      </footer>
    </div>,document.body)}
  </>
}
