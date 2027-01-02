import { useEffect, useMemo, useRef, useState } from 'react'
import App from './App'
import { WorkspaceContext } from './WorkspaceContext'
import { createWorkspaceStorage, MAX_WORKSPACES, readWorkspaceRegistry, removeWorkspace, WORKSPACES_KEY, type WorkspaceRegistry } from './workspaceModel'
import { deleteWorkspacePlaces } from './workspaceSync'
import { DEFAULT_MAP_THEME } from './mapThemes'
import { atlasLinkPayload, decodeAtlasLink } from './atlasLink'
import { importAtlasBackup, readAtlasBackup } from './atlasBackup'
import { translator } from './translate'
import { isLanguage } from './language'

export default function WorkspaceApp(){
  const [registry,setRegistry]=useState(()=>readWorkspaceRegistry(localStorage)),[error,setError]=useState('')
  const registryRef=useRef(registry)
  registryRef.current=registry
  const current=registry.items.find(item=>item.id===registry.activeId)!
  const layouts=useRef(new Map<string,Map<string,{x:number;y:number}>>())
  if(!layouts.current.has(current.id))layouts.current.set(current.id,new Map())
  const storage=useMemo(()=>createWorkspaceStorage(localStorage,current.id,{registeredOnly:true}),[current.id])
  const openingLink = useRef(false)
  useEffect(() => {
    const language = navigator.language.split('-')[0]
    const t = translator(isLanguage(language) ? language : 'en')
    async function openLink() {
      if (openingLink.current) return
      const url = new URL(window.location.href)
      const payload = atlasLinkPayload(url)
      if (payload === null) return
      openingLink.current = true
      try {
        const backup = readAtlasBackup(await decodeAtlasLink(payload))
        if (url.href !== window.location.href) return
        url.hash = ''
        if (!window.confirm(t(
          'Открыть копию атласа из ссылки? Она заменит рабочие пространства в этом браузере. Если они нужны, сначала сохрани резервную копию.',
          'Open the atlas backup from this link? It will replace this browser’s workspaces. Export your current atlas first if you need to keep it.',
        ))) {
          window.history.replaceState(null, '', url.href)
          return
        }
        window.dispatchEvent(new Event('world-atlas:flush'))
        await importAtlasBackup(localStorage, backup)
        window.history.replaceState(null, '', url.href)
        window.location.reload()
      } catch {
        window.alert(t('Не удалось открыть копию атласа из ссылки.', 'Could not open the atlas backup from this link.'))
      } finally {
        openingLink.current = false
      }
    }
    window.addEventListener('hashchange', openLink)
    void openLink()
    return () => window.removeEventListener('hashchange', openLink)
  }, [])
  useEffect(()=>{
    const followReplacement=(event:StorageEvent)=>{
      if(event.storageArea!==localStorage||event.key!==WORKSPACES_KEY)return
      const next=readWorkspaceRegistry(localStorage)
      if(next.items.some(item=>item.id===registryRef.current.activeId))return
      registryRef.current=next
      setRegistry(next)
    }
    window.addEventListener('storage',followReplacement)
    return ()=>window.removeEventListener('storage',followReplacement)
  },[])
  useEffect(()=>{
    // Retry removals that were made while the local API was unavailable.
    for(const id of registry.deletedIds)void deleteWorkspacePlaces(id).catch(()=>{})
  },[])
  const persist=(next:WorkspaceRegistry)=>{window.dispatchEvent(new Event('world-atlas:flush'));localStorage.setItem(WORKSPACES_KEY,JSON.stringify(next));registryRef.current=next;setRegistry(next);setError('')}
  const attempt=(work:()=>void)=>{try{work()}catch{setError('Не удалось сохранить рабочее пространство. Проверьте свободное место в браузере.')}}
  return <WorkspaceContext.Provider value={{current,items:registry.items,storage,error,graphLayout:layouts.current.get(current.id)!,
    activate:id=>attempt(()=>{const latest=registryRef.current;if(latest.items.some(item=>item.id===id))persist({...latest,activeId:id})}),
    create:(name,preferences)=>attempt(()=>{
      const latest=registryRef.current
      if(latest.items.length>=MAX_WORKSPACES)return
      const workspace={id:`ws-${crypto.randomUUID()}`,name:name.trim().slice(0,80)||`Workspace ${latest.items.length+1}`,createdAt:new Date().toISOString()}
      // A fresh workspace has no saved countries or comparison demo countries.
      createWorkspaceStorage(localStorage,workspace.id).setItem('world-atlas-v1',JSON.stringify({places:[],theme:DEFAULT_MAP_THEME,dockTab:'Обзор',dockOpen:true,...preferences}))
      persist({...latest,activeId:workspace.id,items:[...latest.items,workspace]})
    }),
    rename:(id,name)=>attempt(()=>{const latest=registryRef.current;if(name.trim())persist({...latest,items:latest.items.map(item=>item.id===id?{...item,name:name.trim().slice(0,80)}:item)})}),
    remove:id=>attempt(()=>{
      const latest=registryRef.current,next=removeWorkspace(latest,id)
      if(next===latest)return
      const removedStorage=createWorkspaceStorage(localStorage,id)
      persist(next);removedStorage.clear();layouts.current.delete(id)
      void deleteWorkspacePlaces(id).catch(()=>{})
    }),
  }}><App key={current.id}/></WorkspaceContext.Provider>
}
