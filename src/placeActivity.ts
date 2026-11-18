import type { ChartPlace } from './chartModel'
import { readPlaceAddedAt } from './placeAddedAt'

export type PlaceActivity = {
  id: string
  kind: 'added' | 'removed'
  place: ChartPlace
}

function snapshot({id,name,country,lon,lat,category,score,favorite,addedAt,addedAtEstimated}:ChartPlace):ChartPlace {
  return {id,name,country,lon,lat,category,score,favorite,note:'',addedAt,addedAtEstimated}
}

function originalAddition(place:ChartPlace):PlaceActivity {
  return {id:`original:${place.id}`,kind:'added',place:snapshot(place)}
}

// The latest addition of a saved place reflects its current chart values.
export function completePlaceActivity(history:PlaceActivity[], places:ChartPlace[]) {
  const latest = new Map<string,string>()
  for (const event of history) if (event.kind==='added') latest.set(event.place.id,event.id)
  const current = new Map(places.map(place=>[place.id,place]))
  const originals = places.filter(place=>!latest.has(place.id)).map(originalAddition)
  const updated = history.map(event=>{
    const place = current.get(event.place.id)
    if (!place || latest.get(place.id)!==event.id) return event
    return {...event,place:snapshot({...place,addedAt:event.place.addedAt,addedAtEstimated:event.place.addedAtEstimated})}
  })
  return [...originals,...updated]
}

export function recordPlaceActivity(history:PlaceActivity[], before:ChartPlace[], after:ChartPlace[], operation:{id:string; at:string}) {
  const beforeIds = new Set(before.map(place=>place.id))
  const afterIds = new Set(after.map(place=>place.id))
  const added = after.filter(place=>!beforeIds.has(place.id))
  const removed = before.filter(place=>!afterIds.has(place.id))
  if (!added.length && !removed.length) return history

  function event(place:ChartPlace,kind:PlaceActivity['kind']):PlaceActivity {
    return {id:`${operation.id}:${kind}:${place.id}`,kind,place:snapshot({...place,addedAt:operation.at,addedAtEstimated:false})}
  }

  return [...completePlaceActivity(history,removed),...added.map(place=>event(place,'added')),...removed.map(place=>event(place,'removed'))]
}

export function readPlaceActivity(value:unknown, normalizeCategory:(name:string)=>string):PlaceActivity[] {
  if (!Array.isArray(value)) return []
  const result = new Map<string,PlaceActivity>()
  for (const item of value) {
    const place = item?.place
    if (typeof item?.id!=='string' || result.has(item.id) || (item.kind!=='added' && item.kind!=='removed') ||
      typeof place?.id!=='string' || typeof place.name!=='string' || typeof place.country!=='string' ||
      typeof place.category!=='string' || !Number.isFinite(place.lon) || !Number.isFinite(place.lat) || !Number.isFinite(place.score)) continue
    const date = readPlaceAddedAt(place.addedAt)
    if (item.kind==='removed' && !date) continue
    result.set(item.id,{id:item.id,kind:item.kind,place:snapshot({
      ...place,category:normalizeCategory(place.category),favorite:place.favorite===true,
      addedAt:date?.toISOString(),addedAtEstimated:Boolean(date && item.kind==='added' && place.addedAtEstimated===true),
    })})
  }
  return [...result.values()]
}
