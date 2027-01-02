import { lookupCountry } from './countryCatalog'
import { translate, translator } from './translate'
import { type Language } from './language'
import { useEffect, useRef, useState } from 'react'
import type { Map as MapLibreMap, GeoJSONSource, MapMouseEvent } from 'maplibre-gl'
import type { Feature } from 'geojson'
import { loadCountrySizeOutline, moveAnchor, moveCountry, type CountrySizeOutline } from './countrySizeGeometry'
import { CountrySizeCard } from './CountrySizeCard'
import { createCountryDragOverlay } from './countryDragOverlay'
import { countryMapTarget } from './mapCountryLayers'
import './country-size.css'

type Copy={id:string;feature:Feature;preview?:CountrySizeOutline['preview'];origin:number[];position:number[];rotation:number;color:string;name:string}
type CountryDrag = {
  copy: Copy
  start: number[]
  before: Copy[]
  previousSelected: string
  startPoint: { x: number; y: number }
  point: { x: number; y: number }
  position: number[]
  renderedPosition: number[]
  frame: number | null
  previewed: boolean
  triedOverlay: boolean
}
const copySource = 'atlas-size-copies'
const colors=['#4d85f8','#f3984d','#a874e6','#60c9a1','#ed6471','#e6bc57']
const copyFeatures = new WeakMap<Copy, Feature>()
function renderCopy(copy: Copy, dragging: boolean): Feature {
  const preview = dragging ? copy.preview : undefined
  const cached = preview ? undefined : copyFeatures.get(copy)
  if (cached) return cached
  const outline = preview ? { ...copy.feature, geometry: preview } : copy.feature
  const geometry = copy.position === copy.origin && copy.rotation % 360 === 0
    ? outline.geometry
    : moveCountry(outline, copy.origin, copy.position, copy.rotation).geometry
  const feature: Feature = { type: 'Feature', id: copy.id, geometry, properties: { id: copy.id, color: copy.color } }
  if (!preview) copyFeatures.set(copy, feature)
  return feature
}

export default function CountrySizeTool({map,ready,active,language,bottom}:{map:MapLibreMap|null;ready:boolean;active:boolean;language:Language;bottom:number}) {
 const [copies,setCopies]=useState<Copy[]>([]), [selected,setSelected]=useState('')
 const [card,setCard]=useState<{id:string;x:number;y:number}|null>(null)
 const [clipboardMessage,setClipboardMessage]=useState('')
 const [outlineUnavailable,setOutlineUnavailable]=useState(false)
 const copiesRef=useRef(copies);copiesRef.current=copies
 const activeRef=useRef(active);activeRef.current=active
 const selectedRef=useRef(selected);selectedRef.current=selected
 const history=useRef<{copies:Copy[];selected:string}[]>([])
 const copied=useRef<Copy|null>(null)
 const pasteCount=useRef(0)
 const drag=useRef<CountryDrag|null>(null)
 const overlay=useRef<{id:string; image:NonNullable<ReturnType<typeof createCountryDragOverlay>>; stopWatching?:()=>void}|null>(null)
 const clearOverlay=()=>{
   const current=overlay.current
   if (!current) return
   overlay.current=null
   current.stopWatching?.()
   current.image.remove()
   if (map?.getSource(copySource)) map.removeFeatureState({source:copySource,id:current.id},'dragPreview')
 }
 const stopDrag=(keepOverlay=false)=>{
   const current=drag.current
   if (!keepOverlay) clearOverlay()
   if (!current) return null
   if (current.frame !== null) cancelAnimationFrame(current.frame)
   drag.current=null
   if(map){
     const canvas=map.getCanvas()
     delete canvas.dataset.countrySizeDragging
     canvas.style.cursor=''
   }
   return current
 }
 const remember=(before=copiesRef.current,previousSelected=selectedRef.current)=>{history.current.push({copies:before,selected:previousSelected});if(history.current.length>100)history.current.shift()}
 const setCurrent=(next:Copy[])=>{copiesRef.current=next;setCopies(next)}
 const select=(id:string)=>{selectedRef.current=id;setSelected(id)}
 const pasteCopy=(copy:Copy,offset=1)=>{remember();const pos=map?map.project(copy.position as [number,number]):null;const shifted=pos&&map?map.unproject([pos.x+28*offset,pos.y+28*offset]).toArray():[copy.position[0]+3*offset,copy.position[1]];const idNew=crypto.randomUUID();setCurrent([...copiesRef.current,{...copy,id:idNew,position:shifted}]);select(idNew)}
 const duplicate=(id:string)=>{const copy=copiesRef.current.find(c=>c.id===id);if(copy)pasteCopy(copy)}
 const remove=(id:string)=>{if(!copiesRef.current.some(c=>c.id===id))return;remember();setCurrent(copiesRef.current.filter(c=>c.id!==id));if(selectedRef.current===id)select('')}
 const undo=()=>{const state=history.current.pop();if(!state)return;stopDrag();setCurrent(state.copies);select(state.selected);setCard(null)}
 const t=translator(language)
 useEffect(()=>{
  if(!map||!ready)return
  const atlasMap=map
  const source=copySource, fill='atlas-size-fill', line='atlas-size-line'
  let attached = true
  if(!map.getSource(source))map.addSource(source,{type:'geojson',tolerance:.1,data:{type:'FeatureCollection',features:[]}})
  if(!map.getLayer(fill))map.addLayer({id:fill,type:'fill',source,paint:{'fill-color':['get','color'],'fill-opacity':['case',['boolean',['feature-state','dragPreview'],false],0,.35]}})
  if(!map.getLayer(line))map.addLayer({id:line,type:'line',source,paint:{'line-color':['get','color'],'line-width':3,'line-opacity':['case',['boolean',['feature-state','dragPreview'],false],0,1]}})
  const dataSource=()=>map.getSource(source) as GeoJSONSource|undefined
  let writingPreview = false
  function schedulePreview() {
    const current=drag.current
    if (!current || current.frame !== null || writingPreview ||
      current.position === current.renderedPosition) return
    current.frame=requestAnimationFrame(()=>{
      current.frame=null
      const source=dataSource()
      if (drag.current !== current || !source) return
      current.renderedPosition=current.position
      if (!current.triedOverlay) {
        current.triedOverlay=true
        const geometry=renderCopy(current.copy,true).geometry
        const image=createCountryDragOverlay(atlasMap,geometry,current.copy.color)
        if (image) {
          overlay.current={id:current.copy.id,image}
          atlasMap.setFeatureState({source:copySource,id:current.copy.id},{dragPreview:true})
        }
      }
      if (overlay.current) {
        overlay.current.image.move(current.point.x-current.startPoint.x,current.point.y-current.startPoint.y)
        return
      }
      current.previewed=true
      const preview=renderCopy({...current.copy,position:current.renderedPosition},true)
      writingPreview=true
      // Wait until the worker has handled this geometry. The next frame uses the latest pointer.
      void source.updateData({update:[{id:current.copy.id,newGeometry:preview.geometry}]})
        .catch(()=>{})
        .finally(()=>{
          writingPreview=false
          if (attached) schedulePreview()
        })
    })
  }
  const down=(event:MapMouseEvent)=>{
    if(!activeRef.current||drag.current||event.originalEvent.button!==0)return
    const hits=map.queryRenderedFeatures(event.point,{layers:[fill]}).reverse()
    const hit=hits.find(feature=>feature.properties?.id===selectedRef.current) ?? hits[0]
    const copy=copiesRef.current.find(entry=>entry.id===hit?.properties?.id)
    if(!copy)return
    event.preventDefault()
    clearOverlay()
    const previousSelected=selectedRef.current
    select(copy.id)
    drag.current={
      copy,start:[event.lngLat.lng,event.lngLat.lat],before:copiesRef.current,previousSelected,
      startPoint:event.point,point:event.point,position:copy.position,renderedPosition:copy.position,
      frame:null,previewed:false,triedOverlay:false,
    }
    const canvas=map.getCanvas()
    canvas.dataset.countrySizeDragging='true'
    canvas.style.cursor='grabbing'
  }
  const move=(event:MapMouseEvent)=>{
    const current=drag.current
    if(!current)return
    current.point=event.point
    current.position=moveAnchor(current.copy.position,current.start,[event.lngLat.lng,event.lngLat.lat])
    schedulePreview()
  }
  const up=(event?:MapMouseEvent)=>{
    // Include the pointer's final location even when it arrived between frames.
    if(event && drag.current && drag.current.position !== drag.current.copy.position)move(event)
    const current=stopDrag(true)
    if(!current)return
    const {copy,position,before,previousSelected,previewed}=current
    if(!copiesRef.current.some(entry=>entry.id===copy.id)){clearOverlay();return}
    const moved=Math.abs(position[0]-copy.position[0])>1e-7||Math.abs(position[1]-copy.position[1])>1e-7
    if(moved){
      overlay.current?.image.move(current.point.x-current.startPoint.x,current.point.y-current.startPoint.y)
      remember(before,previousSelected)
      setCurrent(copiesRef.current.map(entry=>entry.id===copy.id?{...entry,position}:entry))
    }else {
      clearOverlay()
      if(previewed)void dataSource()?.updateData({update:[{id:copy.id,newGeometry:renderCopy(copy,false).geometry}]}).catch(()=>{})
    }
  }
  const releaseOutside=()=>up()
  const cameraChanged=()=>{
    const current=drag.current
    if(!overlay.current)return
    clearOverlay()
    if(!current)return
    current.renderedPosition=current.copy.position
    schedulePreview()
  }
  const click = async (event: MapMouseEvent) => {
   if (!activeRef.current || map.queryRenderedFeatures(event.point, { layers: [fill] }).length) return
   const target = countryMapTarget(map, event.point, language)
   if (!target) return
   const outline = await loadCountrySizeOutline(target.code).catch(() => null)
   if (!attached || !activeRef.current) return
   if (!outline) {
    setOutlineUnavailable(true)
    return
   }
   setOutlineUnavailable(false)
   const country: Feature = { type: 'Feature', geometry: outline.geometry, properties: { iso_a2: target.code } }
   const position = target.anchor ?? [event.lngLat.lng, event.lngLat.lat]
   const id = crypto.randomUUID()
   const color = colors[copiesRef.current.length % colors.length]
   const name = lookupCountry(target.code)?.[language] || target.code
   remember()
   setCurrent([...copiesRef.current, { id, feature: country, preview: outline.preview, origin: position, position, rotation: 0, color, name }])
   select(id)
  }
  const context=(e:MapMouseEvent)=>{if(!activeRef.current)return;const hits=map.queryRenderedFeatures(e.point,{layers:[fill]});const hit=hits.find(f=>f.properties?.id===selectedRef.current)||hits[0];if(!hit?.properties?.id)return;e.preventDefault();const id=String(hit.properties.id);select(id);const rect=map.getCanvas().getBoundingClientRect();setCard({id,x:rect.left+e.point.x,y:rect.top+e.point.y})}
  map.on('mousedown',down);map.on('mousemove',move);map.on('mouseup',up);map.on('click',click);map.on('contextmenu',context)
  map.on('movestart',cameraChanged);map.on('resize',cameraChanged)
  window.addEventListener('mouseup',releaseOutside)
  return()=>{attached=false;stopDrag();window.removeEventListener('mouseup',releaseOutside);map.off('mousedown',down);map.off('mousemove',move);map.off('mouseup',up);map.off('click',click);map.off('contextmenu',context);map.off('movestart',cameraChanged);map.off('resize',cameraChanged);if(map.getLayer(line))map.removeLayer(line);if(map.getLayer(fill))map.removeLayer(fill);if(map.getSource(source))map.removeSource(source)}
 },[map,ready,language])
 useEffect(()=>{
   if(!map||!ready)return
   const source=map.getSource(copySource) as GeoJSONSource|undefined
   const finishing=drag.current ? null : overlay.current
   if(!source)return
   void source.setData({type:'FeatureCollection',features:active?copies.map(copy=>renderCopy(copy,false)):[]}).then(()=>{
     if(!finishing || overlay.current!==finishing)return
     // Keep the preview in place until the new detailed outline is drawable.
     const reveal=()=>{if(map.getSource(copySource)!==source || map.isSourceLoaded(copySource))clearOverlay()}
     finishing.stopWatching=()=>map.off('render',reveal)
     map.on('render',reveal)
     map.triggerRepaint()
   }).catch(()=>{if(finishing&&overlay.current===finishing)clearOverlay()})
 },[map,ready,copies,active,language])
 useEffect(()=>{if(!active){setCard(null);setOutlineUnavailable(false);stopDrag()}},[active])
 useEffect(()=>{
  if(!active)return
  const key=(event:KeyboardEvent)=>{const target=event.target as HTMLElement|null;if(target?.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])'))return
   const modifier=(event.ctrlKey||event.metaKey)&&!event.shiftKey&&!event.altKey
   const mapFocus=!target||target===document.body||!!target.closest('.map,.country-size-panel,.maplibregl-canvas-container')
   if(modifier&&(event.code==='KeyC'||event.key.toLowerCase()==='c')&&mapFocus&&!window.getSelection()?.toString()){const copy=copiesRef.current.find(c=>c.id===selectedRef.current);if(copy){copied.current={...copy,origin:[...copy.origin],position:[...copy.position]};pasteCount.current=0;const name=lookupCountry(copy.feature.properties?.iso_a2 || '')?.[language] || copy.name;setClipboardMessage(translate(language, "Скопировано: {0}", "Copied: {0}", name));event.preventDefault();event.stopPropagation()}return}
   if(modifier&&(event.code==='KeyV'||event.key.toLowerCase()==='v')&&mapFocus&&copied.current){event.preventDefault();event.stopPropagation();pasteCopy(copied.current,++pasteCount.current);const name=lookupCountry(copied.current.feature.properties?.iso_a2 || '')?.[language] || copied.current.name;setClipboardMessage(translate(language, "Вставлено: {0}", "Pasted: {0}", name));return}
   if(modifier&&(event.code==='KeyZ'||event.key.toLowerCase()==='z')){if(history.current.length){event.preventDefault();event.stopPropagation();undo()}return}
   if(!event.ctrlKey&&!event.metaKey&&!event.altKey&&(event.key==='Delete'||event.key==='Backspace')&&selectedRef.current){event.preventDefault();event.stopPropagation();remove(selectedRef.current)}
  }
  window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true)
 },[active,map,language])
 if(!active)return null
 const copyName=(c:Copy)=>{const name=lookupCountry(c.feature.properties?.iso_a2 || '')?.[language] || c.name,code=c.feature.properties?.iso_a2;const matching=copies.filter(x=>x.feature.properties?.iso_a2===code);return matching.length>1?`${name} · ${matching.findIndex(x=>x.id===c.id)+1}`:name}
 const entries=copies.map(c=>({id:c.id,code:String(c.feature.properties?.iso_a2||''),name:copyName(c),color:c.color}))
 const cardEntry=entries.find(c=>c.id===card?.id)
 const status=outlineUnavailable
  ? t('Не удалось загрузить границы страны. Выберите страну ещё раз.','Could not load the country outline. Select the country again to retry.')
  : clipboardMessage
 return <><section className="country-size-panel" style={{bottom}} aria-label={t('Размер стран','Country size')}><strong>{t('Размер стран','Country size')}</strong><small>{t('Ctrl+C / Ctrl+V — копировать · Ctrl+Z — отмена · ПКМ — сведения','Ctrl+C / Ctrl+V — copy · Ctrl+Z — undo · right-click — details')}</small>{status&&<small role="status">{status}</small>}<div className="country-size-list">{copies.map(c=><div key={c.id} className={selected===c.id?'active':''}><button type="button" onClick={()=>select(c.id)}><i style={{background:c.color}}/>{copyName(c)}</button><button type="button" title={t('Создать копию','Duplicate country')} aria-label={`${t('Создать копию','Duplicate country')}: ${copyName(c)}`} onClick={()=>duplicate(c.id)}>＋</button><button type="button" title={t('Повернуть на 15°','Rotate 15°')} aria-label={t('Повернуть','Rotate')} onClick={()=>{remember();setCurrent(copiesRef.current.map(x=>x.id===c.id?{...x,rotation:x.rotation+15}:x))}}>↻</button><button type="button" title={t('Вернуть на место','Reset position')} aria-label={t('Вернуть на место','Reset position')} onClick={()=>{remember();setCurrent(copiesRef.current.map(x=>x.id===c.id?{...x,position:x.origin,rotation:0}:x))}}>⌂</button><button type="button" title={t('Удалить','Remove')} aria-label={t('Удалить','Remove')} onClick={()=>remove(c.id)}>×</button></div>)}</div>{copies.length>0&&<button type="button" onClick={()=>{remember();setCurrent([]);select('')}}>{t('Очистить','Clear all')}</button>}</section>{card&&cardEntry&&<CountrySizeCard entry={cardEntry} entries={entries} point={card} language={language} onClose={()=>setCard(null)}/>}</>
}
