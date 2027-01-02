import { AtlasActionIcon } from './AtlasActionIcon'
import { translator } from './translate'
import { type Language } from './language'
import { useEffect, useRef, useState } from 'react'
import { Check, Plus, Star, MapPinned, Upload } from 'lucide-react'
import { useWorkspace } from './WorkspaceContext'
import { createWorkspaceStorage, MAX_WORKSPACES, workspaceSummary, workspaceDisplayName } from './workspaceModel'
import { WorkspaceIcon } from './WorkspaceIcon'
import { NoteIcon } from './NoteIcon'
import { exportAtlasBackup, importAtlasBackup, MAX_ATLAS_BACKUP_BYTES, readAtlasBackup } from './atlasBackup'
import { createAtlasLink } from './atlasLink'
import './workspaces.css'

export default function WorkspacesPanel({language,dark,activeSummary}:{language:Language;dark:boolean;activeSummary:ReturnType<typeof workspaceSummary>}){
  const workspace=useWorkspace(),[draft,setDraft]=useState(''),[deleting,setDeleting]=useState<string|null>(null)
  const root=useRef<HTMLElement>(null),[compact,setCompact]=useState(false)
  const input=useRef<HTMLInputElement>(null)
  const [backupBusy,setBackupBusy]=useState(false),[backupMessage,setBackupMessage]=useState('')
  const [backupLink,setBackupLink]=useState('')
  useEffect(()=>{
    const body=root.current?.parentElement
    if(!body)return
    const update=()=>setCompact(body.clientHeight<300)
    const observer=new ResizeObserver(update);observer.observe(body);update()
    return()=>observer.disconnect()
  },[])
  const t=translator(language)
  async function exportBackup(){
    setBackupBusy(true);setBackupMessage('')
    try{
      window.dispatchEvent(new Event('world-atlas:flush'))
      const backup=await exportAtlasBackup(localStorage)
      const url=URL.createObjectURL(new Blob([backup],{type:'application/json'}))
      const link=document.createElement('a');link.href=url;link.download='world-atlas-full-backup.json';link.click()
      window.setTimeout(()=>URL.revokeObjectURL(url),1000)
    }catch{setBackupMessage(t('Не удалось собрать резервную копию. Проверьте доступность записей.','Could not create the backup. Check that your recordings are available.'))}
    finally{setBackupBusy(false)}
  }
  async function importBackup(file?:File){
    if(!file)return
    setBackupBusy(true);setBackupMessage('')
    try{
      if(file.size>MAX_ATLAS_BACKUP_BYTES)throw new Error('Backup too large')
      const backup=readAtlasBackup(await file.text())
      if(!window.confirm(t('Заменить список рабочих пространств данными из копии? Перед заменой можно сохранить текущий атлас.','Replace the workspace list with the backup? You can export the current atlas first.')))return
      await importAtlasBackup(localStorage,backup)
      window.location.reload()
    }catch{setBackupMessage(t('Не удалось открыть копию. Проверьте формат и свободное место.','Could not restore the backup. Check its format and available storage.'))}
    finally{setBackupBusy(false)}
  }
  async function prepareBackupLink() {
    setBackupLink('')
    if (!window.confirm(t(
      'Создать ссылку со всеми рабочими пространствами, включая личные заметки? Любой, у кого есть ссылка, сможет прочитать эти данные.',
      'Create a link containing all workspaces, including private notes? Anyone with the link can read the data.',
    ))) return
    setBackupBusy(true)
    setBackupMessage('')
    try {
      window.dispatchEvent(new Event('world-atlas:flush'))
      const backup = await exportAtlasBackup(localStorage)
      setBackupLink(await createAtlasLink(backup, new URL(window.location.href)))
    } catch {
      setBackupMessage(t('Не удалось создать ссылку. Для больших атласов используй файл резервной копии.', 'Could not create a link. Use a backup file for large atlases.'))
    } finally { setBackupBusy(false) }
  }
  async function copyBackupLink() {
    try {
      await navigator.clipboard.writeText(backupLink)
      setBackupMessage(t('Ссылка скопирована', 'Link copied'))
    } catch {
      setBackupMessage(t('Выдели и скопируй ссылку из поля.', 'Select and copy the link from the field.'))
    }
  }
  const full=workspace.items.length>=MAX_WORKSPACES
  return <section ref={root} className={`workspaces-panel${compact?' is-compact':''}`} aria-label={t('Рабочие пространства','Workspaces')}>

    <form className="workspace-create" onSubmit={event=>{event.preventDefault();if(!full)workspace.create(draft||t("Пространство {0}", "Workspace {0}", workspace.items.length+1),{language,dark})}}><input aria-label={t('Название нового пространства','New workspace name')} maxLength={80} value={draft} onChange={event=>setDraft(event.target.value)} placeholder={t('Новое пространство','New workspace')} disabled={full}/><button type="submit" disabled={full} title={full?t('Максимум 6 пространств','Maximum 6 workspaces'):undefined}><Plus size={15}/>{full?t('Лимит 6','Limit 6'):t('Создать','Create')}</button></form>
    {workspace.error&&<p className="workspace-error" role="alert">{t('Не удалось сохранить рабочее пространство. Проверьте свободное место в браузере.', 'Could not save the workspace. Check the available browser storage.')}</p>}
    <div className="workspaces-grid">{workspace.items.map((item,index)=>{
      const active=item.id===workspace.current.id,counts=active ? activeSummary : workspaceSummary(createWorkspaceStorage(localStorage,item.id))
      return <article className={`workspace-card${active?' is-active':''}`} key={item.id} data-workspace-id={item.id}>
        <div className="workspace-card-top"><span className="workspace-symbol"><WorkspaceIcon size={34}/></span><span className="workspace-number">{String(index+1).padStart(2,'0')}</span>{active&&<span className="workspace-current"><Check size={12}/>{t('Текущее','Current')}</span>}</div>
        <input key={`${item.name}:${language}`} className="workspace-name" aria-label={t('Название пространства','Workspace name')} defaultValue={workspaceDisplayName(item.id,item.name,language)} maxLength={80} onBlur={event=>{if(!event.target.value.trim())event.target.value=workspaceDisplayName(item.id,item.name,language);else if(event.target.value!==workspaceDisplayName(item.id,item.name,language))workspace.rename(item.id,event.target.value)}} onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur();if(event.key==='Escape'){event.currentTarget.value=workspaceDisplayName(item.id,item.name,language);event.currentTarget.blur()}}}/>
        <div className="workspace-counts"><span title={t('Страны с меткой','Tagged countries')}><MapPinned size={13}/>{counts.places}</span><span title={t('Избранное','Favorites')}><Star size={13}/>{counts.favorites}</span><span title={t('Записи','Notes')}><NoteIcon size={13}/>{counts.notes}</span></div>
        {deleting===item.id?<div className="workspace-confirm" role="alert"><p>{t('Удалить пространство и все его данные?','Delete this workspace and all its data?')}</p><div><button type="button" onClick={()=>setDeleting(null)}>{t('Отмена','Cancel')}</button><button type="button" className="workspace-delete-confirm" onClick={()=>workspace.remove(item.id)}>{t('Удалить','Delete')}</button></div></div>:<div className="workspace-card-actions"><button type="button" className="workspace-open" disabled={active} onClick={()=>workspace.activate(item.id)}>{active?t('Вы здесь','You are here'):t('Открыть','Open')}</button><button type="button" className="workspace-delete" disabled={workspace.items.length===1} aria-label={t("Удалить пространство {0}", "Delete workspace {0}", item.name)} title={workspace.items.length===1?t('Нужно оставить хотя бы одно пространство','Keep at least one workspace'):t('Удалить пространство','Delete workspace')} onClick={()=>setDeleting(item.id)}><AtlasActionIcon action="delete" size={14}/></button></div>}
      </article>
    })}</div>
    <div className="workspace-backup">
      <button type="button" disabled={backupBusy} onClick={exportBackup}><AtlasActionIcon action="download" size={14}/>{t('Скачать копию атласа','Export atlas backup')}</button>
      <button type="button" disabled={backupBusy} onClick={()=>input.current?.click()}><AtlasActionIcon action="upload" size={14}/>{t('Открыть копию','Import backup')}</button>
      {(location.protocol==='http:'||location.protocol==='https:')&&<button type="button" disabled={backupBusy} onClick={prepareBackupLink}>{t('Ссылка с копией атласа','Link with atlas backup')}</button>}
      {backupLink&&<>
        <input aria-label={t('Ссылка с копией атласа','Link with atlas backup')} value={backupLink} readOnly onFocus={event=>event.currentTarget.select()}/>
        <button type="button" onClick={copyBackupLink}>{t('Копировать ссылку','Copy link')}</button>
      </>}
      <input ref={input} type="file" accept="application/json,.json" hidden onChange={event=>{void importBackup(event.currentTarget.files?.[0]);event.currentTarget.value=''}}/>
      {backupMessage&&<p className="workspace-error" role="alert">{backupMessage}</p>}
    </div>
  </section>
}
