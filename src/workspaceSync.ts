// Each queue is bound to its workspace. Switching while a save is in flight
// cannot send the old places to the newly selected workspace.
const queues=new Map<string,Promise<void>>()
const deleted=new Set<string>()
export const workspacePlacesUrl=(id:string)=>id==='main'?'/api/places':`/api/workspaces/${encodeURIComponent(id)}/places`
export function saveWorkspacePlaces(id:string,places:unknown[]):Promise<void>{
  if(deleted.has(id))return Promise.resolve()
  const body=JSON.stringify({places})
  const previous=queues.get(id)??Promise.resolve()
  const next=previous.catch(()=>{}).then(async()=>{
    if(deleted.has(id))return
    const response=await fetch(workspacePlacesUrl(id),{method:'PUT',headers:{'Content-Type':'application/json'},body})
    if(!response.ok)throw new Error('Workspace sync unavailable')
  })
  queues.set(id,next)
  void next.finally(()=>{if(queues.get(id)===next)queues.delete(id)}).catch(()=>{})
  return next
}
export async function deleteWorkspacePlaces(id:string){
  deleted.add(id)
  await queues.get(id)?.catch(()=>{})
  const response=await fetch(`/api/workspaces/${encodeURIComponent(id)}`,{method:'DELETE'})
  if(!response.ok)throw new Error('Workspace deletion unavailable')
}
