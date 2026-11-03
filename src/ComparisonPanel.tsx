import { useEffect, useMemo, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronRight, Pencil, Plus, Star, Trash2, X } from 'lucide-react'
import {
  average, calculateTotals, CRITERION_GROUPS, DEMO_COUNTRIES,
  groupAverages, topGaps,
  type CompareCountry, type CompareScore, type CriterionGroup, type DataSource, type Experience, type InternetScore, type UserScore,
} from './comparisonModel'

type CountryCandidate = { code: string; name: string; category: string; favorite?: boolean }
type SavedComparison = { countries: CompareCountry[]; users: Record<string,Record<string,UserScore|number|null>>; trust: number; openGroups: Record<string,boolean>; groups: CriterionGroup[] }
type GroupEditor = { kind:'group'|'criterion'; groupId?:string; criterionId?:string; ru:string; en:string }
const STORAGE_KEY = 'world-atlas-comparison-v1'
const DEFAULT_OPEN_GROUPS = { safety_law: true, money_work: true, health_env: false, people_leisure: false }
const flagEmoji = (code:string) => /^[A-Z]{2}$/i.test(code) ? String.fromCodePoint(...[...code.toUpperCase()].map(letter=>letter.charCodeAt(0)+127397)) : code

function readSavedComparison(candidates: CountryCandidate[]): SavedComparison {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') as Partial<SavedComparison> | null
    if (saved && Array.isArray(saved.countries)) {
      const users=Object.fromEntries(Object.entries(saved.users||{}).map(([code,ratings])=>[code,Object.fromEntries(Object.entries(ratings||{}).filter(([,rating])=>typeof rating==='object'&&rating!==null))]))
      return {
      countries: saved.countries.slice(0,5).filter(country => country && typeof country.code === 'string'),
      users,
      trust: [0.7,0.5,0.3].includes(Number(saved.trust)) ? Number(saved.trust) : 0.5,
      openGroups: { ...DEFAULT_OPEN_GROUPS, ...(saved.openGroups || {}) },
      groups: Array.isArray(saved.groups) ? saved.groups.map(group=>({...group,criteria:group.criteria.map(criterion=>{const current=CRITERION_GROUPS.flatMap(item=>item.criteria).find(item=>item.id===criterion.id);if(!current)return criterion;const wasOldSalaryName=criterion.id==='salary'&&criterion.labelEn==='Average salary';return {...criterion,...(wasOldSalaryName?{label:current.label,labelEn:current.labelEn}:{}),source:current.source,sourceEn:current.sourceEn}})})) : CRITERION_GROUPS,
    }}
  } catch { /* Use the reference comparison when local storage is unavailable. */ }
  const preferred = DEMO_COUNTRIES.map(country => {
    const candidate = candidates.find(item => item.code === country.code)
    return candidate ? { ...country, name:candidate.name, category:candidate.category } : country
  })
  return { countries:preferred, users:{}, trust:0.5, openGroups:DEFAULT_OPEN_GROUPS, groups:CRITERION_GROUPS }
}

const categoryColor = (category: string) => ({
  'Хочу переехать':'#5be3a2', 'Move here':'#5be3a2',
  'Рассматриваю':'#f2c26b', Considering:'#f2c26b',
  'Не интересно':'#ef5350', 'Not interested':'#ef5350',
  'Был':'#8fb4ff', Visited:'#8fb4ff', Свои:'#7c3aed', Custom:'#7c3aed',
}[category] || '#7f93b8')

function formatScore(value:number|null|undefined,language:'ru'|'en') {
  return value == null ? '—' : new Intl.NumberFormat(language==='ru'?'ru-RU':'en-US',{minimumFractionDigits:1,maximumFractionDigits:1}).format(value)
}

function formatGap(value:number,language:'ru'|'en') {
  return `${value < 0 ? '−' : '+'}${formatScore(Math.abs(value),language)}`
}

function sourceLabel(name:string,language:'ru'|'en') {
  if(language==='en')return name
  const translations:Record<string,string>={
    'Intentional homicides · UNODC':'Умышленные убийства · УНП ООН',
    'Unemployment · ILO modelled estimate':'Безработица · оценка МОТ',
    'GDP growth · World Bank':'Рост ВВП · Всемирный банк',
    'GNI per capita, PPP · World Bank':'ВНД на душу населения по ППС · Всемирный банк',
    'Lower secondary completion rate · UNESCO UIS':'Окончание основной школы · Институт статистики ЮНЕСКО',
    'PM2.5 exposure · World Bank':'Воздействие PM2.5 · Всемирный банк',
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

function CompareCell({ country, criterionId, criterionLabel, criterionSource, data, dataYear, dataSources, user, impression, language, onSave, onHoverCountry }: {
  country:CompareCountry; criterionId:string; criterionLabel:string; criterionSource:string; data:number|null; dataYear?:number; dataSources:DataSource[]; user:UserScore|number|null; impression:boolean; language:'ru'|'en'; onSave:(value:number|null,note:string)=>void; onHoverCountry?:(code:string|null)=>void
}) {
  const userValue = typeof user==='number' ? user : user?.value ?? null
  const userNote = typeof user==='object' && user ? user.note || '' : ''
  const [editing,setEditing]=useState(false)
  const [draft,setDraft]=useState(userValue ?? 5)
  const [note,setNote]=useState(userNote)
  useEffect(()=>{if(!editing){setDraft(userValue??5);setNote(userNote)}},[editing,userValue,userNote])
  const gap=data!=null&&userValue!=null?userValue-data:null
  const open=()=>{setDraft(userValue??5);setNote(userNote);setEditing(true)}
  const onKeyDown=(event:KeyboardEvent<HTMLDivElement>)=>{if(event.key==='Escape'){event.stopPropagation();setEditing(false)}}
  return <div className="compare-cell" title={`${criterionLabel} · ${country.name}${data!=null?` · ${criterionSource}: ${formatScore(data,language)}`:''}`} aria-label={`${country.name}, ${criterionLabel}: ${language==='ru'?'данные':'data'} ${formatScore(data,language)}, ${language==='ru'?'ваша оценка':'your rating'} ${formatScore(userValue,language)}`} onKeyDown={onKeyDown} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}>
    <div className="compare-cell-values">
      <span className={data==null?'compare-no-data':'compare-data-value'}>{data==null?(criterionSource.toLowerCase().includes('только')||criterionSource.toLowerCase().includes('your rating only')?'':language==='ru'?'нет данных':'no data'):formatScore(data,language)}</span>
      {gap!=null&&Math.abs(gap)>=2&&<span className={`compare-gap ${gap<0?'is-negative':''}`}>{formatGap(gap,language)}</span>}
      <button type="button" className={`compare-user-value${userValue==null?' is-empty':''}`} onClick={open}>{userValue==null?(language==='ru'?'оценить':'rate'):`${language==='ru'?'вы':'you'} ${formatScore(userValue,language)}`}</button>
    </div>
    {data!=null&&dataSources.length>0&&<small className="compare-data-sources">{dataSources.map((source,index)=><span key={`${source.name}:${index}`}><a href={source.url||'#'} target="_blank" rel="noreferrer" title={`${source.name}: ${source.value}${source.year?` (${source.year})`:''}`}>{sourceLabel(source.name,language)}</a>{source.year?` · ${source.year}`:dataYear?` · ${dataYear}`:''}{index<dataSources.length-1?' / ':''}</span>)}</small>}
    {userNote&&<small className="compare-user-note" title={userNote}>{userNote}</small>}
    <div className="compare-score-track" aria-hidden="true">
      {data!=null&&<span className="compare-data-bar" style={{width:`${Math.max(0,Math.min(10,data))*10}%`}}/>}
      {data!=null&&userValue!=null&&<span className="compare-score-difference" style={{left:`${Math.min(data,userValue)*10}%`,width:`${Math.abs(data-userValue)*10}%`}}/>}
      {userValue!=null&&<span className={`compare-user-diamond${impression?' is-impression':''}`} style={{left:`${Math.max(0,Math.min(10,userValue))*10}%`}}/>}
    </div>
    {editing&&<div className="compare-editor">
      <div className="compare-editor-head"><b>{country.name} · {criterionLabel}</b><button type="button" onClick={()=>setEditing(false)} aria-label={language==='ru'?'Закрыть':'Close'}><X size={13}/></button></div>
      <label className="compare-editor-score"><span>{language==='ru'?'Ваша оценка':'Your rating'} <b>{formatScore(draft,language)}</b></span><input type="range" min="0" max="10" step="0.5" value={draft} onChange={event=>setDraft(Number(event.target.value))}/></label>
      <textarea value={note} maxLength={240} onChange={event=>setNote(event.target.value)} placeholder={language==='ru'?'Короткая заметка (необязательно)':'Short note (optional)'}/>
      <div className="compare-editor-actions"><button type="button" className="compare-reset-rating" onClick={()=>{onSave(null,'');setEditing(false)}}>{language==='ru'?'Сбросить':'Reset'}</button><button type="button" className="compare-save-rating" onClick={()=>{onSave(draft,note);setEditing(false)}}>{language==='ru'?'Сохранить':'Save'}</button></div>
    </div>}
  </div>
}

export default function ComparisonPanel({ candidates, categories, language, categoryLabel, getCategoryColor, lightMode, onHoverCountry }: {
  candidates:CountryCandidate[]; categories:string[]; language:'ru'|'en'; categoryLabel:(value:string)=>string; getCategoryColor:(value:string)=>string; lightMode:boolean; onHoverCountry?:(code:string|null)=>void
}) {
  const [saved,setSaved]=useState<SavedComparison>(()=>readSavedComparison(candidates))
  const [pickerOpen,setPickerOpen]=useState(false)
  const [groupEditor,setGroupEditor]=useState<GroupEditor|null>(null)
  const [query,setQuery]=useState('')
  const [notice,setNotice]=useState('')
  const [mobileCountry,setMobileCountry]=useState(saved.countries[0]?.code||'')
  const [checkedAt,setCheckedAt]=useState<string|null>(null)
  const [scoreByKey,setScoreByKey]=useState<Record<string,InternetScore>>({})
  const [loading,setLoading]=useState(false)
  const text=(ru:string,en:string)=>language==='ru'?ru:en
  const allCandidates=useMemo(()=>{
    const map=new Map<string,CountryCandidate>()
    for(const candidate of [...candidates,...DEMO_COUNTRIES.map(country=>({code:country.code,name:country.name,category:country.category}))]) if(candidate.code&&!map.has(candidate.code))map.set(candidate.code,candidate)
    const names=new Intl.DisplayNames([language==='ru'?'ru':'en'],{type:'region'})
    const obsoleteCodes=new Set(['AN','BU','CS','DD','FX','NT','PC','SU','TP','YD','YU','ZR'])
    for(let first=65;first<=90;first++)for(let second=65;second<=90;second++){
      const code=String.fromCharCode(first,second),name=names.of(code)
      if(!obsoleteCodes.has(code)&&name&&name!==code&&!map.has(code))map.set(code,{code,name,category:''})
    }
    return [...map.values()]
  },[candidates,language])
  const candidateByCode=useMemo(()=>new Map(allCandidates.map(country=>[country.code,country])),[allCandidates])

  useEffect(()=>{try{localStorage.setItem(STORAGE_KEY,JSON.stringify(saved))}catch{}},[saved])
  useEffect(()=>()=>onHoverCountry?.(null),[onHoverCountry])
  useEffect(()=>{
    const onMapStar=(event:Event)=>{
      const code=(event as CustomEvent<{code?:string}>).detail?.code?.toUpperCase()
      const candidate=allCandidates.find(country=>country.code===code)
      if(!candidate)return
      setMobileCountry(candidate.code)
      setSaved(current=>current.countries.some(country=>country.code===candidate.code)||current.countries.length>=5?current:{...current,countries:[...current.countries,{...candidate,experience:DEMO_COUNTRIES.find(country=>country.code===candidate.code)?.experience||'never'}]})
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
        const [scoresResponse,metaResponse]=await Promise.all([fetch(`/api/compare?${params}`,{cache:'no-store'}),fetch('/api/meta',{cache:'no-store'})])
        if(!scoresResponse.ok)throw new Error('Comparison data unavailable')
        const scores=(await scoresResponse.json()) as CompareScore[]
        const meta=metaResponse.ok?await metaResponse.json():null
        if(live){setScoreByKey(Object.fromEntries(scores.map(score=>[`${score.countryCode}:${score.criterionId}`,score.data])));setCheckedAt(meta?.checkedAt||null)}
      } catch { /* Keep the last verified scores when the source is temporarily unavailable. */ }
      finally { if(live)setLoading(false) }
      })().finally(()=>{request=null})
      return request
    }
    const refreshWhenVisible=()=>{if(document.visibilityState==='visible')void refresh()}
    void refresh()
    const timer=window.setInterval(()=>void refresh(),24*60*60_000)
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
  const totals=calculateTotals(countries,scoreList,saved.users,saved.trust,groups)
  const totalByCode=new Map(totals.map(total=>[total.code,total]))
  const gaps=topGaps(countries,scoreList,saved.users,3,groups)
  const selectedCategories=categories.filter(category=>candidates.some(country=>country.category===category))
  const locale=language==='ru'?'ru-RU':'en-US'
  const number=(value:number|null)=>value==null?'—':new Intl.NumberFormat(locale,{minimumFractionDigits:1,maximumFractionDigits:1}).format(value)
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
    patch({countries:saved.countries.filter(country=>country.code!==code)})
  }
  const addCountry=(candidate:CountryCandidate)=>{
    if(saved.countries.length>=5){showNotice(text('Можно сравнить не больше пяти стран','You can compare up to five countries'));return}
    if(saved.countries.some(country=>country.code===candidate.code)){setPickerOpen(false);return}
    const demo=DEMO_COUNTRIES.find(country=>country.code===candidate.code)
    patch({countries:[...saved.countries,{...candidate,experience:demo?.experience||'never'}]})
    setMobileCountry(candidate.code);setPickerOpen(false);setQuery('')
  }
  const addFromCategory=(category:string)=>{
    if(!category)return
    const matches=candidates.filter(candidate=>candidate.category===category).slice(0,5)
    const selected=matches.map(candidate=>({...candidate,experience:saved.countries.find(country=>country.code===candidate.code)?.experience||DEMO_COUNTRIES.find(country=>country.code===candidate.code)?.experience||'never'}))
    patch({countries:selected})
    if(candidates.filter(candidate=>candidate.category===category).length>5)showNotice(text('Добавлены первые пять стран категории','Added the first five countries in this category'))
    if(matches.length<2)showNotice(text('В этой категории меньше двух стран — добавьте ещё одну','This category has fewer than two countries; add another'))
    if(selected[0])setMobileCountry(selected[0].code)
  }
  const filteredCandidates=allCandidates.filter(candidate=>!saved.countries.some(country=>country.code===candidate.code)&&`${candidate.name} ${candidate.code}`.toLowerCase().includes(query.trim().toLowerCase()))
  const openGroup=(groupId:string)=>patch({openGroups:{...saved.openGroups,[groupId]:!saved.openGroups[groupId]}})
  const makeId=(prefix:string)=>`${prefix}_${globalThis.crypto?.randomUUID?.()||`${Date.now()}_${Math.random().toString(36).slice(2,8)}`}`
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
      <div className="compare-country-name" onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}><span className="compare-country-flag-wrap"><span className="compare-country-flag" title={country.code}><span className="compare-country-code-fallback">{flagEmoji(country.code)}</span><img src={`https://flagcdn.com/w80/${country.code.toLowerCase()}.png`} alt="" loading="lazy" referrerPolicy="no-referrer" onError={event=>{event.currentTarget.style.display='none'}}/></span></span><b>{country.name}</b><button type="button" className="compare-remove-country" onClick={()=>removeCountry(country.code)} aria-label={text(`Убрать ${country.name} из сравнения`,`Remove ${country.name} from comparison`)} title={text('Убрать из сравнения','Remove from comparison')}><X size={14}/></button></div>
      <div className="compare-country-badges"><span className="compare-category-badge" style={{'--category-color':color} as CSSProperties}>{country.favorite?<Star className="compare-category-favorite" size={12} fill="currentColor" aria-hidden="true"/>:<i aria-hidden="true"/>}{categoryLabel(country.category)||text('Без категории','No category')}</span><button type="button" className="compare-experience-badge" onClick={()=>updateExperience(country.code)} title={text('Нажмите, чтобы изменить опыт','Click to change your experience')}>{exp}</button></div>
    </div>
  }
  const ratingCell=(country:CompareCountry,criterionId:string,criterionLabel:string,criterionSource:string,personalOnly:boolean)=>{
    const user=saved.users[country.code]?.[criterionId]??null
    const entry=personalOnly?null:scoreByKey[`${country.code}:${criterionId}`]
    const data=entry?.value??null
    return <CompareCell key={`${country.code}:${criterionId}`} country={country} criterionId={criterionId} criterionLabel={criterionLabel} criterionSource={criterionSource} data={data} dataYear={entry?.year} dataSources={entry?.sources||[]} user={user} impression={country.experience==='never'} language={language} onSave={(value,note)=>updateUser(country.code,criterionId,value,note)} onHoverCountry={onHoverCountry}/>
  }
  const renderMatrix=(shown:CompareCountry[],mobile=false)=><div className={`compare-matrix${mobile?' is-mobile':''}`} style={{'--compare-cols':shown.length} as React.CSSProperties}>
    <div className="compare-country-row">
      <div className="compare-legend"><span><i className="compare-legend-bar"/>{text('полоса: данные из интернета, 0–10','bar: internet data, 0–10')}</span><span><i className="compare-legend-diamond"/>{text('ромб: ваша оценка','diamond: your rating')}</span></div>
      {shown.map(countryHeading)}
    </div>
    <div className="compare-summary-row">
      <div className="compare-summary-label"><b>{text('По данным','Internet data')}</b><small>{text('среднее по доступным источникам','average of available sources')}</small></div>
      {shown.map(country=><div className="compare-summary-value" key={country.code} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}><strong>{number(totalByCode.get(country.code)?.dataTotal??null)}</strong><small>{text('по','for')} {totalByCode.get(country.code)?.dataCount||0} {text('из','of')} {groups.reduce((sum,group)=>sum+group.criteria.length,0)}</small></div>)}
    </div>
    <div className="compare-summary-row is-user-summary">
      <div className="compare-summary-label"><b>{text('По вашему опыту','Your experience')}</b><small>{text('только ваши оценки','your ratings only')}</small></div>
      {shown.map(country=><div className="compare-summary-value" key={country.code} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}><strong>{number(totalByCode.get(country.code)?.userTotal??null)}</strong><small>{text('оценено','rated')} {totalByCode.get(country.code)?.userCount||0} {text('из','of')} {groups.reduce((sum,group)=>sum+group.criteria.length,0)}</small></div>)}
    </div>
    <div className="compare-final-row">
      <div className="compare-final-controls"><b>{text('Итог','Final')}</b><small>{Math.round(saved.trust*100)}% {text('данные','data')} · {Math.round((1-saved.trust)*100)}% {text('вы','you')}</small><div className="compare-trust-options">{([{value:0.7,ru:'Данным',en:'Data'},{value:0.5,ru:'Поровну',en:'Equal'},{value:0.3,ru:'Себе',en:'You'}]).map(option=><button key={option.value} type="button" aria-pressed={saved.trust===option.value} className={saved.trust===option.value?'active':''} onClick={()=>patch({trust:option.value})}>{language==='ru'?option.ru:option.en}</button>)}</div></div>
      {shown.map(country=>{const total=totalByCode.get(country.code);return <div className="compare-final-score" key={country.code} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}><strong>{number(total?.final??null)}</strong>{total?.rank!=null&&<span className={total.rank===1?'is-first':''}>{total.rank} {text('место','place')}</span>}</div>})}
    </div>
    {groups.map(group=>{
      const open=Boolean(saved.openGroups[group.id])
      return <section className="compare-group" key={group.id}>
        <div className="compare-management-actions"><button type="button" onClick={()=>setGroupEditor({kind:'criterion',groupId:group.id,ru:'',en:''})}><Plus size={13}/>{text('Добавить критерий','Add criterion')}</button><button type="button" onClick={()=>setGroupEditor({kind:'group',groupId:group.id,ru:group.title,en:group.titleEn})} aria-label={text('Переименовать раздел','Rename section')}><Pencil size={13}/></button><button type="button" onClick={()=>deleteGroup(group.id)} aria-label={text('Удалить раздел','Delete section')}><Trash2 size={13}/></button></div>
        <button type="button" className="compare-group-heading" aria-expanded={open} onClick={()=>openGroup(group.id)}><span className="compare-group-title"><ChevronRight className={open?'is-open':''} size={16}/><b>{language==='ru'?group.title:group.titleEn}</b><small>{group.criteria.length} {text('критериев','criteria')}</small></span>{shown.map(country=>{const summary=groupAverages(country,group,scoreList,saved.users);return <span className="compare-group-averages" key={country.code} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}><b>{number(summary.dataTotal)}</b><b>{summary.userTotal==null?'—':`${text('вы','you')} ${number(summary.userTotal)}`}</b></span>})}</button>
        {open&&group.criteria.map(criterion=><div className="compare-criterion-row" key={criterion.id}>
          <div className="compare-criterion-label"><b>{language==='ru'?criterion.label:criterion.labelEn}</b><small>{language==='ru'?criterion.source:criterion.sourceEn}</small><span className="compare-management-actions"><button type="button" onClick={()=>setGroupEditor({kind:'criterion',groupId:group.id,criterionId:criterion.id,ru:criterion.label,en:criterion.labelEn})} aria-label={text('Переименовать критерий','Rename criterion')}><Pencil size={12}/></button><button type="button" onClick={()=>deleteCriterion(group.id,criterion.id)} aria-label={text('Удалить критерий','Delete criterion')}><Trash2 size={12}/></button></span></div>
          {shown.map(country=>ratingCell(country,criterion.id,language==='ru'?criterion.label:criterion.labelEn,language==='ru'?criterion.source:criterion.sourceEn,Boolean(criterion.personalOnly)))}
        </div>)}
      </section>
    })}
    <footer className="compare-footer"><span>↻ {text('Источники проверены','Sources last checked')}: {checkedAt?new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'}).format(new Date(checkedAt)):text('нет подключения к источникам','source data unavailable')}. {text('Обновление выполняется автоматически раз в сутки. У каждой оценки указан источник и год.','Sources refresh automatically every 24 hours. Each score shows its source and year.')}</span><b>{text('Нет сопоставимых данных — оценка не подставляется.','No comparable data means no fabricated score.')}</b></footer>
  </div>

  const desktopCountry=countries[0]
  const mobileSelected=countries.find(country=>country.code===mobileCountry)||desktopCountry
  const gapCountry=(code:string)=>countries.find(country=>country.code===code)||DEMO_COUNTRIES.find(country=>country.code===code)
  const criteriaById=new Map(groups.flatMap(group=>group.criteria.map(criterion=>[criterion.id,criterion] as const)))
  return <section className="compare-workspace" aria-label={text('Сравнение стран','Country comparison')}>
    <header className="compare-toolbar"><div><h2>{text('Сравнение стран','Country comparison')}</h2><small>{countries.length} {text('из 5 стран','of 5 countries')} · {text('оценки данных и ваш опыт','data scores and your experience')}</small></div><div className="compare-toolbar-actions"><button type="button" className="compare-add-country" onClick={()=>setGroupEditor({kind:'group',ru:'',en:''})}><Plus size={15}/>{text('Добавить раздел','Add section')}</button><label className="compare-category-picker"><span className="sr-only">{text('Выбрать страны из категории','Select countries by category')}</span><select value="" onChange={event=>{addFromCategory(event.target.value);event.currentTarget.value=''}}><option value="">{text('Из категории','By category')}</option>{selectedCategories.map(category=><option value={category} key={category}>{categoryLabel(category)}</option>)}</select><ChevronDown size={15}/></label><button type="button" className="compare-add-country" onClick={()=>setPickerOpen(true)} disabled={countries.length>=5}><Plus size={15}/>{text('Добавить страну','Add country')}</button></div></header>
    {countries.length<2&&<div className="compare-minimum-notice" role="status">{text('Добавьте ещё одну страну, чтобы сравнить результаты','Add another country to compare results')}</div>}
    {notice&&<div className="compare-notice" role="status">{notice}</div>}
    <section className="compare-insights"><div className="compare-insights-heading"><b>{text('Где ваш опыт расходится с данными','Where your experience differs from the data')}</b><small>{text('Три самых больших разрыва между оценкой интернета и вашей','The three largest gaps between published data and your ratings')}</small></div>{gaps.length?gaps.map((gap,index)=>{const country=gapCountry(gap.code),criterion=criteriaById.get(gap.criterionId);return <article className="compare-insight-card" key={`${gap.code}:${gap.criterionId}`}><span className="compare-insight-title">{country?.name||gap.code} · {language==='ru'?criterion?.label:criterion?.labelEn}</span><b className={gap.gap<0?'is-negative':''}>{formatGap(gap.gap,language)}</b><small>{text('данные','data')} <strong>{formatScore(gap.data,language)}</strong><span>→</span>{text('вы','you')} <strong>{formatScore(gap.user,language)}</strong></small></article>}) : <div className="compare-insight-empty">{text('Добавьте личные оценки, чтобы увидеть расхождения','Add personal ratings to see where they differ')}</div>}</section>
    <div className="compare-mobile-country"><label>{text('Страна','Country')}<select value={mobileSelected?.code||''} onChange={event=>setMobileCountry(event.target.value)}>{countries.map(country=><option value={country.code} key={country.code}>{country.name}</option>)}</select></label></div>
    {!countries.length&&<div className="compare-empty-countries">{text('Стран пока нет. Добавьте страну, чтобы начать сравнение.','No countries selected. Add a country to start comparing.')}</div>}
    <div className="compare-desktop-matrix">{renderMatrix(countries)}</div>
    <div className="compare-mobile-matrix">{renderMatrix(mobileSelected?[mobileSelected]:[],true)}</div>
    {loading&&<span className="compare-loading" aria-live="polite">{text('Загружаю оценки…','Loading scores…')}</span>}
    {groupEditor&&createPortal(<div className={`compare-modal-backdrop${lightMode?' is-light':''}`} onMouseDown={event=>{if(event.target===event.currentTarget)setGroupEditor(null)}}><section className="compare-country-picker compare-group-editor" role="dialog" aria-modal="true" aria-labelledby="compare-group-editor-title" onKeyDown={event=>{if(event.key==='Escape')setGroupEditor(null)}}><header><div><h3 id="compare-group-editor-title">{groupEditor.kind==='group'?(groupEditor.groupId?text('Переименовать раздел','Rename section'):text('Новый раздел','New section')):(groupEditor.criterionId?text('Переименовать критерий','Rename criterion'):text('Новый критерий','New criterion'))}</h3></div><button type="button" onClick={()=>setGroupEditor(null)} aria-label={text('Закрыть','Close')}><X size={16}/></button></header><label>{text('Название на русском','Name in Russian')}<input autoFocus value={groupEditor.ru} onChange={event=>setGroupEditor({...groupEditor,ru:event.target.value})}/></label><label>{text('Название на английском','Name in English')}<input value={groupEditor.en} onChange={event=>setGroupEditor({...groupEditor,en:event.target.value})}/></label><button type="button" className="compare-save-rating" disabled={!groupEditor.ru.trim()||!groupEditor.en.trim()} onClick={saveGroupEditor}>{text('Сохранить','Save')}</button></section></div>,document.body)}{pickerOpen&&createPortal(<div className={`compare-modal-backdrop${lightMode?' is-light':''}`} onMouseDown={event=>{if(event.target===event.currentTarget)setPickerOpen(false)}}><section className="compare-country-picker" role="dialog" aria-modal="true" aria-labelledby="compare-picker-title" onKeyDown={event=>{if(event.key==='Escape')setPickerOpen(false)}}><header><div><h3 id="compare-picker-title">{text('Добавить страну','Add a country')}</h3><small>{text('Выберите страну из списка','Choose a country from the list')}</small></div><button type="button" onClick={()=>setPickerOpen(false)} aria-label={text('Закрыть','Close')}><X size={16}/></button></header><input aria-label={text('Поиск страны','Search countries')} autoFocus type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder={text('Поиск по стране или коду','Search by country or code')}/><div className="compare-picker-list">{filteredCandidates.map(candidate=><button type="button" key={candidate.code} onClick={()=>addCountry(candidate)}><span className="compare-country-flag is-picker"><span className="compare-country-code-fallback">{flagEmoji(candidate.code)}</span><img src={`https://flagcdn.com/w80/${candidate.code.toLowerCase()}.png`} alt="" loading="lazy" referrerPolicy="no-referrer" onError={event=>{event.currentTarget.style.display='none'}}/></span><span><b>{candidate.name}</b><small>{categoryLabel(candidate.category)||text('Без категории','No category')}</small></span><Plus size={15}/></button>)}{!filteredCandidates.length&&<p>{text('Стран не найдено или уже все выбраны','No countries found, or all are already selected')}</p>}</div></section></div>,document.body)}
  </section>
}
