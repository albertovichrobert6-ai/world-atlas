import { cachedCountryProfile, restoreCountryProfile, refreshCountryProfile } from './countryProfileCache'
import { FlagImage } from './FlagImage'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react'
import { Check, ChevronDown, CircleCheck, CirclePlus, ExternalLink, Star, X } from 'lucide-react'
import type { CountryProfile } from './countryProfile'
import { useWorkspace } from './WorkspaceContext'
import './country-sheet.css'

export type CountryMark = {
  id?: string
  category: string
  score: number
  note: string
  noteHtml?: string
  noteTitle?: string
  favorite?: boolean
}

type CardMode = 'mini' | 'compact' | 'full'
type SheetLayout = { x:number; y:number; sizes:Partial<Record<CardMode,{width:number;height:number}>> }
const layoutKey = 'world-atlas-country-sheet-layout'
const validDimension = (value:unknown):value is number => typeof value === 'number' && Number.isFinite(value)
function readSheetLayout(storage:{getItem:(key:string)=>string|null}):SheetLayout {
  try {
    const value=JSON.parse(storage.getItem(layoutKey)||'null')
    const sizes:SheetLayout['sizes']={}
    for(const mode of ['mini','compact','full'] as const){const size=value?.sizes?.[mode];if(validDimension(size?.width)&&validDimension(size?.height)&&size.width>=300&&size.height>=110)sizes[mode]={width:size.width,height:size.height}}
    return {x:validDimension(value?.x)?value.x:14,y:validDimension(value?.y)?value.y:70,sizes}
  } catch { return {x:14,y:70,sizes:{}} }
}
type MarkFeedback = { id: number; kind: 'added' | 'removed'; message: string }

type Props = {
  code: string
  name: string
  language: 'ru' | 'en'
  saved?: CountryMark
  defaultCategory: string
  categories: string[]
  categoryLabel: (value: string) => string
  getCategoryColor: (value: string) => string
  sheetRef: RefObject<HTMLElement | null>
  onClose: () => void
  onCommit: (value: CountryMark) => void
  onFavorite: () => void
  onRemove: () => void
  renderRating: (score: number, onChange: (value: number) => void) => ReactNode
}

export default function CountrySheet({
  code, name, language, saved, defaultCategory, categories, categoryLabel,
  getCategoryColor, sheetRef, onClose, onCommit, onFavorite, onRemove, renderRating,
}: Props) {
  const { storage } = useWorkspace()
  const text = (ru: string, en: string) => language === 'ru' ? ru : en
  const locale = language === 'ru' ? 'ru-RU' : 'en-US'
  const [mark, setMark] = useState<CountryMark>(() => saved || {
    category: defaultCategory, score: 5, note: '', favorite: false,
  })
  const [profile, setProfile] = useState<CountryProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [retry, setRetry] = useState(0)
  const [chosenMode, setChosenMode] = useState<CardMode | null>(() => {
    try {
      const value = storage.getItem('world-atlas-country-card-mode')
      return value === 'mini' || value === 'compact' || value === 'full' ? value : null
    } catch { return null }
  })
  const [categoryOpen, setCategoryOpen] = useState(false)
  const [layout,setLayout] = useState<SheetLayout>(()=>readSheetLayout(storage))
  const [viewport,setViewport] = useState({width:window.innerWidth,height:window.innerHeight})
  const [sheetHeight,setSheetHeight] = useState(0)
  const [interaction,setInteraction] = useState<'move'|'resize'|null>(null)
  const interactionCleanup = useRef<(()=>void)|null>(null)
  const [sourceOpen, setSourceOpen] = useState(false)
  const [summaryOpen, setSummaryOpen] = useState(false)
  const [summaryClipped,setSummaryClipped] = useState(false)
  const summaryNode=useRef<HTMLParagraphElement>(null)
  const [feedback, setFeedback] = useState<MarkFeedback | null>(null)
  const [favoriteFeedback, setFavoriteFeedback] = useState(0)
  const feedbackSequence = useRef(0)
  const lastSavedId = useRef(saved?.id)
  const categoryMenu = useRef<HTMLDivElement>(null)
  const categoryTrigger = useRef<HTMLButtonElement>(null)
  const mode = chosenMode || (viewport.height<350?'mini':viewport.height<530?'compact':'full')
  const changeMode=(nextMode:CardMode)=>{
    setCategoryOpen(false)
    setChosenMode(nextMode)
    try { storage.setItem('world-atlas-country-card-mode',nextMode) } catch {}
  }

  useEffect(()=>()=>interactionCleanup.current?.(),[])
  useLayoutEffect(()=>{
    const sheet=sheetRef.current,map=sheet?.closest('.app')?.querySelector('.map')
    if(!sheet||!map)return
    const update=()=>{const mapRect=map.getBoundingClientRect(),height=sheet.getBoundingClientRect().height;if(mapRect.width>0&&mapRect.height>0)setViewport(old=>old.width===mapRect.width&&old.height===mapRect.height?old:{width:mapRect.width,height:mapRect.height});setSheetHeight(old=>Math.abs(old-height)<.5?old:height)}
    const observer=new ResizeObserver(update);observer.observe(map);observer.observe(sheet);update()
    return()=>observer.disconnect()
  },[sheetRef])

  const width=Math.min(layout.sizes[mode]?.width ?? (mode==='full'?440:mode==='compact'?370:350),Math.max(1,viewport.width-16))
  const left=Math.max(0,Math.min(layout.x,viewport.width-width))
  const top=Math.max(0,Math.min(layout.y,Math.max(0,viewport.height-Math.min(sheetHeight||120,viewport.height))))
  const maxHeight=Math.max(1,viewport.height-top-8)

  const beginInteraction=(kind:'move'|'resize',event:ReactPointerEvent<HTMLElement>)=>{
    if(event.button!==0 || (kind==='move'&&(event.target as Element).closest('button,input,textarea,select,a')))return
    const sheet=sheetRef.current,map=sheet?.closest('.app')?.querySelector('.map'),app=sheet?.closest('.app')
    if(!sheet||!map||!app)return
    event.preventDefault();event.stopPropagation();interactionCleanup.current?.()
    const rect=sheet.getBoundingClientRect(),appRect=app.getBoundingClientRect(),mapRect=map.getBoundingClientRect(),pointer=event.pointerId,startX=event.clientX,startY=event.clientY
    const start={x:rect.left-appRect.left,y:rect.top-appRect.top,width:rect.width,height:rect.height}
    let next:SheetLayout=layout
    setInteraction(kind)
    const move=(e:PointerEvent)=>{if(e.pointerId!==pointer)return;const dx=e.clientX-startX,dy=e.clientY-startY
      if(kind==='move')next={...layout,x:Math.max(0,Math.min(mapRect.width-start.width,start.x+dx)),y:Math.max(0,Math.min(mapRect.height-start.height,start.y+dy))}
      else next={...layout,x:start.x,y:start.y,sizes:{...layout.sizes,[mode]:{width:Math.max(Math.min(300,mapRect.width-start.x),Math.min(mapRect.width-start.x,start.width+dx)),height:Math.max(Math.min(110,mapRect.height-start.y),Math.min(mapRect.height-start.y,start.height+dy))}}}
      setLayout(next)
    }
    const cleanup=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',finish);window.removeEventListener('pointercancel',finish);interactionCleanup.current=null}
    const finish=(e:PointerEvent)=>{
      if(e.pointerId!==pointer)return
      cleanup();setInteraction(null)
      try{storage.setItem(layoutKey,JSON.stringify(next))}catch{}
    }
    interactionCleanup.current=cleanup;window.addEventListener('pointermove',move);window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',finish)
  }

  useEffect(() => {
    if (saved) {
      setMark(saved)
    } else if (lastSavedId.current) {
      setMark({ category: defaultCategory, score: 5, note: '', favorite: false })
      setFavoriteFeedback(0)
    }
    lastSavedId.current = saved?.id
  }, [saved, defaultCategory])

  useEffect(() => {
    if (!feedback) return
    const timer = window.setTimeout(() => setFeedback(null), 2200)
    return () => window.clearTimeout(timer)
  }, [feedback])

  useLayoutEffect(() => {
    const sheet = sheetRef.current
    const map = sheet?.closest('.app')?.querySelector('.map')
    const header = sheet?.querySelector('.country-sheet-head')
    if (!map || !sheet) return

    const update = () => {
      if (header) {
        sheet.style.setProperty('--country-head-height', header.getBoundingClientRect().height + 'px')
      }
    }
    const observer = new ResizeObserver(update)
    observer.observe(map)
    if (header) observer.observe(header)
    update()
    return () => observer.disconnect()
  }, [sheetRef])

  useLayoutEffect(()=>{
    const paragraph=summaryNode.current
    if(!paragraph||summaryOpen)return
    const measure=()=>setSummaryClipped(paragraph.scrollHeight>paragraph.clientHeight+1)
    const observer=new ResizeObserver(measure)
    observer.observe(paragraph)
    measure()
    return ()=>observer.disconnect()
  },[mode,profile?.summary,summaryOpen])


  useEffect(() => {
    if (!code) return
    let active = true, received = false
    const cached = cachedCountryProfile(code, language)
    setProfile(cached)
    setLoading(!cached)
    void restoreCountryProfile(code, language).then(value => {
      if (active && !received && value) { setProfile(value); setLoading(false) }
    }).catch(() => {})
    void refreshCountryProfile(code, language, Boolean(retry)).then(value => {
      received = true
      if (active) setProfile(value)
    }).catch(() => {}).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [code, language, retry])

  useEffect(() => {
    if (!categoryOpen) return
    const outside = (event: PointerEvent) => {
      const target = event.target as Element
      if (!categoryMenu.current?.contains(target) && !target.closest('[data-country-category-trigger]')) {
        setCategoryOpen(false)
      }
    }
    document.addEventListener('pointerdown', outside)
    const frame = requestAnimationFrame(() => {
      const menu = categoryMenu.current
      const selected = menu?.querySelector<HTMLButtonElement>('[aria-selected=true]')
      const first = menu?.querySelector<HTMLButtonElement>('[role=option]')
      const focusTarget = selected || first
      focusTarget?.focus()
    })
    return () => {
      document.removeEventListener('pointerdown', outside)
      cancelAnimationFrame(frame)
    }
  }, [categoryOpen])

  const changed = (patch: Partial<CountryMark>): CountryMark => ({
    ...mark,
    ...('note' in patch && patch.note !== mark.note ? { noteHtml: '' } : {}),
    ...patch,
  })

  const update = (patch: Partial<CountryMark>) => {
    const next = changed(patch)
    setMark(next)
    if (saved) onCommit(next)
  }

  const showFeedback = (kind: MarkFeedback['kind'], message: string) => {
    feedbackSequence.current += 1
    setFeedback({ id: feedbackSequence.current, kind, message })
  }

  const chooseCategory = (category: string) => {
    const next = changed({ category })
    onCommit(next)
    setMark(next)
    setCategoryOpen(false)
    showFeedback('added', saved
      ? text('Категория изменена', 'Category updated')
      : text('Отметка добавлена', 'Mark added'))
    categoryTrigger.current?.focus()
  }

  const removeMark = () => {
    if (!saved) return
    onRemove()
    setCategoryOpen(false)
    showFeedback('removed', text('Отметка удалена', 'Mark removed'))
  }

  const toggleFavorite = () => {
    const next = changed({ favorite: !mark.favorite })
    if (saved) onFavorite()
    else {
      onCommit(next)
      showFeedback('added', text('Отметка добавлена', 'Mark added'))
    }
    setMark(next)
    setFavoriteFeedback(count => count + 1)
  }

  const number = (value: number) => value.toLocaleString(locale, { maximumFractionDigits: 1 })
  const compactNumber = (value: number) => value.toLocaleString(locale, {
    notation: 'compact', maximumFractionDigits: 1,
  })
  const categoryAction = saved
    ? text('Изменить категорию отметки', 'Change mark category')
    : text('Добавить страну в отметки', 'Add country to a category')

  return <aside
    ref={sheetRef}
    className={`country-sheet${interaction==='move'?' is-moving':interaction==='resize'?' is-resizing':''}`}
    data-mode={mode}
    style={{ '--country-category': getCategoryColor(mark.category),left,top,width,height:layout.sizes[mode]&&Math.min(layout.sizes[mode]!.height,mode==='mini'?110:mode==='compact'?200:Infinity),maxHeight } as CSSProperties}
    aria-label={text('Карточка страны', 'Country details')}
    onKeyDown={event => {
      if (event.key === 'Escape' && categoryOpen) {
        event.preventDefault()
        event.stopPropagation()
        setCategoryOpen(false)
        categoryTrigger.current?.focus()
      }
    }}
  >
    <header className="country-sheet-head" onPointerDown={event=>beginInteraction('move',event)}>
      {code&&<FlagImage code={code} alt="" width="30" height="21"/>}
      <h2 title={name}>{name}</h2>
      <div className="country-head-actions">
        <button
          ref={categoryTrigger}
          type="button"
          className={'country-category-add' + (saved ? ' is-saved' : '')}
          data-feedback={feedback?.kind}
          data-country-category-trigger
          aria-pressed={Boolean(saved)}
          aria-expanded={categoryOpen}
          aria-haspopup="listbox"
          aria-label={categoryAction}
          title={categoryAction}
          onClick={() => setCategoryOpen(open => !open)}
        >
          <span className="country-mark-icon">
            <CirclePlus size={21}/>
            <CircleCheck key={feedback?.id || 0} size={21}/>
          </span>
        </button>
        <button
          type="button"
          className={'country-favorite' + (mark.favorite ? ' is-favorite' : '')}
          aria-pressed={Boolean(mark.favorite)}
          aria-label={text('Избранное', 'Favorite')}
          title={mark.favorite ? text('Убрать из избранного', 'Remove from favorites') : text('В избранное', 'Add to favorites')}
          onClick={toggleFavorite}
        >
          <span className="country-favorite-icon">
            <Star className="country-favorite-outline" size={21}/>
            <Star className="country-favorite-fill" size={21} fill="currentColor"/>
            {favoriteFeedback > 0 && <span key={favoriteFeedback} className="country-favorite-feedback" data-active={Boolean(mark.favorite)}/>}
          </span>
        </button>
        {saved&&<button
          type="button"
          className={'country-remove' + (feedback?.kind === 'removed' ? ' is-removing' : '')}
          aria-label={text('Удалить отметку', 'Remove mark')}
          title={text('Удалить отметку', 'Remove mark')}
          onClick={removeMark}
        >
          <span key={feedback?.id || 0} className={feedback?.kind === 'removed' ? 'country-trash-feedback' : undefined}>
            <svg className="country-trash-icon" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <g className="country-trash-lid"><path d="M3 6h18M9 6V4h6v2"/></g>
              <path d="M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14"/>
              <g className="country-trash-content"><path d="M10 10v7M14 10v7"/></g>
            </svg>
          </span>
        </button>}
        <button type="button" className="country-close" onClick={onClose} aria-label={text('Закрыть карточку страны', 'Close country details')}>
          <X size={21}/>
        </button>
      </div>
    </header>

    <div className="country-rating-row">
      <div className="country-personal-rating">
        {renderRating(mark.score, score => update({ score }))}
      </div>
      <button
        type="button"
        className="country-category-chip"
        data-country-category-trigger
        title={categoryLabel(mark.category) + ' · ' + categoryAction}
        aria-label={categoryLabel(mark.category) + '. ' + categoryAction}
        aria-haspopup="listbox"
        aria-expanded={categoryOpen}
        onClick={() => setCategoryOpen(open => !open)}
      ><i/><span>{categoryLabel(mark.category)}</span></button>
    </div>

    {categoryOpen && <div
      ref={categoryMenu}
      className="country-category-menu"
      role="listbox"
      aria-label={text('Категория отметки', 'Mark category')}
      onKeyDown={event => {
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
        event.preventDefault()
        const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=option]')]
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
        let next = (index + 1) % buttons.length
        if (event.key === 'ArrowUp') next = (index + buttons.length - 1) % buttons.length
        if (event.key === 'Home') next = 0
        if (event.key === 'End') next = buttons.length - 1
        buttons[next]?.focus()
      }}
    >
      <small>{text('Добавить в категорию', 'Add to a category')}</small>
      {categories.map(category => <button
        type="button"
        key={category}
        role="option"
        aria-selected={Boolean(saved && category === mark.category)}
        onClick={() => chooseCategory(category)}
      ><i style={{ background: getCategoryColor(category) }}/><span>{categoryLabel(category)}</span>{saved && category === mark.category && <Check size={13}/>}</button>)}
    </div>}

    {mode !== 'mini' && <div className="country-sheet-scroll">
      <label className="country-note-widget">
        <span className="sr-only">{text('Заметка', 'Note')}</span>
        <textarea
          rows={1}
          value={mark.note}
          placeholder={text('Что для вас важно в этой стране?', 'What matters to you about this country?')}
          maxLength={5000}
          onChange={event => update({ note: event.target.value })}
        />
      </label>

      {code&&<section className="country-sheet-about" aria-label={text('О стране', 'About the country')} aria-busy={loading}>
        {loading ? <div className="country-profile-loading" role="status">{text('Загружаю справку…', 'Loading country facts…')}</div> : <>
          <dl className="country-facts">
            {profile?.areaKm2 != null && <div title={number(profile.areaKm2) + ' ' + text('км²', 'km²')}>
              <dt>{text('Площадь', 'Area')}</dt><dd>{compactNumber(profile.areaKm2)} {text('км²', 'km²')}</dd>
            </div>}
            {!!profile?.languages?.length && <div title={profile.languages.join(', ')}>
              <dt>{text('Языки', 'Lang')}</dt><dd>{profile.languages.join(', ')}</dd>
            </div>}
            {!!profile?.currencies?.length && <div title={profile.currencies.join(', ')}>
              <dt>{text('Валюта', 'Curr')}</dt><dd>{profile.currencies.join(', ')}</dd>
            </div>}
            {mode === 'full' && !!profile?.capitals?.length && <div title={profile.capitals.join(', ')}>
              <dt>{text('Столица', 'Capital')}</dt><dd>{profile.capitals.join(', ')}</dd>
            </div>}
            {mode === 'full' && profile?.population && <div title={number(profile.population.value) + ' · ' + profile.population.year}>
              <dt>{text('Население', 'Population')}</dt><dd>{compactNumber(profile.population.value)}</dd>
            </div>}
          </dl>
          {(!profile || profile.partial) && <small className="country-facts-unavailable">
            {profile?.summary || profile?.capitals?.length || profile?.areaKm2
              ? text('Не удалось обновить часть источников.', 'Some sources could not be refreshed.')
              : text('Не удалось загрузить справку о стране.', 'Country information could not be loaded.')}
            <button type="button" onClick={() => setRetry(value => value + 1)}>{text('Повторить', 'Retry')}</button>
          </small>}
        </>}
        {mode==='full'&&profile?.summary&&<div className={'country-summary'+(summaryOpen?' is-expanded':'')}>
          <p ref={summaryNode} lang={profile.article?.language}>{profile.summary}</p>
          {(summaryOpen||summaryClipped)&&<button type="button" aria-expanded={summaryOpen} onClick={()=>setSummaryOpen(open=>!open)}>
            {summaryOpen?text('Свернуть текст','Less'):text('Ещё','More')}
          </button>}
        </div>}
        {mode === 'full' && (profile?.article || profile?.entityUrl || profile?.population) && <div className="country-card-footer">
            <button
              type="button"
              className="country-source-toggle"
              aria-expanded={sourceOpen}
              onClick={() => setSourceOpen(open => !open)}
            >{text('Источники', 'Sources')}<ChevronDown size={10}/></button>
        </div>}
        {mode === 'full' && sourceOpen && profile && <div className="country-sources">
            {profile.article && <>
              <a href={profile.article.url} target="_blank" rel="noreferrer">Wikipedia · {profile.article.title}<ExternalLink size={10}/></a>
              <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0 · {text('сокращённый текст', 'abridged text')}</a>
            </>}
            {profile.entityUrl && <a href={profile.entityUrl} target="_blank" rel="noreferrer">Wikidata · CC0<ExternalLink size={10}/></a>}
            {profile.population && <a href={profile.population.url} target="_blank" rel="noreferrer">World Bank · {profile.population.year}<ExternalLink size={10}/></a>}
        </div>}
      </section>}
    </div>}

    <div className="country-sheet-toolbar">
      <span key={feedback?.id || 0} className="country-mark-feedback" data-kind={feedback?.kind} role="status">
        {feedback ? feedback.message : saved ? <><Check size={11}/>{text('Сохранено', 'Saved')}</> : null}
      </span>
      <nav className="country-sheet-modes" aria-label={text('Вид карточки','Card view')}>
        <button type="button" aria-pressed={mode==='mini'} onClick={()=>changeMode('mini')}>{text('Мини','Mini')}</button>
        <button type="button" aria-pressed={mode==='compact'} onClick={()=>changeMode('compact')}>{text('Компактная','Compact')}</button>
        <button type="button" aria-pressed={mode==='full'} onClick={()=>changeMode('full')}>{text('Полная','Full')}</button>
      </nav>
    </div>
    <button type="button" className="country-sheet-resize" aria-label={text('Изменить размер карточки', 'Resize country card')} title={text('Изменить размер карточки', 'Resize country card')} onPointerDown={event=>beginInteraction('resize',event)} onKeyDown={event=>{
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return
      event.preventDefault();event.stopPropagation()
      const rect=sheetRef.current?.getBoundingClientRect();if(!rect)return
      const step=event.shiftKey?20:10,current=layout.sizes[mode]||{width:rect.width,height:rect.height}
      const next={...layout,sizes:{...layout.sizes,[mode]:{width:Math.max(300,Math.min(viewport.width-left,current.width+(event.key==='ArrowRight'?step:event.key==='ArrowLeft'?-step:0))),height:Math.max(110,Math.min(viewport.height-top,current.height+(event.key==='ArrowDown'?step:event.key==='ArrowUp'?-step:0)))}}}
      setLayout(next);try{storage.setItem(layoutKey,JSON.stringify(next))}catch{}
    }}/>
  </aside>
}
