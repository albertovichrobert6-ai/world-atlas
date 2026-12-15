import { type Language } from './language'
import { translate } from './translate'
import { normalizePlaceCategory } from './categorySettings'
import { isCountryPlace, normalizeCountryCode } from './countryCatalog'

export const WORKSPACES_KEY='world-atlas-workspaces-v1'
export const WORKSPACE_DATA_KEY='world-atlas-v1'
export const RECENT_COUNTRIES_KEY='world-atlas-recent-countries'
export const MAX_RECENT_COUNTRIES=12
export const MAX_WORKSPACES=6
export type Workspace={id:string;name:string;createdAt:string}
export const workspaceDisplayName=(id:string,name:string,language:Language)=>id==='main'&&name==='Основное'?translate(language,'Основное','Main'):name
export type WorkspaceRegistry={version:1;activeId:string;items:Workspace[];deletedIds:string[]}
export type WorkspaceStorage=Pick<Storage,'getItem'|'setItem'|'removeItem'>&{workspaceId:string;clear:()=>void}
export const validWorkspaceId=(id:unknown):id is string=>typeof id==='string'&&(id==='main'||/^ws-[a-f\d-]{36}$/i.test(id))
export const NOTE_CAMERAS_KEY='world-atlas-note-cameras'
export const WORKSPACE_STORAGE_KEYS=[WORKSPACE_DATA_KEY,RECENT_COUNTRIES_KEY,'world-atlas-comparison-v1','world-atlas-comparison-v1-before-catalog-v2','world-atlas-chart-settings','world-atlas-graph-settings','world-atlas-map-layers','world-atlas-record-selection','world-atlas-map-camera','world-atlas-dock-maximized','world-atlas-overview-layout','world-atlas-graph-camera','world-atlas-microphone','world-atlas-table-view','world-atlas-country-card-mode','world-atlas-country-sheet-layout','world-atlas-note-pins','world-atlas-note-panes',NOTE_CAMERAS_KEY,'world-atlas-note-toolbar','world-atlas-notes-header-hidden','world-atlas-notes-sidebar-hidden','world-atlas-notes-sidebar-width','world-atlas-notes-picker-notes-only','world-atlas-map-drawings','world-atlas-personal-comparisons','world-atlas-comparison-profiles']
export function readWorkspaceJson<T>(storage:Pick<Storage,'getItem'>,key:string,fallback:T):T {
  try{return JSON.parse(storage.getItem(key)||'null')??fallback}catch{return fallback}
}
export function readRecentCountries(storage:Pick<Storage,'getItem'>):string[] {
  const raw=readWorkspaceJson<unknown>(storage,RECENT_COUNTRIES_KEY,[])
  if(!Array.isArray(raw))return []
  const codes=new Set<string>()
  for(const value of raw){
    const code=typeof value==='string'?normalizeCountryCode(value):''
    if(code)codes.add(code)
    if(codes.size===MAX_RECENT_COUNTRIES)break
  }
  return [...codes]
}
export function writeWorkspaceBackup(storage:WorkspaceStorage, entries:Array<[string,string|null]>) {
  const previous=entries.map(([key])=>[key,storage.getItem(key)] as const)
  let written=0
  try {
    for(const [key,value] of entries){
      if(value===null)storage.removeItem(key)
      else storage.setItem(key,value)
      written++
    }
  } catch(error) {
    for(const [key] of previous.slice(0,written))storage.removeItem(key)
    for(const [key,value] of previous.slice(0,written))if(value!==null)storage.setItem(key,value)
    throw error
  }
}
export type WorkspaceCamera={center:[number,number];zoom:number;bearing:number;pitch:number}
export function readWorkspaceCamera(storage:Pick<Storage,'getItem'>):WorkspaceCamera|null {
  const value=readWorkspaceJson<WorkspaceCamera|null>(storage,'world-atlas-map-camera',null)
  return value&&Array.isArray(value.center)&&value.center.length===2&&[...value.center,value.zoom,value.bearing,value.pitch].every(Number.isFinite)&&Math.abs(value.center[1])<=85.1?value:null
}

export function readWorkspaceRegistry(storage:Pick<Storage,'getItem'>):WorkspaceRegistry {
  try{
    const raw=JSON.parse(storage.getItem(WORKSPACES_KEY)||'null')
    if(raw?.version===1&&Array.isArray(raw.items)){
      const items:Workspace[]=[],deletedIds:string[]=Array.isArray(raw.deletedIds)?raw.deletedIds.filter(validWorkspaceId):[]
      for(const item of raw.items)if(item&&validWorkspaceId(item.id)&&!deletedIds.includes(item.id)&&typeof item.name==='string'&&item.name.trim()&&!items.some(existing=>existing.id===item.id))items.push({id:item.id,name:item.name.trim().slice(0,80),createdAt:typeof item.createdAt==='string'?item.createdAt:''})
      if(items.length)return {version:1,activeId:items.some(item=>item.id===raw.activeId)?raw.activeId:items[0].id,items,deletedIds}
    }
  }catch{}
  return {version:1,activeId:'main',items:[{id:'main',name:'Основное',createdAt:new Date().toISOString()}],deletedIds:[]}
}

export function workspaceStorageKey(id:string,key:string){return id==='main'?key:`world-atlas-workspace:${id}:${key}`}
export function createWorkspaceStorage(backend:Storage,id:string,{registeredOnly=false}={}):WorkspaceStorage {
  if(!validWorkspaceId(id))throw new Error('Invalid workspace')
  const prefix=`world-atlas-workspace:${id}:`
  const available=()=>{
    const registry=readWorkspaceRegistry(backend)
    return !registry.deletedIds.includes(id)&&(!registeredOnly||registry.items.some(item=>item.id===id))
  }
  return {
    workspaceId:id,
    getItem:key=>available()?backend.getItem(workspaceStorageKey(id,key)):null,
    setItem:(key,value)=>{if(available())backend.setItem(workspaceStorageKey(id,key),value)},
    removeItem:key=>backend.removeItem(workspaceStorageKey(id,key)),
    clear:()=>{
      const keys=id==='main'?WORKSPACE_STORAGE_KEYS:Array.from({length:backend.length},(_,index)=>backend.key(index)).filter((key):key is string=>Boolean(key?.startsWith(prefix)))
      keys.forEach(key=>backend.removeItem(key))
    },
  }
}

export function removeWorkspace(registry:WorkspaceRegistry,id:string):WorkspaceRegistry {
  if(registry.items.length<=1||!registry.items.some(item=>item.id===id))return registry
  const index=registry.items.findIndex(item=>item.id===id),items=registry.items.filter(item=>item.id!==id)
  return {...registry,items,activeId:registry.activeId===id?items[Math.min(index,items.length-1)].id:registry.activeId,deletedIds:[...new Set([...registry.deletedIds,id])]}
}

export function workspaceSummary(storage:Pick<Storage,'getItem'>){
  try{
    const data=JSON.parse(storage.getItem(WORKSPACE_DATA_KEY)||'{}'),places=Array.isArray(data.places)?data.places:[]
    return summarizeWorkspacePlaces(places)
  }catch{return {places:0,favorites:0,notes:0}}
}

export function summarizeWorkspacePlaces(places: readonly unknown[]) {
  const counts = { places: 0, favorites: 0, notes: 0 }
  for (const place of places) {
    if (!isCountryPlace(place)) continue
    const entry = place as typeof place & { category?: unknown; favorite?: unknown; note?: unknown; noteTitle?: unknown }
    if (normalizePlaceCategory(entry.category)) counts.places++
    if (entry.favorite) counts.favorites++
    if ([entry.note, entry.noteTitle].some(note => typeof note === 'string' && note.trim())) counts.notes++
  }
  return counts
}
