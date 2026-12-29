import { AtlasActionIcon } from './AtlasActionIcon'
import { translator } from './translate'
import { type Language } from './language'
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { WorkspaceStorage } from './workspaceModel'
import { readWorkspaceJson } from './workspaceModel'
import { Eraser, Pencil, X } from 'lucide-react'
import { nearDrawingStroke, parseMapDrawings, type DrawingPoint, type DrawingStroke } from './mapDrawingModel'
import './map-drawing.css'

const key='world-atlas-map-drawings'
export default function MapDrawing({map,storage,language,active,onClose}:{map:MapLibreMap|null;storage:WorkspaceStorage;language:Language;active:boolean;onClose:()=>void}){
  const [strokes,setStrokes]=useState<DrawingStroke[]>(()=>parseMapDrawings(readWorkspaceJson<unknown>(storage,key,[]))??[])
  const [tool,setTool]=useState<'draw'|'erase'>('draw'),[color,setColor]=useState('#3188ec'),[,render]=useState(0)
  const strokesRef=useRef(strokes)
  const history=useRef<DrawingStroke[][]>([])
  const updateDrawing=useCallback((next:DrawingStroke[],remember=false)=>{
    if(remember){
      history.current.push(strokesRef.current)
      if(history.current.length>50)history.current.shift()
    }
    strokesRef.current=next
    setStrokes(next)
  },[])
  const lastStored=useRef(storage.getItem(key))
  const gesture=useRef<{mode:'pan'|'draw'|'erase';lastX:number;lastY:number;recorded:boolean}|null>(null)
  const frame=useRef<number|null>(null)
  const surface=useRef<SVGSVGElement|null>(null)
  const t=translator(language)
  useEffect(()=>{const timer=window.setTimeout(()=>{try{const value=JSON.stringify(strokes);storage.setItem(key,value);lastStored.current=value}catch{}},250);return()=>window.clearTimeout(timer)},[storage,strokes])
  useEffect(()=>{const flush=()=>{try{if(storage.getItem(key)!==lastStored.current)return;const value=JSON.stringify(strokesRef.current);storage.setItem(key,value);lastStored.current=value}catch{}};window.addEventListener('pagehide',flush);return()=>{window.removeEventListener('pagehide',flush);flush()}},[storage])
  const showDrawing = active || strokes.length > 0
  useEffect(()=>{if(!map||!showDrawing)return;const update=()=>{if(frame.current!==null)return;frame.current=requestAnimationFrame(()=>{frame.current=null;render(n=>n+1)})};map.on('move',update);map.on('resize',update);return()=>{map.off('move',update);map.off('resize',update);if(frame.current!==null)cancelAnimationFrame(frame.current);frame.current=null}},[map,showDrawing])
  useEffect(()=>{if(!active)gesture.current=null},[active])
  useEffect(()=>{
    if(!active||!map)return
    const undo=(event:KeyboardEvent)=>{
      if(event.defaultPrevented||event.isComposing||!(event.ctrlKey||event.metaKey)||event.shiftKey||event.altKey
        ||(event.code!=='KeyZ'&&event.key.toLowerCase()!=='z'))return
      if(event.target instanceof Element&&event.target.closest('input,textarea,select,[contenteditable],[role="dialog"]'))return
      const previous=history.current.pop()
      if(!previous)return
      event.preventDefault()
      gesture.current=null
      surface.current?.classList.remove('is-panning')
      updateDrawing(previous)
    }
    window.addEventListener('keydown',undo)
    return()=>window.removeEventListener('keydown',undo)
  },[active,map,updateDrawing])
  useEffect(()=>{
    const element=surface.current
    if(!active||!map||!element)return
    const zoom=(event:WheelEvent)=>{
      event.preventDefault()
      const rect=element.getBoundingClientRect()
      const around=map.unproject([event.clientX-rect.left,event.clientY-rect.top])
      const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?rect.height:1)
      map.zoomTo(map.getZoom()-Math.max(-240,Math.min(240,delta))*0.002,{around,duration:0})
    }
    element.addEventListener('wheel',zoom,{passive:false})
    return()=>element.removeEventListener('wheel',zoom)
  },[active,map])
  if(!map||!showDrawing)return null
  const position=(event:PointerEvent<SVGSVGElement>):DrawingPoint=>{const rect=event.currentTarget.getBoundingClientRect();const p=map.unproject([event.clientX-rect.left,event.clientY-rect.top]);return [p.lng,p.lat]}
  const erase=(event:PointerEvent<SVGSVGElement>)=>{
    const state=gesture.current
    if(!state)return
    const rect=event.currentTarget.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top
    const all=strokesRef.current
    const next=all.filter(stroke=>!nearDrawingStroke(stroke.points.map(point=>map.project(point)),x,y,12))
    if(next.length===all.length)return
    updateDrawing(next,!state.recorded)
    state.recorded=true
  }
  const down=(event:PointerEvent<SVGSVGElement>)=>{
    if(event.button!==0&&event.button!==2)return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const mode=event.button===0?tool:'pan';if(mode==='pan')event.currentTarget.classList.add('is-panning');gesture.current={mode,lastX:event.clientX,lastY:event.clientY,recorded:false}
    if(mode==='erase'){erase(event);return}
    if(mode==='draw'){const stroke:DrawingStroke={points:[position(event)],color};updateDrawing([...strokesRef.current,stroke],true)}
  }
  const move=(event:PointerEvent<SVGSVGElement>)=>{
    const state=gesture.current;if(!state||!event.currentTarget.hasPointerCapture(event.pointerId))return
    if(state.mode==='pan'){const dx=event.clientX-state.lastX,dy=event.clientY-state.lastY;state.lastX=event.clientX;state.lastY=event.clientY;map.panBy([-dx,-dy],{duration:0});return}
    if(state.mode==='erase'){erase(event);return}
    const point=position(event)
    const all=strokesRef.current,last=all[all.length-1]
    if(last)updateDrawing([...all.slice(0,-1),{...last,points:[...last.points,point]}])
  }
  return <><svg ref={surface} className={`map-drawing${active?' is-active':''} tool-${tool}`} aria-label={t('Рисунок на карте','Map drawing')} onContextMenu={event=>event.preventDefault()} onPointerDown={down} onPointerMove={move} onPointerUp={event=>{gesture.current=null;event.currentTarget.classList.remove('is-panning')}} onPointerCancel={event=>{gesture.current=null;event.currentTarget.classList.remove('is-panning')}}><rect width="100%" height="100%" fill="transparent" pointerEvents={active?"all":"none"}/>{strokes.map((stroke,index)=>{const points=stroke.points.map(point=>{const p=map.project(point);return `${p.x},${p.y}`}).join(' ');return stroke.points.length===1?<circle key={index} cx={map.project(stroke.points[0]).x} cy={map.project(stroke.points[0]).y} r="1.5" fill={stroke.color}/>:<polyline key={index} points={points} fill="none" stroke={stroke.color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>})}</svg>{active&&<div className="map-drawing-tools"><button type="button" className={tool==='draw'?'active':''} onClick={()=>{if(tool==='draw')onClose();else setTool('draw')}} title={t('Рисовать','Draw')} aria-label={t('Рисовать','Draw')}><Pencil size={16}/></button><button type="button" className={tool==='erase'?'active':''} onClick={()=>setTool('erase')} title={t('Стирать линии','Erase strokes')} aria-label={t('Стирать линии','Erase strokes')}><Eraser size={16}/></button><label className="map-drawing-color" title={t('Цвет рисунка','Drawing color')}><input type="color" value={color} onChange={event=>setColor(event.target.value)} aria-label={t('Цвет рисунка','Drawing color')}/></label><button type="button" onClick={()=>{if(strokes.length&&window.confirm(t('Удалить все рисунки на карте?','Delete all map drawings?')))updateDrawing([],true)}} title={t('Очистить рисунки','Clear drawings')} aria-label={t('Очистить рисунки','Clear drawings')}><AtlasActionIcon action="delete" size={16}/></button><button type="button" onClick={onClose} title={t('Завершить рисование','Finish drawing')} aria-label={t('Завершить рисование','Finish drawing')}><X size={16}/></button></div>}</>
}
