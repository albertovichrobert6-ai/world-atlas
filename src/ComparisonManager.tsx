import { AtlasActionIcon } from './AtlasActionIcon'
import { translator } from './translate'
import { type Language } from './language'
import { FlagImage } from './FlagImage'
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowUp, Pencil, Plus, X } from 'lucide-react'
import type { CompareCountry, Criterion, CriterionGroup } from './comparisonModel'
import InlineName from './InlineName'
import { MAX_COMPARISON_COUNTRIES } from './comparisonLimits'

type Props = {
  profileControls?:ReactNode;
  groups: CriterionGroup[]; countries: CompareCountry[]; openGroups: Record<string,boolean>; language: Language; lightMode: boolean; suspended: boolean;
  onClose:()=>void; onAddGroup:()=>void; onAddCriterion:(groupId:string)=>void;
  onEditGroup:(group:CriterionGroup)=>void; onEditCriterion:(group:CriterionGroup,criterion:Criterion)=>void;
  onRenameGroup:(groupId:string,name:string)=>void; onRenameCriterion:(groupId:string,criterionId:string,name:string)=>void;
  onDeleteGroup:(groupId:string)=>void; onDeleteCriterion:(groupId:string,criterionId:string)=>void;
  onMoveGroup:(groupId:string,direction:-1|1)=>void; onMoveCriterion:(groupId:string,criterionId:string,direction:-1|1)=>void;
  onTransferCriterion:(sourceId:string,targetId:string,criterionId:string)=>void; onExpandAll:(expanded:boolean)=>void; onToggleGroup:(groupId:string)=>void;
  onAddCountry:()=>void; onRemoveCountry:(code:string)=>void; onMoveCountry:(code:string,direction:-1|1)=>void; onExperience:(code:string)=>void;
}

export default function ComparisonManager(props: Props) {
  const { groups,countries,openGroups,language,lightMode,suspended }=props
  const [tab,setTab]=useState<'structure'|'countries'>('structure')
  const [query,setQuery]=useState('')
  const search=useRef<HTMLInputElement>(null)
  const dialog=useRef<HTMLElement>(null)
  const previousFocus=useRef<HTMLElement|null>(null)
  const text=translator(language)
  const groupName=(group:CriterionGroup)=>group.title===group.titleEn?group.title:text(group.title,group.titleEn)
  const criterionName=(criterion:Criterion)=>criterion.label===criterion.labelEn?criterion.label:text(criterion.label,criterion.labelEn)
  useEffect(()=>{
    previousFocus.current=document.activeElement as HTMLElement
    return()=>previousFocus.current?.focus({preventScroll:true})
  },[])
  useEffect(()=>{if(!suspended)search.current?.focus({preventScroll:true})},[suspended,tab])
  const onKeyDown=(event:KeyboardEvent<HTMLElement>)=>{
    if(suspended)return
    if(event.key==='Escape'){event.stopPropagation();props.onClose()}
    if(event.key==='Tab'){
      const controls=[...dialog.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,textarea,[tabindex="0"]')].filter(element=>element.offsetParent!==null)
      const first=controls[0],last=controls[controls.length-1]
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}
    }
  }
  const normalized=query.trim().toLocaleLowerCase(language)
  const matches=(...values:string[])=>values.some(value=>value.toLocaleLowerCase(language).includes(normalized))
  const visibleGroups=groups.filter(group=>matches(group.title,group.titleEn)||group.criteria.some(criterion=>matches(criterion.label,criterion.labelEn)))
  const action=(label:string,onClick:()=>void,icon:ReactNode,disabled=false)=><button type="button" title={label} aria-label={label} onClick={onClick} disabled={disabled}>{icon}</button>
  return createPortal(<div className={`compare-modal-backdrop${lightMode?' is-light':''}`} inert={suspended||undefined} aria-hidden={suspended||undefined} onMouseDown={event=>{if(event.target===event.currentTarget&&!suspended)props.onClose()}}>
    <section ref={dialog} className="compare-country-picker compare-manager" role="dialog" aria-modal={!suspended||undefined} aria-labelledby="compare-manager-title" onKeyDown={onKeyDown}>
      <header><div><h3 id="compare-manager-title">{text('Управление сравнением','Manage comparison')}</h3><small>{text('Разделы, критерии и выбранные страны','Sections, criteria and selected countries')}</small></div><button type="button" onClick={props.onClose} aria-label={text('Закрыть управление','Close management')}><X size={17}/></button></header>
      {props.profileControls}
      <div className="compare-manager-tabs"><button type="button" aria-pressed={tab==='structure'} onClick={()=>{setTab('structure');setQuery('')}}>{text('Разделы и критерии','Sections and criteria')} <span>{groups.length} / {groups.reduce((sum,group)=>sum+group.criteria.length,0)}</span></button><button type="button" aria-pressed={tab==='countries'} onClick={()=>{setTab('countries');setQuery('')}}>{text('Страны','Countries')} <span>{countries.length}/{MAX_COMPARISON_COUNTRIES}</span></button></div>
      <input ref={search} type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder={tab==='structure'?text('Найти раздел или критерий','Find a section or criterion'):text('Найти выбранную страну','Find a selected country')} aria-label={text('Поиск в управлении','Search management')}/>
      <div className="compare-manager-tools">{tab==='structure'?<><button type="button" onClick={()=>{setQuery('');props.onAddGroup()}}><Plus size={14}/>{text('Добавить раздел','Add section')}</button><button type="button" onClick={()=>props.onExpandAll(true)}>{text('Раскрыть все','Expand all')}</button><button type="button" onClick={()=>props.onExpandAll(false)}>{text('Свернуть все','Collapse all')}</button></>:<button type="button" disabled={countries.length>=MAX_COMPARISON_COUNTRIES} onClick={()=>{setQuery('');props.onAddCountry()}}><Plus size={14}/>{text('Добавить страну','Add country')}</button>}</div>
      <div className="compare-manager-list">
        {tab==='structure'?visibleGroups.map(group=>{
          const groupIndex=groups.findIndex(item=>item.id===group.id),name=groupName(group)
          const criteria=matches(group.title,group.titleEn)?group.criteria:group.criteria.filter(criterion=>matches(criterion.label,criterion.labelEn))
          return <section className="compare-manager-group" key={group.id} data-group-id={group.id}>
            <header><div className="compare-manager-name"><b><InlineName value={name} label={text('Переименовать раздел','Rename section')} onSave={value=>props.onRenameGroup(group.id,value)}/></b><small>{group.criteria.length} {text('критериев','criteria')}</small></div><div className="compare-manager-actions">
              {action(text('Добавить критерий','Add criterion'),()=>{setQuery('');props.onAddCriterion(group.id)},<Plus size={14}/>)}
              {action(text('Изменить название раздела','Edit section name'),()=>props.onEditGroup(group),<Pencil size={13}/>)}
              {action(text('Поднять раздел','Move section up'),()=>props.onMoveGroup(group.id,-1),<ArrowUp size={13}/>,groupIndex===0)}
              {action(text('Опустить раздел','Move section down'),()=>props.onMoveGroup(group.id,1),<ArrowDown size={13}/>,groupIndex===groups.length-1)}
              {action(text('Удалить раздел','Delete section'),()=>props.onDeleteGroup(group.id),<AtlasActionIcon action="delete" size={13}/>)}
            </div></header>
            <label className="compare-manager-expanded"><input type="checkbox" checked={Boolean(openGroups[group.id])} onChange={()=>props.onToggleGroup(group.id)}/>{text('Раскрыт в таблице','Expanded in the table')}</label>
            {criteria.map(criterion=>{
              const index=group.criteria.findIndex(item=>item.id===criterion.id),label=criterionName(criterion)
              return <div className="compare-manager-criterion" key={criterion.id} data-criterion-id={criterion.id}>
                <div className="compare-manager-name"><InlineName value={label} label={text('Переименовать критерий','Rename criterion')} onSave={value=>props.onRenameCriterion(group.id,criterion.id,value)}/><small>{text(criterion.source,criterion.sourceEn)}</small></div>
                <div className="compare-manager-actions">
                  {action(text('Изменить название критерия','Edit criterion name'),()=>props.onEditCriterion(group,criterion),<Pencil size={13}/>)}
                  {action(text('Поднять критерий','Move criterion up'),()=>props.onMoveCriterion(group.id,criterion.id,-1),<ArrowUp size={13}/>,index===0)}
                  {action(text('Опустить критерий','Move criterion down'),()=>props.onMoveCriterion(group.id,criterion.id,1),<ArrowDown size={13}/>,index===group.criteria.length-1)}
                  {action(text('Удалить критерий','Delete criterion'),()=>props.onDeleteCriterion(group.id,criterion.id),<AtlasActionIcon action="delete" size={13}/>)}
                </div>
                <label className="compare-manager-transfer"><span>{text('Раздел','Section')}</span><select aria-label={`${text('Перенести критерий','Move criterion')}: ${label}`} value={group.id} onChange={event=>props.onTransferCriterion(group.id,event.target.value,criterion.id)}>{groups.map(target=><option key={target.id} value={target.id}>{groupName(target)}</option>)}</select></label>
              </div>
            })}
            {!group.criteria.length&&<p className="compare-manager-empty">{text('Критериев пока нет. Добавьте первый кнопкой +.','No criteria yet. Use + to add the first one.')}</p>}
          </section>
        }):countries.filter(country=>matches(country.name,country.code)).map(country=>{
          const index=countries.findIndex(item=>item.code===country.code)
          return <div className="compare-manager-country" key={country.code}><FlagImage code={country.code} width={33} alt=""/><b>{country.name}</b><button type="button" className="compare-manager-experience" onClick={()=>props.onExperience(country.code)}>{country.experience==='lived'?text('Жил здесь','Lived here'):country.experience==='visited'?text('Был','Visited'):text('Не был','Never visited')}</button><div className="compare-manager-actions">
            {action(text('Поднять страну','Move country up'),()=>props.onMoveCountry(country.code,-1),<ArrowUp size={13}/>,index===0)}
            {action(text('Опустить страну','Move country down'),()=>props.onMoveCountry(country.code,1),<ArrowDown size={13}/>,index===countries.length-1)}
            {action(text('Убрать страну из сравнения','Remove country from comparison'),()=>props.onRemoveCountry(country.code),<X size={14}/>)}
          </div></div>
        })}
        {((tab==='structure'&&!visibleGroups.length)||(tab==='countries'&&!countries.some(country=>matches(country.name,country.code))))&&<p className="compare-manager-empty">{text('Ничего не найдено','Nothing found')}</p>}
      </div>
      <small className="compare-manager-hint">{text('Нажмите на название, чтобы изменить его. Переименование и перенос сохраняют оценки и заметки.','Click a name to edit it. Renaming and moving preserve ratings and notes.')}</small>
    </section>
  </div>,document.body)
}
