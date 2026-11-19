import { FlagImage } from './FlagImage'
import { ComparisonObservationDetails } from './ComparisonObservationDetails'
import { ComparisonCoverageDetails } from './ComparisonCoverageDetails'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen, ChevronDown, ChevronRight, Eraser, Medal, MessageSquarePlus, Plus, Settings2, Star, Undo2, X } from 'lucide-react'
import { buildCountryCandidates, normalizeCountryCode, type CountryCandidate } from './countryCatalog'
import ComparisonManager from './ComparisonManager'

import InlineName from './InlineName'
import { comparisonRatingActions, moveById, replaceComparisonCountries, resetComparisonRatings, restoreComparisonRatings, transferCriterion, updateComparisonRating, type RatingReset } from './comparisonEditing'
import { MAX_COMPARISON_COUNTRIES } from './comparisonLimits'
import { migrateComparisonCatalog } from './comparisonMigration'
import './comparison.css'
import { useWorkspace } from './WorkspaceContext'
import { useComparisonData } from './useComparisonData'
import type { WorkspaceStorage } from './workspaceModel'
import {
  blendComparisonScore, calculateTotals, comparisonBasis, COMPARISON_CATALOG_VERSION, CRITERION_GROUPS, DEMO_COUNTRIES,
  resolveComparisonScores, topGaps,
  type CompareCountry, type CountryTotals, type CriterionGroup, type DataSource, type Experience, type InternetScore, type UserScore,
} from './comparisonModel'

type SavedComparison = { countries: CompareCountry[]; users: Record<string,Record<string,UserScore|number|null>>; trust: number; openGroups: Record<string,boolean>; groups: CriterionGroup[]; catalogVersion:number; ratingResets?:RatingReset[] }
type GroupEditor = { kind:'group'|'criterion'; groupId?:string; criterionId?:string; name:string }
const STORAGE_KEY = 'world-atlas-comparison-v1'
const DEFAULT_OPEN_GROUPS = { institutions:true,economy:true,health:false,education_access:false,digital:false,basic_services:false,environment_food:false }
const trustModes = {
  data: { value: 1, ru: 'Данным', en: 'Data' },
  equal: { value: 0.5, ru: 'Поровну', en: 'Equal' },
  you: { value: 0, ru: 'Себе', en: 'You' },
}

function readTrustMode(value: number | undefined) {
  if(value===1||value===0.7)return trustModes.data.value
  if(value===0||value===0.3)return trustModes.you.value
  return trustModes.equal.value
}

function CountryFlag({ code, picker = false }: { code: string; picker?: boolean }) {
  return <span className={`compare-country-flag${picker ? ' is-picker' : ''}`} title={code} aria-hidden="true"><FlagImage code={code} loading="lazy"/></span>
}

function readSavedComparison(candidates: CountryCandidate[],storage:WorkspaceStorage): SavedComparison {
  try {
    const saved = JSON.parse(storage.getItem(STORAGE_KEY) || 'null') as Partial<SavedComparison> | null
    if (saved && Array.isArray(saved.countries)) {
      if(saved.catalogVersion!==COMPARISON_CATALOG_VERSION&&!storage.getItem(`${STORAGE_KEY}-before-catalog-v2`))storage.setItem(`${STORAGE_KEY}-before-catalog-v2`,JSON.stringify(saved))
      const users: SavedComparison['users'] = {}
      for (const [storedCode, ratings] of Object.entries(saved.users || {})) {
        const code = normalizeCountryCode(storedCode) || storedCode
        users[code] = { ...users[code], ...Object.fromEntries(Object.entries(ratings || {}).filter(([,rating]) => typeof rating === 'number' ? Number.isFinite(rating) && rating >= 0 && rating <= 10 : typeof rating === 'object' && rating !== null)) }
      }
      return migrateComparisonCatalog({
      countries: saved.countries.reduce<CompareCountry[]>((selected,country)=>{
        const code=country&&typeof country.code==='string'?normalizeCountryCode(country.code):''
        if(code&&!selected.some(item=>item.code===code)&&selected.length<MAX_COMPARISON_COUNTRIES)selected.push({...country,code})
        return selected
      },[]),
      users,
      ratingResets:Array.isArray(saved.ratingResets)?saved.ratingResets:undefined,
      trust: readTrustMode(saved.trust==null?undefined:Number(saved.trust)),
      openGroups: { ...DEFAULT_OPEN_GROUPS, ...(saved.openGroups || {}) },
      groups: Array.isArray(saved.groups) ? saved.groups : CRITERION_GROUPS,
      catalogVersion:saved.catalogVersion||0,
    })}
  } catch { /* Use the reference comparison when local storage is unavailable. */ }
  const preferred = (storage.workspaceId==='main'?DEMO_COUNTRIES:[]).map(country => {
    const candidate = candidates.find(item => item.code === country.code)
    return candidate ? { ...country, name:candidate.name, category:candidate.category } : country
  })
  return { countries:preferred, users:{}, trust:0.5, openGroups:DEFAULT_OPEN_GROUPS, groups:structuredClone(CRITERION_GROUPS), catalogVersion:COMPARISON_CATALOG_VERSION }
}

const categoryColor = (category: string) => ({
  'Хочу переехать':'#5be3a2', 'Move here':'#5be3a2',
  'Рассматриваю':'#f2c26b', Considering:'#f2c26b',
  'Не интересно':'#ef5350', 'Not interested':'#ef5350',
  'Был':'#8fb4ff', Visited:'#8fb4ff', Свои:'#7c3aed', Custom:'#7c3aed',
}[category] || '#7f93b8')

const scoreFormats = { ru: new Intl.NumberFormat('ru-RU',{minimumFractionDigits:1,maximumFractionDigits:1}), en: new Intl.NumberFormat('en-US',{minimumFractionDigits:1,maximumFractionDigits:1}) }
const rawFormats = { ru: new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}), en: new Intl.NumberFormat('en-US',{maximumFractionDigits:2}) }
function formatScore(value:number|null|undefined,language:'ru'|'en') { return value == null ? '—' : scoreFormats[language].format(value) }
function scoreCoverage(total: CountryTotals | undefined) {
  const current=total?.scoredCount??0
  return {
    current:`${current}/${total?.eligibleCount??0}`,
    inScore:total?.dataBasis==='shared'?total.indexCount:current,
  }
}
function rankMedal(rank: number | null | undefined) {
  return rank===1?'gold':rank===2?'silver':rank===3?'bronze':undefined
}

function HeaderScore({ score, rank, language, flagCode }: { score: string; rank: number | null; language: 'ru' | 'en'; flagCode?: string }) {
  const place=rank==null?null:language==='ru'?`${rank}-е`:`${rank}${['st','nd','rd'][rank-1]??'th'}`
  const placeLabel=place&&<span className="compare-header-place">{place}</span>
  return <span className="compare-header-score" data-medal={rankMedal(rank)} aria-hidden="true">
    {flagCode&&<>{placeLabel}<CountryFlag code={flagCode}/></>}
    <b>{score}</b>
    {!flagCode&&placeLabel}
  </span>
}

function formatGap(value:number,language:'ru'|'en') {
  return `${value < 0 ? '−' : '+'}${formatScore(Math.abs(value),language)}`
}

function sourceLabel(name:string,language:'ru'|'en') {
  if(language==='en')return name
  const translations:Record<string,string>={
    'Intentional homicides · UNODC':'Умышленные убийства · УНП ООН',
    'Unemployment · ILO modelled estimate':'Безработица · оценка МОТ',
    'Unemployment · ILO national estimate':'Безработица · нац. оценка МОТ',
    'GDP growth · World Bank':'Рост ВВП · Всемирный банк',
    'GNI per capita, PPP · World Bank':'ВНД на душу населения по ППС · Всемирный банк',
    'GNI per capita, constant PPP · World Bank':'ВНД по ППС · Всемирный банк',
    'Lower secondary completion rate · UNESCO UIS':'Окончание основной школы · Институт статистики ЮНЕСКО',
    'PM2.5 exposure · World Bank':'Воздействие PM2.5 · Всемирный банк',
    'PM2.5 exposure · IHME / World Bank':'PM2.5 · IHME / Всемирный банк',
    'Rule of law · World Bank WGI':'Верховенство права · WGI',
    'UHC service coverage · WHO':'Охват медицинских услуг · ВОЗ',
    'Access to electricity · World Bank':'Доступ к электричеству · Всемирный банк',
    'Individuals using the Internet · ITU':'Пользователи интернета · МСЭ',
    'GDP per capita growth · World Bank':'Рост ВВП на душу населения · Всемирный банк',
  }
  return translations[name]||name
}

function experienceLabel(value:Experience,language:'ru'|'en') {
  if(language==='en') return value==='lived'?'Lived here':value==='visited'?'Visited':'Never visited'
  return value==='lived'?'Жил здесь':value==='visited'?'Был':'Не был'
}

function parseRatingDraft(draft:string) {
  const input = draft.trim().replace(',','.')
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(input)) return null
  const value = Number(input)
  return value<=10 ? Math.round(value*10)/10 : null
}

function observationUnit(source:DataSource,language:'ru'|'en') {
  const unit=source.unit||''
  const localized:Record<string,string>={'per 100,000':'на 100 тыс.','per 1,000 live births':'на 1 000 живорожд.','per 100,000 live births':'на 100 тыс. живорожд.','per 100 people':'на 100 жителей','2021 intl.$':'межд. $ 2021','µg/m³':'мкг/м³','years':'лет','/100':'из 100'}
  return language==='ru' ? localized[unit]||unit : unit
}

function observationValue(source:DataSource,language:'ru'|'en') {
  return `${source.qualifier==='<'?'< ':''}${rawFormats[language].format(source.value)}`
}

function CompareCell({ country, criterionId, criterionLabel, data, dataYear, dataSources, user, language, onSave, onHoverCountry, personalOnly }: {
  personalOnly?:boolean; country:CompareCountry; criterionId:string; criterionLabel:string; data:number|null; dataYear?:number; dataSources:DataSource[]; user:UserScore|number|null; language:'ru'|'en'; onSave:(value:number|null,note:string)=>void; onHoverCountry?:(code:string|null)=>void
}) {
  const userValue = typeof user === 'number' ? user : user?.value ?? null
  const userNote = typeof user === 'object' && user ? user.note || '' : ''
  const [noteOpen,setNoteOpen] = useState(false)
  const [note,setNote] = useState(userNote)
  const [ratingDraft,setRatingDraft] = useState<string|null>(null)
  const [sliderDraft,setSliderDraft] = useState<number|null>(null)
  const drag=useRef<{value:number}|null>(null)
  const dragCleanup=useRef<(()=>void)|null>(null)
  const ratingButton = useRef<HTMLInputElement>(null)
  useEffect(()=>{ if(!noteOpen) setNote(userNote) },[noteOpen,userNote])
  useEffect(()=>()=>dragCleanup.current?.(),[])
  const text = (ru:string,en:string) => language === 'ru' ? ru : en
  const displayedRating=sliderDraft??userValue
  const sliderValue = displayedRating ?? 5
  const gap = data!=null&&displayedRating!=null ? displayedRating-data : null
  const tone = gap===null?'neutral':gap>.04?'higher':gap<-.04?'lower':'equal'
  const deltaLabel = tone==='higher'?text('Выше оценки по данным','Above the data score')
    :tone==='lower'?text('Ниже оценки по данным','Below the data score'):text('Совпадает с оценкой по данным','Matches the data score')
  const observation = dataSources[0]
  const editRating = text('Ввести оценку от 0 до 10','Enter a rating from 0 to 10')
  const ratingLabel = `${country.name} · ${criterionLabel} · ${editRating}`
  const focusRatingButton = () => requestAnimationFrame(()=>ratingButton.current?.focus({preventScroll:true}))
  const saveNote = () => { onSave(userValue,note); setNoteOpen(false) }
  function startSlide(event:React.PointerEvent<HTMLInputElement>) {
    if(!event.isPrimary||event.button!==0||drag.current)return
    const pointerId=event.pointerId
    const preview={value:sliderValue}
    drag.current=preview
    setSliderDraft(preview.value)
    let frame=0
    const cleanup=()=>{
      cancelAnimationFrame(frame)
      window.removeEventListener('pointerup',release)
      window.removeEventListener('pointercancel',cancel)
      window.removeEventListener('blur',cancel)
      drag.current=null
      dragCleanup.current=null
    }
    const cancel=(event:Event)=>{
      if(event instanceof PointerEvent&&event.pointerId!==pointerId)return
      cleanup()
      setSliderDraft(null)
    }
    const release=(event:PointerEvent)=>{
      if(event.pointerId!==pointerId)return
      frame=requestAnimationFrame(()=>{
        cleanup()
        setSliderDraft(null)
        if(preview.value!==userValue)onSave(preview.value,userNote)
      })
    }
    dragCleanup.current=cleanup
    window.addEventListener('pointerup',release)
    window.addEventListener('pointercancel',cancel)
    window.addEventListener('blur',cancel)
  }
  function editRatingDirectly() {
    setRatingDraft(userValue===null?'':formatScore(userValue,language))
  }
  return <div className="compare-cell" data-criterion={criterionId} data-country={country.code} data-tone={tone}
    onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}>
    <div className="compare-cell-top">
      {observation?<span className="compare-raw-observation" title={`${observationValue(observation,language)} ${observationUnit(observation,language)}`}>
        <strong>{observationValue(observation,language)}</strong><small>{observationUnit(observation,language)}</small>
      </span>:!personalOnly&&<span className="compare-no-data">{data==null?text('Нет данных','No data'):text('По данным','Data')}</span>}
      <span className="compare-observation-meta">
        {(observation?.year||dataYear)&&<time>{observation?.year||dataYear}</time>}
        <button type="button" className="compare-note-action" data-has-note={Boolean(userNote)}
          onClick={()=>setNoteOpen(open=>!open)} aria-expanded={noteOpen}
          aria-label={text('Заметка к оценке','Rating note')} title={userNote||text('Заметка к оценке','Rating note')}>
          <MessageSquarePlus size={13}/>
        </button>
      </span>
      {gap!==null&&<span className="compare-delta" aria-label={`${deltaLabel} · ${formatScore(tone==='equal'?0:Math.abs(gap),language)}`} title={deltaLabel}>
        <span aria-hidden="true">{tone==='higher'?'▲':tone==='lower'?'▼':'='}</span>
        <span className="compare-delta-value">{formatScore(tone==='equal'?0:Math.abs(gap),language)}</span>
      </span>}
    </div>
    <div className="compare-cell-bottom">
      <div className="compare-score-control">
        <div className="compare-score-track" aria-hidden="true">
          {data!=null&&<span className="compare-data-bar" style={{width:`${data*10}%`}}/>}
          {gap!==null&&tone!=='equal'&&<span className="compare-score-difference"
            style={{left:`${Math.min(data!,sliderValue)*10}%`,width:`${Math.abs(gap)*10}%`}}/>}
          {displayedRating!=null&&<span className="compare-user-diamond" style={{left:`${sliderValue*10}%`}}/>}
        </div>
        <input ref={ratingButton} className="compare-direct-rating" type="range" min="0" max="10" step="any" value={sliderValue}
          aria-label={`${country.name} · ${criterionLabel} · ${text('Ваша оценка','Your rating')}`}
          aria-valuetext={displayedRating==null?text('Нет оценки','Not rated'):formatScore(displayedRating,language)}
          title={text('Шаг 0,5 · ПКМ или F2 для ввода · Enter или Delete для сброса','Step 0.5 · right-click or F2 to type · Enter or Delete to clear')}
          onPointerDown={startSlide}
          onChange={event=>{
            const value=Math.round(Number(event.currentTarget.value)*2)/2
            if(drag.current){drag.current.value=value;setSliderDraft(value)}
            else if(value!==userValue)onSave(value,userNote)
          }}
          onContextMenu={event=>{event.preventDefault();editRatingDirectly()}}
          onKeyDown={event=>{
            const {key}=event
            if(!['F2','Delete','Backspace','Enter','ArrowRight','ArrowUp','ArrowLeft','ArrowDown','Home','End'].includes(key))return
            event.preventDefault()
            event.stopPropagation()
            if(key==='F2'){editRatingDirectly();return}
            if(key==='Delete'||key==='Backspace'||key==='Enter'){onSave(null,userNote);return}
            const value=key==='Home'?0:key==='End'?10:key==='ArrowRight'||key==='ArrowUp'
              ? Math.min(10,(Math.floor(sliderValue*2)+1)/2):Math.max(0,(Math.ceil(sliderValue*2)-1)/2)
            if(value!==userValue)onSave(value,userNote)
          }}/>
      </div>
      {!personalOnly&&<span className={data==null?'compare-no-data':'compare-data-value'} title={text('Оценка по данным','Data score')}>
        {data==null?(observation?text('Справочно','Reference only'):'—'):<>{formatScore(data,language)}{userValue==null&&<small> /10</small>}</>}
      </span>}
      {ratingDraft!==null?<input className="compare-rating-entry" type="text" inputMode="decimal" aria-label={ratingLabel} autoFocus value={ratingDraft}
        onFocus={event=>event.currentTarget.select()}
        onChange={event=>{event.currentTarget.setCustomValidity('');setRatingDraft(event.currentTarget.value)}}
        onBlur={event=>{
          const value=parseRatingDraft(event.currentTarget.value)
          if(value!==null&&value!==userValue)onSave(value,userNote)
          setRatingDraft(null)
        }}
        onKeyDown={event=>{
          if(event.key!=='Enter'&&event.key!=='Escape')return
          event.preventDefault()
          event.stopPropagation()
          if(event.key==='Escape')setRatingDraft(null)
          else {
            const field=event.currentTarget
            if(parseRatingDraft(field.value)===null){field.setCustomValidity(editRating);field.reportValidity();return}
            field.blur()
          }
          focusRatingButton()
        }}/>:userValue!=null&&<button type="button" className="compare-rating-pill"
          aria-label={`${text('Сбросить мою оценку','Reset my rating')} · ${formatScore(displayedRating,language)}`}
          title={text('Сбросить мою оценку','Reset my rating')} onClick={()=>{onSave(null,userNote);focusRatingButton()}}>
          {formatScore(displayedRating,language)} <span aria-hidden="true">×</span>
        </button>}
    </div>

    {noteOpen&&<div className="compare-inline-note"><textarea autoFocus value={note} maxLength={240} onChange={event=>setNote(event.target.value)} onBlur={saveNote} onKeyDown={event=>{event.stopPropagation();if(event.key==='Escape'){setNote(userNote);setNoteOpen(false)}if(event.key==='Enter'&&(event.ctrlKey||event.metaKey))saveNote()}} placeholder={text('Заметка · сохранится при выходе','Note · saved when you leave')}/></div>}
  </div>
}

export default function ComparisonPanel({ candidates, categories, language, categoryLabel, getCategoryColor, lightMode, onHoverCountry, onOpenCountry }: {
  candidates:CountryCandidate[]; categories:string[]; language:'ru'|'en'; categoryLabel:(value:string)=>string; getCategoryColor:(value:string)=>string; lightMode:boolean; onHoverCountry?:(code:string|null)=>void; onOpenCountry:(code:string)=>void
}) {
  const workspaceRoot=useRef<HTMLElement>(null)
  useEffect(()=>{
    const root=workspaceRoot.current
    const pane=root?.closest<HTMLElement>('.dock-body')
    if(!root||!pane)return
    const update=()=>{
      const compact=pane.clientHeight<=240||pane.scrollTop>(root.dataset.compactHeader==='true'?4:16)
      if(root.dataset.compactHeader!==String(compact))root.dataset.compactHeader=String(compact)
    }
    const observer=new ResizeObserver(update)
    observer.observe(pane)
    pane.addEventListener('scroll',update,{passive:true})
    update()
    return ()=>{observer.disconnect();pane.removeEventListener('scroll',update)}
  },[])
  const {storage}=useWorkspace()
  const [saved,setSaved]=useState<SavedComparison>(()=>readSavedComparison(candidates,storage))
  const [profiles,setProfiles]=useState<{id:string;name:string;data:SavedComparison}[]>(()=>{
    try {
      const bank=JSON.parse(storage.getItem('world-atlas-comparison-profiles')||'null')
      if(Array.isArray(bank))return bank
      const legacy=JSON.parse(storage.getItem('world-atlas-personal-comparisons')||'[]')
      return legacy.map((space:any)=>({id:space.id,name:space.name,data:{countries:space.countries.map((code:string)=>({code,name:candidates.find(c=>c.code===code)?.name||code,category:'',experience:'never'})),groups:space.groups.map((g:any)=>({id:g.id,title:g.name,titleEn:g.name,criteria:g.criteria.map((c:any)=>({id:c.id,groupId:g.id,label:c.name,labelEn:c.name,source:'Только ваша оценка',sourceEn:'Your rating only',personalOnly:true}))})),users:Object.fromEntries(space.countries.map((code:string)=>[code,Object.fromEntries(Object.entries(space.ratings).filter(([key])=>key.startsWith(code+':')).map(([key,value]:[string,any])=>[key.slice(code.length+1),{value:value.value===''?null:Number(value.value),note:value.note}]))])),trust:0,openGroups:Object.fromEntries(space.groups.map((g:any)=>[g.id,true])),catalogVersion:COMPARISON_CATALOG_VERSION}}))
    }catch{return []}
  })
  const [profileId,setProfileId]=useState('standard')
  const personal=profileId!=='standard'
  const profileName=profiles.find(item=>item.id===profileId)?.name
  const switchProfile=(id:string)=>{
    if(id===profileId)return
    if(personal)setProfiles(all=>all.map(item=>item.id===profileId?{...item,data:saved}:item))
    else storage.setItem(STORAGE_KEY,JSON.stringify(saved))
    setSaved(id==='standard'?readSavedComparison(candidates,storage):profiles.find(item=>item.id===id)!.data)
    setProfileId(id);setCoverageDetail(null)
  }
  const createProfile=()=>{
    const name=window.prompt(language==='ru'?'Название личного сравнения':'Personal comparison name')?.trim()
    if(!name)return
    if(!personal)storage.setItem(STORAGE_KEY,JSON.stringify(saved))
    const id=crypto.randomUUID(),data:SavedComparison={countries:[],groups:[],users:{},trust:0,openGroups:{},catalogVersion:COMPARISON_CATALOG_VERSION}
    setProfiles(all=>[...all.map(item=>item.id===profileId?{...item,data:saved}:item),{id,name,data}]);setSaved(data);setProfileId(id)
  }
  const profileControls=<div className="compare-manager-tools compare-profile-controls"><select aria-label={language==='ru'?'Сравнение':'Comparison'} value={profileId} onChange={event=>switchProfile(event.target.value)}><option value="standard">{language==='ru'?'Стандартное сравнение':'Standard comparison'}</option>{profiles.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select><button type="button" onClick={createProfile}><Plus size={14}/>{language==='ru'?'Новое личное сравнение':'New personal comparison'}</button>{personal&&<><button type="button" onClick={()=>{const name=window.prompt(language==='ru'?'Название сравнения':'Comparison name',profileName)?.trim();if(name)setProfiles(all=>all.map(item=>item.id===profileId?{...item,name}:item))}}>{language==='ru'?'Переименовать':'Rename'}</button><button type="button" onClick={()=>{if(window.confirm(language==='ru'?'Удалить сравнение и его оценки?':'Delete comparison and its ratings?')){setProfiles(all=>all.filter(item=>item.id!==profileId));setSaved(readSavedComparison(candidates,storage));setProfileId('standard')}}}>{language==='ru'?'Удалить':'Delete'}</button></>}</div>

  const [pickerOpen,setPickerOpen]=useState(false)
  const [groupEditor,setGroupEditor]=useState<GroupEditor|null>(null)
  const [managerOpen,setManagerOpen]=useState(false)
  const [query,setQuery]=useState('')
  const [notice,setNotice]=useState('')
  const [mobileCountry,setMobileCountry]=useState(saved.countries[0]?.code||'')
  const [coverageDetail,setCoverageDetail]=useState<{code:string;groupId?:string}|null>(null)
  const [sourceSelection,setSourceSelection]=useState<{code:string;criterionId:string}|null>(null)
  const sourcePanel=useRef<HTMLDetailsElement>(null)
  const sourceReturn=useRef<{button:HTMLButtonElement;top:number}|null>(null)
  const {scores:rawScores,checkedAt,loading,restoring,sourceStatus,cacheError}=useComparisonData(personal?[]:saved.countries.map(country=>country.code),storage.workspaceId)
  const text=(ru:string,en:string)=>language==='ru'?ru:en
  const allCandidates=useMemo(()=>buildCountryCandidates([
    ...candidates,
    ...DEMO_COUNTRIES.filter(country=>!candidates.some(candidate=>normalizeCountryCode(candidate.code)===country.code)),
  ],language),[candidates,language])
  const candidateByCode=useMemo(()=>new Map(allCandidates.map(country=>[country.code,country])),[allCandidates])
  useEffect(()=>{try{if(!personal)storage.setItem(STORAGE_KEY,JSON.stringify(saved));storage.setItem('world-atlas-comparison-profiles',JSON.stringify(profiles.map(item=>item.id===profileId?{...item,data:saved}:item)))}catch{}},[saved,profiles,profileId])
  useEffect(()=>()=>onHoverCountry?.(null),[onHoverCountry])
  useEffect(()=>{
    const onMapStar=(event:Event)=>{
      const code=normalizeCountryCode((event as CustomEvent<{code?:string}>).detail?.code||'')
      const candidate=allCandidates.find(country=>country.code===code)
      if(!candidate)return
      setMobileCountry(candidate.code)
      setSaved(current=>current.countries.some(country=>country.code===candidate.code)||current.countries.length>=MAX_COMPARISON_COUNTRIES?current:replaceComparisonCountries(current,[...current.countries,{...candidate,experience:'never'}]))
    }
    window.addEventListener('world-atlas:compare-country',onMapStar)
    return()=>window.removeEventListener('world-atlas:compare-country',onMapStar)
  },[allCandidates])
  useEffect(()=>{if(saved.countries.length&&!saved.countries.some(country=>country.code===mobileCountry))setMobileCountry(saved.countries[0].code)},[saved.countries,mobileCountry])
  const countries=useMemo(()=>saved.countries.map(country=>{
    const candidate=candidateByCode.get(country.code)
    const demo=DEMO_COUNTRIES.find(item=>item.code===country.code)
    return { ...country, name:candidate?.name||country.name||country.code, category:candidate?.category||country.category||demo?.category||'', favorite:candidate?Boolean(candidate.favorite):Boolean(country.favorite), experience:country.experience||demo?.experience||'never' }
  }),[saved.countries,candidateByCode])
  const groups=saved.groups
  const ratingActions=useMemo(()=>new Map([null,...saved.groups.map(group=>group.id)].map(groupId=>
    [groupId,comparisonRatingActions(saved,groupId)] as const)),[saved])
  const scoreList=useMemo(()=>resolveComparisonScores(countries,personal?[]:rawScores,groups),[countries,personal,rawScores,groups])
  const scoreByKey:Record<string,InternetScore>=useMemo(()=>Object.fromEntries(scoreList.map(row=>[`${row.countryCode}:${row.criterionId}`,row.data])),[scoreList])
  const basis=useMemo(()=>comparisonBasis(countries,scoreList,groups),[countries,scoreList,groups])
  const trust=personal?trustModes.you.value:saved.trust
  const trustLabel=trust===trustModes.data.value?text('100% данные','100% data')
    :trust===trustModes.you.value?text('100% вы','100% you')
    :text('50% данные · 50% вы','50% data · 50% you')
  const totals=calculateTotals(countries,scoreList,saved.users,trust,groups)
  const totalByCode=new Map(totals.map(total=>[total.code,total]))
  const rankExplanation=trust===trustModes.you.value
    ?text('Места по среднему ваших заполненных оценок.','Places based on the mean of your entered ratings.')
    :text(`Места среди стран с достаточным покрытием по ${basis.indexCriterionIds.size} из ${basis.eligibleCount} общих критериев.`,`Places among countries with sufficient coverage across ${basis.indexCriterionIds.size} of ${basis.eligibleCount} shared criteria.`)
  const gaps=topGaps(countries,scoreList,saved.users,3,groups)
  const selectedCategories=categories.filter(category=>candidates.some(country=>country.category===category))
  const locale=language==='ru'?'ru-RU':'en-US'
  const number=(value:number|null)=>formatScore(value,language)
  const headerRanking=(trust:number)=>{
    const entries=countries.map(country=>{
      const total=totalByCode.get(country.code)
      const score=blendComparisonScore(total?.dataTotal??null,total?.userTotal??null,trust)
      return {country,score,displayScore:number(score)}
    }).sort((a,b)=>(b.score??-1)-(a.score??-1))
    return entries.map(entry=>({
      ...entry,
      rank:entry.score==null?null:entries.findIndex(other=>other.displayScore===entry.displayScore)+1,
    }))
  }
  const youRanking=headerRanking(trustModes.you.value)
  const dataRanking=new Map(personal?[]:headerRanking(trustModes.data.value).map(entry=>[entry.country.code,entry] as const))
  const headerScoreLabel=(country:CompareCountry,mode:string,score:string,rank:number|null)=>
    `${country.name} · ${mode} · ${rank==null?text('нет оценки','no score'):`${score}/10 · ${rank} ${text('место','place')}`}`
  const criteriaCount=groups.reduce((sum,group)=>sum+group.criteria.length,0)
  const publishedCriteria=groups.flatMap(group=>group.criteria).filter(criterion=>!criterion.personalOnly).length
  function showSources(criterionId:string,code:string,button:HTMLButtonElement) {
    const pane=workspaceRoot.current?.closest<HTMLElement>('.dock-body')
    const panel=sourcePanel.current
    if(!pane||!panel)return
    sourceReturn.current={button,top:pane.scrollTop}
    setSourceSelection({code,criterionId})
    panel.open=true
    requestAnimationFrame(()=>{
      panel.querySelector('summary')?.focus({preventScroll:true})
      pane.scrollTo({top:pane.scrollTop+panel.getBoundingClientRect().top-pane.getBoundingClientRect().top-8})
    })
  }
  function returnToCriterion() {
    const destination=sourceReturn.current
    if(!destination?.button.isConnected)return
    sourceReturn.current=null
    destination.button.focus({preventScroll:true})
    workspaceRoot.current?.closest<HTMLElement>('.dock-body')?.scrollTo({top:destination.top})
    if(sourcePanel.current)sourcePanel.current.open=false
  }
  const showCoverage=(code:string,groupId?:string)=>{
    setCoverageDetail({code,groupId})
    window.requestAnimationFrame(()=>{
      const details=document.querySelector<HTMLDetailsElement>('.compare-methodology')
      if(details){
        details.open=true
        const target=details.querySelector('.compare-coverage-details')||details
        const pane=details.closest('.dock-body')
        if(pane)pane.scrollTo({top:pane.scrollTop+target.getBoundingClientRect().top-pane.getBoundingClientRect().top-16,behavior:'smooth'})
      }
    })
  }
  const warningLabel=(code:string)=>{
    if(trust===trustModes.you.value)return null
    const warning=totalByCode.get(code)?.warning
    if(restoring&&!scoreList.some(row=>row.countryCode===code))return text('Восстановление данных…','Restoring data…')
    if(loading&&!scoreList.some(row=>row.countryCode===code))return text('Загрузка данных…','Loading data…')
    return warning==='low-data'?text('Мало данных','Limited data'):warning==='low-shared-data'?text('Мало общих данных','Limited shared data'):warning==='no-current-data'?text('Нет актуальных данных','No current data'):null
  }
  const patch=(value:Partial<SavedComparison>)=>setSaved(current=>({...current,...value}))
  const showNotice=(message:string)=>{setNotice(message);window.setTimeout(()=>setNotice(''),3500)}
  const updateUser=(code:string,criterionId:string,value:number|null,note:string)=>{
    const updatedAt=new Date().toISOString()
    setSaved(current=>updateComparisonRating(current,code,criterionId,value,note,updatedAt))
  }
  const renderRatingActions=(group?:CriterionGroup)=>{
    const groupId=group?.id??null
    const actions=ratingActions.get(groupId)
    const scope=group&&(language==='ru'?group.title:group.titleEn)
    const resetLabel=scope?`${text('Сбросить оценки раздела','Reset section ratings')} · ${scope}`:text('Сбросить все оценки сравнения','Reset all comparison ratings')
    const restoreLabel=scope?`${text('Восстановить оценки раздела','Restore section ratings')} · ${scope}`:text('Восстановить оценки после общего сброса','Restore ratings after a full reset')
    return <span className="compare-rating-actions">
      <button type="button" aria-label={resetLabel} title={resetLabel} disabled={!actions?.canReset} onClick={()=>{
        const updatedAt=new Date().toISOString()
        setSaved(current=>resetComparisonRatings(current,groupId,updatedAt))
      }}><Eraser size={15} aria-hidden="true"/></button>
      <button type="button" aria-label={restoreLabel} title={restoreLabel} disabled={!actions?.canRestore} onClick={()=>{
        const updatedAt=new Date().toISOString()
        setSaved(current=>restoreComparisonRatings(current,groupId,updatedAt))
      }}><Undo2 size={15} aria-hidden="true"/></button>
    </span>
  }
  const updateExperience=(code:string)=>setSaved(current=>({...current,countries:current.countries.map(country=>country.code!==code?country:{...country,experience:country.experience==='never'?'visited':country.experience==='visited'?'lived':'never'})}))
  const removeCountry=(code:string)=>{
    setSaved(current=>replaceComparisonCountries(current,current.countries.filter(country=>country.code!==code)))
  }
  const addCountry=(candidate:CountryCandidate)=>{
    if(saved.countries.length>=MAX_COMPARISON_COUNTRIES){showNotice(text(`Можно сравнить не больше ${MAX_COMPARISON_COUNTRIES} стран`,`You can compare up to ${MAX_COMPARISON_COUNTRIES} countries`));return}
    if(saved.countries.some(country=>country.code===candidate.code)){setPickerOpen(false);return}
    setSaved(current=>replaceComparisonCountries(current,[...current.countries,{...candidate,experience:'never'}]))
    setMobileCountry(candidate.code);setPickerOpen(false);setQuery('')
  }
  const addFromCategory=(category:string)=>{
    if(!category)return
    const matches=candidates.filter(candidate=>candidate.category===category).slice(0,MAX_COMPARISON_COUNTRIES)
    const selected=matches.map(candidate=>({...candidate,experience:'never' as const}))
    setSaved(current=>replaceComparisonCountries(current,selected))
    if(candidates.filter(candidate=>candidate.category===category).length>MAX_COMPARISON_COUNTRIES)showNotice(text(`Добавлены первые ${MAX_COMPARISON_COUNTRIES} стран категории`,`Added the first ${MAX_COMPARISON_COUNTRIES} countries in this category`))
    if(matches.length<2)showNotice(text('В этой категории меньше двух стран — добавьте ещё одну','This category has fewer than two countries; add another'))
    if(selected[0])setMobileCountry(selected[0].code)
  }
  const filteredCandidates=allCandidates.filter(candidate=>!saved.countries.some(country=>country.code===candidate.code)&&`${candidate.name} ${candidate.code}`.toLowerCase().includes(query.trim().toLowerCase()))
  const openGroup=(groupId:string)=>patch({openGroups:{...saved.openGroups,[groupId]:!saved.openGroups[groupId]}})
  const makeId=(prefix:string)=>`${prefix}_${globalThis.crypto?.randomUUID?.()||`${Date.now()}_${Math.random().toString(36).slice(2,8)}`}`
  const renameGroup=(groupId:string,name:string)=>setSaved(current=>({...current,groups:current.groups.map(group=>group.id===groupId?{...group,title:name,titleEn:name}:group)}))
  const renameCriterion=(groupId:string,criterionId:string,name:string)=>setSaved(current=>({...current,groups:current.groups.map(group=>group.id===groupId?{...group,criteria:group.criteria.map(criterion=>criterion.id===criterionId?{...criterion,label:name,labelEn:name}:criterion)}:group)}))
  const moveGroup=(groupId:string,direction:-1|1)=>setSaved(current=>({...current,groups:moveById(current.groups,groupId,direction)}))
  const moveCriterion=(groupId:string,criterionId:string,direction:-1|1)=>setSaved(current=>({...current,groups:current.groups.map(group=>group.id===groupId?{...group,criteria:moveById(group.criteria,criterionId,direction)}:group)}))
  const moveCountry=(code:string,direction:-1|1)=>setSaved(current=>({...current,countries:moveById(current.countries.map(country=>({id:country.code})),code,direction).map(item=>current.countries.find(country=>country.code===item.id)!)}))
  const saveGroupEditor=()=>{
    if(!groupEditor)return
    const ru=groupEditor.name.trim(),en=ru
    if(!ru)return
    const existingGroup=groups.find(group=>group.id===groupEditor.groupId)
    const existingCriterion=existingGroup?.criteria.find(criterion=>criterion.id===groupEditor.criterionId)
    const previousName=groupEditor.kind==='group'?(language==='ru'?existingGroup?.title:existingGroup?.titleEn):(language==='ru'?existingCriterion?.label:existingCriterion?.labelEn)
    if(ru===previousName){setGroupEditor(null);return}
    if(groupEditor.kind==='group'){
      if(groupEditor.groupId)patch({groups:groups.map(group=>group.id===groupEditor.groupId?{...group,title:ru,titleEn:en}:group)})
      else {const id=makeId('group');patch({groups:[...groups,{id,title:ru,titleEn:en,criteria:[]}],openGroups:{...saved.openGroups,[id]:true}})}
    } else {
      const id=groupEditor.groupId!
      if(groupEditor.criterionId)patch({groups:groups.map(group=>group.id!==id?group:{...group,criteria:group.criteria.map(criterion=>criterion.id===groupEditor.criterionId?{...criterion,label:ru,labelEn:en}:criterion)})})
      else patch({groups:groups.map(group=>group.id!==id?group:{...group,criteria:[...group.criteria,{id:makeId('criterion'),groupId:id,label:ru,labelEn:en,source:'Только ваша оценка',sourceEn:'Your rating only',personalOnly:true}]})})
    }
    setGroupEditor(null)
  }
  const deleteGroup=(id:string)=>{if(!window.confirm(text('Удалить раздел вместе со всеми критериями?','Delete this section and all its criteria?')))return;const removed=new Set(groups.find(group=>group.id===id)?.criteria.map(item=>item.id)||[]);patch({groups:groups.filter(group=>group.id!==id),openGroups:Object.fromEntries(Object.entries(saved.openGroups).filter(([key])=>key!==id)),users:Object.fromEntries(Object.entries(saved.users).map(([code,ratings])=>[code,Object.fromEntries(Object.entries(ratings).filter(([key])=>!removed.has(key)))]))})}
  const deleteCriterion=(groupId:string,id:string)=>{if(!window.confirm(text('Удалить критерий и его оценки?','Delete this criterion and its ratings?')))return;patch({groups:groups.map(group=>group.id!==groupId?group:{...group,criteria:group.criteria.filter(item=>item.id!==id)}),users:Object.fromEntries(Object.entries(saved.users).map(([code,ratings])=>[code,Object.fromEntries(Object.entries(ratings).filter(([key])=>key!==id))]))})}
  const countryHeading=(country:CompareCountry,mobile:boolean)=>{
    const color=country.category.trim()?getCategoryColor(country.category):'#7f93b8'
    const data=mobile?undefined:dataRanking.get(country.code)
    const dataLabel=data&&headerScoreLabel(country,trustModes.data[language],data.displayScore,data.rank)
    return <div className="compare-country-heading" key={country.code}>
      <div className="compare-country-name" onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}
        onClick={event=>{if(!(event.target as Element).closest('button'))onOpenCountry(country.code)}}>
        <CountryFlag code={country.code}/>
        <span className="compare-country-label">
          <span className="compare-country-marker" style={{color}} title={`${categoryLabel(country.category)||text('Без категории','No category')}${country.favorite?` · ${text('Избранное','Favorite')}`:''}`} aria-label={`${categoryLabel(country.category)||text('Без категории','No category')}${country.favorite?` · ${text('Избранное','Favorite')}`:''}`}>{country.favorite?<Star size={11} fill="currentColor" aria-hidden="true"/>:<i aria-hidden="true"/>}</span>
          <button type="button" className={`compare-country-title${data?.rank!=null?' compare-ranked-country':''}`} data-medal={rankMedal(data?.rank)} title={country.name} onClick={()=>onOpenCountry(country.code)}>{country.name}</button>
          {data&&<span className="compare-country-score" title={dataLabel}>
            <HeaderScore score={data.displayScore} rank={data.rank} language={language}/>
            <span className="sr-only">{dataLabel}</span>
          </span>}
        </span>
        <button type="button" className="compare-remove-country" onClick={()=>removeCountry(country.code)} aria-label={text(`Убрать ${country.name} из сравнения`,`Remove ${country.name} from comparison`)} title={text('Убрать из сравнения','Remove from comparison')}><X size={14}/></button>
      </div>
    </div>
  }
  const personalRanking=()=>{
    const mode=personal?text('Ваши оценки','Your ratings'):trustModes.you[language]
    return <div className="compare-personal-ranking">
      <ol aria-label={mode}>
        {youRanking.map(({country,displayScore,rank})=>{
          const label=headerScoreLabel(country,mode,displayScore,rank)
          return <li key={country.code} title={label}>
            <button type="button" className="compare-ranking-country" aria-label={label} onClick={()=>onOpenCountry(country.code)}>
              <HeaderScore score={displayScore} rank={rank} language={language} flagCode={country.code}/>
            </button>
          </li>
        })}
      </ol>
    </div>
  }
  const ratingCell=(country:CompareCountry,criterionId:string,criterionLabel:string,personalOnly:boolean)=>{
    const user=saved.users[country.code]?.[criterionId]??null
    const entry=personalOnly?null:scoreByKey[`${country.code}:${criterionId}`]
    const data=entry?.value??null
    return <CompareCell key={`${profileId}:${country.code}:${criterionId}`} country={country} criterionId={criterionId} criterionLabel={criterionLabel} data={data} dataYear={entry?.year} dataSources={entry?.sources||[]} personalOnly={personalOnly} user={user} language={language} onSave={(value,note)=>updateUser(country.code,criterionId,value,note)} onHoverCountry={onHoverCountry}/>
  }
  const renderMatrix=(shown:CompareCountry[],mobile=false)=><div className={`compare-matrix${mobile?' is-mobile':''}`} style={{'--compare-cols':shown.length} as React.CSSProperties}>
    <div className="compare-country-row">
      {!mobile&&personalRanking()}
      {shown.map(country=>countryHeading(country,mobile))}
    </div>
    {!personal&&<div className="compare-summary-row is-data-summary">
      <div className="compare-summary-label"><b>{text('Оценка по данным','Data score')}</b></div>
      {shown.map(country=>{
        const total=totalByCode.get(country.code)
        const coverage=scoreCoverage(total)
        return <div className="compare-summary-value" key={country.code} data-warning={total?.warning||undefined} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}>
          <strong>{number(total?.dataTotal??null)}</strong>
          {!mobile&&<dl className="compare-score-coverage">
            <div title={text('Критерии с актуальными данными из всех расчётных критериев','Criteria with current data out of all scoring criteria')}>
              <dt>{text('Актуально','Current')}</dt><dd>{coverage.current}</dd>
            </div>
            <div title={text('Критерии, вошедшие в оценку по данным','Criteria used in the data score')}>
              <dt>{text('В расчёте','In score')}</dt><dd>{coverage.inScore}</dd>
            </div>
          </dl>}
        </div>
      })}
    </div>
    }<div className="compare-summary-row is-user-summary">
      <div className="compare-summary-label"><b>{text('Ваши оценки','Your ratings')}</b></div>
      {shown.map(country=><div className="compare-summary-value" key={country.code} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}><strong>{number(totalByCode.get(country.code)?.userTotal??null)}</strong><small>{totalByCode.get(country.code)?.userCount||0}/{criteriaCount} {text('оценено','rated')}</small></div>)}
    </div>
    <div className="compare-final-row">
      <div className="compare-final-controls">
        <div className="compare-final-heading">
          <b>{text('Итог','Final')}</b>
          {!personal&&<small>{trustLabel}</small>}
          {!mobile&&renderRatingActions()}
        </div>
        {!personal&&<div className="compare-trust-options">{Object.values(trustModes).map(option=><button key={option.value} type="button" aria-pressed={trust===option.value} className={trust===option.value?'active':''} onClick={()=>patch({trust:option.value})}>{option[language]}</button>)}</div>}
      </div>
      {shown.map(country=>{
        const total=totalByCode.get(country.code)
        const medal=rankMedal(total?.rank)
        const missingUserRating=total?.userTotal==null&&(trust===trustModes.you.value||(trust===trustModes.equal.value&&total?.dataTotal!=null))
        return <div className="compare-final-score" key={country.code} data-country={country.code} data-rank={total?.rank??undefined} data-warning={total?.warning||undefined} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}>
          <strong>{number(total?.final??null)}</strong>
          {total?.rank!=null&&<span className="compare-rank-badge" data-medal={medal} data-provisional={total.rankProvisional||undefined} title={rankExplanation}>{medal&&<Medal size={13} aria-hidden="true"/>}{total.rank} {text('место','place')}</span>}
          {!personal&&warningLabel(country.code)&&<button type="button" className="compare-coverage-warning" onClick={()=>showCoverage(country.code)}>{warningLabel(country.code)}</button>}
          {missingUserRating&&<small className="compare-final-missing">{text('Нет личной оценки','No personal rating')}</small>}
        </div>
      })}
    </div>
    {groups.map(group=>{
      const open=Boolean(saved.openGroups[group.id])
      return <section className="compare-group" key={group.id}>
        <div className="compare-group-heading" onClick={event=>{if(!(event.target as Element).closest('button'))openGroup(group.id)}}>
          <button type="button" className="compare-group-toggle" aria-expanded={open}
            aria-label={text((open?'Свернуть раздел ':'Раскрыть раздел ')+group.title,(open?'Collapse section ':'Expand section ')+group.titleEn)}
            onClick={()=>openGroup(group.id)}/>
          <span className="compare-group-title"><ChevronRight className={open?'is-open':''} size={15}/>
            <b>{language==='ru'?group.title:group.titleEn}</b><small>{group.criteria.length} {text('критериев','criteria')}</small>
            {!mobile&&renderRatingActions(group)}
          </span>
        </div>
        {open&&group.criteria.map(criterion=><div className="compare-criterion-row" key={criterion.id}>
          <div className="compare-criterion-label">
            <b><InlineName value={language==='ru'?criterion.label:criterion.labelEn} label={text('Переименовать критерий','Rename criterion')} onSave={name=>renameCriterion(group.id,criterion.id,name)}/></b>
            {!personal&&!criterion.personalOnly&&<button type="button" className="compare-source-jump"
              title={text('Данные и источники','Data and sources')}
              aria-label={`${text('Данные и источники','Data and sources')} · ${language==='ru'?criterion.label:criterion.labelEn}`}
              onClick={event=>showSources(criterion.id,shown[0].code,event.currentTarget)}><BookOpen size={13} aria-hidden="true"/></button>}
          </div>
          <div className="compare-criterion-values">
            {shown.map(country=>ratingCell(country,criterion.id,language==='ru'?criterion.label:criterion.labelEn,Boolean(criterion.personalOnly)))}
          </div>
        </div>)}
      </section>
    })}
  </div>

  const detailCountry=countries.find(country=>country.code===coverageDetail?.code)
  const comparisonInformation = <div className="compare-footer-info">
    <span>{text('Индекс Atlos · 0–10, выше — лучше.','Atlos index · 0–10, higher is better.')} {checkedAt?text('Источники обновлены ','Sources refreshed ')+new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'}).format(new Date(checkedAt)):text('Полное обновление источников ещё не завершено.','Full source refresh has not completed yet.')} {(sourceStatus==='offline'||sourceStatus==='unavailable')?text('Обновление недоступно. Показан последний проверенный результат.','Refresh unavailable. Showing the last validated result.'):sourceStatus==='partial'?text('Часть источников недоступна. Сохранённые наблюдения продолжают использоваться с учётом их года.','Some sources are unavailable. Saved observations remain subject to their age limits.'):sourceStatus==='cached'?text('Показаны сохранённые наблюдения.','Showing saved observations.'):''} {cacheError&&text('Браузерный кеш недоступен. Сохранение между запусками временно ограничено.','Browser cache unavailable. Persistence between launches is temporarily limited.')}</span>
    <details className="compare-methodology">
      <summary>{text('Как считаются баллы','How scores are calculated')}</summary>
      <p>{text('«Данным» учитывает только статистику. «Себе» считает среднее ваших выставленных оценок. «Поровну» даёт каждому из этих баллов вес 50% и требует оба балла.', 'Data uses the statistical score. You uses the mean of your entered ratings. Equal gives each score a 50% weight and requires both scores.')}</p>
      <p>{text('Баллы 0–10 рассчитываются по фиксированным шкалам Atlos. Исходные значения, единицы, годы и источники доступны в ячейках. Предел возраста наблюдений — 3 года для безопасности, экономики и связи, 5 лет для здоровья и бытовых условий, 8 лет для образования, воздуха и питания. Старые публикации сохраняются в справке.','Scores 0–10 use fixed Atlos scales. Raw values, units, years and sources are available in each cell. Observation age limits are 3 years for institutions, economy and connectivity, 5 years for health and basic services, and 8 years for education, air and nutrition. Older publications remain in the details.')}</p>
      <p>{text('Для участия в рейтинге требуется минимум 60% расчётных критериев и 75% разделов с заполнением хотя бы наполовину. Для стандартного каталога это 17 из 28 критериев и 6 из 7 разделов. Общая база участников проходит тот же порог, разница годов ограничена двумя годами. Разделы имеют равный вес. Предварительные цифры рассчитаны по доступным критериям страны, места получают участники достаточной общей базы. Категория с заполнением менее 60% помечается «Мало данных». Инфляция и модельная безработица доступны справочно. Личные оценки смешиваются со статистикой в выбранной пропорции.','Ranking requires at least 60% of scoring criteria and 75% of sections covered at least halfway. The standard catalog requires 17 of 28 criteria and 6 of 7 sections. The shared basis must meet the same threshold, with observation years at most two years apart. Sections have equal weight. Preliminary figures use available country criteria. Places require a sufficient shared basis. Sections covered below 60% display “Limited data”. Inflation and modelled unemployment are context indicators. Personal ratings blend with statistics at the selected weight.')}</p>
      {detailCountry&&<ComparisonCoverageDetails country={detailCountry} groupId={coverageDetail?.groupId} groups={groups} scores={scoreList} total={totalByCode.get(detailCountry.code)!} commonIds={basis.indexCriterionIds} language={language}/>}
      <table className="compare-coverage-table">
        <thead><tr>
          <th scope="col">{text('Страна','Country')}</th>
          <th scope="col">{text('Опубликовано','Published')}</th>
          <th scope="col">{text('Актуально','Current')}</th>
          <th scope="col">{text('В расчёте','In score')}</th>
          <th scope="col">{text('Разделы','Sections')}</th>
          <th scope="col">{text('Общая база','Shared basis')}</th>
        </tr></thead>
        <tbody>{countries.map(country=>{
          const total=totalByCode.get(country.code)
          const coverage=scoreCoverage(total)
          return <tr key={country.code}>
            <th scope="row"><button type="button" className="compare-coverage-link" onClick={()=>setCoverageDetail({code:country.code})}>{country.name}</button></th>
            <td>{total?.dataCount??0}/{publishedCriteria}</td>
            <td>{coverage.current}</td>
            <td>{coverage.inScore}</td>
            <td>{total?.coveredGroups??0}/{total?.groupCount??0}</td>
            <td>{total?.indexCount??0}</td>
          </tr>
        })}</tbody>
      </table>
      <dl>{groups.flatMap(group=>group.criteria).map(criterion=>{const method=scoreList.find(score=>score.criterionId===criterion.id)?.data?.methodology?.[language];return method?<div key={criterion.id}><dt>{language==='ru'?criterion.label:criterion.labelEn}</dt><dd>{method}</dd></div>:null})}</dl>
    </details>
  </div>

  const desktopCountry=countries[0]
  const mobileSelected=countries.find(country=>country.code===mobileCountry)||desktopCountry
  const gapCountry=(code:string)=>countries.find(country=>country.code===code)||DEMO_COUNTRIES.find(country=>country.code===code)
  const criteriaById=new Map(groups.flatMap(group=>group.criteria.map(criterion=>[criterion.id,criterion] as const)))
  const sourceCriteria=[...criteriaById.values()].filter(criterion=>!criterion.personalOnly)
  const sourceCriterion=sourceCriteria.find(criterion=>criterion.id===sourceSelection?.criterionId)??sourceCriteria[0]
  const sourceCountry=countries.find(country=>country.code===sourceSelection?.code)??desktopCountry
  const sourceObservation=sourceCountry&&sourceCriterion ? scoreByKey[`${sourceCountry.code}:${sourceCriterion.id}`] : undefined
  const sourceContext=sourceCriterion&&sourceObservation?.sources.length&&!basis.indexCriterionIds.has(sourceCriterion.id)
    &&(!sourceObservation.availability||sourceObservation.availability==='available')

  return <section className="compare-workspace" ref={workspaceRoot} aria-label={text('Сравнение стран','Country comparison')}>

    {notice&&<div className="compare-notice" role="status">{notice}</div>}

    <div className="compare-mobile-country"><label>{text('Страна','Country')}<select value={mobileSelected?.code||''} onChange={event=>setMobileCountry(event.target.value)}>{countries.map(country=><option value={country.code} key={country.code}>{country.name}</option>)}</select></label></div>
    {!countries.length&&<div className="compare-empty-countries">{text('Стран пока нет. Добавьте страну, чтобы начать сравнение.','No countries selected. Add a country to start comparing.')}</div>}
    {countries.length>0&&<div className="compare-desktop-matrix">{renderMatrix(countries)}</div>}
    {mobileSelected&&<div className="compare-mobile-matrix">{renderMatrix([mobileSelected],true)}</div>}

    <footer className="compare-footer">
    {gaps.length>0&&<section className="compare-insights" aria-label={text('Расхождения с вашей оценкой','Differences from your ratings')}><b className="compare-insights-heading">{text('Расхождения с вами','Your biggest differences')}</b>{gaps.map(gap=>{const country=gapCountry(gap.code),criterion=criteriaById.get(gap.criterionId);const title=`${country?.name||gap.code} · ${language==='ru'?criterion?.label:criterion?.labelEn}`;return <article className="compare-insight-card" key={`${gap.code}:${gap.criterionId}`}><span className="compare-insight-title" title={title}>{title}</span><b className={gap.gap<0?'is-negative':''}>{formatGap(gap.gap,language)}</b><small>{text('данные','data')} <strong>{formatScore(gap.data,language)}</strong><span>→</span>{text('вы','you')} <strong>{formatScore(gap.user,language)}</strong></small></article>})}</section>}
    <div className="compare-toolbar"><div><h2>{personal?profileName:text('Сравнение стран','Country comparison')}</h2><small>{countries.length} {text(`из ${MAX_COMPARISON_COUNTRIES} стран`,`of ${MAX_COMPARISON_COUNTRIES} countries`)}</small></div><div className="compare-toolbar-actions"><button type="button" className="compare-add-country" aria-label={text('Управление сравнением','Manage comparison')} title={text('Разделы, критерии и страны','Sections, criteria and countries')} aria-haspopup="dialog" aria-expanded={managerOpen} onClick={()=>setManagerOpen(true)}><Settings2 size={15}/>{text('Управление','Manage')}</button><label className="compare-category-picker"><span className="sr-only">{text('Выбрать страны из категории','Select countries by category')}</span><select value="" onChange={event=>{addFromCategory(event.target.value);event.currentTarget.value=''}}><option value="">{text('Категория','Category')}</option>{selectedCategories.map(category=><option value={category} key={category}>{categoryLabel(category)}</option>)}</select><ChevronDown size={15}/></label><button type="button" className="compare-add-country" aria-label={text('Добавить страну','Add country')} title={text('Добавить страну','Add country')} onClick={()=>setPickerOpen(true)} disabled={countries.length>=MAX_COMPARISON_COUNTRIES}><Plus size={15}/>{text('Страна','Country')}</button></div></div>
    {personal?<p>{text('Только ваши оценки · 0–10. Итог — среднее заполненных критериев.','Your ratings only · 0–10. The total is the mean of rated criteria.')}</p>:comparisonInformation}
    {!personal&&sourceCountry&&sourceCriterion&&<details className="compare-source-panel" ref={sourcePanel}>
      <summary>{text('Данные и источники','Data and sources')}</summary>
      <div className="compare-source-filters">
        <label>{text('Показатель','Criterion')}<select value={sourceCriterion.id} onChange={event=>setSourceSelection({code:sourceCountry.code,criterionId:event.target.value})}>
          {groups.filter(group=>group.criteria.some(criterion=>!criterion.personalOnly)).map(group=><optgroup key={group.id} label={language==='ru'?group.title:group.titleEn}>
            {group.criteria.filter(criterion=>!criterion.personalOnly).map(criterion=><option key={criterion.id} value={criterion.id}>{language==='ru'?criterion.label:criterion.labelEn}</option>)}
          </optgroup>)}
        </select></label>
        <label>{text('Страна','Country')}<select value={sourceCountry.code} onChange={event=>setSourceSelection({code:event.target.value,criterionId:sourceCriterion.id})}>
          {countries.map(country=><option key={country.code} value={country.code}>{country.name}</option>)}
        </select></label>
        {sourceReturn.current?.button.isConnected&&<button type="button" onClick={returnToCriterion}>{text('К показателю','Back to criterion')}</button>}
      </div>
      {(language==='ru'?sourceCriterion.source:sourceCriterion.sourceEn)&&<p>{language==='ru'?sourceCriterion.source:sourceCriterion.sourceEn}</p>}
      {sourceObservation?<ComparisonObservationDetails observation={sourceObservation} sources={sourceObservation.sources} score={sourceObservation.value}
        language={language} formatValue={source=>`${observationValue(source,language)} ${observationUnit(source,language)}`.trim()}
        sourceName={source=>sourceLabel(source.name,language)}/>:<p>{text('Нет данных по этому показателю.','No data for this criterion.')}</p>}
      {sourceContext&&<p>{sourceObservation.comparable===false?text('Годы различаются · вне итога','Different years · outside total'):text('Вне общей базы итога','Outside the shared total basis')}</p>}
      {sourceObservation?.methodology?.[language]&&<p>{sourceObservation.methodology[language]}</p>}
    </details>}
    </footer>
    {(loading||restoring)&&<span className="compare-loading" aria-live="polite">{restoring?text('Восстановление данных…','Restoring data…'):text('Обновление данных…','Refreshing data…')}</span>}
    {managerOpen&&<ComparisonManager key={profileId} profileControls={profileControls} groups={groups} countries={countries} openGroups={saved.openGroups} language={language} lightMode={lightMode} suspended={Boolean(groupEditor||pickerOpen)}
      onClose={()=>setManagerOpen(false)} onAddGroup={()=>setGroupEditor({kind:'group',name:''})} onAddCriterion={groupId=>setGroupEditor({kind:'criterion',groupId,name:''})}
      onEditGroup={group=>setGroupEditor({kind:'group',groupId:group.id,name:language==='ru'?group.title:group.titleEn})} onEditCriterion={(group,criterion)=>setGroupEditor({kind:'criterion',groupId:group.id,criterionId:criterion.id,name:language==='ru'?criterion.label:criterion.labelEn})}
      onRenameGroup={renameGroup} onRenameCriterion={renameCriterion} onDeleteGroup={deleteGroup} onDeleteCriterion={deleteCriterion} onMoveGroup={moveGroup} onMoveCriterion={moveCriterion}
      onTransferCriterion={(sourceId,targetId,criterionId)=>setSaved(current=>({...current,groups:transferCriterion(current.groups,sourceId,targetId,criterionId)}))}
      onExpandAll={expanded=>patch({openGroups:Object.fromEntries(groups.map(group=>[group.id,expanded]))})} onToggleGroup={openGroup}
      onAddCountry={()=>setPickerOpen(true)} onRemoveCountry={removeCountry} onMoveCountry={moveCountry} onExperience={updateExperience}/>}
    {groupEditor&&createPortal(<div className={`compare-modal-backdrop${lightMode?' is-light':''}`} onMouseDown={event=>{if(event.target===event.currentTarget)setGroupEditor(null)}}><section className="compare-country-picker compare-group-editor" role="dialog" aria-modal="true" aria-labelledby="compare-group-editor-title" onKeyDown={event=>{if(event.key==='Escape')setGroupEditor(null)}}><header><div><h3 id="compare-group-editor-title">{groupEditor.kind==='group'?(groupEditor.groupId?text('Переименовать раздел','Rename section'):text('Новый раздел','New section')):(groupEditor.criterionId?text('Переименовать критерий','Rename criterion'):text('Новый критерий','New criterion'))}</h3></div><button type="button" onClick={()=>setGroupEditor(null)} aria-label={text('Закрыть','Close')}><X size={16}/></button></header><label>{text('Название','Name')}<input autoFocus value={groupEditor.name} onChange={event=>setGroupEditor({...groupEditor,name:event.target.value})}/></label><button type="button" className="compare-save-rating" disabled={!groupEditor.name.trim()} onClick={saveGroupEditor}>{text('Сохранить','Save')}</button></section></div>,document.body)}{pickerOpen&&createPortal(<div className={`compare-modal-backdrop${lightMode?' is-light':''}`} onMouseDown={event=>{if(event.target===event.currentTarget)setPickerOpen(false)}}><section className="compare-country-picker" role="dialog" aria-modal="true" aria-labelledby="compare-picker-title" onKeyDown={event=>{if(event.key==='Escape')setPickerOpen(false)}}><header><div><h3 id="compare-picker-title">{text('Добавить страну','Add a country')}</h3><small>{text('Выберите страну из списка','Choose a country from the list')}</small></div><button type="button" onClick={()=>setPickerOpen(false)} aria-label={text('Закрыть','Close')}><X size={16}/></button></header><input aria-label={text('Поиск страны','Search countries')} autoFocus type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder={text('Поиск по стране или коду','Search by country or code')}/><div className="compare-picker-list">{filteredCandidates.map(candidate=><button type="button" key={candidate.code} onClick={()=>addCountry(candidate)}><CountryFlag code={candidate.code} picker/><span><b>{candidate.name}</b><small>{categoryLabel(candidate.category)||text('Без категории','No category')}</small></span><Plus size={15}/></button>)}{!filteredCandidates.length&&<p>{text('Стран не найдено или уже все выбраны','No countries found, or all are already selected')}</p>}</div></section></div>,document.body)}
  </section>
}
