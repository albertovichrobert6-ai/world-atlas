import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronRight, Medal, MessageSquarePlus, Plus, Settings2, Star, X } from 'lucide-react'
import { buildCountryCandidates, normalizeCountryCode, type CountryCandidate } from './countryCatalog'
import ComparisonManager from './ComparisonManager'
import InlineName from './InlineName'
import { moveById, replaceComparisonCountries, transferCriterion } from './comparisonEditing'
import { MAX_COMPARISON_COUNTRIES } from './comparisonLimits'
import { migrateComparisonCatalog } from './comparisonMigration'
import './comparison.css'
import { useWorkspace } from './WorkspaceContext'
import type { WorkspaceStorage } from './workspaceModel'
import {
  calculateTotals, comparisonBasis, COMPARISON_CATALOG_VERSION, CRITERION_GROUPS, DEMO_COUNTRIES,
  groupAverages, topGaps,
  type CompareCountry, type CompareScore, type CriterionGroup, type DataSource, type Experience, type InternetScore, type UserScore,
} from './comparisonModel'

type SavedComparison = { countries: CompareCountry[]; users: Record<string,Record<string,UserScore|number|null>>; trust: number; openGroups: Record<string,boolean>; groups: CriterionGroup[]; catalogVersion:number }
type GroupEditor = { kind:'group'|'criterion'; groupId?:string; criterionId?:string; ru:string; en:string }
const STORAGE_KEY = 'world-atlas-comparison-v1'
const DEFAULT_OPEN_GROUPS = { institutions:true,economy:true,health:false,education_access:false,digital:false,basic_services:false,environment_food:false }

function CountryFlag({ code, picker = false }: { code: string; picker?: boolean }) {
  const [failed, setFailed] = useState(false)
  return <span className={`compare-country-flag${picker ? ' is-picker' : ''}`} title={code} aria-hidden="true">
    {failed && <span className="compare-country-code-fallback">{code}</span>}
    {!failed && <img src={`/flags/${code.toLowerCase()}.png`} alt="" loading="lazy" onError={() => setFailed(true)}/>}
  </span>
}

function readSavedComparison(candidates: CountryCandidate[],storage:WorkspaceStorage): SavedComparison {
  try {
    const saved = JSON.parse(storage.getItem(STORAGE_KEY) || 'null') as Partial<SavedComparison> | null
    if (saved && Array.isArray(saved.countries)) {
      if(saved.catalogVersion!==COMPARISON_CATALOG_VERSION&&!storage.getItem(`${STORAGE_KEY}-before-catalog-v2`))storage.setItem(`${STORAGE_KEY}-before-catalog-v2`,JSON.stringify(saved))
      const users: SavedComparison['users'] = {}
      for (const [storedCode, ratings] of Object.entries(saved.users || {})) {
        const code = normalizeCountryCode(storedCode) || storedCode
        users[code] = { ...users[code], ...Object.fromEntries(Object.entries(ratings || {}).filter(([,rating]) => typeof rating === 'object' && rating !== null)) }
      }
      return migrateComparisonCatalog({
      countries: saved.countries.reduce<CompareCountry[]>((selected,country)=>{
        const code=country&&typeof country.code==='string'?normalizeCountryCode(country.code):''
        if(code&&!selected.some(item=>item.code===code)&&selected.length<MAX_COMPARISON_COUNTRIES)selected.push({...country,code})
        return selected
      },[]),
      users,
      trust: [0.7,0.5,0.3].includes(Number(saved.trust)) ? Number(saved.trust) : 0.5,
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

function CompareCell({ country, criterionId, criterionLabel, criterionSource, data, dataYear, dataSources, methodology, inIndex, comparable, user, language, onSave, onHoverCountry }: {
  country:CompareCountry; criterionId:string; criterionLabel:string; criterionSource:string; data:number|null; dataYear?:number; dataSources:DataSource[]; methodology?:string; inIndex:boolean; comparable?:boolean; user:UserScore|number|null; language:'ru'|'en'; onSave:(value:number|null,note:string)=>void; onHoverCountry?:(code:string|null)=>void
}) {
  const userValue = typeof user === 'number' ? user : user?.value ?? null
  const userNote = typeof user === 'object' && user ? user.note || '' : ''
  const [noteOpen,setNoteOpen] = useState(false)
  const [note,setNote] = useState(userNote)
  useEffect(()=>{ if(!noteOpen) setNote(userNote) },[noteOpen,userNote])
  const text = (ru:string,en:string) => language === 'ru' ? ru : en
  const gap = data != null && userValue != null ? userValue-data : null
  const sliderValue = userValue ?? 5
  const unit=(source:DataSource)=>language==='ru'?({'per 100,000':'на 100 тыс.','per 1,000 live births':'на 1 000 живорожд.','per 100,000 live births':'на 100 тыс. живорожд.','per 100 people':'на 100 жителей','2021 intl.$':'межд. $ 2021','µg/m³':'мкг/м³','years':'лет','/100':'из 100'}[source.unit||'']||source.unit||''):source.unit||''
  const rawValue=(source:DataSource)=>`${source.qualifier==='<'?'< ':''}${rawFormats[language].format(source.value)}`
  const sourceText = (source:DataSource) => `${sourceLabel(source.name,language)}: ${rawValue(source)} ${unit(source)} · ${source.year || dataYear || ''}\n${source.loadedAt?text('Загружено: ','Retrieved: ')+source.loadedAt:''}${source.sourceUpdatedAt?' · '+text('Релиз: ','Release: ')+source.sourceUpdatedAt:''}${source.license?' · '+source.license:''}`
  const saveNote = () => { if(userValue != null) onSave(userValue,note); setNoteOpen(false) }
  return <div className="compare-cell" data-criterion={criterionId} data-country={country.code} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}>
    {dataSources.length>0&&<div className="compare-raw-observations">{dataSources.map((source,index)=><div className="compare-raw-observation" key={`${source.indicatorId}:${index}`} title={sourceText(source)}><strong>{rawValue(source)}</strong><span>{unit(source)}</span><time>{source.year||dataYear}</time></div>)}</div>}
    <div className="compare-cell-values">
      <span className={data==null?'compare-no-data':'compare-data-value'} title={methodology}>{data==null?(dataSources.length?text('справочно','context'):text('нет данных','no data')):<>{formatScore(data,language)}<small> / 10</small></>}</span>
      {gap!=null&&<span className={`compare-gap ${gap<0?'is-negative':''}`}>{formatGap(gap,language)}</span>}
      <span className={`compare-user-value${userValue==null?' is-empty':''}`}>{text('вы','you')} <span className="compare-rating-number">{formatScore(userValue,language)}</span></span>
      {userValue!=null&&<span className="compare-rating-actions"><button type="button" onClick={()=>setNoteOpen(open=>!open)} aria-label={text('Заметка к оценке','Rating note')} title={text('Заметка к оценке','Rating note')}><MessageSquarePlus size={12}/></button><button type="button" onClick={()=>{onSave(null,'');setNoteOpen(false)}} aria-label={text('Сбросить мою оценку','Reset my rating')} title={text('Сбросить мою оценку','Reset my rating')}><X size={12}/></button></span>}
    </div>
    {dataSources.length>0&&<small className="compare-data-sources" title={`${dataSources.map(sourceText).join('\n')}\n${methodology||''}`}>{dataSources.map((source,index)=><span key={`${source.name}:${index}`}><a href={source.url} target="_blank" rel="noreferrer">{sourceLabel(source.name,language)}</a>{index<dataSources.length-1?' / ':''}</span>)}</small>}
    {dataSources.length>0&&!inIndex&&<small className="compare-context-reason">{comparable===false?text('Годы различаются · вне итога','Different years · outside total'):text('Вне общей базы итога','Outside the shared total basis')}</small>}
    <div className={`compare-score-control${userValue==null?' is-unrated':''}`}>
      <div className="compare-score-track" aria-hidden="true">
        {data!=null&&<span className="compare-data-bar" style={{width:`${data*10}%`}}/>}
        <span className={`compare-user-diamond${userValue==null?' is-empty':''}`} style={{left:`${sliderValue*10}%`}}>{userValue==null&&<Plus size={8}/>}</span>
      </div>
      <input className="compare-direct-rating" type="range" min="0" max="10" step="0.1" value={sliderValue}
        aria-label={`${country.name} · ${criterionLabel} · ${text('Ваша оценка','Your rating')}`}
        aria-valuetext={userValue==null?text('Нет оценки. Перетащите ромб или используйте стрелки.','Not rated. Drag the diamond or use arrow keys.'):formatScore(userValue,language)}
        title={text('Перетащите ромб · стрелки меняют оценку · Delete сбрасывает','Drag the diamond · arrow keys adjust · Delete resets')}
        onPointerDown={()=>{if(userValue==null)onSave(sliderValue,userNote)}}
        onChange={event=>onSave(Number(event.currentTarget.value),userNote)}
        onKeyDown={event=>{if(event.key==='Delete'||event.key==='Backspace'){event.preventDefault();event.stopPropagation();onSave(null,'')}else if(userValue==null&&(event.key==='Enter'||event.key===' ')){event.preventDefault();onSave(sliderValue,userNote)}}}/>
    </div>
    {userNote&&!noteOpen&&<small className="compare-user-note" title={userNote}>{userNote}</small>}
    {noteOpen&&<div className="compare-inline-note"><textarea autoFocus value={note} maxLength={240} onChange={event=>setNote(event.target.value)} onBlur={saveNote} onKeyDown={event=>{event.stopPropagation();if(event.key==='Escape'){setNote(userNote);setNoteOpen(false)}if(event.key==='Enter'&&(event.ctrlKey||event.metaKey))saveNote()}} placeholder={text('Заметка · сохранится при выходе','Note · saved when you leave')}/></div>}
  </div>
}

export default function ComparisonPanel({ candidates, categories, language, categoryLabel, getCategoryColor, lightMode, onHoverCountry, requestedCountry, onRequestHandled }: {
  candidates:CountryCandidate[]; categories:string[]; language:'ru'|'en'; categoryLabel:(value:string)=>string; getCategoryColor:(value:string)=>string; lightMode:boolean; onHoverCountry?:(code:string|null)=>void; requestedCountry?:string|null; onRequestHandled?:()=>void
}) {
  const {storage}=useWorkspace()
  const [saved,setSaved]=useState<SavedComparison>(()=>readSavedComparison(candidates,storage))
  const [pickerOpen,setPickerOpen]=useState(false)
  const [groupEditor,setGroupEditor]=useState<GroupEditor|null>(null)
  const [managerOpen,setManagerOpen]=useState(false)
  const [query,setQuery]=useState('')
  const [notice,setNotice]=useState('')
  const [mobileCountry,setMobileCountry]=useState(saved.countries[0]?.code||'')
  const [checkedAt,setCheckedAt]=useState<string|null>(null)
  const [scoreByKey,setScoreByKey]=useState<Record<string,InternetScore>>({})
  const [loading,setLoading]=useState(false)
  const [sourceStatus,setSourceStatus]=useState<string|null>(null)
  const text=(ru:string,en:string)=>language==='ru'?ru:en
  const allCandidates=useMemo(()=>buildCountryCandidates([
    ...candidates,
    ...DEMO_COUNTRIES.filter(country=>!candidates.some(candidate=>normalizeCountryCode(candidate.code)===country.code)),
  ],language),[candidates,language])
  const candidateByCode=useMemo(()=>new Map(allCandidates.map(country=>[country.code,country])),[allCandidates])
  useEffect(()=>{
    if(!requestedCountry)return
    const candidate=candidateByCode.get(requestedCountry)
    if(candidate){
      if(saved.countries.length>=MAX_COMPARISON_COUNTRIES&&!saved.countries.some(country=>country.code===candidate.code))setNotice(text(`В сравнении уже ${MAX_COMPARISON_COUNTRIES} стран. Уберите одну, чтобы добавить новую.`,`Comparison already has ${MAX_COMPARISON_COUNTRIES} countries. Remove one to add another.`))
      else {setMobileCountry(candidate.code);setSaved(current=>current.countries.some(country=>country.code===candidate.code)?current:replaceComparisonCountries(current,[...current.countries,{...candidate,experience:'never'}]))}
    }
    onRequestHandled?.()
  },[requestedCountry,candidateByCode,onRequestHandled,language,saved.countries])

  useEffect(()=>{try{storage.setItem(STORAGE_KEY,JSON.stringify(saved))}catch{}},[saved])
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
  useEffect(()=>{
    if(!saved.countries.length)return
    let live=true
    let request:Promise<void>|null=null
    const codes=saved.countries.map(country=>country.code)
    const params=new URLSearchParams({countries:codes.join(',')})
    const refresh=()=>{
      if(request)return request
      request=(async()=>{
      setLoading(true)
      try {
        const scoresResponse=await fetch(`/api/compare?${params}`,{cache:'no-store'})
        if(!scoresResponse.ok)throw new Error('Comparison data unavailable')
        const scores=(await scoresResponse.json()) as CompareScore[]
        const metaResponse=await fetch('/api/meta',{cache:'no-store'}).catch(()=>null)
        const meta=metaResponse?.ok?await metaResponse.json():null
        if(live){setScoreByKey(Object.fromEntries(scores.map(score=>[`${score.countryCode}:${score.criterionId}`,score.data])));if(meta)setCheckedAt(meta.checkedAt||null);setSourceStatus(meta?.status||'partial')}
      } catch { if(live)setSourceStatus('offline') }
      finally { if(live)setLoading(false) }
      })().finally(()=>{request=null})
      return request
    }
    const refreshWhenVisible=()=>{if(document.visibilityState==='visible')void refresh()}
    void refresh()
    const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void refresh()},5*60_000)
    window.addEventListener('focus',refreshWhenVisible)
    document.addEventListener('visibilitychange',refreshWhenVisible)
    return()=>{live=false;window.clearInterval(timer);window.removeEventListener('focus',refreshWhenVisible);document.removeEventListener('visibilitychange',refreshWhenVisible)}
  },[saved.countries])

  const countries=saved.countries.map(country=>{
    const candidate=candidateByCode.get(country.code)
    const demo=DEMO_COUNTRIES.find(item=>item.code===country.code)
    return { ...country, name:candidate?.name||country.name||country.code, category:candidate?.category||country.category||demo?.category||'', favorite:candidate?Boolean(candidate.favorite):Boolean(country.favorite), experience:saved.countries.find(item=>item.code===country.code)?.experience||demo?.experience||'never' }
  })
  const scoreList:CompareScore[]=Object.entries(scoreByKey).map(([key,data])=>{
    const [countryCode,criterionId]=key.split(':')
    return {countryCode,criterionId,data}
  })
  const groups=saved.groups
  const basis=comparisonBasis(countries,scoreList,groups)
  const totals=calculateTotals(countries,scoreList,saved.users,saved.trust,groups)
  const totalByCode=new Map(totals.map(total=>[total.code,total]))
  const provisionalRanks=totals.some(total=>total.rankProvisional)
  const rankExplanation=basis.indexCriterionIds.size
    ?text(`Места среди выбранных стран по ${basis.indexCriterionIds.size} из ${basis.eligibleCount} общих критериев. При неполном охвате места предварительные.`,`Places among selected countries using ${basis.indexCriterionIds.size} of ${basis.eligibleCount} shared criteria. Places are provisional when coverage is incomplete.`)
    :text('Предварительные места по вашим личным оценкам; сопоставимого статистического итога пока нет.','Provisional places based on your personal ratings; no comparable data total is available yet.')
  const gaps=topGaps(countries,scoreList,saved.users,3,groups)
  const selectedCategories=categories.filter(category=>candidates.some(country=>country.category===category))
  const locale=language==='ru'?'ru-RU':'en-US'
  const number=(value:number|null)=>formatScore(value,language)
  const patch=(value:Partial<SavedComparison>)=>setSaved(current=>({...current,...value}))
  const showNotice=(message:string)=>{setNotice(message);window.setTimeout(()=>setNotice(''),3500)}
  const updateUser=(countryCode:string,criterionId:string,value:number|null,note:string)=>setSaved(current=>{
    const users={...current.users,[countryCode]:{...current.users[countryCode]}}
    if(value==null)delete users[countryCode][criterionId]
    else users[countryCode][criterionId]={value,note:note.trim()||undefined,updatedAt:new Date().toISOString()}
    if(!Object.keys(users[countryCode]).length)delete users[countryCode]
    return {...current,users}
  })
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
  const renameGroup=(groupId:string,name:string)=>setSaved(current=>({...current,groups:current.groups.map(group=>group.id===groupId?{...group,[language==='ru'?'title':'titleEn']:name}:group)}))
  const renameCriterion=(groupId:string,criterionId:string,name:string)=>setSaved(current=>({...current,groups:current.groups.map(group=>group.id===groupId?{...group,criteria:group.criteria.map(criterion=>criterion.id===criterionId?{...criterion,[language==='ru'?'label':'labelEn']:name}:criterion)}:group)}))
  const moveGroup=(groupId:string,direction:-1|1)=>setSaved(current=>({...current,groups:moveById(current.groups,groupId,direction)}))
  const moveCriterion=(groupId:string,criterionId:string,direction:-1|1)=>setSaved(current=>({...current,groups:current.groups.map(group=>group.id===groupId?{...group,criteria:moveById(group.criteria,criterionId,direction)}:group)}))
  const moveCountry=(code:string,direction:-1|1)=>setSaved(current=>({...current,countries:moveById(current.countries.map(country=>({id:country.code})),code,direction).map(item=>current.countries.find(country=>country.code===item.id)!)}))
  const saveGroupEditor=()=>{
    if(!groupEditor)return
    const ru=groupEditor.ru.trim(),en=groupEditor.en.trim()
    if(!ru||!en)return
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
  const countryHeading=(country:CompareCountry)=>{
    const color=country.category.trim()?getCategoryColor(country.category):'#7f93b8'
    const exp=experienceLabel(country.experience,language)
    return <div className="compare-country-heading" key={country.code}>
      <div className="compare-country-name" onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}><CountryFlag code={country.code}/><b>{country.name}</b><button type="button" className="compare-remove-country" onClick={()=>removeCountry(country.code)} aria-label={text(`Убрать ${country.name} из сравнения`,`Remove ${country.name} from comparison`)} title={text('Убрать из сравнения','Remove from comparison')}><X size={14}/></button></div>
      <div className="compare-country-badges"><span className="compare-category-badge" style={{'--category-color':color} as CSSProperties}>{country.favorite?<Star className="compare-category-favorite" size={12} fill="currentColor" aria-hidden="true"/>:<i aria-hidden="true"/>}{categoryLabel(country.category)||text('Без категории','No category')}</span><button type="button" className="compare-experience-badge" onClick={()=>updateExperience(country.code)} title={text('Нажмите, чтобы изменить опыт','Click to change your experience')}>{exp}</button></div>
    </div>
  }
  const ratingCell=(country:CompareCountry,criterionId:string,criterionLabel:string,criterionSource:string,personalOnly:boolean)=>{
    const user=saved.users[country.code]?.[criterionId]??null
    const entry=personalOnly?null:scoreByKey[`${country.code}:${criterionId}`]
    const data=entry?.value??null
    return <CompareCell key={`${country.code}:${criterionId}`} country={country} criterionId={criterionId} criterionLabel={criterionLabel} criterionSource={criterionSource} data={data} dataYear={entry?.year} dataSources={entry?.sources||[]} methodology={entry?.methodology?.[language]} inIndex={basis.indexCriterionIds.has(criterionId)} comparable={entry?.comparable} user={user} language={language} onSave={(value,note)=>updateUser(country.code,criterionId,value,note)} onHoverCountry={onHoverCountry}/>
  }
  const renderMatrix=(shown:CompareCountry[],mobile=false)=><div className={`compare-matrix${mobile?' is-mobile':''}`} style={{'--compare-cols':shown.length} as React.CSSProperties}>
    <div className="compare-country-row">
      {shown.map(countryHeading)}
    </div>
    <div className="compare-summary-row">
      <div className="compare-summary-label"><b>{text('По общей базе данных','Shared data basis')}</b><small>{text('одинаковые критерии · равный вес разделов','same criteria · equal section weights')}</small></div>
      {shown.map(country=><div className="compare-summary-value" key={country.code} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}><strong>{number(totalByCode.get(country.code)?.dataTotal??null)}</strong><small>{text('данных:','data:')} {totalByCode.get(country.code)?.dataCount||0} / {groups.flatMap(group=>group.criteria).filter(criterion=>!criterion.personalOnly).length}<br/>{text('в итоге:','in total:')} {basis.indexCriterionIds.size} {text('общих критериев','shared criteria')}</small></div>)}
    </div>
    <div className="compare-summary-row is-user-summary">
      <div className="compare-summary-label"><b>{text('По вашему опыту','Your experience')}</b><small>{text('только ваши оценки','your ratings only')}</small></div>
      {shown.map(country=><div className="compare-summary-value" key={country.code} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}><strong>{number(totalByCode.get(country.code)?.userTotal??null)}</strong><small>{text('критериев:','criteria:')} {totalByCode.get(country.code)?.userCount||0} {text('из','of')} {groups.reduce((sum,group)=>sum+group.criteria.length,0)}</small></div>)}
    </div>
    <div className="compare-final-row">
      <div className="compare-final-controls"><b>{text('Итог','Final')}</b><small>{Math.round(saved.trust*100)}% {text('данные','data')} · {Math.round((1-saved.trust)*100)}% {text('вы','you')}</small><div className="compare-trust-options">{([{value:0.7,ru:'Данным',en:'Data'},{value:0.5,ru:'Поровну',en:'Equal'},{value:0.3,ru:'Себе',en:'You'}]).map(option=><button key={option.value} type="button" aria-pressed={saved.trust===option.value} className={saved.trust===option.value?'active':''} onClick={()=>patch({trust:option.value})}>{language==='ru'?option.ru:option.en}</button>)}</div>{provisionalRanks&&<small className="compare-ranking-note" title={rankExplanation}>{text('Предварительные места','Provisional places')}</small>}</div>
      {shown.map(country=>{
        const total=totalByCode.get(country.code)
        const medal=total?.rank===1?'gold':total?.rank===2?'silver':total?.rank===3?'bronze':undefined
        return <div className="compare-final-score" key={country.code} data-country={country.code} data-rank={total?.rank??undefined} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}>
          <strong>{number(total?.final??null)}</strong>
          {total?.rank!=null&&<span className="compare-rank-badge" data-medal={medal} data-provisional={total.rankProvisional||undefined} title={rankExplanation}>{medal&&<Medal size={13} aria-hidden="true"/>}{total.rank} {text('место','place')}</span>}
        </div>
      })}
    </div>
    {groups.map(group=>{
      const open=Boolean(saved.openGroups[group.id])
      return <section className="compare-group" key={group.id}>
        <button type="button" className="compare-group-heading" aria-expanded={open} aria-label={text((open?'Свернуть раздел: ':'Раскрыть раздел: ')+group.title,(open?'Collapse section: ':'Expand section: ')+group.titleEn)} onClick={()=>openGroup(group.id)}><span className="compare-group-title"><ChevronRight className={open?'is-open':''} size={16}/><b>{language==='ru'?group.title:group.titleEn}</b><small>{group.criteria.length} {text('критериев','criteria')}</small></span>{shown.map(country=>{
          const summary=groupAverages(country,group,scoreList,saved.users,basis.criterionIds)
          const included=group.criteria.some(criterion=>basis.indexCriterionIds.has(criterion.id))
          const dataTitle=summary.dataTotal==null?text('Нет доступных данных для оценки категории.','No data available to score this section.'):`${summary.dataBasis==='shared'?text('Общие сопоставимые критерии','Shared comparable criteria'):text('Доступные критерии этой страны; общей базы для категории нет','Available criteria for this country; no shared section basis')}: ${summary.dataCount} / ${summary.eligibleCount}. ${included?text('Раздел входит в итоговый индекс.','Section included in the final index.'):text('Раздел не входит в итоговый индекс: недостаточно общей базы.','Section excluded from the final index: insufficient shared coverage.')}`
          return <span className="compare-group-averages" key={country.code} data-country={country.code} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}><b title={dataTitle} data-basis={summary.dataBasis}>{number(summary.dataTotal)}</b>{summary.eligibleCount>0&&<small className="compare-group-coverage" title={dataTitle}>{summary.dataCount}/{summary.eligibleCount}</small>}<b title={summary.userTotal==null?text('Вы ещё не оценили критерии этого раздела.','You have not rated this section yet.'):text('Среднее ваших оценок раздела.','Average of your ratings in this section.')}>{summary.userTotal==null?'—':`${text('вы','you')} ${number(summary.userTotal)}`}</b></span>
        })}</button>
        {open&&group.criteria.map(criterion=><div className="compare-criterion-row" key={criterion.id}>
          <div className="compare-criterion-label"><b><InlineName value={language==='ru'?criterion.label:criterion.labelEn} label={text('Переименовать критерий','Rename criterion')} onSave={name=>renameCriterion(group.id,criterion.id,name)}/></b><small>{language==='ru'?criterion.source:criterion.sourceEn}</small></div>
          {shown.map(country=>ratingCell(country,criterion.id,language==='ru'?criterion.label:criterion.labelEn,language==='ru'?criterion.source:criterion.sourceEn,Boolean(criterion.personalOnly)))}
        </div>)}
      </section>
    })}
  </div>

  const comparisonInformation = <div className="compare-footer-info"><span>{text('Индекс Atlos · 0–10, выше — лучше.','Atlos index · 0–10, higher is better.')} {checkedAt?text('Источники обновлены: ','Sources refreshed: ')+new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'}).format(new Date(checkedAt)):text('Полное обновление источников ещё не завершено.','Full source refresh has not completed yet.')} {sourceStatus==='offline'?text('Нет связи: показан последний загруженный результат.','Offline: showing the last loaded result.'):sourceStatus==='partial'?text('Часть источников недоступна; проверяйте годы наблюдений.','Some sources are unavailable; check observation years.'):''}</span><details className="compare-methodology"><summary>{text('Как считаются баллы','How scores are calculated')}</summary><p>{text('Баллы 0–10 — фиксированные шкалы Atlos, а не официальный рейтинг организаций. Рядом показаны исходные значения, единицы и годы. Для каждого критерия выбирается свежий общий год; если его нет — ближайшие доступные годы. Разница более двух лет исключает критерий из итога. Наблюдения старше восьми лет не используются.','Scores 0–10 use fixed Atlos scales, not official organizational rankings. Raw values, units and years are displayed. A recent shared year is preferred per criterion; otherwise nearby years are used. A gap over two years excludes the criterion from the total. Observations over eight years old are excluded.')}</p><p>{text('В статистический итог входят только критерии, доступные всем выбранным странам; разделы имеют равный вес. В раздел должно войти не менее половины его критериев. При общей базе менее 60% критериев или 75% разделов места считаются предварительными. Оценки категорий видны и для разделов, не вошедших в итог. Инфляция и модельная безработица показаны справочно. Пропуски не заменяются нулями или средними. Ваш опыт остаётся личной оценкой: итог смешивает её со статистикой в выбранной пропорции.','The data total uses only criteria shared by all selected countries, with equal section weights. At least half a section’s criteria must be shared. Places are provisional below 60% of eligible criteria or 75% of sections. Section scores remain visible even when excluded from the total. Inflation and modelled unemployment are context only. Missing values are never replaced by zero or an average. Your experience remains subjective: the final combines it with statistics at the selected weight.')}</p><dl>{groups.flatMap(group=>group.criteria).map(criterion=>{const method=scoreList.find(score=>score.criterionId===criterion.id)?.data?.methodology?.[language];return method?<div key={criterion.id}><dt>{language==='ru'?criterion.label:criterion.labelEn}</dt><dd>{method}</dd></div>:null})}</dl></details></div>

  const desktopCountry=countries[0]
  const mobileSelected=countries.find(country=>country.code===mobileCountry)||desktopCountry
  const gapCountry=(code:string)=>countries.find(country=>country.code===code)||DEMO_COUNTRIES.find(country=>country.code===code)
  const criteriaById=new Map(groups.flatMap(group=>group.criteria.map(criterion=>[criterion.id,criterion] as const)))
  return <section className="compare-workspace" aria-label={text('Сравнение стран','Country comparison')}>

    {countries.length<2&&<div className="compare-minimum-notice" role="status">{text('Добавьте ещё одну страну, чтобы сравнить результаты','Add another country to compare results')}</div>}
    {notice&&<div className="compare-notice" role="status">{notice}</div>}

    <div className="compare-mobile-country"><label>{text('Страна','Country')}<select value={mobileSelected?.code||''} onChange={event=>setMobileCountry(event.target.value)}>{countries.map(country=><option value={country.code} key={country.code}>{country.name}</option>)}</select></label></div>
    {!countries.length&&<div className="compare-empty-countries">{text('Стран пока нет. Добавьте страну, чтобы начать сравнение.','No countries selected. Add a country to start comparing.')}</div>}
    {countries.length>0&&<div className="compare-desktop-matrix">{renderMatrix(countries)}</div>}
    {mobileSelected&&<div className="compare-mobile-matrix">{renderMatrix([mobileSelected],true)}</div>}

    <footer className="compare-footer">
    {comparisonInformation}
    <div className="compare-toolbar"><div><h2>{text('Сравнение стран','Country comparison')}</h2><small>{countries.length} {text(`из ${MAX_COMPARISON_COUNTRIES} стран`,`of ${MAX_COMPARISON_COUNTRIES} countries`)}</small></div><div className="compare-toolbar-actions"><button type="button" className="compare-add-country" aria-label={text('Управление сравнением','Manage comparison')} title={text('Разделы, критерии и страны','Sections, criteria and countries')} aria-haspopup="dialog" aria-expanded={managerOpen} onClick={()=>setManagerOpen(true)}><Settings2 size={15}/>{text('Управление','Manage')}</button><label className="compare-category-picker"><span className="sr-only">{text('Выбрать страны из категории','Select countries by category')}</span><select value="" onChange={event=>{addFromCategory(event.target.value);event.currentTarget.value=''}}><option value="">{text('Категория','Category')}</option>{selectedCategories.map(category=><option value={category} key={category}>{categoryLabel(category)}</option>)}</select><ChevronDown size={15}/></label><button type="button" className="compare-add-country" aria-label={text('Добавить страну','Add country')} title={text('Добавить страну','Add country')} onClick={()=>setPickerOpen(true)} disabled={countries.length>=MAX_COMPARISON_COUNTRIES}><Plus size={15}/>{text('Страна','Country')}</button></div></div>
    {gaps.length>0&&<section className="compare-insights" aria-label={text('Расхождения с вашей оценкой','Differences from your ratings')}><b className="compare-insights-heading">{text('Расхождения с вами','Your biggest differences')}</b>{gaps.map(gap=>{const country=gapCountry(gap.code),criterion=criteriaById.get(gap.criterionId);const title=`${country?.name||gap.code} · ${language==='ru'?criterion?.label:criterion?.labelEn}`;return <article className="compare-insight-card" key={`${gap.code}:${gap.criterionId}`}><span className="compare-insight-title" title={title}>{title}</span><b className={gap.gap<0?'is-negative':''}>{formatGap(gap.gap,language)}</b><small>{text('данные','data')} <strong>{formatScore(gap.data,language)}</strong><span>→</span>{text('вы','you')} <strong>{formatScore(gap.user,language)}</strong></small></article>})}</section>}
    </footer>
    {loading&&<span className="compare-loading" aria-live="polite">{text('Загружаю оценки…','Loading scores…')}</span>}
    {managerOpen&&<ComparisonManager groups={groups} countries={countries} openGroups={saved.openGroups} language={language} lightMode={lightMode} suspended={Boolean(groupEditor||pickerOpen)}
      onClose={()=>setManagerOpen(false)} onAddGroup={()=>setGroupEditor({kind:'group',ru:'',en:''})} onAddCriterion={groupId=>setGroupEditor({kind:'criterion',groupId,ru:'',en:''})}
      onEditGroup={group=>setGroupEditor({kind:'group',groupId:group.id,ru:group.title,en:group.titleEn})} onEditCriterion={(group,criterion)=>setGroupEditor({kind:'criterion',groupId:group.id,criterionId:criterion.id,ru:criterion.label,en:criterion.labelEn})}
      onRenameGroup={renameGroup} onRenameCriterion={renameCriterion} onDeleteGroup={deleteGroup} onDeleteCriterion={deleteCriterion} onMoveGroup={moveGroup} onMoveCriterion={moveCriterion}
      onTransferCriterion={(sourceId,targetId,criterionId)=>setSaved(current=>({...current,groups:transferCriterion(current.groups,sourceId,targetId,criterionId)}))}
      onExpandAll={expanded=>patch({openGroups:Object.fromEntries(groups.map(group=>[group.id,expanded]))})} onToggleGroup={openGroup}
      onAddCountry={()=>setPickerOpen(true)} onRemoveCountry={removeCountry} onMoveCountry={moveCountry} onExperience={updateExperience}/>}
    {groupEditor&&createPortal(<div className={`compare-modal-backdrop${lightMode?' is-light':''}`} onMouseDown={event=>{if(event.target===event.currentTarget)setGroupEditor(null)}}><section className="compare-country-picker compare-group-editor" role="dialog" aria-modal="true" aria-labelledby="compare-group-editor-title" onKeyDown={event=>{if(event.key==='Escape')setGroupEditor(null)}}><header><div><h3 id="compare-group-editor-title">{groupEditor.kind==='group'?(groupEditor.groupId?text('Переименовать раздел','Rename section'):text('Новый раздел','New section')):(groupEditor.criterionId?text('Переименовать критерий','Rename criterion'):text('Новый критерий','New criterion'))}</h3></div><button type="button" onClick={()=>setGroupEditor(null)} aria-label={text('Закрыть','Close')}><X size={16}/></button></header><label>{text('Название на русском','Name in Russian')}<input autoFocus value={groupEditor.ru} onChange={event=>setGroupEditor({...groupEditor,ru:event.target.value})}/></label><label>{text('Название на английском','Name in English')}<input value={groupEditor.en} onChange={event=>setGroupEditor({...groupEditor,en:event.target.value})}/></label><button type="button" className="compare-save-rating" disabled={!groupEditor.ru.trim()||!groupEditor.en.trim()} onClick={saveGroupEditor}>{text('Сохранить','Save')}</button></section></div>,document.body)}{pickerOpen&&createPortal(<div className={`compare-modal-backdrop${lightMode?' is-light':''}`} onMouseDown={event=>{if(event.target===event.currentTarget)setPickerOpen(false)}}><section className="compare-country-picker" role="dialog" aria-modal="true" aria-labelledby="compare-picker-title" onKeyDown={event=>{if(event.key==='Escape')setPickerOpen(false)}}><header><div><h3 id="compare-picker-title">{text('Добавить страну','Add a country')}</h3><small>{text('Выберите страну из списка','Choose a country from the list')}</small></div><button type="button" onClick={()=>setPickerOpen(false)} aria-label={text('Закрыть','Close')}><X size={16}/></button></header><input aria-label={text('Поиск страны','Search countries')} autoFocus type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder={text('Поиск по стране или коду','Search by country or code')}/><div className="compare-picker-list">{filteredCandidates.map(candidate=><button type="button" key={candidate.code} onClick={()=>addCountry(candidate)}><CountryFlag code={candidate.code} picker/><span><b>{candidate.name}</b><small>{categoryLabel(candidate.category)||text('Без категории','No category')}</small></span><Plus size={15}/></button>)}{!filteredCandidates.length&&<p>{text('Стран не найдено или уже все выбраны','No countries found, or all are already selected')}</p>}</div></section></div>,document.body)}
  </section>
}
