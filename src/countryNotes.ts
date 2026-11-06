export type NotePlace = { id:string; name:string; country:string; category:string; note:string; noteTitle?:string; noteHtml?:string; favorite?:boolean }
export const NOTE_COLOR = '#82adbd'
export const noteNodeId = (placeId:string) => `note:${placeId}`
export const hasCountryNote = (note:unknown):note is string => typeof note==='string'&&note.trim().length>0
export const hasPlaceNote = (place:Pick<NotePlace,'note'|'noteTitle'>) => hasCountryNote(place.note)||hasCountryNote(place.noteTitle)
// Older saves had a separate title field. Keep its text in the document when
// opening those saves, then write future edits as a single note body.
export function inlineLegacyNoteTitle<T extends {note:string;noteHtml?:string;noteTitle?:string}>(place:T):T {
  const title=typeof place.noteTitle==='string'?place.noteTitle.trim():''
  if(!title)return place
  const body=typeof place.note==='string'?place.note:''
  const alreadyInBody=body.trimStart().split(/\r?\n/,1)[0].trim()===title
  const note=alreadyInBody?body:[title,body].filter(Boolean).join('\n\n')
  const escaped=title.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')
  const noteHtml=alreadyInBody?place.noteHtml:place.noteHtml?.trim()?`<p>${escaped}</p>${place.noteHtml}`:undefined
  return {...place,note,noteHtml,noteTitle:undefined}
}
export function noteExcerpt(note:string,max=100) {
  return note.replace(/^\s{0,3}(?:#{1,6}\s+|>\s*|[-*+]\s+)/gm,'').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/[*_`]/g,'').replace(/\s+/g,' ').trim().slice(0,max)
}
export function notesDockOrder(saved:string[],available:string[]) {
  const regular=[...new Set([...saved,...available])].filter(key=>available.includes(key)&&key!=='Избранное'&&key!=='Записи'&&key!=='Рабочие пространства')
  return [...regular,'Избранное','Записи',...(available.includes('Рабочие пространства')?['Рабочие пространства']:[])]
}
