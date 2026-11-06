import { useEffect, useRef, useState } from 'react'
import { Check, Plus, Star, Trash2, MapPinned } from 'lucide-react'
import { useWorkspace } from './WorkspaceContext'
import { createWorkspaceStorage, MAX_WORKSPACES, workspaceSummary } from './workspaceModel'
import { WorkspaceIcon } from './WorkspaceIcon'
import { NoteIcon } from './NoteIcon'
import './workspaces.css'

export default function WorkspacesPanel({language,dark}:{language:'ru'|'en';dark:boolean}){
  const workspace=useWorkspace(),[draft,setDraft]=useState(''),[deleting,setDeleting]=useState<string|null>(null)
  const root=useRef<HTMLElement>(null),[compact,setCompact]=useState(false)
  useEffect(()=>{
    const body=root.current?.parentElement
    if(!body)return
    const update=()=>setCompact(body.clientHeight<300)
    const observer=new ResizeObserver(update);observer.observe(body);update()
    return()=>observer.disconnect()
  },[])
  const t=(ru:string,en:string)=>language==='ru'?ru:en
  const full=workspace.items.length>=MAX_WORKSPACES
  return <section ref={root} className={`workspaces-panel${compact?' is-compact':''}`} aria-label={t('Рабочие пространства','Workspaces')}>
    <header className="workspaces-header"><div><WorkspaceIcon size={27}/><div><h2>{t('Рабочие пространства','Workspaces')}</h2><p>{t('Свои страны, записи и оценки в каждом пространстве','Your own places, notes and ratings in each workspace')}</p></div></div>
      <form className="workspace-create" onSubmit={event=>{event.preventDefault();if(!full)workspace.create(draft||t(`Пространство ${workspace.items.length+1}`,`Workspace ${workspace.items.length+1}`),{language,dark})}}><input aria-label={t('Название нового пространства','New workspace name')} maxLength={80} value={draft} onChange={event=>setDraft(event.target.value)} placeholder={t('Новое пространство','New workspace')} disabled={full}/><button type="submit" disabled={full} title={full?t('Максимум 10 пространств','Maximum 10 workspaces'):undefined}><Plus size={15}/>{full?t('Лимит 10','Limit 10'):t('Создать','Create')}</button></form>
    </header>
    {workspace.error&&<p className="workspace-error" role="alert">{workspace.error}</p>}
    <div className="workspaces-grid">{workspace.items.map((item,index)=>{
      const active=item.id===workspace.current.id,counts=workspaceSummary(createWorkspaceStorage(localStorage,item.id))
      return <article className={`workspace-card${active?' is-active':''}`} key={item.id} data-workspace-id={item.id}>
        <div className="workspace-card-top"><span className="workspace-symbol"><WorkspaceIcon size={34}/></span><span className="workspace-number">{String(index+1).padStart(2,'0')}</span>{active&&<span className="workspace-current"><Check size={12}/>{t('Текущее','Current')}</span>}</div>
        <input key={item.name} className="workspace-name" aria-label={t('Название пространства','Workspace name')} defaultValue={item.name} maxLength={80} onBlur={event=>{if(!event.target.value.trim())event.target.value=item.name;else workspace.rename(item.id,event.target.value)}} onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur();if(event.key==='Escape'){event.currentTarget.value=item.name;event.currentTarget.blur()}}}/>
        <div className="workspace-counts"><span title={t('Сохранённые места','Saved places')}><MapPinned size={13}/>{counts.places}</span><span title={t('Избранное','Favorites')}><Star size={13}/>{counts.favorites}</span><span title={t('Записи','Notes')}><NoteIcon size={13}/>{counts.notes}</span></div>
        {deleting===item.id?<div className="workspace-confirm" role="alert"><p>{t('Удалить пространство и все его данные?','Delete this workspace and all its data?')}</p><div><button type="button" onClick={()=>setDeleting(null)}>{t('Отмена','Cancel')}</button><button type="button" className="workspace-delete-confirm" onClick={()=>workspace.remove(item.id)}>{t('Удалить','Delete')}</button></div></div>:<div className="workspace-card-actions"><button type="button" className="workspace-open" disabled={active} onClick={()=>workspace.activate(item.id)}>{active?t('Вы здесь','You are here'):t('Открыть','Open')}</button><button type="button" className="workspace-delete" disabled={workspace.items.length===1} aria-label={t(`Удалить пространство ${item.name}`,`Delete workspace ${item.name}`)} title={workspace.items.length===1?t('Нужно оставить хотя бы одно пространство','Keep at least one workspace'):t('Удалить пространство','Delete workspace')} onClick={()=>setDeleting(item.id)}><Trash2 size={14}/></button></div>}
      </article>
    })}</div>
  </section>
}
