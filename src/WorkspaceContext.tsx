import { type Language } from './language'
import { createContext, useContext } from 'react'
import type { Workspace, WorkspaceStorage } from './workspaceModel'

export type WorkspaceContextValue={
  current:Workspace;items:Workspace[];storage:WorkspaceStorage;graphLayout:Map<string,{x:number;y:number}>
  activate:(id:string)=>void
  create:(name:string,preferences:{language:Language;dark:boolean})=>void
  rename:(id:string,name:string)=>void
  remove:(id:string)=>void
  error:string
}
export const WorkspaceContext=createContext<WorkspaceContextValue|null>(null)
export function useWorkspace(){
  const value=useContext(WorkspaceContext)
  if(!value)throw new Error('Workspace provider is missing')
  return value
}
