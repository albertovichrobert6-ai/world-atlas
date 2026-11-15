import { FlagImage } from './FlagImage'
import { NotePinIcon } from './NotePinIcon'
import { createPortal } from 'react-dom'
import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties } from 'react'
import { Check, MapPin, Plus, Search, Star, Trash2, X } from 'lucide-react'
import { hasPlaceNote, noteExcerpt, type NotePlace } from './countryNotes'
import './records.css'
import { NoteIcon } from './NoteIcon'
import { useWorkspace } from './WorkspaceContext'
import { readWorkspaceJson } from './workspaceModel'
const RecordEditor=lazy(()=>import('./RecordEditor'))

type Props={places:NotePlace[];selectedId:string|null;language:'ru'|'en';getLabel:(place:NotePlace)=>string;getFlagCode:(place:NotePlace)=>string;getCategoryLabel:(category:string)=>string;getCategoryColor:(category:string)=>string;onSelect:(id:string)=>void;onChange:(id:string,note:string,html?:string)=>void;onToggleFavorite:(id:string)=>void;onDelete:(id:string)=>void;onLocate:(id:string)=>void;lightMode:boolean;isFullscreen:boolean;onToggleFullscreen:()=>void}

export default function RecordsPanel(props:Props) {
  const {places,selectedId,language,getLabel,getFlagCode,getCategoryLabel,getCategoryColor,onSelect,onChange,onLocate}=props
  const text=(ru:string,en:string)=>language==='ru'?ru:en
  const {storage}=useWorkspace()
  const [pinnedCountries,setPinnedCountries]=useState<string[]>(()=>{
    const value=readWorkspaceJson<unknown>(storage,'world-atlas-note-pins',[])
    return Array.isArray(value)?value.filter((id):id is string=>typeof id==='string'):[]
  })
  const togglePin=(id:string)=>setPinnedCountries(current=>{
    const next=current.includes(id)?current.filter(item=>item!==id):[...current,id]
    try { storage.setItem('world-atlas-note-pins',JSON.stringify(next)) } catch {}
    return next
  })
  const [pinMenu,setPinMenu]=useState<{id:string;x:number;y:number}|null>(null)
  const [focusMode,setFocusMode]=useState(false)
  const [query,setQuery]=useState(''),[pickerOpen,setPickerOpen]=useState(false),[pickerQuery,setPickerQuery]=useState(''),[saving,setSaving]=useState(false)
  const saveTimer=useRef<number|null>(null),picker=useRef<HTMLDivElement>(null)
  const noted=places.filter(hasPlaceNote),selected=places.find(place=>place.id===selectedId)||noted[0]||null
  const search=(place:NotePlace,query:string)=>`${getLabel(place)} ${place.country} ${place.category} ${place.note}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  const filtered=places.filter(place=>(hasPlaceNote(place)||pinnedCountries.includes(place.id))&&search(place,query)).sort((a,b)=>Number(pinnedCountries.includes(b.id))-Number(pinnedCountries.includes(a.id))||getLabel(a).localeCompare(getLabel(b),language))
  const candidates=places.filter(place=>search(place,pickerQuery)).sort((a,b)=>getLabel(a).localeCompare(getLabel(b),language))
  useEffect(()=>()=>{if(saveTimer.current!==null)window.clearTimeout(saveTimer.current)},[])
  useEffect(()=>{
    if(!pickerOpen)return
    const outside=(event:PointerEvent)=>{if((event.target as HTMLElement).closest('.records-sidebar>header>button,.records-empty>button,[data-record-tool=country-search]'))return;if(!picker.current?.contains(event.target as Node))setPickerOpen(false)}
    document.addEventListener('pointerdown',outside)
    return()=>document.removeEventListener('pointerdown',outside)
  },[pickerOpen])
  useEffect(()=>{
    if(!pinMenu)return
    const close=(event:PointerEvent)=>{if(!(event.target as HTMLElement).closest('.records-pin-menu'))setPinMenu(null)}
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setPinMenu(null)}}
    document.addEventListener('pointerdown',close);document.addEventListener('keydown',escape,true)
    return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape,true)}
  },[pinMenu])
  const saved=()=>{
    setSaving(true)
    if(saveTimer.current!==null)window.clearTimeout(saveTimer.current)
    saveTimer.current=window.setTimeout(()=>{setSaving(false);saveTimer.current=null},450)
  }
  const change=(value:string,html='')=>{if(selected){onChange(selected.id,value,html);saved()}}
  const flag=(place:NotePlace)=><FlagImage code={getFlagCode(place)} width="24" height="17" alt=""/>
  const pick=(id:string)=>{onSelect(id);setPickerOpen(false);setPickerQuery('');setQuery('')}
  return <section className="records-panel" aria-label={text('Записи о странах','Country notes')}>
    <aside className="records-sidebar">
      <header><span><b>{text('Записи','Notes')}</b><small>{noted.length}</small><Check className="records-save-check" size={11} opacity={saving?0.35:1} aria-label={saving?text('Сохраняю…','Saving…'):text('Сохранено','Saved')}><title>{saving?text('Сохраняю…','Saving…'):text('Сохранено','Saved')}</title></Check></span><button type="button" onClick={()=>setPickerOpen(open=>!open)} aria-label={text('Новая запись','New note')} title={text('Новая запись','New note')} aria-expanded={pickerOpen}><Plus size={16}/></button></header>
      <label className="records-search"><Search size={13}/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder={text('Страна или текст…','Country or text…')} aria-label={text('Поиск записей','Search notes')}/></label>
      <div className="records-country-list">{filtered.map(place=><div className={`records-country${selected?.id===place.id?' is-active':''}${pinnedCountries.includes(place.id)?' is-pinned':''}`} key={place.id} data-note-place={place.id} onContextMenu={event=>{event.preventDefault();setPinMenu({id:place.id,x:Math.max(0,Math.min(event.clientX,window.innerWidth-190)),y:Math.max(0,Math.min(event.clientY,window.innerHeight-50))})}} onClick={()=>onSelect(place.id)} style={{'--record-category':getCategoryColor(place.category)} as CSSProperties}>
        <button type="button" className="records-country-select" aria-pressed={selected?.id===place.id}>{flag(place)}<span><span className="records-country-name"><b title={getLabel(place)}>{getLabel(place)}</b></span><small title={place.note}>{noteExcerpt(place.note||'')||text('Пустая запись','Empty note')}</small></span></button>
        <span className="records-country-actions"><button type="button" className="records-pin-button" aria-pressed={pinnedCountries.includes(place.id)} aria-label={pinnedCountries.includes(place.id)?text('Открепить страну','Unpin country'):text('Закрепить страну','Pin country')} title={pinnedCountries.includes(place.id)?text('Открепить страну','Unpin country'):text('Закрепить страну','Pin country')} onClick={event=>{event.stopPropagation();togglePin(place.id)}}><NotePinIcon size={12} filled={pinnedCountries.includes(place.id)}/></button><button type="button" onClick={event=>{event.stopPropagation();onLocate(place.id)}} title={text('Показать страну на карте','Show country on map')} aria-label={`${text('Показать страну на карте','Show country on map')}: ${getLabel(place)}`}><MapPin size={12}/></button><button type="button" className="records-favorite-button" aria-pressed={Boolean(place.favorite)} aria-label={place.favorite?text('Убрать из избранного','Remove from favorites'):text('Добавить в избранное','Add to favorites')} title={place.favorite?text('Убрать из избранного','Remove from favorites'):text('Добавить в избранное','Add to favorites')} onClick={event=>{event.stopPropagation();const icon=event.currentTarget.querySelector('svg');if(icon&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches)icon.animate([{transform:'scale(1)'},{transform:place.favorite?'scale(.65) rotate(-12deg)':'scale(1.45) rotate(12deg)'},{transform:'scale(1)'}],{duration:360,easing:'ease-out'});props.onToggleFavorite(place.id)}}><Star size={12} fill={place.favorite?'currentColor':'none'}/></button><button type="button" className="records-delete-button" title={text('Удалить запись','Delete note')} aria-label={`${text('Удалить запись','Delete note')}: ${getLabel(place)}`} onClick={event=>{event.stopPropagation();if(window.confirm(text(`Удалить запись о стране «${getLabel(place)}»? Страна останется в атласе.`,`Delete the note about ${getLabel(place)}? The country will remain in the atlas.`))){props.onDelete(place.id);saved()}}}><Trash2 size={12}/></button></span>
      </div>)}{!filtered.length&&<p className="records-list-empty">{noted.length?text('Записей не найдено','No matching notes'):text('Ваши записи появятся здесь','Your notes will appear here')}</p>}</div>

    </aside>
    {pinMenu&&createPortal(<div className={`records-pin-menu${props.lightMode?' is-light':''}`} role="menu" style={{left:pinMenu.x,top:pinMenu.y}}><button type="button" role="menuitem" onClick={()=>{togglePin(pinMenu.id);setPinMenu(null)}}>{pinnedCountries.includes(pinMenu.id)?text('Открепить страну','Unpin country'):text('Закрепить страну','Pin country')}</button></div>,document.body)}
    {pickerOpen&&<div className="records-picker" ref={picker} role="dialog" aria-label={text('Выбрать страну для записи','Choose a country to write about')} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setPickerOpen(false)}}}>
        <header><b>{text('Новая запись','New note')}</b><button type="button" onClick={()=>setPickerOpen(false)} aria-label={text('Закрыть','Close')}><X size={14}/></button></header>
        <input autoFocus value={pickerQuery} onChange={event=>setPickerQuery(event.target.value)} placeholder={text('Найти страну в атласе','Find a country in the atlas')} aria-label={text('Найти страну для записи','Find a country for a note')}/>
        <div>{candidates.map(place=><button key={place.id} type="button" onClick={()=>pick(place.id)}>{flag(place)}<span>{getLabel(place)}</span>{place.favorite&&<Star size={11} fill="currentColor"/>}</button>)}{!candidates.length&&<p>{text(places.length?'Страны не найдены':'Сначала добавьте страну в атлас',places.length?'No matching countries':'Add a country to the atlas first')}</p>}</div>
      </div>}
    {selected?<article className="records-document" data-editing-place={selected.id}>
      <Suspense fallback={<div className="records-list-empty">{text('Открываю редактор…','Opening editor…')}</div>}><RecordEditor key={selected.id} id={selected.id} note={selected.note||''} noteHtml={selected.noteHtml} language={language} lightMode={props.lightMode} focusMode={focusMode} setFocusMode={setFocusMode} onFindCountry={()=>setPickerOpen(open=>!open)} countryTabs={places.filter(place=>hasPlaceNote(place)||pinnedCountries.includes(place.id)||place.id===selected.id).sort((a,b)=>Number(pinnedCountries.includes(b.id))-Number(pinnedCountries.includes(a.id))||getLabel(a).localeCompare(getLabel(b),language)).map(place=>({id:place.id,name:getLabel(place),code:getFlagCode(place),pinned:pinnedCountries.includes(place.id)}))} onSelectCountry={onSelect} onTogglePin={togglePin} onChange={change}/></Suspense>
    </article>:<div className="records-empty"><NoteIcon size={30}/><h2>{text('Ваш блокнот путешествий','Your travel notebook')}</h2><p>{text('Выберите страну и сохраните мысли, планы или впечатления. Записи из карточек стран уже здесь.','Choose a country and capture thoughts, plans or impressions. Notes from country cards appear here too.')}</p><button type="button" onClick={()=>setPickerOpen(true)}><Plus size={14}/>{text('Начать запись','Start a note')}</button></div>}
  </section>
}
