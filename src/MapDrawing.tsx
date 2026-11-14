import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { WorkspaceStorage } from './workspaceModel'
import { readWorkspaceJson } from './workspaceModel'
import { Eraser, Pencil, Trash2, X } from 'lucide-react'
import { nearDrawingStroke, parseMapDrawings, type DrawingPoint, type DrawingStroke } from './mapDrawingModel'
import './map-drawing.css'

const key='world-atlas-map-drawings'
export default function MapDrawing({map,storage,language,active,onClose,bottom}:{map:MapLibreMap|null;storage:WorkspaceStorage;language:'ru'|'en';active:boolean;onClose:()=>void;bottom:number}){
  const [strokes,setStrokes]=useState<DrawingStroke[]>(()=>parseMapDrawings(readWorkspaceJson<unknown>(storage,key,[]))??[])
  const [tool,setTool]=useState<'draw'|'erase'>('draw'),[color,setColor]=useState('#3188ec'),[,render]=useState(0)
  const strokesRef=useRef(strokes);strokesRef.current=strokes
  const lastStored=useRef(storage.getItem(key))
  const gesture=useRef<{mode:'pan'|'draw'|'erase';lastX:number;lastY:number}|null>(null)
  const frame=useRef<number|null>(null)
  const t=(ru:string,en:string)=>language==='ru'?ru:en
  useEffect(()=>{const timer=window.setTimeout(()=>{try{const value=JSON.stringify(strokes);storage.setItem(key,value);lastStored.current=value}catch{}},250);return()=>window.clearTimeout(timer)},[storage,strokes])
  useEffect(()=>{const flush=()=>{try{if(storage.getItem(key)!==lastStored.current)return;const value=JSON.stringify(strokesRef.current);storage.setItem(key,value);lastStored.current=value}catch{}};window.addEventListener('pagehide',flush);return()=>{window.removeEventListener('pagehide',flush);flush()}},[storage])
  useEffect(()=>{if(!map)return;const update=()=>{if(frame.current!==null)return;frame.current=requestAnimationFrame(()=>{frame.current=null;render(n=>n+1)})};map.on('move',update);map.on('resize',update);return()=>{map.off('move',update);map.off('resize',update);if(frame.current!==null)cancelAnimationFrame(frame.current);frame.current=null}},[map])
  useEffect(()=>{if(!active)gesture.current=null},[active])
  if(!map)return null
  const position=(event:PointerEvent<SVGSVGElement>):DrawingPoint=>{const rect=event.currentTarget.getBoundingClientRect();const p=map.unproject([event.clientX-rect.left,event.clientY-rect.top]);return [p.lng,p.lat]}
  const erase=(event:PointerEvent<SVGSVGElement>)=>{const rect=event.currentTarget.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;setStrokes(all=>{const next=all.filter(stroke=>!nearDrawingStroke(stroke.points.map(point=>map.project(point)),x,y,12));return next.length===all.length?all:next})}
  const down=(event:PointerEvent<SVGSVGElement>)=>{
    if(event.button!==0&&event.button!==2)return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const mode=event.button===2?tool:'pan';gesture.current={mode,lastX:event.clientX,lastY:event.clientY}
    if(mode==='erase'){erase(event);return}
    if(mode==='draw'){const stroke:DrawingStroke={points:[position(event)],color};setStrokes(all=>[...all,stroke])}
  }
  const move=(event:PointerEvent<SVGSVGElement>)=>{
    const state=gesture.current;if(!state||!event.currentTarget.hasPointerCapture(event.pointerId))return
    if(state.mode==='pan'){const dx=event.clientX-state.lastX,dy=event.clientY-state.lastY;state.lastX=event.clientX;state.lastY=event.clientY;map.panBy([-dx,-dy],{duration:0});return}
    if(state.mode==='erase'){erase(event);return}
    const point=position(event)
    setStrokes(all=>{if(!all.length)return all;const last=all[all.length-1];return [...all.slice(0,-1),{...last,points:[...last.points,point]}]})
  }
  return <><svg className={`map-drawing${active?' is-active':''} tool-${tool}`} aria-label={t('Рисунок на карте','Map drawing')} onContextMenu={event=>event.preventDefault()} onPointerDown={down} onPointerMove={move} onPointerUp={()=>{gesture.current=null}} onPointerCancel={()=>{gesture.current=null}}>{strokes.map((stroke,index)=>{const points=stroke.points.map(point=>{const p=map.project(point);return `${p.x},${p.y}`}).join(' ');return <polyline key={index} points={points} fill="none" stroke={stroke.color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>})}</svg>{active&&<div className="map-drawing-tools" style={{bottom}}><button type="button" className={tool==='draw'?'active':''} onClick={()=>{if(tool==='draw')onClose();else setTool('draw')}} title={t('Рисовать','Draw')} aria-label={t('Рисовать','Draw')}><Pencil size={16}/></button><button type="button" className={tool==='erase'?'active':''} onClick={()=>setTool('erase')} title={t('Стирать линии','Erase strokes')} aria-label={t('Стирать линии','Erase strokes')}><Eraser size={16}/></button><label className="map-drawing-color" title={t('Цвет рисунка','Drawing color')}><input type="color" value={color} onChange={event=>setColor(event.target.value)} aria-label={t('Цвет рисунка','Drawing color')}/></label><button type="button" onClick={()=>{if(strokes.length&&window.confirm(t('Удалить все рисунки на карте?','Delete all map drawings?')))setStrokes([])}} title={t('Очистить рисунки','Clear drawings')} aria-label={t('Очистить рисунки','Clear drawings')}><Trash2 size={16}/></button><button type="button" onClick={onClose} title={t('Завершить рисование','Finish drawing')} aria-label={t('Завершить рисование','Finish drawing')}><X size={16}/></button></div>}</>
}
