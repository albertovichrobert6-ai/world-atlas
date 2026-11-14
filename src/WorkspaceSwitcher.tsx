import { useEffect, useRef, useState } from 'react'
import { useWorkspace } from './WorkspaceContext'
import { workspaceDisplayName } from './workspaceModel'
import './workspace-switcher.css'

const circles=[{x:15,y:5},{x:5,y:11},{x:5,y:23},{x:15,y:29},{x:25,y:23},{x:25,y:11}]

export default function WorkspaceSwitcher({language,onOpen}:{language:'ru'|'en';onOpen:()=>void}){
  const workspace=useWorkspace(),[open,setOpen]=useState(false),root=useRef<HTMLDivElement>(null),center=useRef<HTMLButtonElement>(null)
  const number=(id:string)=>workspace.items.findIndex(item=>item.id===id)+1
  const seventh=workspace.items[6]
  useEffect(()=>{
    if(!open)return
    const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false)}
    document.addEventListener('pointerdown',outside)
    return()=>document.removeEventListener('pointerdown',outside)
  },[open])
  const currentLabel=`${seventh?`7 · ${workspaceDisplayName(seventh.id,seventh.name,language)} · `:''}${language==='ru'?'Все пространства':'All workspaces'}`
  return <div ref={root} className="map-workspaces" role="group" aria-label={language==='ru'?'Переключить рабочее пространство':'Switch workspace'} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false)}} onKeyDown={event=>{if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();setOpen(false);center.current?.focus()}}}>
    <button ref={center} type="button" className={`map-workspace-dot is-center${seventh?.id===workspace.current.id?' is-active':''}${!seventh?' is-empty':''}`} aria-label={currentLabel} title={currentLabel} aria-haspopup="menu" aria-expanded={open} data-workspace-id={seventh?.id} onClick={()=>{if(!open)onOpen();setOpen(value=>!value)}}>{seventh?7:null}</button>
    {circles.map((circle,index)=>{
      const item=workspace.items[index],active=item?.id===workspace.current.id
      const label=item?`${number(item.id)} · ${workspaceDisplayName(item.id,item.name,language)}`:language==='ru'?'Свободное место для пространства':'Available workspace slot'
      return <button key={index} type="button" className={`map-workspace-dot${active?' is-active':''}${!item?' is-empty':''}`}
        style={{left:`${circle.x/30*100}%`,top:`${circle.y/34*100}%`}}
        data-workspace-id={item?.id} aria-label={label} title={label} disabled={!item}
        onClick={()=>{if(item)workspace.activate(item.id)}}>{item?number(item.id):null}</button>
    })}
    {open&&<div className="map-workspace-menu" role="menu" aria-label={language==='ru'?'Рабочие пространства':'Workspaces'} onKeyDown={event=>{if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;event.preventDefault();const buttons=[...event.currentTarget.querySelectorAll('button')],index=buttons.indexOf(document.activeElement as HTMLButtonElement);buttons[event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowDown'?1:buttons.length-1))%buttons.length]?.focus()}}>{workspace.items.map(item=><button key={item.id} type="button" role="menuitemradio" aria-checked={item.id===workspace.current.id} onClick={()=>{setOpen(false);workspace.activate(item.id)}}><b>{number(item.id)}</b><span>{workspaceDisplayName(item.id,item.name,language)}</span></button>)}</div>}
  </div>
}
