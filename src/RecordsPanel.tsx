import { FlagImage } from './FlagImage'
import { NotePinIcon } from './NotePinIcon'
import { createPortal } from 'react-dom'
import { lazy, Suspense, useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { Check, MapPin, Plus, Star, Trash2, X } from 'lucide-react'
import { hasPlaceNote, noteExcerpt, type NotePlace } from './countryNotes'
import './records.css'
import { NoteIcon } from './NoteIcon'
import { useWorkspace } from './WorkspaceContext'
import { readWorkspaceJson } from './workspaceModel'
const RecordEditor=lazy(()=>import('./RecordEditor'))
const FLAG_RAIL_WIDTH=56
const SIDEBAR_MIN=190
const SIDEBAR_MAX=440
const COLLAPSE_AT=140
const HIDE_AT=16
const SIDEBAR_WIDTH_KEY='world-atlas-notes-sidebar-width'

type Props={places:NotePlace[];draft?:NotePlace;selectedId:string|null;focusRequest:{id:string}|null;onFocusHandled:(request:{id:string})=>void;language:'ru'|'en';getLabel:(place:NotePlace)=>string;getFlagCode:(place:NotePlace)=>string;getCategoryLabel:(category:string)=>string;getCategoryColor:(category:string)=>string;onSelect:(id:string)=>void;onChange:(id:string,note:string,html?:string)=>void;onToggleFavorite:(id:string)=>void;onDelete:(id:string)=>void;onLocate:(id:string)=>void;lightMode:boolean;isFullscreen:boolean;onToggleFullscreen:()=>void}

export default function RecordsPanel(props:Props) {
  const {places,draft,selectedId,focusRequest,onFocusHandled,language,getLabel,getFlagCode,getCategoryLabel,getCategoryColor,onSelect,onChange,onLocate}=props
  const text=(ru:string,en:string)=>language==='ru'?ru:en
  const {storage}=useWorkspace()
  const sidebarId=useId()
  const [sidebarWidth,setSidebarWidth]=useState<number|null>(()=>{
    const width=readWorkspaceJson<unknown>(storage,SIDEBAR_WIDTH_KEY,null)
    return typeof width==='number'&&(width===FLAG_RAIL_WIDTH||(width>=SIDEBAR_MIN&&width<=SIDEBAR_MAX))?width:null
  })
  const resize=useRef<AbortController|null>(null)
  useEffect(()=>()=>resize.current?.abort(),[])
  const collapsed=sidebarWidth!==null&&sidebarWidth<COLLAPSE_AT
  const saveSidebarWidth=(width:number|null)=>{
    setSidebarWidth(width)
    try { storage.setItem(SIDEBAR_WIDTH_KEY,JSON.stringify(width)) } catch {}
  }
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
  const [pickerOpen,setPickerOpen]=useState(false),[pickerQuery,setPickerQuery]=useState('')
  const picker=useRef<HTMLDivElement>(null)
  const noted = places.filter(hasPlaceNote)
  const selected = places.find(place => place.id === selectedId) ?? draft ?? noted[0] ?? null
  const visiblePlaces = draft ? [...places, draft] : places
  const focus = focusRequest?.id === selected?.id ? focusRequest : null
  useEffect(() => {
    if (focus) setPickerOpen(false)
  }, [focus])
  const finishSidebarResize=(width:number)=>{
    setFocusMode(Boolean(selected)&&width<=HIDE_AT)
    saveSidebarWidth(width<COLLAPSE_AT?FLAG_RAIL_WIDTH:Math.max(SIDEBAR_MIN,width))
  }
  const savedCountryCount=new Set(noted.map(place=>getFlagCode(place)||place.country.trim()||place.id)).size
  const search=(place:NotePlace,query:string)=>`${getLabel(place)} ${place.country} ${place.category} ${place.note}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  const byPinnedThenName=(a:NotePlace,b:NotePlace)=>Number(pinnedCountries.includes(b.id))-Number(pinnedCountries.includes(a.id))||getLabel(a).localeCompare(getLabel(b),language)
  const listed=visiblePlaces.filter(place=>hasPlaceNote(place)||pinnedCountries.includes(place.id)||place.id===selected?.id).sort(byPinnedThenName)
  const candidates=places.filter(place=>search(place,pickerQuery)).sort(byPinnedThenName)
  useEffect(()=>{
    if(!pickerOpen)return
    const outside=(event:PointerEvent)=>{if((event.target as HTMLElement).closest('.records-empty>button,[data-record-tool=country-search]'))return;if(!picker.current?.contains(event.target as Node))setPickerOpen(false)}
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
  const change=(value:string,html='')=>{if(selected)onChange(selected.id,value,html)}
  const flag=(place:NotePlace)=><FlagImage code={getFlagCode(place)} width="24" height="17" alt=""/>
  const pick=(id:string)=>{onSelect(id);setPickerOpen(false);setPickerQuery('')}
  const renderActions=(place:NotePlace)=>{
    if (place.id === draft?.id) return null
    const name=getLabel(place)
    const pinned=pinnedCountries.includes(place.id)
    const pinLabel=pinned?text('Открепить страну','Unpin country'):text('Закрепить страну','Pin country')
    const locateLabel=text('Показать страну на карте','Show country on map')
    const favoriteLabel=place.favorite?text('Убрать из избранного','Remove from favorites'):text('Добавить в избранное','Add to favorites')
    const deleteLabel=text('Удалить запись','Delete note')
    return <span className="records-country-actions">
      <button type="button" className="records-pin-button" aria-pressed={pinned} aria-label={pinLabel} title={pinLabel} onClick={event=>{event.stopPropagation();togglePin(place.id)}}><NotePinIcon size={12} filled={pinned}/></button>
      <button type="button" title={locateLabel} aria-label={`${locateLabel}: ${name}`} onClick={event=>{event.stopPropagation();setPickerOpen(false);onLocate(place.id)}}><MapPin size={12}/></button>
      <button type="button" className="records-favorite-button" aria-pressed={Boolean(place.favorite)} aria-label={favoriteLabel} title={favoriteLabel} onClick={event=>{
        event.stopPropagation()
        const icon=event.currentTarget.querySelector('svg')
        if(icon&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches)icon.animate([{transform:'scale(1)'},{transform:place.favorite?'scale(.65) rotate(-12deg)':'scale(1.45) rotate(12deg)'},{transform:'scale(1)'}],{duration:360,easing:'ease-out'})
        props.onToggleFavorite(place.id)
      }}><Star size={12} fill={place.favorite?'currentColor':'none'}/></button>
      {hasPlaceNote(place)&&<button type="button" className="records-delete-button" title={deleteLabel} aria-label={`${deleteLabel}: ${name}`} onClick={event=>{
        event.stopPropagation()
        if(window.confirm(text(`Удалить запись о стране «${name}»? Страна останется в атласе.`,`Delete the note about ${name}? The country will remain in the atlas.`)))props.onDelete(place.id)
      }}><Trash2 size={12}/></button>}
    </span>
  }
  return <section className="records-panel" data-sidebar-collapsed={collapsed}
    style={sidebarWidth===null?undefined:{'--records-sidebar-width':`${sidebarWidth}px`} as CSSProperties}
    aria-label={text('Записи о странах','Country notes')}>
    <aside className="records-sidebar" id={sidebarId}>
      <div className="records-country-list">{listed.map(place=><div className={`records-country${selected?.id===place.id?' is-active':''}${pinnedCountries.includes(place.id)?' is-pinned':''}`} key={place.id} data-note-place={place.id} onContextMenu={event=>{if(place.id===draft?.id)return;event.preventDefault();setPinMenu({id:place.id,x:Math.max(0,Math.min(event.clientX,window.innerWidth-190)),y:Math.max(0,Math.min(event.clientY,window.innerHeight-50))})}} onClick={()=>onSelect(place.id)} style={{'--record-category':getCategoryColor(place.category)} as CSSProperties}>
        <button type="button" className="records-country-select" aria-label={collapsed?getLabel(place):undefined} title={collapsed?getLabel(place):undefined} aria-pressed={selected?.id===place.id}>{flag(place)}<span className="records-country-copy"><span className="records-country-name"><b title={getLabel(place)}>{getLabel(place)}</b></span><small title={place.note}>{noteExcerpt(place.note||'')||text('Пустая запись','Empty note')}</small></span></button>
        {renderActions(place)}
      </div>)}{!listed.length&&<p className="records-list-empty">{text('Ваши записи появятся здесь','Your notes will appear here')}</p>}</div>
      <div className="records-sidebar-resizer" role="separator" tabIndex={0} aria-orientation="vertical" aria-controls={sidebarId}
        aria-label={text('Ширина списка заметок','Notes sidebar width')}
        aria-valuemin={selected?0:FLAG_RAIL_WIDTH} aria-valuemax={SIDEBAR_MAX} aria-valuenow={focusMode&&selected?0:sidebarWidth??260}
        title={text('Потяните, чтобы изменить ширину списка','Drag to resize the notes list')}
        onPointerDown={event=>{
          if(event.button!==0||resize.current)return
          const sidebar=event.currentTarget.parentElement!
          const {pointerId,clientX:startX}=event
          const startWidth=sidebar.offsetWidth
          const max=Math.min(SIDEBAR_MAX,Math.floor(sidebar.parentElement!.clientWidth*.55))
          let width=startWidth
          const controller=new AbortController()
          resize.current=controller
          const options={signal:controller.signal}
          window.addEventListener('pointermove',move=>{
            if(move.pointerId!==pointerId)return
            width=Math.round(Math.max(0,Math.min(max,startWidth+move.clientX-startX)))
            setSidebarWidth(Math.max(FLAG_RAIL_WIDTH,width))
            setFocusMode(Boolean(selected)&&width<=HIDE_AT)
          },options)
          const finish=(end:PointerEvent)=>{
            if(end.pointerId!==pointerId)return
            controller.abort()
            resize.current=null
            if(width!==startWidth)finishSidebarResize(width)
          }
          window.addEventListener('pointerup',finish,options)
          window.addEventListener('pointercancel',finish,options)
        }}
        onDoubleClick={()=>{setFocusMode(false);saveSidebarWidth(collapsed||focusMode?null:FLAG_RAIL_WIDTH)}}
        onKeyDown={event=>{
          const width=event.currentTarget.parentElement!.offsetWidth
          const step=24
          const next=event.key==='Home'?0:event.key==='End'?SIDEBAR_MAX:
            event.key==='ArrowLeft'?(width<=FLAG_RAIL_WIDTH?0:width-step<SIDEBAR_MIN?FLAG_RAIL_WIDTH:width-step):
            event.key==='ArrowRight'?(width===0?FLAG_RAIL_WIDTH:Math.min(SIDEBAR_MAX,Math.max(SIDEBAR_MIN,width+step))):null
          if(next===null)return
          event.preventDefault()
          finishSidebarResize(next)
        }}/>
    </aside>
    {pinMenu&&createPortal(<div className={`records-pin-menu${props.lightMode?' is-light':''}`} role="menu" style={{left:pinMenu.x,top:pinMenu.y}}><button type="button" role="menuitem" onClick={()=>{togglePin(pinMenu.id);setPinMenu(null)}}>{pinnedCountries.includes(pinMenu.id)?text('Открепить страну','Unpin country'):text('Закрепить страну','Pin country')}</button></div>,document.body)}
    {pickerOpen&&<div className="records-picker" ref={picker} role="dialog" aria-label={text('Выбрать страну для записи','Choose a country to write about')} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setPickerOpen(false)}}}>
        <header><b>{text('Новая запись','New note')}</b>
          <output className="records-picker-count" aria-label={text('Страны с сохранёнными заметками','Countries with saved notes')} title={text('Страны с сохранёнными заметками','Countries with saved notes')}><Check size={12} aria-hidden="true"/>{savedCountryCount}</output>
          <button type="button" onClick={()=>setPickerOpen(false)} aria-label={text('Закрыть','Close')}><X size={14}/></button>
        </header>
        <input autoFocus value={pickerQuery} onChange={event=>setPickerQuery(event.target.value)} placeholder={text('Найти страну в атласе','Find a country in the atlas')} aria-label={text('Найти страну для записи','Find a country for a note')}/>
        <div>{candidates.map(place=><div className="records-picker-row" key={place.id} data-note-place={place.id} style={{'--record-category':getCategoryColor(place.category)} as CSSProperties}>
          <button type="button" className="records-picker-select" onClick={()=>pick(place.id)}>{flag(place)}<span>{getLabel(place)}</span></button>
          {renderActions(place)}
        </div>)}{!candidates.length&&<p>{text(places.length?'Страны не найдены':'Сначала добавьте страну в атлас',places.length?'No matching countries':'Add a country to the atlas first')}</p>}</div>
      </div>}
    {selected?<article className="records-document" data-editing-place={selected.id}>
      <Suspense fallback={<div className="records-list-empty">{text('Открываю редактор…','Opening editor…')}</div>}><RecordEditor key={selected.id} id={selected.id} countryName={getLabel(selected)} focusRequest={focus} onFocusHandled={onFocusHandled} note={selected.note||''} noteHtml={selected.noteHtml} language={language} lightMode={props.lightMode} focusMode={focusMode} setFocusMode={setFocusMode} onFindCountry={()=>setPickerOpen(open=>!open)} countryTabs={visiblePlaces.filter(place=>hasPlaceNote(place)||pinnedCountries.includes(place.id)||place.id===selected.id).sort(byPinnedThenName).map(place=>({id:place.id,name:getLabel(place),code:getFlagCode(place),pinned:pinnedCountries.includes(place.id),canPin:place.id!==draft?.id}))} onSelectCountry={onSelect} onTogglePin={togglePin} onChange={change}/></Suspense>
    </article>:<div className="records-empty"><NoteIcon size={30}/><h2>{text('Ваш блокнот путешествий','Your travel notebook')}</h2><p>{text('Выберите страну и сохраните мысли, планы или впечатления. Записи из карточек стран уже здесь.','Choose a country and capture thoughts, plans or impressions. Notes from country cards appear here too.')}</p><button type="button" onClick={()=>setPickerOpen(true)}><Plus size={14}/>{text('Начать запись','Start a note')}</button></div>}
  </section>
}
