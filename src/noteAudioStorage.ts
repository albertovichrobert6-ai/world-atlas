export const MAX_NOTE_AUDIO_BYTES=12*1024*1024
export const isRecordingId=(id:unknown):id is string=>typeof id==='string'&&/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(id)
export const recordingUrl=(id:string)=>`/api/note-audio/${id}`
export const audioMime=(mime:string)=>mime.split(';')[0].trim().toLowerCase()
export const isNoteAudioMime=(mime:string)=>['audio/webm','audio/ogg','audio/mp4','audio/wav','audio/mpeg'].includes(audioMime(mime))
type StoredAudio={id:string;blob:Blob;synced:boolean}
let database:Promise<IDBDatabase>|undefined
function openDatabase(){
  return database??=new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('world-atlas-note-audio',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('recordings',{keyPath:'id'})
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>{database=undefined;reject(request.error)}
  })
}
async function read(id:string){
  const db=await openDatabase()
  return new Promise<StoredAudio|undefined>((resolve,reject)=>{
    const request=db.transaction('recordings').objectStore('recordings').get(id)
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)
  })
}
async function writeRecordings(values:StoredAudio[]){
  const db=await openDatabase()
  return new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('recordings','readwrite'), store=tx.objectStore('recordings')
    tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)
    for(const value of values)store.put(value)
  })
}
const uploads=new Map<string,Promise<void>>()
async function sync(value:StoredAudio){
  if(value.synced)return
  const pending=uploads.get(value.id);if(pending)return pending
  const upload=(async()=>{
    const response=await fetch(recordingUrl(value.id),{method:'PUT',headers:{'Content-Type':value.blob.type},body:value.blob,signal:AbortSignal.timeout(20_000)})
    if(!response.ok)throw new Error('Audio sync unavailable')
    await writeRecordings([{...value,synced:true}])
  })().finally(()=>uploads.delete(value.id))
  uploads.set(value.id,upload);return upload
}
export async function saveNoteAudio(id:string,blob:Blob){
  if(!isRecordingId(id)||!blob.size||blob.size>MAX_NOTE_AUDIO_BYTES||!isNoteAudioMime(blob.type))throw new Error('Invalid audio recording')
  const value={id,blob,synced:false};await writeRecordings([value]);void sync(value).catch(()=>{})
}
export async function loadNoteAudio(id:string):Promise<Blob>{
  if(!isRecordingId(id))throw new Error('Invalid recording ID')
  const local=await read(id).catch(()=>undefined)
  if(local){void sync(local).catch(()=>{});return local.blob}
  const response=await fetch(recordingUrl(id),{signal:AbortSignal.timeout(20_000)})
  if(!response.ok)throw new Error('Audio unavailable')
  const blob=await response.blob()
  if(!blob.size||blob.size>MAX_NOTE_AUDIO_BYTES||!isNoteAudioMime(blob.type))throw new Error('Invalid audio')
  await writeRecordings([{id,blob,synced:true}]).catch(()=>{});return blob
}
export function noteRecordingIds(places:Array<{noteHtml?:string}>){
  const ids=new Set<string>()
  for(const place of places){const template=document.createElement('template');template.innerHTML=place.noteHtml||'';for(const audio of template.content.querySelectorAll('audio[data-recording-id]')){const id=audio.getAttribute('data-recording-id');if(isRecordingId(id))ids.add(id)}}
  return [...ids]
}
export async function exportNoteAudio(places:Array<{noteHtml?:string}>){
  return Promise.all(noteRecordingIds(places).map(async id=>{
    const blob=await loadNoteAudio(id)
    const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob)})
    return {id,data}
  }))
}
export async function importNoteAudio<T extends {noteHtml?:string}>(value:unknown,places:T[],{preserveExisting=false}={}){
  if(value===undefined&&preserveExisting)return places
  const referenced=new Set(noteRecordingIds(places))
  if(value===undefined&&!referenced.size)return places
  if(!Array.isArray(value)||value.length>10_000)throw new Error('Invalid audio backup')
  const imported=new Map<string,StoredAudio>()
  for(const item of value){
    if(!item||!isRecordingId(item.id)||typeof item.data!=='string'||item.data.length>MAX_NOTE_AUDIO_BYTES*1.4)throw new Error('Invalid audio backup')
    const match=/^data:(audio\/(?:webm|ogg|mp4|wav|mpeg)(?:;codecs=[\w.,-]+)?);base64,([a-z\d+/=\s]+)$/i.exec(item.data)
    if(!match)throw new Error('Invalid audio data')
    const bytes=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0)),blob=new Blob([bytes],{type:match[1]})
    if(!blob.size||blob.size>MAX_NOTE_AUDIO_BYTES||!referenced.has(item.id)||imported.has(item.id))throw new Error('Invalid audio reference')
    imported.set(item.id,{id:preserveExisting?item.id:crypto.randomUUID(),blob,synced:false})
  }
  if(preserveExisting){
    // Full-profile restore writes the original note references with its workspace data.
    const recordings:StoredAudio[]=[]
    for(const recording of imported.values())if(!await read(recording.id))recordings.push(recording)
    if(recordings.length)await writeRecordings(recordings)
    for(const recording of recordings)void sync(recording).catch(()=>{})
    return places
  }
  if(imported.size!==referenced.size)throw new Error('Missing audio recording')
  if(!imported.size)return places
  // Copies get independent IDs, even when another workspace already uses the
  // IDs in the archive.
  const next=places.map(place=>{
    if(!place.noteHtml)return place
    const template=document.createElement('template');template.innerHTML=place.noteHtml
    let changed=false
    for(const audio of template.content.querySelectorAll('audio[data-recording-id]')){
      const entry=imported.get(audio.getAttribute('data-recording-id') ?? '')
      if(!entry)continue
      audio.setAttribute('data-recording-id',entry.id)
      audio.setAttribute('src',recordingUrl(entry.id))
      changed=true
    }
    return changed?{...place,noteHtml:template.innerHTML}:place
  })
  const recordings=[...imported.values()]
  await writeRecordings(recordings)
  for(const recording of recordings)void sync(recording).catch(()=>{})
  return next
}
