import { DeferredRow } from './DeferredRow'
import { translate, translator } from './translate'
import { languages, localeFor, type Language } from './language'
import { FlagImage } from './FlagImage'
import { ComparisonObservationDetails } from './ComparisonObservationDetails'
import { ComparisonCoverageDetails } from './ComparisonCoverageDetails'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen, ChevronDown, ChevronRight, Eraser, Medal, Plus, Settings2, Star, Undo2, X } from 'lucide-react'
import { buildCountryCandidates, normalizeCountryCode, type CountryCandidate } from './countryCatalog'
import ComparisonManager from './ComparisonManager'

import InlineName from './InlineName'
import { comparisonRatingActions, moveById, replaceComparisonCountries, resetComparisonRatings, restoreComparisonRatings, transferCriterion, updateComparisonRating } from './comparisonEditing'
import { getRatingColor } from './comparisonRatingColor'
import { CategoryAverage, DataCoverage, RatingCompletion } from './ComparisonRatingInsights'
import { MAX_COMPARISON_COUNTRIES } from './comparisonLimits'
import './comparison.css'
import { useWorkspace } from './WorkspaceContext'
import { useComparisonData } from './useComparisonData'
import type { SavedComparison, WorkspaceComparison } from './useWorkspaceComparison'
import {
  calculateComparisonTotals, comparisonBasis, comparisonScoreFormatter, COMPARISON_CATALOG_VERSION, DEMO_COUNTRIES,
  displayedComparisonPlaces, hasLimitedIndividualData, minimumRankingCriteria, minimumRankingSections,
  ratingCompletion, resolveComparisonScores, summarizeUserRatings, topGaps,
  type CompareCountry, type CountryTotals, type CriterionGroup, type DataSource, type Experience, type InternetScore, type UserScore,
} from './comparisonModel'

type GroupEditor = { kind:'group'|'criterion'; groupId?:string; criterionId?:string; name:string }

function ComparePlaceholder({ variant = 'score' }: { variant?: 'header' | 'score' | 'final' | 'cell' }) {
  return <span className="compare-placeholder" data-variant={variant} aria-hidden="true"/>
}
const trustModes = {
  you: { value: 0, ru: 'Себе', en: 'You' },
  equal: { value: 0.5, ru: 'Поровну', en: 'Equal' },
  data: { value: 1, ru: 'Данным', en: 'Data' },
}

function CountryFlag({ code, picker = false }: { code: string; picker?: boolean }) {
  return <span className={`compare-country-flag${picker ? ' is-picker' : ''}`} title={code} aria-hidden="true"><FlagImage code={code} loading="lazy"/></span>
}

const categoryColor = (category: string) => ({
  'Хочу переехать':'#5be3a2', 'Move here':'#5be3a2',
  'Рассматриваю':'#f2c26b', Considering:'#f2c26b',
  'Не интересно':'#ef5350', 'Not interested':'#ef5350',
  'Был':'#8fb4ff', Visited:'#8fb4ff', Свои:'#7c3aed', Custom:'#7c3aed',
}[category] || '#7f93b8')

const scoreFormats = Object.fromEntries(languages.map(({code,locale})=>[code,new Intl.NumberFormat(locale,{minimumFractionDigits:1,maximumFractionDigits:1})]))
const rawFormats = Object.fromEntries(languages.map(({code,locale})=>[code,new Intl.NumberFormat(locale,{maximumFractionDigits:2})]))
const sourceFormats = Object.fromEntries(languages.map(({code,locale})=>[code,new Intl.NumberFormat(locale,{maximumSignificantDigits:17})]))
function formatScore(value:number|null|undefined,language:Language) { return value == null ? '—' : scoreFormats[language].format(value) }
function scoreCoverage(total: CountryTotals | undefined) {
  const current=total?.scoredCount??0
  return {
    completion:ratingCompletion(current,total?.eligibleCount??0),
    inScore:total?.dataBasis==='shared'?total.indexCount:current,
  }
}
function rankMedal(rank: number | null | undefined) {
  return rank===1?'gold':rank===2?'silver':rank===3?'bronze':undefined
}

function formatPlace(rank: number, language: Language, full = false) {
  if (language === 'ru') return `${rank}-е${full ? ' место' : ''}`
  const suffix = {
    en: rank % 100 >= 11 && rank % 100 <= 13 ? 'th' : ['st','nd','rd'][rank % 10 - 1] ?? 'th',
    fr: rank === 1 ? 'er' : 'e', es: '.º', pt: '.º', de: '.',
  }[language]
  const ordinal = `${rank}${suffix}`
  return full ? translate(language, '{0}-е место', '{0} place', ordinal) : ordinal
}

function placeDescription(total: CountryTotals | undefined, language: Language) {
  const { primary, overall } = displayedComparisonPlaces(total)
  if (primary == null) return null
  const place = formatPlace(primary, language, true)
  if (total?.rank != null) return place
  if (overall == null) {
    return translate(language, 'Предварительное место с учётом покрытия данных — {0}.', 'Provisional position by data coverage is {0}.', place)
  }
  return translate(language, 'Среди всех баллов — {0}. С учётом покрытия данных — {1}.',
    'Position among all scores is {0}. Position by data coverage is {1}.', formatPlace(overall, language, true), place)
}

function ComparisonPlace({ total, language, badge = false, showProvisionalMedals = false, title }: {
  total: CountryTotals | undefined; language: Language; badge?: boolean; showProvisionalMedals?: boolean; title?: string
}) {
  const officialRank = total?.rank ?? null
  const { primary, overall } = displayedComparisonPlaces(total)
  if (primary == null) return null
  const medalEligible = officialRank != null || (showProvisionalMedals && total?.warning === 'low-shared-data')
  const medal = badge && medalEligible ? rankMedal(primary) : undefined
  const description = placeDescription(total, language)
  return <span className={badge ? 'compare-rank-badge' : 'compare-header-place'} data-medal={medal} title={badge ? [description, officialRank != null ? title : null].filter(Boolean).join(' ') : undefined}>
    <span className="compare-place-values" aria-hidden="true">
      {overall!=null&&<>
        <span className="compare-provisional-place">{formatPlace(overall,language)}</span>
        <span className="compare-place-divider">/</span>
      </>}
      <span className={medal || officialRank != null ? 'compare-primary-place' : overall == null ? 'compare-provisional-place' : undefined}>
        {medal&&<Medal size={13} aria-hidden="true"/>}{formatPlace(primary,language)}
      </span>
    </span>
    {badge&&<span className="sr-only">{description}</span>}
  </span>
}

function HeaderScore({ score, total, language, flagCode }: { score: string; total: CountryTotals | undefined; language: Language; flagCode?: string }) {
  const placeLabel=<ComparisonPlace total={total} language={language}/>
  return <span className="compare-header-score" data-medal={rankMedal(total?.rank)} aria-hidden="true">
    {flagCode&&<>{placeLabel}<CountryFlag code={flagCode}/></>}
    <b>{score}</b>
    {!flagCode&&placeLabel}
  </span>
}

function formatGap(value:number,language:Language) {
  return `${value < 0 ? '−' : '+'}${formatScore(Math.abs(value),language)}`
}

function sourceLabel(name:string,language:Language) {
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
  return translate(language, translations[name] || name, name)
}

function experienceLabel(value:Experience,language:Language) {
  if(value==='lived') return translate(language, 'Жил здесь', 'Lived here')
  if(value==='visited') return translate(language, 'Был', 'Visited')
  return translate(language, 'Не был', 'Never visited')
}

function parseRatingDraft(draft:string) {
  const input = draft.trim().replace(',','.')
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(input)) return null
  const value = Number(input)
  return value<=10 ? Math.round(value*10)/10 : null
}

function observationUnit(source:DataSource,language:Language) {
  const unit=source.unit||''
  const localized:Record<string,string>={'per 100,000':'на 100 тыс.','per 1,000 live births':'на 1 000 живорожд.','per 100,000 live births':'на 100 тыс. живорожд.','per 100 people':'на 100 жителей','2021 intl.$':'межд. $ 2021','µg/m³':'мкг/м³','years':'лет','/100':'из 100'}
  return translate(language, localized[unit] || unit, unit)
}

function observationValue(source:DataSource,language:Language,fullPrecision=false) {
  const formats=fullPrecision || source.value !== 0 && Math.abs(source.value)<.005 ? sourceFormats : rawFormats
  return `${source.qualifier ? source.qualifier + ' ' : ''}${formats[language].format(source.value)}`
}

const CompareCell = memo(function CompareCell({ country, criterionId, criterionLabel, entry, pending, user, language, updateUser, onPreviewRating, onHoverCountry, personalOnly }: {
  personalOnly?:boolean; pending:boolean; country:CompareCountry; criterionId:string; criterionLabel:string; entry?:InternetScore; user:UserScore|number|null; language:Language
  updateUser:(code:string,criterionId:string,value:number|null,note:string)=>void
  onPreviewRating:(code:string,criterionId:string,value:number|null)=>void; onHoverCountry?:(code:string|null)=>void
}) {
  const onSave = (value:number|null,note:string) => updateUser(country.code,criterionId,value,note)
  const userValue = typeof user === 'number' ? user : user?.value ?? null
  const userNote = typeof user === 'object' && user ? user.note || '' : ''
  const [ratingDraft,setRatingDraft] = useState<string|null>(null)
  const [sliderDraft,setSliderDraft] = useState<number|null>(null)
  const drag=useRef<{value:number|null}|null>(null)
  const dragCleanup=useRef<(()=>void)|null>(null)
  const ratingButton = useRef<HTMLInputElement>(null)
  useEffect(()=>()=>dragCleanup.current?.(),[])
  const text = translator(language)
  const typedRating = ratingDraft === null ? null : parseRatingDraft(ratingDraft)
  const draftRating = sliderDraft === null ? typedRating : Math.round(sliderDraft * 2) / 2
  const displayedRating = draftRating ?? userValue
  useLayoutEffect(()=>{
    if(draftRating===null)return
    onPreviewRating(country.code,criterionId,draftRating)
    return ()=>onPreviewRating(country.code,criterionId,null)
  },[country.code,criterionId,draftRating,onPreviewRating])
  const data = entry?.value ?? null
  const previewRating = sliderDraft ?? displayedRating
  const sliderValue = previewRating ?? data ?? 5
  const reference = data ?? 0
  const ratingStyle = {
    '--rating-color': getRatingColor(previewRating ?? data),
    '--rating-baseline': `${reference * 10}%`,
    '--rating-target': `${sliderValue * 10}%`,
  } as CSSProperties
  const gap = data!=null&&displayedRating!=null ? displayedRating-data : null
  const tone = gap===null?'neutral':gap>.04?'higher':gap<-.04?'lower':'equal'
  const deltaLabel = tone==='higher'?text('Выше оценки по данным','Above the data score')
    :tone==='lower'?text('Ниже оценки по данным','Below the data score'):text('Совпадает с оценкой по данным','Matches the data score')
  const context = !entry?.sources.length ? entry?.contextObservations?.[0] : undefined
  const observation = entry?.sources[0] ?? context
  const year = observation?.year || entry?.year
  const editRating = text('Ввести оценку от 0 до 10','Enter a rating from 0 to 10')
  const ratingLabel = `${country.name} · ${criterionLabel} · ${editRating}`
  const focusRatingButton = () => requestAnimationFrame(()=>{
    if(!document.activeElement?.classList.contains('compare-rating-entry'))ratingButton.current?.focus({preventScroll:true})
  })
  function startSlide(event:React.PointerEvent<HTMLInputElement>) {
    if(!event.isPrimary||event.button!==0||drag.current)return
    const pointerId=event.pointerId
    const preview={value:data===null?sliderValue:null}
    drag.current=preview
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
        if(preview.value!==null&&preview.value!==userValue)onSave(preview.value,userNote)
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
  return <div className="compare-cell" data-criterion={criterionId} data-country={country.code} data-tone={tone} style={ratingStyle}
    onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}>
    <div className="compare-cell-top">
      {pending ? <ComparePlaceholder variant="cell"/> : observation?<span className="compare-raw-observation compare-data-reveal" title={`${observationValue(observation,language,true)} ${observationUnit(observation,language)}`}>
        <strong>{observationValue(observation,language)}</strong><small>{observationUnit(observation,language)}</small>
      </span>:!personalOnly&&<span className="compare-no-data">{data==null?text('Нет данных','No data'):text('По данным','Data')}</span>}
      <span className="compare-observation-meta">
        {year ? <time>{year}</time> : null}
        {context && <small title={context.definitionNote}>{text('Справочно', 'Context')}</small>}
      </span>
      {displayedRating!=null&&<button type="button" className="compare-rating-pill"
        aria-label={`${text('Сбросить мою оценку','Reset my rating')} · ${formatScore(displayedRating,language)}`}
        title={text('Сбросить мою оценку','Reset my rating')} onClick={()=>{
          setRatingDraft(null)
          if(userValue!==null)onSave(null,userNote)
          focusRatingButton()
        }}
        onMouseDown={event=>{if(ratingDraft!==null)event.preventDefault()}}>
        {formatScore(displayedRating,language)} <span aria-hidden="true">×</span>
      </button>}
      {gap!==null&&<span className="compare-delta" aria-label={`${deltaLabel} · ${formatScore(tone==='equal'?0:Math.abs(gap),language)}`} title={deltaLabel}>
        <span aria-hidden="true">{tone==='higher'?'▲':tone==='lower'?'▼':'='}</span>
        <span className="compare-delta-value">{formatScore(tone==='equal'?0:Math.abs(gap),language)}</span>
      </span>}
    </div>
    <div className="compare-cell-bottom">
      <div className="compare-score-control" data-dragging={sliderDraft !== null || undefined}>
        <div className="compare-score-track" aria-hidden="true">
          {data!==null&&<span className="compare-data-bar"/>}
          {(data !== null || previewRating !== null) && <span className="compare-rating-fill"/>}
          <span className="compare-rating-thumb"/>
        </div>
        <input ref={ratingButton} className="compare-direct-rating" type="range" min="0" max="10" step="any" value={sliderValue}
          aria-label={`${country.name} · ${criterionLabel} · ${text('Ваша оценка','Your rating')}`}
          aria-valuetext={displayedRating!==null?formatScore(displayedRating,language):data!==null
            ?text('Оценка по данным {0}', 'Data score {0}', formatScore(data,language)):text('Нет оценки','Not rated')}
          title={text('Шаг 0,5 · ПКМ или F2 для ввода · Enter или Delete для сброса','Step 0.5 · right-click or F2 to type · Enter or Delete to clear')}
          onPointerDown={startSlide}
          onChange={event=>{
            const value=Number(event.currentTarget.value)
            const snapped=Math.round(value*2)/2
            if(drag.current){
              drag.current.value=snapped
              setSliderDraft(value)
            } else if(snapped!==userValue)onSave(snapped,userNote)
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
        }}/>:null}
      {!personalOnly&&!pending&&<span className={data==null?'compare-no-data':'compare-data-value'} title={text('Оценка по данным','Data score')}>
        {data==null?(observation?text('Справочно','Reference only'):'—'):<>{formatScore(data,language)}<small> /10</small></>}
      </span>}
    </div>

  </div>
})

const narrowCompareQuery = '(max-width: 700px)'
function subscribeCompareWidth(callback: () => void) {
  const media = window.matchMedia(narrowCompareQuery)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}
const isCompareNarrow = () => window.matchMedia(narrowCompareQuery).matches

function ComparisonPanel({ active = true, comparison, candidates, categories, language, categoryLabel, getCategoryColor, lightMode, onHoverCountry, onOpenCountry }: {
  active?:boolean; comparison: WorkspaceComparison; candidates:CountryCandidate[]; categories:string[]; language:Language; categoryLabel:(value:string)=>string; getCategoryColor:(value:string)=>string; lightMode:boolean; onHoverCountry?:(code:string|null)=>void; onOpenCountry:(code:string)=>void
}) {
  const workspaceRoot=useRef<HTMLElement>(null)
  const narrow = useSyncExternalStore(subscribeCompareWidth, isCompareNarrow)
  useEffect(()=>{
    if(!active)return
    const root=workspaceRoot.current
    const pane=root?.closest<HTMLElement>('.dock-body')
    if(!root||!pane)return
    const update=()=>{
      const compact=pane.clientHeight<=240
      if(root.dataset.compactHeader!==String(compact))root.dataset.compactHeader=String(compact)
    }
    const observer=new ResizeObserver(update)
    observer.observe(pane)
    update()
    return ()=>observer.disconnect()
  },[active])
  const {storage}=useWorkspace()
  const { saved, setSaved, profiles, setProfiles, profileId, setProfileId } = comparison
  const personal = profileId !== 'standard'
  const profileName = profiles.find(item => item.id === profileId)?.name
  const switchProfile = (id: string) => {
    if (id === profileId) return
    setProfileId(id)
    setCoverageCountryCode(null)
  }
  const createProfile=()=>{
    const name=window.prompt(translate(language, "Название личного сравнения", "Personal comparison name"))?.trim()
    if(!name)return
    const id=crypto.randomUUID(),data:SavedComparison={countries:[],groups:[],users:{},trust:0,openGroups:{},catalogVersion:COMPARISON_CATALOG_VERSION}
    setProfiles(all=>[...all,{id,name,data}]);switchProfile(id)
  }
  const profileControls=<div className="compare-manager-tools compare-profile-controls"><select aria-label={translate(language, "Сравнение", "Comparison")} value={profileId} onChange={event=>switchProfile(event.target.value)}><option value="standard">{translate(language, "Стандартное сравнение", "Standard comparison")}</option>{profiles.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select><button type="button" onClick={createProfile}><Plus size={14}/>{translate(language, "Новое личное сравнение", "New personal comparison")}</button>{personal&&<><button type="button" onClick={()=>{const name=window.prompt(translate(language, "Название сравнения", "Comparison name"),profileName)?.trim();if(name)setProfiles(all=>all.map(item=>item.id===profileId?{...item,name}:item))}}>{translate(language, "Переименовать", "Rename")}</button><button type="button" onClick={()=>{if(window.confirm(translate(language, "Удалить сравнение и его оценки?", "Delete comparison and its ratings?"))){setProfiles(all=>all.filter(item=>item.id!==profileId));switchProfile('standard')}}}>{translate(language, "Удалить", "Delete")}</button></>}</div>

  const [pickerOpen,setPickerOpen]=useState(false)
  const [groupEditor,setGroupEditor]=useState<GroupEditor|null>(null)
  const [managerOpen,setManagerOpen]=useState(false)
  useEffect(()=>{
    if(active)return
    setPickerOpen(false)
    setGroupEditor(null)
    setManagerOpen(false)
  },[active])
  const [query,setQuery]=useState('')
  const [notice,setNotice]=useState('')
  const [mobileCountry,setMobileCountry]=useState(saved.countries[0]?.code||'')
  const [coverageCountryCode,setCoverageCountryCode]=useState<string|null>(null)
  const [sourceSelection,setSourceSelection]=useState<{code:string;criterionId:string}|null>(null)
  const methodologyPanel=useRef<HTMLDetailsElement>(null)
  const sourcePanel=useRef<HTMLDetailsElement>(null)
  const sourceReturn=useRef<{button:HTMLButtonElement;top:number}|null>(null)
  const {scores:rawScores,checkedAt,loading,restoring,sourceStatus,cacheError}=useComparisonData(personal?[]:saved.countries.map(country=>country.code),storage.workspaceId,active)
  const hasSnapshot = useMemo(() => new Set(rawScores.map(row => row.countryCode)), [rawScores])
  const pendingData = !personal && (loading || restoring)
  const countryPending = (code: string) => pendingData && !hasSnapshot.has(code)
  const text=translator(language)
  const groupName=(group:CriterionGroup)=>group.title===group.titleEn ? group.title : text(group.title,group.titleEn)
  const criterionName=(criterion:CriterionGroup['criteria'][number])=>criterion.label===criterion.labelEn ? criterion.label : text(criterion.label,criterion.labelEn)
  const allCandidates=useMemo(()=>buildCountryCandidates([
    ...candidates,
    ...DEMO_COUNTRIES.filter(country=>!candidates.some(candidate=>normalizeCountryCode(candidate.code)===country.code)),
  ],language),[candidates,language])
  const candidateByCode=useMemo(()=>new Map(allCandidates.map(country=>[country.code,country])),[allCandidates])
  useEffect(()=>{if(active)return ()=>onHoverCountry?.(null)},[active,onHoverCountry])
  useEffect(()=>{if(saved.countries.length&&!saved.countries.some(country=>country.code===mobileCountry))setMobileCountry(saved.countries[0].code)},[saved.countries,mobileCountry])
  const countries=useMemo(()=>saved.countries.map(country=>{
    const candidate=candidateByCode.get(country.code)
    const demo=DEMO_COUNTRIES.find(item=>item.code===country.code)
    return { ...country, name:candidate?.name||country.name||country.code, category:candidate?.category??(country.category||demo?.category||''), favorite:candidate?Boolean(candidate.favorite):Boolean(country.favorite), experience:country.experience||demo?.experience||'never' }
  }),[saved.countries,candidateByCode])
  const groups=saved.groups
  const [ratingPreview,setRatingPreview]=useState<{code:string;criterionId:string;value:number}|null>(null)
  const previewRating=useCallback((code:string,criterionId:string,value:number|null)=>{
    setRatingPreview(current=>value!==null ? {code,criterionId,value}
      : current?.code===code&&current.criterionId===criterionId ? null : current)
  },[])
  const allCriteria=useMemo(()=>groups.flatMap(group=>group.criteria),[groups])
  const userInsights=useMemo(()=>new Map(countries.map(({code})=>{
    const ratings=ratingPreview?.code===code
      ? {...saved.users[code],[ratingPreview.criterionId]:ratingPreview.value}
      : saved.users[code]
    const sections=new Map(groups.map(group=>[group.id,summarizeUserRatings(group.criteria,ratings)]))
    const rated=[...sections.values()].reduce((count,section)=>count+section.rated,0)
    return [code,{completion:ratingCompletion(rated,allCriteria.length),sections}]
  })),[allCriteria,countries,groups,ratingPreview,saved.users])
  const ratingActions=useMemo(()=>new Map([null,...saved.groups.map(group=>group.id)].map(groupId=>
    [groupId,comparisonRatingActions(saved,groupId)] as const)),[saved])
  const scoreList=useMemo(()=>resolveComparisonScores(countries,personal?[]:rawScores,groups),[countries,personal,rawScores,groups])
  const scoreByKey:Record<string,InternetScore>=useMemo(()=>Object.fromEntries(scoreList.map(row=>[`${row.countryCode}:${row.criterionId}`,row.data])),[scoreList])
  const basis=useMemo(()=>comparisonBasis(countries,scoreList,groups),[countries,scoreList,groups])
  const trust=personal?trustModes.you.value:saved.trust
  const usesStatisticalFinal=trust!==trustModes.you.value
  const showSharedCoverageNotice=usesStatisticalFinal&&basis.countryCodes.size>=2&&!basis.sufficient
  const sharedCoverageLabel=text('{0}/{1} общих критериев · {2}/{3} разделов', '{0}/{1} shared criteria · {2}/{3} sections',
    basis.indexCriterionIds.size,basis.eligibleCount,basis.coveredGroups,basis.groupCount)
  const trustLabel=trust===trustModes.data.value?text('100% данные','100% data')
    :trust===trustModes.you.value?text('100% вы','100% you')
    :text('50% данные · 50% вы','50% data · 50% you')
  const {data: dataTotals, you: youTotals, final: finalTotals}=useMemo(
    ()=>calculateComparisonTotals(countries,scoreList,saved.users,trust,groups),
    [countries,scoreList,saved.users,trust,groups],
  )
  const dataByCode=new Map(dataTotals.map(total=>[total.code,total]))
  const youByCode=new Map(youTotals.map(total=>[total.code,total]))
  const totalByCode=new Map(finalTotals.map(total=>[total.code,total]))
  const rankExplanation=trust===trustModes.you.value
    ?text('Места по среднему ваших заполненных оценок.','Places based on the mean of your entered ratings.')
    :text("Места среди стран с достаточным покрытием по {0} из {1} общих критериев.", "Places among countries with sufficient coverage across {0} of {1} shared criteria.", basis.indexCriterionIds.size, basis.eligibleCount)
  const rankingRules=text('Места определяются по баллам до округления. Если разные баллы выглядят одинаково, показывается больше знаков. При точной ничьей место общее, а следующее место учитывает число стран с более высоким баллом.','Places use scores before rounding. More digits appear when different scores would look the same. Exact ties share a place. The next distinct score takes the place after all the tied countries.')
  const gaps=useMemo(()=>topGaps(countries,scoreList,saved.users,3,groups),[countries,scoreList,saved.users,groups])
  const selectedCategories=categories.filter(category=>candidates.some(country=>country.category===category))
  const locale=localeFor(language)
  const formatDataScore=comparisonScoreFormatter(dataTotals,locale)
  const formatYouScore=comparisonScoreFormatter(youTotals,locale)
  const formatFinalScore=finalTotals===dataTotals?formatDataScore:finalTotals===youTotals?formatYouScore:comparisonScoreFormatter(finalTotals,locale)
  const youRanking=[...countries].sort((a,b)=>(youByCode.get(a.code)?.rank??Infinity)-(youByCode.get(b.code)?.rank??Infinity))
  const headerScoreLabel=(country:CompareCountry,mode:string,score:string,total:CountryTotals|undefined)=>
    [country.name,mode,total?.final==null?text('нет оценки','no score'):`${score}/10`,placeDescription(total,language)].filter(Boolean).join(' · ')
  const publishedCriteria=allCriteria.filter(criterion=>!criterion.personalOnly).length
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
  const showCoverage=(code?:string)=>{
    const details=methodologyPanel.current
    if(!details)return
    setCoverageCountryCode(code??null)
    details.open=true
    window.requestAnimationFrame(()=>{
      if(!details.isConnected)return
      const target=details.querySelector<HTMLElement>(code?'.compare-coverage-details':'.compare-shared-coverage-details')
        || details.querySelector('summary')
      target?.focus({preventScroll:true})
      const pane=details.closest('.dock-body')
      if(pane&&target){
        const offset=Number.parseFloat(getComputedStyle(pane).scrollPaddingTop)||16
        pane.scrollTo({top:pane.scrollTop+target.getBoundingClientRect().top-pane.getBoundingClientRect().top-offset-8})
      }
    })
  }
  const patch=(value:Partial<SavedComparison>)=>setSaved(current=>({...current,...value}))
  const showNotice=(message:string)=>{setNotice(message);window.setTimeout(()=>setNotice(''),3500)}
  const updateUser=useCallback((code:string,criterionId:string,value:number|null,note:string)=>{
    const updatedAt=new Date().toISOString()
    setSaved(current=>updateComparisonRating(current,code,criterionId,value,note,updatedAt))
  },[setSaved])
  const renderRatingActions=(group?:CriterionGroup)=>{
    const groupId=group?.id??null
    const actions=ratingActions.get(groupId)
    const scope=group&&(groupName(group))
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
    if(saved.countries.length>=MAX_COMPARISON_COUNTRIES){showNotice(text("Можно сравнить не больше {0} стран", "You can compare up to {0} countries", MAX_COMPARISON_COUNTRIES));return}
    if(saved.countries.some(country=>country.code===candidate.code)){setPickerOpen(false);return}
    setSaved(current=>replaceComparisonCountries(current,[...current.countries,{...candidate,experience:'never'}]))
    setMobileCountry(candidate.code);setPickerOpen(false);setQuery('')
  }
  const addFromCategory=(category:string)=>{
    if(!category)return
    const matches=candidates.filter(candidate=>candidate.category===category).slice(0,MAX_COMPARISON_COUNTRIES)
    const selected=matches.map(candidate=>({...candidate,experience:'never' as const}))
    setSaved(current=>replaceComparisonCountries(current,selected))
    if(candidates.filter(candidate=>candidate.category===category).length>MAX_COMPARISON_COUNTRIES)showNotice(text("Добавлены первые {0} стран категории", "Added the first {0} countries in this category", MAX_COMPARISON_COUNTRIES))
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
    const previousName=groupEditor.kind==='group'?(existingGroup && groupName(existingGroup)):(existingCriterion && criterionName(existingCriterion))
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
    const data=mobile||personal?undefined:dataByCode.get(country.code)
    const dataScore=formatDataScore(data)
    const dataLabel=data&&headerScoreLabel(country,text(trustModes.data.ru,trustModes.data.en),dataScore,data)
    return <div className="compare-country-heading" key={country.code}>
      <div className="compare-country-name" onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}
        onClick={event=>{if(!(event.target as Element).closest('button'))onOpenCountry(country.code)}}>
        <CountryFlag code={country.code}/>
        <span className="compare-country-label">
          <span className="compare-country-marker" style={{color}} title={`${categoryLabel(country.category)||text('Без категории','No category')}${country.favorite?` · ${text('Избранное','Favorite')}`:''}`} aria-label={`${categoryLabel(country.category)||text('Без категории','No category')}${country.favorite?` · ${text('Избранное','Favorite')}`:''}`}>{country.favorite?<Star size={11} fill="currentColor" aria-hidden="true"/>:<i aria-hidden="true"/>}</span>
          <button type="button" className={`compare-country-title${data?.rank!=null?' compare-ranked-country':''}`} data-medal={rankMedal(data?.rank)} title={country.name} onClick={()=>onOpenCountry(country.code)}>{country.name}</button>
          {!mobile&&countryPending(country.code) ? <ComparePlaceholder variant="header"/> : data&&<span className="compare-country-score compare-data-reveal" data-limited-data={hasLimitedIndividualData(data)||undefined} title={dataLabel}>
            <HeaderScore score={dataScore} total={data} language={language}/>
            <span className="sr-only">{dataLabel}</span>
          </span>}
        </span>
        <button type="button" className="compare-remove-country" onClick={()=>removeCountry(country.code)} aria-label={text("Убрать {0} из сравнения", "Remove {0} from comparison", country.name)} title={text('Убрать из сравнения','Remove from comparison')}><X size={14}/></button>
      </div>
    </div>
  }
  const personalRanking=()=>{
    const mode=personal?text('Ваши оценки','Your ratings'):text(trustModes.you.ru,trustModes.you.en)
    return <div className="compare-personal-ranking">
      <ol aria-label={mode}>
        {youRanking.map(country=>{
          const total=youByCode.get(country.code)
          const displayScore=formatYouScore(total)
          const label=headerScoreLabel(country,mode,displayScore,total)
          return <li key={country.code} title={label}>
            <button type="button" className="compare-ranking-country" aria-label={label} onClick={()=>onOpenCountry(country.code)}>
              <HeaderScore score={displayScore} total={total} language={language} flagCode={country.code}/>
            </button>
          </li>
        })}
      </ol>
    </div>
  }
  const ratingCell=(country:CompareCountry,criterionId:string,criterionLabel:string,personalOnly:boolean)=>{
    const user=saved.users[country.code]?.[criterionId]??null
    const entry=personalOnly?null:scoreByKey[`${country.code}:${criterionId}`]
    return <CompareCell key={`${profileId}:${country.code}:${criterionId}`} country={country}
      criterionId={criterionId} criterionLabel={criterionLabel} entry={entry}
      pending={!personalOnly&&countryPending(country.code)} personalOnly={personalOnly}
      user={user} language={language} updateUser={updateUser}
      onPreviewRating={previewRating} onHoverCountry={onHoverCountry}/>
  }
  const renderMatrix=(shown:CompareCountry[],mobile=false)=><div className={`compare-matrix${mobile?' is-mobile':''}`} style={{'--compare-cols':shown.length} as React.CSSProperties}>
    <div className="compare-country-row">
      {!mobile&&personalRanking()}
      {shown.map(country=>countryHeading(country,mobile))}
    </div>
    {!personal&&<div className="compare-summary-row is-data-summary">
      <div className="compare-summary-label"><b>{text('Оценка по данным','Data score')}</b></div>
      {shown.map(country=>{
        const total=dataByCode.get(country.code)
        const coverage=scoreCoverage(total)
        return <div className="compare-summary-value" key={country.code} data-limited-data={hasLimitedIndividualData(total)||undefined} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}>
          {countryPending(country.code) ? <><ComparePlaceholder/><ComparePlaceholder variant="cell"/></> : <>
            <strong className="compare-data-reveal">{formatDataScore(total)}</strong>
            {coverage.completion.rated > 0
              ? <DataCoverage completion={coverage.completion} inScore={coverage.inScore} dataBasis={total?.dataBasis??'none'}
                  country={country.name} language={language} onOpenCoverage={()=>showCoverage(country.code)}/>
              : <small>{text('Нет данных','No data')}</small>}
          </>}
        </div>
      })}
    </div>
    }<div className="compare-summary-row is-user-summary">
      <div className="compare-summary-label"><b>{text('Ваши оценки','Your ratings')}</b></div>
      {shown.map(country=><div className="compare-summary-value" key={country.code} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}>
        <strong>{formatYouScore(youByCode.get(country.code))}</strong>
        <RatingCompletion completion={userInsights.get(country.code)!.completion} language={language}/>
      </div>)}
    </div>
    <div className="compare-final-row">
      <div className="compare-final-controls">
        <div className="compare-final-heading">
          <b>{text('Итог','Final')}</b>
          {!personal&&<small>{trustLabel}</small>}
          {!mobile&&renderRatingActions()}
        </div>
        {!personal&&<div className="compare-trust-options">{Object.values(trustModes).map(option=><button key={option.value} type="button" aria-pressed={trust===option.value} className={trust===option.value?'active':''} onClick={()=>patch({trust:option.value})}>{text(option.ru,option.en)}</button>)}</div>}
      </div>
      {shown.map(country=>{
        const total=totalByCode.get(country.code)
        const limitedData=usesStatisticalFinal&&hasLimitedIndividualData(total)
        return <div className="compare-final-score" key={country.code} data-country={country.code} data-rank={total?.rank??undefined} data-limited-data={limitedData||undefined} onMouseEnter={()=>onHoverCountry?.(country.code)} onMouseLeave={()=>onHoverCountry?.(null)}>
          {usesStatisticalFinal&&countryPending(country.code) ? <ComparePlaceholder variant="final"/> : <div className="compare-final-result compare-data-reveal">
            <strong>{formatFinalScore(total)}</strong>
            <ComparisonPlace total={total} language={language} badge showProvisionalMedals={showSharedCoverageNotice} title={rankExplanation}/>
          </div>}
          {limitedData&&<button type="button" className="compare-coverage-warning" onClick={()=>showCoverage(country.code)}>
            {text('Мало данных','Limited data')}
          </button>}
        </div>
      })}
      {showSharedCoverageNotice&&<div className="compare-place-legend">
        <button type="button" className="compare-shared-coverage-link" onClick={()=>showCoverage()}>
          {text('Предварительное сравнение','Provisional comparison')} · {sharedCoverageLabel}
        </button>
      </div>}
    </div>
    {groups.map((group,groupIndex)=>{
      const open=Boolean(saved.openGroups[group.id])
      return <section className="compare-group" key={group.id}>
        <div className="compare-group-heading" onClick={event=>{if(!(event.target as Element).closest('button'))openGroup(group.id)}}>
          <button type="button" className="compare-group-toggle" aria-expanded={open}
            aria-label={text((open?'Свернуть раздел ':'Раскрыть раздел ')+group.title,(open?'Collapse section ':'Expand section ')+group.titleEn)}
            onClick={()=>openGroup(group.id)}/>
          <span className="compare-group-title"><ChevronRight className={open?'is-open':''} size={15} aria-hidden="true"/>
            <b title={groupName(group)}>{groupName(group)}</b>
            {!mobile&&renderRatingActions(group)}
          </span>
          {shown.map(country=>{
            const summary=userInsights.get(country.code)!.sections.get(group.id)!
            return <CategoryAverage key={country.code} summary={summary} formatted={formatScore(summary.average,language)}
              country={country.name} language={language}/>
          })}
        </div>
        {open&&group.criteria.map((criterion,index)=><DeferredRow eager={mobile||shown.length<3||(groupIndex===0&&index<4)} className="compare-criterion-row" key={criterion.id}>{ready=><>
          <div className="compare-criterion-label">
            <b><InlineName value={criterionName(criterion)} label={text('Переименовать критерий','Rename criterion')} onSave={name=>renameCriterion(group.id,criterion.id,name)}/></b>
            {!personal&&!criterion.personalOnly&&<button type="button" className="compare-source-jump"
              title={text('Данные и источники','Data and sources')}
              aria-label={`${text('Данные и источники','Data and sources')} · ${criterionName(criterion)}`}
              onClick={event=>showSources(criterion.id,shown[0].code,event.currentTarget)}><BookOpen size={13} aria-hidden="true"/></button>}
          </div>
          <div className="compare-criterion-values">
            {ready&&shown.map(country=>ratingCell(country,criterion.id,criterionName(criterion),Boolean(criterion.personalOnly)))}
          </div>
        </>}</DeferredRow>)}
      </section>
    })}
  </div>

  const detailCountry=countries.find(country=>country.code===coverageCountryCode)
  const comparisonInformation = <div className="compare-footer-info">
    <span>{text('Индекс Atlos · 0–10, выше — лучше.','Atlos index · 0–10, higher is better.')} {checkedAt?text('Источники обновлены ','Sources refreshed ')+new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'}).format(new Date(checkedAt)):text('Полное обновление источников ещё не завершено.','Full source refresh has not completed yet.')} {(sourceStatus==='offline'||sourceStatus==='unavailable')?text('Обновление недоступно. Показан последний проверенный результат.','Refresh unavailable. Showing the last validated result.'):sourceStatus==='partial'?text('Часть источников недоступна. Сохранённые наблюдения продолжают использоваться с учётом их года.','Some sources are unavailable. Saved observations remain subject to their age limits.'):sourceStatus==='cached'?text('Показаны сохранённые наблюдения.','Showing saved observations.'):''} {cacheError&&text('Браузерный кеш недоступен. Сохранение между запусками временно ограничено.','Browser cache unavailable. Persistence between launches is temporarily limited.')}</span>
    <details className="compare-methodology" ref={methodologyPanel}>
      <summary>{text('Как считаются баллы','How scores are calculated')}</summary>
      <p>{text('«Данным» учитывает только статистику. «Себе» считает среднее ваших выставленных оценок. «Поровну» даёт каждому из этих баллов вес 50% и требует оба балла.', 'Data uses the statistical score. You uses the mean of your entered ratings. Equal gives each score a 50% weight and requires both scores.')}</p>
      <p>{rankingRules}</p>
      <p>{text('Два места показывают позицию среди всех баллов и позицию с учётом покрытия данных.',
        'Two places show the position among all scores and the position by data coverage.')}</p>
      <p>{text('Баллы 0–10 рассчитываются по фиксированным шкалам Atlos. Исходные значения, единицы, годы и источники доступны в ячейках. Предел возраста наблюдений — 3 года для безопасности, экономики и связи, 5 лет для здоровья и бытовых условий, 8 лет для образования, воздуха и питания. Старые публикации сохраняются в справке.','Scores 0–10 use fixed Atlos scales. Raw values, units, years and sources are available in each cell. Observation age limits are 3 years for institutions, economy and connectivity, 5 years for health and basic services, and 8 years for education, air and nutrition. Older publications remain in the details.')}</p>
      <p>{text('Для официального места требуется минимум 60% расчётных критериев и 75% разделов с заполнением хотя бы наполовину. Для стандартного каталога это 17 из 28 критериев и 6 из 7 разделов. Общая база участников проходит тот же порог, разница годов ограничена двумя годами. Разделы имеют равный вес. Предварительные баллы рассчитаны по доступным критериям страны. Места сначала получают страны с достаточной общей базой, затем страны с нехваткой общих данных и страны с нехваткой собственных данных. Инфляция и модельная безработица доступны справочно. Личные оценки смешиваются со статистикой в выбранной пропорции.','An official place requires at least 60% of scoring criteria and 75% of sections covered at least halfway. The standard catalog requires 17 of 28 criteria and 6 of 7 sections. The shared basis must meet the same threshold, with observation years at most two years apart. Sections have equal weight. Preliminary scores use the available criteria for each country. Official places come first, followed by countries with limited shared data and then countries with limited individual data. Inflation and modelled unemployment are context indicators. Personal ratings blend with statistics at the selected weight.')}</p>
      <p>{text('Пометка «Мало данных» появляется у стран с 1–14 актуальными критериями из 28. Для сокращённого каталога порог меняется пропорционально. Если у страны с этой пометкой места различаются, показываются оба.',
        'Limited data marks countries with 1–14 current criteria out of 28. The threshold scales with a shorter catalog. Two different places are shown for countries with this label.')}</p>
      {basis.countryCodes.size>=2&&<section className="compare-shared-coverage-details" tabIndex={-1}
        aria-label={text('Общая база','Shared basis')}>
        <h3>{text('Общая база','Shared basis')}</h3>
        <p>{sharedCoverageLabel}</p>
        {!basis.sufficient&&<p>{text('Для официальных мест нужно не менее {0} общих критериев и {1} разделов.',
          'Official places require at least {0} shared criteria and {1} sections.',
          minimumRankingCriteria(basis.eligibleCount),minimumRankingSections(basis.groupCount))}</p>}
      </section>}
      {detailCountry&&<ComparisonCoverageDetails country={detailCountry}
        groups={groups} scores={scoreList} total={dataByCode.get(detailCountry.code)!} basis={basis} language={language}/>}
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
          const total=dataByCode.get(country.code)
          const coverage=scoreCoverage(total)
          return <tr key={country.code}>
            <th scope="row"><button type="button" className="compare-coverage-link" onClick={()=>showCoverage(country.code)}>{country.name}</button></th>
            <td>{total?.dataCount??0}/{publishedCriteria}</td>
            <td>{coverage.completion.rated}/{coverage.completion.total}</td>
            <td>{coverage.inScore}</td>
            <td>{total?.coveredGroups??0}/{total?.groupCount??0}</td>
            <td>{total?.indexCount??0}</td>
          </tr>
        })}</tbody>
      </table>
      <dl>{groups.flatMap(group=>group.criteria).map(criterion=>{const method=scoreList.find(score=>score.criterionId===criterion.id)?.data?.methodology;return method?<div key={criterion.id}><dt>{criterionName(criterion)}</dt><dd>{text(method.ru,method.en)}</dd></div>:null})}</dl>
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

  return <section className="compare-workspace" ref={workspaceRoot} hidden={!active} aria-label={text('Сравнение стран','Country comparison')}>

    {notice&&<div className="compare-notice" role="status">{notice}</div>}

    {narrow&&<div className="compare-mobile-country"><label>{text('Страна','Country')}<select value={mobileSelected?.code||''} onChange={event=>setMobileCountry(event.target.value)}>{countries.map(country=><option value={country.code} key={country.code}>{country.name}</option>)}</select></label></div>}
    {!countries.length&&<div className="compare-empty-countries">{text('Стран пока нет. Добавьте страну, чтобы начать сравнение.','No countries selected. Add a country to start comparing.')}</div>}
    {!narrow&&countries.length>0&&<div className="compare-desktop-matrix">{renderMatrix(countries)}</div>}
    {narrow&&mobileSelected&&<div className="compare-mobile-matrix">{renderMatrix([mobileSelected],true)}</div>}

    <footer className="compare-footer">
    {gaps.length>0&&<section className="compare-insights" aria-label={text('Расхождения с вашей оценкой','Differences from your ratings')}><b className="compare-insights-heading">{text('Расхождения с вами','Your biggest differences')}</b>{gaps.map(gap=>{const country=gapCountry(gap.code),criterion=criteriaById.get(gap.criterionId);const title=`${country?.name||gap.code} · ${criterion ? criterionName(criterion) : ''}`;return <article className="compare-insight-card" key={`${gap.code}:${gap.criterionId}`}><span className="compare-insight-title" title={title}>{title}</span><b className={gap.gap<0?'is-negative':''}>{formatGap(gap.gap,language)}</b><small>{text('данные','data')} <strong>{formatScore(gap.data,language)}</strong><span>→</span>{text('вы','you')} <strong>{formatScore(gap.user,language)}</strong></small></article>})}</section>}
    <div className="compare-toolbar"><div><h2>{personal?profileName:text('Сравнение стран','Country comparison')}</h2><small>{countries.length} {text("из {0} стран", "of {0} countries", MAX_COMPARISON_COUNTRIES)}</small></div><div className="compare-toolbar-actions"><button type="button" className="compare-add-country" aria-label={text('Управление сравнением','Manage comparison')} title={text('Разделы, критерии и страны','Sections, criteria and countries')} aria-haspopup="dialog" aria-expanded={managerOpen} onClick={()=>setManagerOpen(true)}><Settings2 size={15}/>{text('Управление','Manage')}</button><label className="compare-category-picker"><span className="sr-only">{text('Выбрать страны из категории','Select countries by category')}</span><select value="" onChange={event=>{addFromCategory(event.target.value);event.currentTarget.value=''}}><option value="">{text('Категория','Category')}</option>{selectedCategories.map(category=><option value={category} key={category}>{categoryLabel(category)}</option>)}</select><ChevronDown size={15}/></label><button type="button" className="compare-add-country" aria-label={text('Добавить страну','Add country')} title={text('Добавить страну','Add country')} onClick={()=>setPickerOpen(true)} disabled={countries.length>=MAX_COMPARISON_COUNTRIES}><Plus size={15}/>{text('Страна','Country')}</button></div></div>
    {personal?<p>{text('Только ваши оценки · 0–10. Итог — среднее заполненных критериев.','Your ratings only · 0–10. The total is the mean of rated criteria.')} {rankingRules}</p>:comparisonInformation}
    {!personal&&sourceCountry&&sourceCriterion&&<details className="compare-source-panel" ref={sourcePanel}>
      <summary>{text('Данные и источники','Data and sources')}</summary>
      <div className="compare-source-filters">
        <label>{text('Показатель','Criterion')}<select value={sourceCriterion.id} onChange={event=>setSourceSelection({code:sourceCountry.code,criterionId:event.target.value})}>
          {groups.filter(group=>group.criteria.some(criterion=>!criterion.personalOnly)).map(group=><optgroup key={group.id} label={groupName(group)}>
            {group.criteria.filter(criterion=>!criterion.personalOnly).map(criterion=><option key={criterion.id} value={criterion.id}>{criterionName(criterion)}</option>)}
          </optgroup>)}
        </select></label>
        <label>{text('Страна','Country')}<select value={sourceCountry.code} onChange={event=>setSourceSelection({code:event.target.value,criterionId:sourceCriterion.id})}>
          {countries.map(country=><option key={country.code} value={country.code}>{country.name}</option>)}
        </select></label>
        {sourceReturn.current?.button.isConnected&&<button type="button" onClick={returnToCriterion}>{text('К показателю','Back to criterion')}</button>}
      </div>
      {(text(sourceCriterion.source,sourceCriterion.sourceEn))&&<p>{text(sourceCriterion.source,sourceCriterion.sourceEn)}</p>}
      {sourceObservation?<ComparisonObservationDetails observation={sourceObservation} sources={sourceObservation.sources} score={sourceObservation.value}
        language={language} formatValue={source=>`${observationValue(source,language,true)} ${observationUnit(source,language)}`.trim()}
        sourceName={source=>sourceLabel(source.name,language)}/>:<p>{text('Нет данных по этому показателю.','No data for this criterion.')}</p>}
      {sourceContext&&<p>{sourceObservation.comparable===false?text('Годы различаются · вне итога','Different years · outside total'):text('Вне общей базы итога','Outside the shared total basis')}</p>}
      {sourceObservation?.methodology&&<p>{text(sourceObservation.methodology.ru,sourceObservation.methodology.en)}</p>}
    </details>}
    </footer>
    {pendingData&&<span className="compare-loading" role="status">{countries.some(country=>countryPending(country.code))
      ? text('Загрузка данных…','Loading data…') : text('Обновление данных…','Refreshing data…')}</span>}
    {active&&managerOpen&&<ComparisonManager key={profileId} profileControls={profileControls} groups={groups} countries={countries} openGroups={saved.openGroups} language={language} lightMode={lightMode} suspended={Boolean(groupEditor||pickerOpen)}
      onClose={()=>setManagerOpen(false)} onAddGroup={()=>setGroupEditor({kind:'group',name:''})} onAddCriterion={groupId=>setGroupEditor({kind:'criterion',groupId,name:''})}
      onEditGroup={group=>setGroupEditor({kind:'group',groupId:group.id,name:groupName(group)})} onEditCriterion={(group,criterion)=>setGroupEditor({kind:'criterion',groupId:group.id,criterionId:criterion.id,name:criterionName(criterion)})}
      onRenameGroup={renameGroup} onRenameCriterion={renameCriterion} onDeleteGroup={deleteGroup} onDeleteCriterion={deleteCriterion} onMoveGroup={moveGroup} onMoveCriterion={moveCriterion}
      onTransferCriterion={(sourceId,targetId,criterionId)=>setSaved(current=>({...current,groups:transferCriterion(current.groups,sourceId,targetId,criterionId)}))}
      onExpandAll={expanded=>patch({openGroups:Object.fromEntries(groups.map(group=>[group.id,expanded]))})} onToggleGroup={openGroup}
      onAddCountry={()=>setPickerOpen(true)} onRemoveCountry={removeCountry} onMoveCountry={moveCountry} onExperience={updateExperience}/>}
    {active&&groupEditor&&createPortal(<div className={`compare-modal-backdrop${lightMode?' is-light':''}`} onMouseDown={event=>{if(event.target===event.currentTarget)setGroupEditor(null)}}><section className="compare-country-picker compare-group-editor" role="dialog" aria-modal="true" aria-labelledby="compare-group-editor-title" onKeyDown={event=>{if(event.key==='Escape')setGroupEditor(null)}}><header><div><h3 id="compare-group-editor-title">{groupEditor.kind==='group'?(groupEditor.groupId?text('Переименовать раздел','Rename section'):text('Новый раздел','New section')):(groupEditor.criterionId?text('Переименовать критерий','Rename criterion'):text('Новый критерий','New criterion'))}</h3></div><button type="button" onClick={()=>setGroupEditor(null)} aria-label={text('Закрыть','Close')}><X size={16}/></button></header><label>{text('Название','Name')}<input autoFocus value={groupEditor.name} onChange={event=>setGroupEditor({...groupEditor,name:event.target.value})}/></label><button type="button" className="compare-save-rating" disabled={!groupEditor.name.trim()} onClick={saveGroupEditor}>{text('Сохранить','Save')}</button></section></div>,document.body)}{active&&pickerOpen&&createPortal(<div className={`compare-modal-backdrop${lightMode?' is-light':''}`} onMouseDown={event=>{if(event.target===event.currentTarget)setPickerOpen(false)}}><section className="compare-country-picker" role="dialog" aria-modal="true" aria-labelledby="compare-picker-title" onKeyDown={event=>{if(event.key==='Escape')setPickerOpen(false)}}><header><div><h3 id="compare-picker-title">{text('Добавить страну','Add a country')}</h3><small>{text('Выберите страну из списка','Choose a country from the list')}</small></div><button type="button" onClick={()=>setPickerOpen(false)} aria-label={text('Закрыть','Close')}><X size={16}/></button></header><input aria-label={text('Поиск страны','Search countries')} autoFocus type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder={text('Поиск по стране или коду','Search by country or code')}/><div className="compare-picker-list">{filteredCandidates.map(candidate=><button type="button" key={candidate.code} onClick={()=>addCountry(candidate)}><CountryFlag code={candidate.code} picker/><span><b>{candidate.name}</b><small>{categoryLabel(candidate.category)||text('Без категории','No category')}</small></span><Plus size={15}/></button>)}{!filteredCandidates.length&&<p>{text('Стран не найдено или уже все выбраны','No countries found, or all are already selected')}</p>}</div></section></div>,document.body)}
  </section>
}

export default memo(ComparisonPanel)
