import { useEffect, useRef, useState } from 'react'
import type { Map as MapLibreMap, GeoJSONSource, MapMouseEvent } from 'maplibre-gl'
import type { Feature } from 'geojson'
import { moveAnchor, moveCountry } from './countrySizeGeometry'
import { CountrySizeCard } from './CountrySizeCard'
import './country-size.css'

type Copy={id:string;feature:Feature;origin:number[];position:number[];rotation:number;color:string;name:string}
const colors=['#4d85f8','#f3984d','#a874e6','#60c9a1','#ed6471','#e6bc57']
export function CountrySizeIcon(){return <svg width="19" height="16" viewBox="0 0 32 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><ellipse cx="11" cy="10" rx="10" ry="8"/><ellipse cx="21" cy="10" rx="10" ry="8"/><path d="M1 10h30M3 6h26M3 14h26M11 2c-5 3-5 13 0 16M11 2c5 3 5 13 0 16M21 2c-5 3-5 13 0 16M21 2c5 3 5 13 0 16"/></svg>}
export default function CountrySizeTool({map,ready,active,language,bottom}:{map:MapLibreMap|null;ready:boolean;active:boolean;language:'ru'|'en';bottom:number}) {
 const [copies,setCopies]=useState<Copy[]>([]), [selected,setSelected]=useState('')
 const [card,setCard]=useState<{id:string;x:number;y:number}|null>(null)
 const [clipboardMessage,setClipboardMessage]=useState('')
 const copiesRef=useRef(copies);copiesRef.current=copies
 const activeRef=useRef(active);activeRef.current=active
 const selectedRef=useRef(selected);selectedRef.current=selected
 const history=useRef<{copies:Copy[];selected:string}[]>([])
 const copied=useRef<Copy|null>(null)
 const pasteCount=useRef(0)
 const drag=useRef<{id:string;start:number[];original:number[];before:Copy[];previousSelected:string}|null>(null)
 const remember=(before=copiesRef.current,previousSelected=selectedRef.current)=>{history.current.push({copies:before,selected:previousSelected});if(history.current.length>100)history.current.shift()}
 const setCurrent=(next:Copy[])=>{copiesRef.current=next;setCopies(next)}
 const select=(id:string)=>{selectedRef.current=id;setSelected(id)}
 const pasteCopy=(copy:Copy,offset=1)=>{remember();const pos=map?map.project(copy.position as [number,number]):null;const shifted=pos&&map?map.unproject([pos.x+28*offset,pos.y+28*offset]).toArray():[copy.position[0]+3*offset,copy.position[1]];const idNew=crypto.randomUUID();setCurrent([...copiesRef.current,{...copy,id:idNew,position:shifted}]);select(idNew)}
 const duplicate=(id:string)=>{const copy=copiesRef.current.find(c=>c.id===id);if(copy)pasteCopy(copy)}
 const remove=(id:string)=>{if(!copiesRef.current.some(c=>c.id===id))return;remember();setCurrent(copiesRef.current.filter(c=>c.id!==id));if(selectedRef.current===id)select('')}
 const undo=()=>{const state=history.current.pop();if(!state)return;drag.current=null;setCurrent(state.copies);select(state.selected);setCard(null)}
 const t=(ru:string,en:string)=>language==='ru'?ru:en
 useEffect(()=>{
  if(!map||!ready)return
  const source='atlas-size-copies', fill='atlas-size-fill', line='atlas-size-line'
  if(!map.getSource(source))map.addSource(source,{type:'geojson',data:{type:'FeatureCollection',features:[]}})
  if(!map.getLayer(fill))map.addLayer({id:fill,type:'fill',source,paint:{'fill-color':['get','color'],'fill-opacity':.35}})
  if(!map.getLayer(line))map.addLayer({id:line,type:'line',source,paint:{'line-color':['get','color'],'line-width':3}})
  const update=()=>{const features=activeRef.current?copiesRef.current.map(copy=>{const f=moveCountry(copy.feature,copy.origin,copy.position,copy.rotation);return {...f,properties:{id:copy.id,color:copy.color}}}):[];(map.getSource(source) as GeoJSONSource|undefined)?.setData({type:'FeatureCollection',features} as any)}
  update()
  const down=(e:MapMouseEvent)=>{if(!activeRef.current||e.originalEvent.button!==0)return;const hit=map.queryRenderedFeatures(e.point,{layers:[fill]}).reverse().find(f=>f.properties?.id===selectedRef.current)||map.queryRenderedFeatures(e.point,{layers:[fill]}).slice(-1)[0];if(hit?.properties?.id){e.preventDefault();const id=String(hit.properties.id),copy=copiesRef.current.find(c=>c.id===id);if(copy){const previousSelected=selectedRef.current;select(id);drag.current={id,start:[e.lngLat.lng,e.lngLat.lat],original:copy.position,before:copiesRef.current,previousSelected};map.getCanvas().style.cursor='grabbing'}}}
  const move=(e:MapMouseEvent)=>{if(!drag.current)return;const {id,start,original}=drag.current;const position=moveAnchor(original,start,[e.lngLat.lng,e.lngLat.lat]);setCurrent(copiesRef.current.map(c=>c.id===id?{...c,position}:c))}
  const up=()=>{if(drag.current){const {before,previousSelected,id,original}=drag.current;const moved=copiesRef.current.find(c=>c.id===id);if(moved&&(Math.abs(moved.position[0]-original[0])>1e-7||Math.abs(moved.position[1]-original[1])>1e-7))remember(before,previousSelected);drag.current=null;map.getCanvas().style.cursor=''}}
  const click=(e:MapMouseEvent)=>{if(!activeRef.current)return;const existing=map.queryRenderedFeatures(e.point,{layers:[fill]});if(existing.length)return;const found=map.getLayer('atlas-country-hit')?map.queryRenderedFeatures(e.point,{layers:['atlas-country-hit']})[0]:undefined;const code=String(found?.properties?.iso_a2||'');if(!code)return;void import('./data/country-boundaries.json').then(({default:world})=>{if(!activeRef.current)return;const country=world.features.find(f=>f.properties.iso_a2===code);if(!country)return;const pos=[e.lngLat.lng,e.lngLat.lat],id=crypto.randomUUID();remember();setCurrent([...copiesRef.current,{id,feature:country as Feature,origin:pos,position:pos,rotation:0,color:colors[copiesRef.current.length%colors.length],name:language==='ru'?country.properties.name_ru:country.properties.name_en}]);select(id)})}
  const context=(e:MapMouseEvent)=>{if(!activeRef.current)return;const hits=map.queryRenderedFeatures(e.point,{layers:[fill]});const hit=hits.find(f=>f.properties?.id===selectedRef.current)||hits[0];if(!hit?.properties?.id)return;e.preventDefault();const id=String(hit.properties.id);select(id);const rect=map.getCanvas().getBoundingClientRect();setCard({id,x:rect.left+e.point.x,y:rect.top+e.point.y})}
  map.on('mousedown',down);map.on('mousemove',move);map.on('mouseup',up);map.on('click',click);map.on('contextmenu',context)
  return()=>{map.off('mousedown',down);map.off('mousemove',move);map.off('mouseup',up);map.off('click',click);map.off('contextmenu',context);if(map.getLayer(line))map.removeLayer(line);if(map.getLayer(fill))map.removeLayer(fill);if(map.getSource(source))map.removeSource(source)}
 },[map,ready,language])
 useEffect(()=>{if(!map||!ready)return;const source=map.getSource('atlas-size-copies') as GeoJSONSource|undefined;if(source)source.setData({type:'FeatureCollection',features:active?copies.map(c=>({...moveCountry(c.feature,c.origin,c.position,c.rotation),properties:{id:c.id,color:c.color}})):[]} as any)},[map,ready,copies,active])
 useEffect(()=>{if(!active){setCard(null);drag.current=null}},[active])
 useEffect(()=>{
  if(!active)return
  const key=(event:KeyboardEvent)=>{const target=event.target as HTMLElement|null;if(target?.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])'))return
   const modifier=(event.ctrlKey||event.metaKey)&&!event.shiftKey&&!event.altKey
   const mapFocus=!target||target===document.body||!!target.closest('.map,.country-size-panel,.maplibregl-canvas-container')
   if(modifier&&(event.code==='KeyC'||event.key.toLowerCase()==='c')&&mapFocus&&!window.getSelection()?.toString()){const copy=copiesRef.current.find(c=>c.id===selectedRef.current);if(copy){copied.current={...copy,origin:[...copy.origin],position:[...copy.position]};pasteCount.current=0;const name=String(copy.feature.properties?.[language==='ru'?'name_ru':'name_en']||copy.name);setClipboardMessage(language==='ru'?`Скопировано: ${name}`:`Copied: ${name}`);event.preventDefault();event.stopPropagation()}return}
   if(modifier&&(event.code==='KeyV'||event.key.toLowerCase()==='v')&&mapFocus&&copied.current){event.preventDefault();event.stopPropagation();pasteCopy(copied.current,++pasteCount.current);const name=String(copied.current.feature.properties?.[language==='ru'?'name_ru':'name_en']||copied.current.name);setClipboardMessage(language==='ru'?`Вставлено: ${name}`:`Pasted: ${name}`);return}
   if(modifier&&(event.code==='KeyZ'||event.key.toLowerCase()==='z')){if(history.current.length){event.preventDefault();event.stopPropagation();undo()}return}
   if(!event.ctrlKey&&!event.metaKey&&!event.altKey&&(event.key==='Delete'||event.key==='Backspace')&&selectedRef.current){event.preventDefault();event.stopPropagation();remove(selectedRef.current)}
  }
  window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true)
 },[active,map,language])
 if(!active)return null
 const copyName=(c:Copy)=>{const name=String(c.feature.properties?.[language==='ru'?'name_ru':'name_en']||c.name),code=c.feature.properties?.iso_a2;const matching=copies.filter(x=>x.feature.properties?.iso_a2===code);return matching.length>1?`${name} · ${matching.findIndex(x=>x.id===c.id)+1}`:name}
 const entries=copies.map(c=>({id:c.id,code:String(c.feature.properties?.iso_a2||''),name:copyName(c),color:c.color}))
 const cardEntry=entries.find(c=>c.id===card?.id)
 return <><section className="country-size-panel" style={{bottom}} aria-label={t('Размер стран','Country size')}><strong>{t('Размер стран','Country size')}</strong><small>{t('Ctrl+C / Ctrl+V — копировать · Ctrl+Z — отмена · ПКМ — сведения','Ctrl+C / Ctrl+V — copy · Ctrl+Z — undo · right-click — details')}</small>{clipboardMessage&&<small role="status">{clipboardMessage}</small>}<div className="country-size-list">{copies.map(c=><div key={c.id} className={selected===c.id?'active':''}><button type="button" onClick={()=>select(c.id)}><i style={{background:c.color}}/>{copyName(c)}</button><button type="button" title={t('Создать копию','Duplicate country')} aria-label={`${t('Создать копию','Duplicate country')}: ${copyName(c)}`} onClick={()=>duplicate(c.id)}>＋</button><button type="button" title={t('Повернуть на 15°','Rotate 15°')} aria-label={t('Повернуть','Rotate')} onClick={()=>{remember();setCurrent(copiesRef.current.map(x=>x.id===c.id?{...x,rotation:x.rotation+15}:x))}}>↻</button><button type="button" title={t('Вернуть на место','Reset position')} aria-label={t('Вернуть на место','Reset position')} onClick={()=>{remember();setCurrent(copiesRef.current.map(x=>x.id===c.id?{...x,position:x.origin,rotation:0}:x))}}>⌂</button><button type="button" title={t('Удалить','Remove')} aria-label={t('Удалить','Remove')} onClick={()=>remove(c.id)}>×</button></div>)}</div>{copies.length>0&&<button type="button" onClick={()=>{remember();setCurrent([]);select('')}}>{t('Очистить','Clear all')}</button>}</section>{card&&cardEntry&&<CountrySizeCard entry={cardEntry} entries={entries} point={card} language={language} onClose={()=>setCard(null)}/>}</>
}
