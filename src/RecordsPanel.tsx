import { translator } from './translate'
import { type Language } from './language'
import { FlagImage } from './FlagImage'
import { NotePinIcon } from './NotePinIcon'
import { createPortal } from 'react-dom'
import { useEffect, useLayoutEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { Columns2, Rows2, GripVertical, Check, Maximize2, Minimize2, MapPin, Plus, Star, Trash2, X } from 'lucide-react'
import { hasPlaceNote, noteExcerpt, type NotePlace } from './countryNotes'
import './records.css'
import { NoteIcon } from './NoteIcon'
import { useWorkspace } from './WorkspaceContext'
import { readWorkspaceJson } from './workspaceModel'
import { useNotePanes, type PaneLayout } from './useNotePanes'
import RecordEditor, { type ToolbarCountryAnchor, type ToolbarPlacement } from './RecordEditor'
const SPLIT_KEY='world-atlas-note-panes'
const FLAG_RAIL_WIDTH=56
const SIDEBAR_MIN=190
const SIDEBAR_MAX=440
const COLLAPSE_AT=140
const HIDE_AT=16
const SIDEBAR_WIDTH_KEY='world-atlas-notes-sidebar-width'
const PICKER_NOTES_ONLY_KEY='world-atlas-notes-picker-notes-only'

type Props={noteDock:HTMLDivElement|null;headerHidden:boolean;setHeaderHidden:(hidden:boolean)=>void;places:NotePlace[];draft?:NotePlace;selectedId:string|null;focusRequest:{id:string}|null;onFocusHandled:(request:{id:string})=>void;language:Language;getLabel:(place:NotePlace)=>string;getFlagCode:(place:NotePlace)=>string;getCategoryLabel:(category:string)=>string;getCategoryColor:(category:string)=>string;onSelect:(id:string)=>void;onChange:(id:string,note:string,html?:string)=>void;onToggleFavorite:(id:string)=>void;onDelete:(id:string)=>void;onLocate:(id:string)=>void;lightMode:boolean;isFullscreen:boolean;onToggleFullscreen:()=>void}

export default function RecordsPanel(props:Props) {
  const {places,draft,selectedId,focusRequest,onFocusHandled,language,getLabel,getFlagCode,getCategoryLabel,getCategoryColor,onSelect,onChange,onLocate}=props
  const text=translator(language)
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
  const [focusMode,setSidebarHidden]=useState(()=>readWorkspaceJson(storage,'world-atlas-notes-sidebar-hidden',false))
  const setFocusMode=(hidden:boolean)=>{
    setSidebarHidden(hidden)
    try { storage.setItem('world-atlas-notes-sidebar-hidden',JSON.stringify(hidden)) } catch {}
  }
  const panelRef=useRef<HTMLElement>(null)
  useEffect(()=>{
    const panel=panelRef.current
    if(!panel)return
    const scrollOverMenu=(event:WheelEvent)=>{
      if(event.ctrlKey||event.metaKey||!event.cancelable||event.defaultPrevented||!event.deltaY)return
      const menu=(event.target as Element).closest('.record-pane-actions')
      const editor=menu?.closest('.records-document')?.querySelector<HTMLElement>('.record-editor-content')
      if(!editor||editor.clientHeight===0)return
      const previous=editor.scrollTop
      const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?editor.clientHeight:1)
      editor.scrollTop+=delta
      if(editor.scrollTop!==previous)event.preventDefault()
    }
    panel.addEventListener('wheel',scrollOverMenu,{passive:false})
    return()=>panel.removeEventListener('wheel',scrollOverMenu)
  },[])
  const [pickerMode,setPickerMode]=useState<'select'|'split'|null>(null)
  const [pickerNotesOnly,setPickerNotesOnly]=useState(()=>readWorkspaceJson<unknown>(storage,PICKER_NOTES_ONLY_KEY,false)===true)
  const pickerList=useRef<HTMLDivElement>(null)
  const togglePickerFilter=()=>{
    const notesOnly=!pickerNotesOnly
    setPickerNotesOnly(notesOnly)
    if(pickerList.current)pickerList.current.scrollTop=0
    try { storage.setItem(PICKER_NOTES_ONLY_KEY,JSON.stringify(notesOnly)) } catch {}
  }
  const pickerOpen=pickerMode!==null
  const setPickerOpen=(open:boolean)=>setPickerMode(open?'select':null)
  const [pickerQuery,setPickerQuery]=useState('')
  const picker=useRef<HTMLDivElement>(null)
  const noted = places.filter(hasPlaceNote)
  const selected = places.find(place => place.id === selectedId) ?? draft ?? noted[0] ?? null
  const visiblePlaces = draft ? [...places, draft] : places
  const [layout]=useState(()=>readWorkspaceJson<PaneLayout>(storage,SPLIT_KEY,{}))
  const [panes,setPanes]=useState<string[]>(()=>{
    if(!Array.isArray(layout.ids)||!layout.ids.includes(selected?.id))return []
    return [...new Set(layout.ids.filter((id):id is string=>typeof id==='string'))].slice(0,4)
  })
  const [toolbarPlacement,setToolbarPlacement]=useState<ToolbarPlacement>(()=>{
    const saved=readWorkspaceJson<unknown>(storage,'world-atlas-note-toolbar',false)
    if(saved==='left'||saved==='right')return saved
    return saved===true||saved==='header'?'header':'top'
  })
  const placement=toolbarPlacement==='header'&&props.headerHidden?'top':toolbarPlacement
  const toolbarAtSide=placement==='left'||placement==='right'
  const moveToolbar=(next:ToolbarPlacement)=>{
    if(next==='header'&&props.headerHidden)props.setHeaderHidden(false)
    try{storage.setItem('world-atlas-note-toolbar',JSON.stringify(next))}catch{}
    setToolbarPlacement(next)
  }
  const [toolHost,setToolHost]=useState<HTMLDivElement|null>(null)
  const toolbarCountryAnchor=useRef<ToolbarCountryAnchor|null>(null)
  const [noteSolo,setSolo]=useState(false)
  const [canvasOwnsFullscreen,setCanvasOwnsFullscreen]=useState(false)
  const solo=noteSolo||(props.isFullscreen&&canvasOwnsFullscreen)
  useEffect(()=>{
    if(!props.isFullscreen)setCanvasOwnsFullscreen(false)
  },[props.isFullscreen])
  const active=selected?.id
  const countryList=useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{
    if(countryList.current)countryList.current.scrollTop=0
  },[active])
  const [previous,setPrevious]=useState(active)
  // A map selection replaces the active pane. An already open country only gains focus.
  const available=new Map(visiblePlaces.map(place=>[place.id,place]))
  const openIds=panes.filter(id=>available.has(id))
  if(active&&!openIds.includes(active)){
    const index=previous?openIds.indexOf(previous):-1
    if(index>=0)openIds[index]=active
    else openIds.splice(0,1,active)
  }
  if(previous!==active||openIds.length!==panes.length||openIds.some((id,i)=>id!==panes[i])){
    if(openIds.length<2)setSolo(false)
    setPrevious(active)
    setPanes(openIds)
  }
  const documents=openIds.map(id=>available.get(id)!)
  const split=documents.length>1
  const canvasFullscreen=props.isFullscreen&&(!split||solo)
  const toggleCanvasFullscreen=()=>{
    if(!props.isFullscreen){
      setCanvasOwnsFullscreen(true)
      props.onToggleFullscreen()
    }else if(canvasOwnsFullscreen||!split){
      props.onToggleFullscreen()
    }else{
      setSolo(!solo)
    }
  }
  const {rows,sizes,tree,grid,gridStyle,position,handle,drag,toggle,dividers,suppressClick,closeSlot}=useNotePanes(layout,openIds,solo,setPanes,language,onSelect)
  useEffect(()=>{
    try{
      if(panes.length>1)storage.setItem(SPLIT_KEY,JSON.stringify({ids:panes,rows,sizes,tree}))
      else storage.removeItem(SPLIT_KEY)
    }catch{}
  },[panes,rows,sizes,tree,storage])
  const canSplit=documents.length<4&&places.some(place=>!openIds.includes(place.id))
  const closePane=(id:string)=>{
    const remaining=openIds.filter(key=>key!==id)
    setSolo(false)
    closeSlot(openIds.indexOf(id))
    setPanes(remaining)
    if(id===active)onSelect(remaining[Math.max(0,openIds.indexOf(id)-1)])
  }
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
  const listed=visiblePlaces.filter(place=>hasPlaceNote(place)||pinnedCountries.includes(place.id)||openIds.includes(place.id))
    .sort((a,b)=>Number(b.id===active)-Number(a.id===active)||byPinnedThenName(a,b))
  const toolbarCountries=toolbarAtSide?[...listed].sort(byPinnedThenName):listed
  const candidates=places.filter(place=>(pickerMode!=='split'||!openIds.includes(place.id))&&
    (!pickerNotesOnly||hasPlaceNote(place))&&search(place,pickerQuery))
    .sort((a,b)=>Number(hasPlaceNote(b))-Number(hasPlaceNote(a))||byPinnedThenName(a,b))
  const pickerFilterLabel=pickerNotesOnly?text('Показать все страны','Show all countries'):text('Показать только страны с записями','Show only countries with notes')
  useEffect(()=>{
    if(!pickerOpen)return
    const outside=(event:PointerEvent)=>{if((event.target as HTMLElement).closest('.records-empty>button,[data-record-tool=country-search],[data-record-tool=split]'))return;if(!picker.current?.contains(event.target as Node))setPickerOpen(false)}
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
  const flag=(place:NotePlace)=><FlagImage code={getFlagCode(place)} width={24} alt=""/>
  const pick=(id:string)=>{
    if(pickerMode==='split'&&canSplit&&!openIds.includes(id)){setPanes([...openIds,id]);setSolo(false)}
    onSelect(id);setPickerOpen(false);setPickerQuery('')}
  const paneActions=(place:NotePlace)=>{
    const name=getLabel(place)
    const restore=solo&&place.id===active
    const direction=rows?text('Разделить на столбцы','Split into columns'):text('Разделить на строки','Split into rows')
    const expand=restore?text('Вернуть разделение','Restore split'):text('Развернуть запись','Expand note')
    return <span className="record-pane-actions" role="group" aria-label={name}
      onClick={event=>event.stopPropagation()}>
      <FlagImage className="record-pane-flag" code={getFlagCode(place)} width={14} alt="" hideTooltip/>
      {!solo&&<span className="record-pane-grip" {...handle(place.id)}
        title={text('Перетащите запись «{0}», чтобы поменять местами','Drag {0} to swap panes',name)}>
        <GripVertical size={14}/>
      </span>}
      {!solo&&<button type="button" onClick={toggle} title={direction} aria-label={direction}>
        {rows?<Columns2 size={12}/>:<Rows2 size={12}/>}
      </button>}
      <button type="button" aria-pressed={restore} aria-label={expand} title={expand}
        onClick={()=>{
          if(restore&&canvasOwnsFullscreen){toggleCanvasFullscreen();return}
          if(place.id!==active)onSelect(place.id)
          setSolo(!restore)
        }}>
        {restore?<Minimize2 size={12}/>:<Maximize2 size={12}/>}
      </button>
      <button type="button" aria-label={text('Закрыть панель: {0}','Close pane: {0}',name)}
        title={text('Закрыть панель','Close pane')} onClick={()=>closePane(place.id)}><X size={13}/></button>
    </span>
  }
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
        if(window.confirm(text("Удалить запись о стране «{0}»? Страна останется в атласе.", "Delete the note about {0}? The country will remain in the atlas.", name)))props.onDelete(place.id)
      }}><Trash2 size={12}/></button>}
    </span>
  }
  return <section ref={panelRef} className="records-panel" data-sidebar-collapsed={collapsed}
    style={sidebarWidth===null?undefined:{'--records-sidebar-width':`${sidebarWidth}px`} as CSSProperties}
    aria-label={text('Записи о странах','Country notes')}>
    <aside className="records-sidebar" id={sidebarId}>
      <div className="records-country-list" ref={countryList}>{listed.map(place=><div className={`records-country${selected?.id===place.id?' is-active':''}${pinnedCountries.includes(place.id)?' is-pinned':''}`} key={place.id} data-note-place={place.id} onContextMenu={event=>{if(place.id===draft?.id)return;event.preventDefault();setPinMenu({id:place.id,x:Math.max(0,Math.min(event.clientX,window.innerWidth-190)),y:Math.max(0,Math.min(event.clientY,window.innerHeight-50))})}} onClick={()=>onSelect(place.id)} style={{'--record-category':getCategoryColor(place.category)} as CSSProperties}>
        <button type="button" className="records-country-select" {...handle(place.id,true)}
          onDragStart={event=>event.preventDefault()}
          onClickCapture={event=>{if(event.detail&&suppressClick.current){event.stopPropagation();suppressClick.current=false}}}
          data-dragging={drag?.from===place.id} aria-label={collapsed?getLabel(place):undefined} title={collapsed?getLabel(place):undefined} aria-pressed={selected?.id===place.id}>
          {flag(place)}
          <span className="records-country-copy">
            <span className="records-country-name"><b title={getLabel(place)}>{getLabel(place)}</b></span>
            <span className="records-country-summary">
              <small title={place.note}>{noteExcerpt(place.note||'')||text('Пустая запись','Empty note')}</small>
              {openIds.includes(place.id)&&<span id={`${sidebarId}-count-${place.id}`} className="records-country-count-slot"/>}
            </span>
          </span>
        </button>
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
            setSidebarHidden(Boolean(selected)&&width<=HIDE_AT)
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
        <header><b>{pickerMode==='split'?text('Открыть рядом','Open side by side'):text('Новая запись','New note')}</b>
          <button type="button" className="records-picker-count" aria-pressed={pickerNotesOnly}
            aria-label={text('Только страны с записями','Only countries with notes')} title={pickerFilterLabel}
            onClick={togglePickerFilter}>
            <Check size={12} aria-hidden="true"/>{savedCountryCount}
          </button>
          <button type="button" onClick={()=>setPickerOpen(false)} aria-label={text('Закрыть','Close')}><X size={14}/></button>
        </header>
        <input autoFocus value={pickerQuery} onChange={event=>setPickerQuery(event.target.value)} placeholder={text('Найти страну в атласе','Find a country in the atlas')} aria-label={text('Найти страну для записи','Find a country for a note')}/>
        <div ref={pickerList}>{candidates.map(place=><div className="records-picker-row" key={place.id} data-note-place={place.id} style={{'--record-category':getCategoryColor(place.category)} as CSSProperties}>
          <button type="button" className="records-picker-select" onClick={()=>pick(place.id)}>{flag(place)}<span>{getLabel(place)}</span></button>
          {renderActions(place)}
        </div>)}{!candidates.length&&<p>{pickerNotesOnly
          ?text('Нет подходящих стран с записями','No matching countries with notes')
          :text(places.length?'Страны не найдены':'Сначала добавьте страну в атлас',places.length?'No matching countries':'Add a country to the atlas first')}</p>}</div>
      </div>}
    {selected?<div className="records-workspace" data-toolbar-placement={placement}>
      <div className="record-shared-tools" ref={setToolHost} hidden={placement==='header'||(!split&&!toolbarAtSide)}/>
      <div className="records-panes">
        <div className="records-grid" ref={grid} style={gridStyle} data-count={solo?1:documents.length} data-solo={solo} data-rows={rows} data-dragging={!!drag}>
          {documents.map((place,index)=>{
            const current=place.id===active
            const activate=()=>{if(!current)onSelect(place.id)}
            const name=getLabel(place)
            return <article className="records-document" key={place.id} data-editing-place={place.id}
              style={position(index)} data-source={drag?.from===place.id} data-target={drag?.to===place.id&&drag.from!==place.id} data-edge={drag?.edge}
              data-current={current} aria-label={name} onPointerDownCapture={activate} onFocusCapture={activate}
              onPointerMove={event=>{
                if(!split||event.buttons||!event.currentTarget.contains(event.target as Node))return
                const pane=event.currentTarget
                const rect=pane.getBoundingClientRect()
                const footer=pane.querySelector('.note-canvas>footer')
                const bottom=(footer?.getBoundingClientRect().top??rect.bottom)-event.clientY
                pane.toggleAttribute('data-corner',rect.right-event.clientX<132&&bottom>=0&&bottom<44)
              }}
              onPointerLeave={event=>event.currentTarget.removeAttribute('data-corner')}>
              {split&&paneActions(place)}
              <RecordEditor id={place.id} countryName={name} focusRequest={current?focus:null}
                countSlotId={`${sidebarId}-count-${place.id}`}
                onFocusHandled={onFocusHandled} note={place.note||''} noteHtml={place.noteHtml}
                language={language} lightMode={props.lightMode} focusMode={focusMode} setFocusMode={setFocusMode}
                active={current} split={split} toolHost={placement==='header'?props.noteDock:toolHost}
                canvasFullscreen={canvasFullscreen} onToggleCanvasFullscreen={toggleCanvasFullscreen}
                toolbarPlacement={placement} moveToolbar={moveToolbar} canSplit={canSplit}
                showCountryTabs={focusMode||collapsed} headerHidden={props.headerHidden}
                onToggleHeader={()=>props.setHeaderHidden(!props.headerHidden)}
                onSplit={()=>{setPickerQuery('');setPickerMode(pickerMode==='split'?null:'split')}}
                onFindCountry={()=>{setPickerQuery('');setPickerMode(pickerMode==='select'?null:'select')}}
                toolbarCountryAnchor={toolbarCountryAnchor}
                countryTabs={toolbarCountries.map(item=>({id:item.id,name:getLabel(item),code:getFlagCode(item),pinned:pinnedCountries.includes(item.id),canPin:item.id!==draft?.id}))}
                onSelectCountry={onSelect} onTogglePin={togglePin} onChange={(note,html)=>onChange(place.id,note,html)}/>
            </article>
          })}
          {dividers}
        </div>
      </div>
    </div>:<div className="records-empty"><NoteIcon size={30}/><h2>{text('Ваш блокнот путешествий','Your travel notebook')}</h2><p>{text('Выберите страну и сохраните мысли, планы или впечатления. Записи из карточек стран уже здесь.','Choose a country and capture thoughts, plans or impressions. Notes from country cards appear here too.')}</p><button type="button" onClick={()=>setPickerOpen(true)}><Plus size={14}/>{text('Начать запись','Start a note')}</button></div>}
  </section>
}
