import { FlagImage } from './FlagImage'
import { ComparisonObservationDetails } from './ComparisonObservationDetails'
import { ComparisonCoverageDetails } from './ComparisonCoverageDetails'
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
import { useComparisonData } from './useComparisonData'
import type { WorkspaceStorage } from './workspaceModel'
import {
  calculateTotals, comparisonBasis, COMPARISON_CATALOG_VERSION, CRITERION_GROUPS, DEMO_COUNTRIES,
  groupAverages, resolveComparisonScores, topGaps,
  type CompareCountry, type CriterionGroup, type DataSource, type Experience, type InternetScore, type UserScore,
} from './comparisonModel'

type SavedComparison = { countries: CompareCountry[]; users: Record<string,Record<string,UserScore|number|null>>; trust: number; openGroups: Record<string,boolean>; groups: CriterionGroup[]; catalogVersion:number }
type GroupEditor = { kind:'group'|'criterion'; groupId?:string; criterionId?:string; name:string }
const STORAGE_KEY = 'world-atlas-comparison-v1'
const DEFAULT_OPEN_GROUPS = { institutions:true,economy:true,health:false,education_access:false,digital:false,basic_services:false,environment_food:false }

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

function CompareCell({ country, criterionId, criterionLabel, criterionSource, data, dataYear, dataSources, methodology, inIndex, comparable, observation, user, language, onSave, onHoverCountry, personalOnly }: {
  personalOnly?:boolean; country:CompareCountry; criterionId:string; criterionLabel:string; criterionSource:string; data:number|null; dataYear?:number; dataSources:DataSource[]; methodology?:string; inIndex:boolean; comparable?:boolean; observation?:InternetScore; user:UserScore|number|null; language:'ru'|'en'; onSave:(value:number|null,note:string)=>void; onHoverCountry?:(code:string|null)=>void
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
  const saveNote = () => { onSave(userValue,note); setNoteOpen(false) }
  return <div className="compare-cell" data-criterion={criterionId} data-country={country.code} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}>
    {dataSources.length>0&&<div className="compare-raw-observations">{dataSources.map((source,index)=><div className="compare-raw-observation" key={`${source.indicatorId}:${index}`} title={sourceText(source)}><strong>{rawValue(source)}</strong><span>{unit(source)}</span><time>{source.year||dataYear}</time></div>)}</div>}
    <div className="compare-cell-values">
      {!personalOnly&&<span className={data==null?'compare-no-data':'compare-data-value'} title={methodology}>{data==null?(dataSources.length?text('справочно','context'):text('нет данных','no data')):<>{formatScore(data,language)}<small> / 10</small></>}</span>}
      {gap!=null&&<span className={`compare-gap ${gap<0?'is-negative':''}`}>{formatGap(gap,language)}</span>}
      <span className={`compare-user-value${userValue==null?' is-empty':''}`}>{text('вы','you')} <span className="compare-rating-number">{formatScore(userValue,language)}</span></span>
      {<span className="compare-rating-actions"><button type="button" onClick={()=>setNoteOpen(open=>!open)} aria-label={text('Заметка к оценке','Rating note')} title={text('Заметка к оценке','Rating note')}><MessageSquarePlus size={12}/></button><button type="button" onClick={()=>{onSave(null,'');setNoteOpen(false)}} aria-label={text('Сбросить мою оценку','Reset my rating')} title={text('Сбросить мою оценку','Reset my rating')}><X size={12}/></button></span>}
    </div>
    {dataSources.length>0&&<small className="compare-data-sources" title={`${dataSources.map(sourceText).join('\n')}\n${methodology||''}`}>{dataSources.map((source,index)=><span key={`${source.name}:${index}`}><a href={source.url} target="_blank" rel="noreferrer">{sourceLabel(source.name,language)}</a>{index<dataSources.length-1?' / ':''}</span>)}</small>}
    <ComparisonObservationDetails observation={observation} sources={dataSources} score={data} language={language} formatValue={source=>`${rawValue(source)} ${unit(source)}`} sourceName={source=>sourceLabel(source.name,language)}/>
    {dataSources.length>0&&!inIndex&&(!observation?.availability||observation.availability==='available')&&<small className="compare-context-reason">{comparable===false?text('Годы различаются · вне итога','Different years · outside total'):text('Вне общей базы итога','Outside the shared total basis')}</small>}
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
  const {scores:rawScores,checkedAt,loading,restoring,sourceStatus,cacheError}=useComparisonData(personal?[]:saved.countries.map(country=>country.code),storage.workspaceId)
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
  const countries=saved.countries.map(country=>{
    const candidate=candidateByCode.get(country.code)
    const demo=DEMO_COUNTRIES.find(item=>item.code===country.code)
    return { ...country, name:candidate?.name||country.name||country.code, category:candidate?.category||country.category||demo?.category||'', favorite:candidate?Boolean(candidate.favorite):Boolean(country.favorite), experience:saved.countries.find(item=>item.code===country.code)?.experience||demo?.experience||'never' }
  })
  const groups=saved.groups
  const scoreList=resolveComparisonScores(countries,personal?[]:rawScores,groups)
  const scoreByKey:Record<string,InternetScore>=Object.fromEntries(scoreList.map(row=>[`${row.countryCode}:${row.criterionId}`,row.data]))
  const basis=comparisonBasis(countries,scoreList,groups)
  const totals=calculateTotals(countries,scoreList,saved.users,saved.trust,groups)
  if(personal){
    const ordered=totals.filter(total=>total.final!=null).sort((a,b)=>b.final!-a.final!)
    totals.forEach(total=>{total.warning=null;total.rankProvisional=false;total.rankEligible=total.final!=null;total.rank=total.final==null?null:ordered.findIndex(item=>item.final===total.final)+1})
  }
  const totalByCode=new Map(totals.map(total=>[total.code,total]))
  const rankExplanation=personal?text('Места по среднему ваших заполненных оценок.','Places based on the mean of your entered ratings.'):basis.indexCriterionIds.size
    ?text(`Места среди выбранных стран по ${basis.indexCriterionIds.size} из ${basis.eligibleCount} общих критериев. При неполном охвате места предварительные.`,`Places among selected countries using ${basis.indexCriterionIds.size} of ${basis.eligibleCount} shared criteria. Places are provisional when coverage is incomplete.`)
    :text('Предварительные места по вашим личным оценкам; сопоставимого статистического итога пока нет.','Provisional places based on your personal ratings; no comparable data total is available yet.')
  const gaps=topGaps(countries,scoreList,saved.users,3,groups)
  const selectedCategories=categories.filter(category=>candidates.some(country=>country.category===category))
  const locale=language==='ru'?'ru-RU':'en-US'
  const number=(value:number|null)=>formatScore(value,language)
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
    const warning=totalByCode.get(code)?.warning
    if(restoring&&!scoreList.some(row=>row.countryCode===code))return text('Восстановление данных…','Restoring data…')
    if(loading&&!scoreList.some(row=>row.countryCode===code))return text('Загрузка данных…','Loading data…')
    return warning==='low-data'?text('Мало данных','Limited data'):warning==='low-shared-data'?text('Мало общих данных','Limited shared data'):warning==='personal-only'?text('Только ваша оценка','Your rating only'):warning==='no-current-data'?text('Нет актуальных данных','No current data'):null
  }
  const patch=(value:Partial<SavedComparison>)=>setSaved(current=>({...current,...value}))
  const showNotice=(message:string)=>{setNotice(message);window.setTimeout(()=>setNotice(''),3500)}
  const updateUser=(countryCode:string,criterionId:string,value:number|null,note:string)=>setSaved(current=>{
    const users={...current.users,[countryCode]:{...current.users[countryCode]}}
    if(value==null&&!note.trim())delete users[countryCode][criterionId]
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
    return <CompareCell key={`${profileId}:${country.code}:${criterionId}`} country={country} criterionId={criterionId} criterionLabel={criterionLabel} criterionSource={criterionSource} data={data} dataYear={entry?.year} dataSources={entry?.sources||[]} personalOnly={personalOnly} methodology={entry?.methodology?.[language]} inIndex={basis.indexCriterionIds.has(criterionId)} comparable={entry?.comparable} observation={entry} user={user} language={language} onSave={(value,note)=>updateUser(country.code,criterionId,value,note)} onHoverCountry={onHoverCountry}/>
  }
  const renderMatrix=(shown:CompareCountry[],mobile=false)=><div className={`compare-matrix${mobile?' is-mobile':''}`} style={{'--compare-cols':shown.length} as React.CSSProperties}>
    <div className="compare-country-row">
      {shown.map(countryHeading)}
    </div>
    {!personal&&<div className="compare-summary-row">
      <div className="compare-summary-label"><b>{text('По данным источников','Source data')}</b><small>{text('равный вес разделов · покрытие указано у каждой страны','equal section weights · coverage shown for each country')}</small></div>
      {shown.map(country=>{
        const total=totalByCode.get(country.code)
        return <div className="compare-summary-value" key={country.code} data-warning={total?.warning||undefined} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}>
          <strong>{number(total?.dataTotal??null)}</strong>
          <small>{text('публикаций','published')} {total?.dataCount||0} / {groups.flatMap(group=>group.criteria).filter(criterion=>!criterion.personalOnly).length}<br/>{text('актуальных','current')} {total?.scoredCount||0} / {total?.eligibleCount||0}<br/>{text('учтено в оценке','used in score')} {total?.dataBasis==='shared'?total.indexCount:total?.scoredCount||0}</small>
        </div>
      })}
    </div>
    }<div className="compare-summary-row is-user-summary">
      <div className="compare-summary-label"><b>{text('По вашему опыту','Your experience')}</b><small>{text('только ваши оценки','your ratings only')}</small></div>
      {shown.map(country=><div className="compare-summary-value" key={country.code} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}><strong>{number(totalByCode.get(country.code)?.userTotal??null)}</strong><small>{text('критериев:','criteria:')} {totalByCode.get(country.code)?.userCount||0} {text('из','of')} {groups.reduce((sum,group)=>sum+group.criteria.length,0)}</small></div>)}
    </div>
    <div className="compare-final-row">
      <div className="compare-final-controls"><b>{text('Итог','Final')}</b>{!personal&&<><small>{Math.round(saved.trust*100)}% {text('данные','data')} · {Math.round((1-saved.trust)*100)}% {text('вы','you')}</small><div className="compare-trust-options">{([{value:0.7,ru:'Данным',en:'Data'},{value:0.5,ru:'Поровну',en:'Equal'},{value:0.3,ru:'Себе',en:'You'}]).map(option=><button key={option.value} type="button" aria-pressed={saved.trust===option.value} className={saved.trust===option.value?'active':''} onClick={()=>patch({trust:option.value})}>{language==='ru'?option.ru:option.en}</button>)}</div></>}</div>
      {shown.map(country=>{
        const total=totalByCode.get(country.code)
        const medal=total?.rank===1?'gold':total?.rank===2?'silver':total?.rank===3?'bronze':undefined
        return <div className="compare-final-score" key={country.code} data-country={country.code} data-rank={total?.rank??undefined} data-warning={total?.warning||undefined} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}>
          <strong>{number(total?.final??null)}</strong>
          {total?.rank!=null&&<span className="compare-rank-badge" data-medal={medal} data-provisional={total.rankProvisional||undefined} title={rankExplanation}>{medal&&<Medal size={13} aria-hidden="true"/>}{total.rank} {text('место','place')}</span>}
          {!personal&&warningLabel(country.code)&&<button type="button" className="compare-coverage-warning" onClick={()=>showCoverage(country.code)}>{warningLabel(country.code)}</button>}
        </div>
      })}
    </div>
    {groups.map(group=>{
      const open=Boolean(saved.openGroups[group.id])
      return <section className="compare-group" key={group.id}>
        <div className="compare-group-heading" onClick={event=>{if(!(event.target as Element).closest('button'))openGroup(group.id)}}><button type="button" className="compare-group-toggle" aria-expanded={open} aria-label={text((open?'Свернуть раздел ':'Раскрыть раздел ')+group.title,(open?'Collapse section ':'Expand section ')+group.titleEn)} onClick={()=>openGroup(group.id)}/><span className="compare-group-title"><ChevronRight className={open?'is-open':''} size={16}/><b>{language==='ru'?group.title:group.titleEn}</b><small>{group.criteria.length} {text('критериев','criteria')}</small></span>{shown.map(country=>{
          const common=totalByCode.get(country.code)?.rankEligible?basis.indexCriterionIds:undefined
          const summary=groupAverages(country,group,scoreList,saved.users,common)
          const included=Boolean(common&&group.criteria.some(criterion=>common.has(criterion.id)))
          const dataTitle=summary.dataTotal==null?text('Нет доступных данных для оценки категории.','No data available to score this section.'):`${summary.dataBasis==='shared'?text('Общие сопоставимые критерии','Shared comparable criteria'):text('Доступные критерии этой страны; общей базы для категории нет','Available criteria for this country; no shared section basis')}: ${summary.dataCount} / ${summary.eligibleCount}. ${included?text('Раздел входит в итоговый индекс.','Section included in the final index.'):text('Раздел не входит в итоговый индекс: недостаточно общей базы.','Section excluded from the final index: insufficient shared coverage.')}`
          return <span className="compare-group-averages" key={country.code} data-country={country.code} data-low-coverage={summary.lowCoverage||undefined} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}>{!personal&&<b title={dataTitle} data-basis={summary.dataBasis}>{number(summary.dataTotal)}</b>}{summary.eligibleCount>0&&<small className="compare-group-coverage" title={dataTitle}>{summary.dataCount}/{summary.eligibleCount}</small>}<b title={summary.userTotal==null?text('Вы ещё не оценили критерии этого раздела.','You have not rated this section yet.'):text('Среднее ваших оценок раздела.','Average of your ratings in this section.')}>{summary.userTotal==null?'—':`${text('вы','you')} ${number(summary.userTotal)}`}</b>{summary.lowCoverage&&<button type="button" className="compare-coverage-warning" onClick={()=>showCoverage(country.code,group.id)}>{text('Мало данных','Limited data')}</button>}</span>
        })}</div>
        {open&&group.criteria.map(criterion=><div className="compare-criterion-row" key={criterion.id}>
          <div className="compare-criterion-label"><b><InlineName value={language==='ru'?criterion.label:criterion.labelEn} label={text('Переименовать критерий','Rename criterion')} onSave={name=>renameCriterion(group.id,criterion.id,name)}/></b><small>{language==='ru'?criterion.source:criterion.sourceEn}</small></div>
          {shown.map(country=>ratingCell(country,criterion.id,language==='ru'?criterion.label:criterion.labelEn,language==='ru'?criterion.source:criterion.sourceEn,Boolean(criterion.personalOnly)))}
        </div>)}
      </section>
    })}
  </div>

  const detailCountry=countries.find(country=>country.code===coverageDetail?.code)
  const comparisonInformation = <div className="compare-footer-info">
    <span>{text('Индекс Atlos · 0–10, выше — лучше.','Atlos index · 0–10, higher is better.')} {checkedAt?text('Источники обновлены ','Sources refreshed ')+new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'}).format(new Date(checkedAt)):text('Полное обновление источников ещё не завершено.','Full source refresh has not completed yet.')} {(sourceStatus==='offline'||sourceStatus==='unavailable')?text('Обновление недоступно. Показан последний проверенный результат.','Refresh unavailable. Showing the last validated result.'):sourceStatus==='partial'?text('Часть источников недоступна. Сохранённые наблюдения продолжают использоваться с учётом их года.','Some sources are unavailable. Saved observations remain subject to their age limits.'):sourceStatus==='cached'?text('Показаны сохранённые наблюдения.','Showing saved observations.'):''} {cacheError&&text('Браузерный кеш недоступен. Сохранение между запусками временно ограничено.','Browser cache unavailable. Persistence between launches is temporarily limited.')}</span>
    <details className="compare-methodology">
      <summary>{text('Как считаются баллы','How scores are calculated')}</summary>
      <p>{text('Баллы 0–10 рассчитываются по фиксированным шкалам Atlos. Исходные значения, единицы, годы и источники доступны в ячейках. Предел возраста наблюдений — 3 года для безопасности, экономики и связи, 5 лет для здоровья и бытовых условий, 8 лет для образования, воздуха и питания. Старые публикации сохраняются в справке.','Scores 0–10 use fixed Atlos scales. Raw values, units, years and sources are available in each cell. Observation age limits are 3 years for institutions, economy and connectivity, 5 years for health and basic services, and 8 years for education, air and nutrition. Older publications remain in the details.')}</p>
      <p>{text('Для участия в рейтинге требуется минимум 60% расчётных критериев и 75% разделов с заполнением хотя бы наполовину. Для стандартного каталога это 17 из 28 критериев и 6 из 7 разделов. Общая база участников проходит тот же порог, разница годов ограничена двумя годами. Разделы имеют равный вес. Предварительные цифры рассчитаны по доступным критериям страны, места получают участники достаточной общей базы. Категория с заполнением менее 60% помечается «Мало данных». Инфляция и модельная безработица доступны справочно. Личные оценки смешиваются со статистикой в выбранной пропорции.','Ranking requires at least 60% of scoring criteria and 75% of sections covered at least halfway. The standard catalog requires 17 of 28 criteria and 6 of 7 sections. The shared basis must meet the same threshold, with observation years at most two years apart. Sections have equal weight. Preliminary figures use available country criteria. Places require a sufficient shared basis. Sections covered below 60% display “Limited data”. Inflation and modelled unemployment are context indicators. Personal ratings blend with statistics at the selected weight.')}</p>
      {detailCountry&&<ComparisonCoverageDetails country={detailCountry} groupId={coverageDetail?.groupId} groups={groups} scores={scoreList} total={totalByCode.get(detailCountry.code)!} commonIds={basis.indexCriterionIds} language={language}/>}
      <table className="compare-coverage-table"><thead><tr><th>{text('Страна','Country')}</th><th>{text('Публикации','Published')}</th><th>{text('Актуальные','Current')}</th><th>{text('Разделы','Sections')}</th><th>{text('Общая база','Shared basis')}</th></tr></thead><tbody>{countries.map(country=>{const total=totalByCode.get(country.code);return <tr key={country.code}><th><button type="button" className="compare-coverage-link" onClick={()=>setCoverageDetail({code:country.code})}>{country.name}</button></th><td>{total?.dataCount||0}</td><td>{total?.scoredCount||0}/{total?.eligibleCount||0}</td><td>{total?.coveredGroups||0}/{total?.groupCount||0}</td><td>{total?.indexCount||0}</td></tr>})}</tbody></table>
      <dl>{groups.flatMap(group=>group.criteria).map(criterion=>{const method=scoreList.find(score=>score.criterionId===criterion.id)?.data?.methodology?.[language];return method?<div key={criterion.id}><dt>{language==='ru'?criterion.label:criterion.labelEn}</dt><dd>{method}</dd></div>:null})}</dl>
    </details>
  </div>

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
    {personal?<p>{text('Только ваши оценки · 0–10. Итог — среднее заполненных критериев.','Your ratings only · 0–10. The total is the mean of rated criteria.')}</p>:comparisonInformation}
    <div className="compare-toolbar"><div><h2>{personal?profileName:text('Сравнение стран','Country comparison')}</h2><small>{countries.length} {text(`из ${MAX_COMPARISON_COUNTRIES} стран`,`of ${MAX_COMPARISON_COUNTRIES} countries`)}</small></div><div className="compare-toolbar-actions"><button type="button" className="compare-add-country" aria-label={text('Управление сравнением','Manage comparison')} title={text('Разделы, критерии и страны','Sections, criteria and countries')} aria-haspopup="dialog" aria-expanded={managerOpen} onClick={()=>setManagerOpen(true)}><Settings2 size={15}/>{text('Управление','Manage')}</button><label className="compare-category-picker"><span className="sr-only">{text('Выбрать страны из категории','Select countries by category')}</span><select value="" onChange={event=>{addFromCategory(event.target.value);event.currentTarget.value=''}}><option value="">{text('Категория','Category')}</option>{selectedCategories.map(category=><option value={category} key={category}>{categoryLabel(category)}</option>)}</select><ChevronDown size={15}/></label><button type="button" className="compare-add-country" aria-label={text('Добавить страну','Add country')} title={text('Добавить страну','Add country')} onClick={()=>setPickerOpen(true)} disabled={countries.length>=MAX_COMPARISON_COUNTRIES}><Plus size={15}/>{text('Страна','Country')}</button></div></div>
    {gaps.length>0&&<section className="compare-insights" aria-label={text('Расхождения с вашей оценкой','Differences from your ratings')}><b className="compare-insights-heading">{text('Расхождения с вами','Your biggest differences')}</b>{gaps.map(gap=>{const country=gapCountry(gap.code),criterion=criteriaById.get(gap.criterionId);const title=`${country?.name||gap.code} · ${language==='ru'?criterion?.label:criterion?.labelEn}`;return <article className="compare-insight-card" key={`${gap.code}:${gap.criterionId}`}><span className="compare-insight-title" title={title}>{title}</span><b className={gap.gap<0?'is-negative':''}>{formatGap(gap.gap,language)}</b><small>{text('данные','data')} <strong>{formatScore(gap.data,language)}</strong><span>→</span>{text('вы','you')} <strong>{formatScore(gap.user,language)}</strong></small></article>})}</section>}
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
