import { useEffect, useRef, useState } from 'react'

export default function InlineName({ value, label, onSave }: { value: string; label: string; onSave: (name: string) => void }) {
  const [editing,setEditing]=useState(false)
  const [draft,setDraft]=useState(value)
  const finished=useRef(false)
  const restoreFocus=useRef(false)
  const button=useRef<HTMLButtonElement>(null)
  useEffect(()=>{
    if(!editing&&restoreFocus.current){restoreFocus.current=false;button.current?.focus({preventScroll:true})}
  },[editing])
  const finish=(save:boolean,focus=false)=>{
    if(finished.current)return
    finished.current=true
    restoreFocus.current=focus
    const name=draft.trim()
    if(save&&name&&name!==value)onSave(name)
    setEditing(false)
  }
  return editing?<input className="compare-inline-name" aria-label={label} autoFocus value={draft} maxLength={160}
    onFocus={event=>event.currentTarget.select()} onChange={event=>setDraft(event.target.value)} onBlur={()=>finish(true)}
    onKeyDown={event=>{event.stopPropagation();if(event.key==='Enter'){event.preventDefault();finish(true,true)}else if(event.key==='Escape'){event.preventDefault();finish(false,true)}}}/>
    :<button ref={button} type="button" className="compare-editable-name" title={label} aria-label={`${label}: ${value}`} onClick={()=>{finished.current=false;setDraft(value);setEditing(true)}}>{value}</button>
}
