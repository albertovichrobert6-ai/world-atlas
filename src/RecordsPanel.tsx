import { FlagImage } from './FlagImage'
import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties } from 'react'
import { Check, MapPin, Plus, Search, Star, Trash2, X } from 'lucide-react'
import { hasPlaceNote, noteExcerpt, type NotePlace } from './countryNotes'
import './records.css'
import { NoteIcon } from './NoteIcon'
const RecordEditor=lazy(()=>import('./RecordEditor'))

type Props={places:NotePlace[];selectedId:string|null;language:'ru'|'en';getLabel:(place:NotePlace)=>string;getFlagCode:(place:NotePlace)=>string;getCategoryLabel:(category:string)=>string;getCategoryColor:(category:string)=>string;onSelect:(id:string)=>void;onChange:(id:string,note:string,html?:string)=>void;onDelete:(id:string)=>void;onLocate:(id:string)=>void;lightMode:boolean;isFullscreen:boolean;onToggleFullscreen:()=>void}

export default function RecordsPanel(props:Props) {
  const {places,selectedId,language,getLabel,getFlagCode,getCategoryLabel,getCategoryColor,onSelect,onChange,onLocate}=props
  const text=(ru:string,en:string)=>language==='ru'?ru:en
  const [query,setQuery]=useState(''),[pickerOpen,setPickerOpen]=useState(false),[pickerQuery,setPickerQuery]=useState(''),[saving,setSaving]=useState(false)
  const saveTimer=useRef<number|null>(null),picker=useRef<HTMLDivElement>(null)
  const noted=places.filter(hasPlaceNote),selected=places.find(place=>place.id===selectedId)||noted[0]||null
  const search=(place:NotePlace,query:string)=>`${getLabel(place)} ${place.country} ${place.category} ${place.note}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  const filtered=noted.filter(place=>search(place,query)).sort((a,b)=>getLabel(a).localeCompare(getLabel(b),language))
  const candidates=places.filter(place=>!hasPlaceNote(place)&&search(place,pickerQuery)).sort((a,b)=>getLabel(a).localeCompare(getLabel(b),language))
  useEffect(()=>()=>{if(saveTimer.current!==null)window.clearTimeout(saveTimer.current)},[])
  useEffect(()=>{
    if(!pickerOpen)return
    const outside=(event:PointerEvent)=>{if((event.target as HTMLElement).closest('.records-sidebar>header>button,.records-empty>button'))return;if(!picker.current?.contains(event.target as Node))setPickerOpen(false)}
    document.addEventListener('pointerdown',outside)
    return()=>document.removeEventListener('pointerdown',outside)
  },[pickerOpen])
  const saved=()=>{
    setSaving(true)
    if(saveTimer.current!==null)window.clearTimeout(saveTimer.current)
    saveTimer.current=window.setTimeout(()=>{setSaving(false);saveTimer.current=null},450)
  }
  const change=(value:string,html='')=>{if(selected){onChange(selected.id,value,html);saved()}}
  const flag=(place:NotePlace)=><FlagImage code={getFlagCode(place)} width="24" height="17" alt=""/>
  const pick=(id:string)=>{onSelect(id);setPickerOpen(false);setPickerQuery('');setQuery('')}
  const remove=(place:NotePlace)=>{if(window.confirm(text(`Удалить запись о стране «${getLabel(place)}»? Страна останется в атласе.`,`Delete the note about ${getLabel(place)}? The country will remain in the atlas.`))){props.onDelete(place.id);saved()}}
  return <section className="records-panel" aria-label={text('Записи о странах','Country notes')}>
    <aside className="records-sidebar">
      <header><span><NoteIcon size={16}/><b>{text('Записи','Notes')}</b><small>{noted.length}</small><Check className="records-save-check" size={11} opacity={saving?0.35:1} aria-label={saving?text('Сохраняю…','Saving…'):text('Сохранено','Saved')}><title>{saving?text('Сохраняю…','Saving…'):text('Сохранено','Saved')}</title></Check></span><button type="button" onClick={()=>setPickerOpen(open=>!open)} aria-label={text('Новая запись','New note')} title={text('Новая запись','New note')} aria-expanded={pickerOpen}><Plus size={16}/></button></header>
      <label className="records-search"><Search size={13}/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder={text('Страна или текст…','Country or text…')} aria-label={text('Поиск записей','Search notes')}/></label>
      <div className="records-country-list">{filtered.map(place=><div className={`records-country${selected?.id===place.id?' is-active':''}`} key={place.id} data-note-place={place.id} onClick={()=>onSelect(place.id)} style={{'--record-category':getCategoryColor(place.category)} as CSSProperties}>
        <button type="button" className="records-country-select" aria-pressed={selected?.id===place.id}>{flag(place)}<span><span className="records-country-name"><b title={getLabel(place)}>{getLabel(place)}</b>{place.favorite&&<Star className="records-country-star" size={9} fill="currentColor" aria-label={text('В избранном','Favorite')}><title>{getCategoryLabel(place.category)}</title></Star>}</span><small title={place.note}>{noteExcerpt(place.note||'')||text('Пустая запись','Empty note')}</small></span></button>
        <span className="records-country-actions"><button type="button" onClick={event=>{event.stopPropagation();onSelect(place.id)}} title={text('Открыть запись','Open note')} aria-label={`${text('Открыть запись','Open note')}: ${getLabel(place)}`}><NoteIcon size={12}/></button><button type="button" onClick={event=>{event.stopPropagation();onLocate(place.id)}} title={text('Показать страну на карте','Show country on map')} aria-label={`${text('Показать страну на карте','Show country on map')}: ${getLabel(place)}`}><MapPin size={12}/></button><button type="button" onClick={event=>{event.stopPropagation();remove(place)}} title={text('Удалить запись','Delete note')} aria-label={`${text('Удалить запись','Delete note')}: ${getLabel(place)}`}><Trash2 size={12}/></button></span>
      </div>)}{!filtered.length&&<p className="records-list-empty">{noted.length?text('Записей не найдено','No matching notes'):text('Ваши записи появятся здесь','Your notes will appear here')}</p>}</div>
      {pickerOpen&&<div className="records-picker" ref={picker} role="dialog" aria-label={text('Выбрать страну для записи','Choose a country to write about')} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setPickerOpen(false)}}}>
        <header><b>{text('Новая запись','New note')}</b><button type="button" onClick={()=>setPickerOpen(false)} aria-label={text('Закрыть','Close')}><X size={14}/></button></header>
        <input autoFocus value={pickerQuery} onChange={event=>setPickerQuery(event.target.value)} placeholder={text('Найти страну в атласе','Find a country in the atlas')} aria-label={text('Найти страну для записи','Find a country for a note')}/>
        <div>{candidates.map(place=><button key={place.id} type="button" onClick={()=>pick(place.id)}>{flag(place)}<span>{getLabel(place)}</span>{place.favorite&&<Star size={11} fill="currentColor"/>}</button>)}{!candidates.length&&<p>{text(places.length?'У всех найденных стран уже есть записи':'Сначала добавьте страну в атлас',places.length?'All matching countries already have notes':'Add a country to the atlas first')}</p>}</div>
      </div>}
    </aside>
    {selected?<article className="records-document" data-editing-place={selected.id}>
      <Suspense fallback={<div className="records-list-empty">{text('Открываю редактор…','Opening editor…')}</div>}><RecordEditor key={selected.id} id={selected.id} note={selected.note||''} noteHtml={selected.noteHtml} language={language} lightMode={props.lightMode} isFullscreen={props.isFullscreen} onToggleFullscreen={props.onToggleFullscreen} onChange={change}/></Suspense>
    </article>:<div className="records-empty"><NoteIcon size={30}/><h2>{text('Ваш блокнот путешествий','Your travel notebook')}</h2><p>{text('Выберите страну и сохраните мысли, планы или впечатления. Записи из карточек стран уже здесь.','Choose a country and capture thoughts, plans or impressions. Notes from country cards appear here too.')}</p><button type="button" onClick={()=>setPickerOpen(true)}><Plus size={14}/>{text('Начать запись','Start a note')}</button></div>}
  </section>
}
