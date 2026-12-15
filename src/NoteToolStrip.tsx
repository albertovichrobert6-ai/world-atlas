import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Language } from './language'
import { translator } from './translate'

export function NoteToolStrip({children,language,className}:{children:ReactNode;language:Language;className:string}){
  const ref=useRef<HTMLDivElement>(null)
  const [edges,setEdges]=useState(0)
  const text=translator(language)
  useLayoutEffect(()=>{
    const list=ref.current!
    const update=()=>setEdges((list.scrollLeft>1?1:0)|(list.scrollLeft+list.clientWidth<list.scrollWidth-1?2:0))
    const wheel=(event:WheelEvent)=>{
      if(event.ctrlKey||event.metaKey||list.scrollWidth<=list.clientWidth||Math.abs(event.deltaX)>Math.abs(event.deltaY))return
      event.preventDefault()
      list.scrollLeft+=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?list.clientWidth:1)
    }
    const observer=new ResizeObserver(update)
    observer.observe(list)
    for(const child of list.children)observer.observe(child)
    list.addEventListener('scroll',update)
    list.addEventListener('wheel',wheel,{passive:false})
    update()
    return()=>{observer.disconnect();list.removeEventListener('scroll',update);list.removeEventListener('wheel',wheel)}
  },[])
  const arrow=(direction:number)=>{
    const label=direction<0?text('Предыдущие инструменты','Previous tools'):text('Следующие инструменты','More tools')
    return <button type="button" className="note-scroll" aria-label={label} title={label}
      onMouseDown={event=>event.preventDefault()}
      onClick={()=>{
        const list=ref.current!
        list.scrollBy({left:direction*Math.max(60,list.clientWidth-48),behavior:'smooth'})
      }}>{direction<0?<ChevronLeft size={14}/>:<ChevronRight size={14}/>}</button>
  }
  return <div className="note-tool-strip">
    {!!(edges&1)&&arrow(-1)}
    <div ref={ref} className={className}>{children}</div>
    {!!(edges&2)&&arrow(1)}
  </div>
}
