import type { ChartPlace } from './chartModel'
import { countryCodeFromName, normalizeCountryCode, placeNameLabel } from './countryCatalog'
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

function activityKey(place:ChartPlace, day:string) {
  const code = !placeNameLabel(place) && normalizeCountryCode(countryCodeFromName(place.country || place.name))
  return JSON.stringify([day,code ? 'country' : 'place',code || place.id])
}

function cancelSameDayActivity(history:PlaceActivity[]) {
  const additions = new Map<string,number>()
  const removals = new Map<string,{addition:number;removal:number}[]>()
  const cancelled = new Set<number>()
  const returnedPlaces = new Map<number,ChartPlace>()
  for (const [index,event] of history.entries()) {
    const id = event.place.id
    const day = event.place.addedAtEstimated ? undefined : readPlaceAddedAt(event.place.addedAt)?.toDateString()
    const key = day ? activityKey(event.place,day) : undefined
    if (event.kind==='added') {
      const prior = key ? removals.get(key)?.pop() : undefined
      if (prior) {
        // Carry the original addition forward to the new record's ID.
        cancelled.add(prior.removal)
        cancelled.add(index)
        returnedPlaces.set(prior.addition,event.place)
      }
      additions.set(id,prior?.addition??index)
      continue
    }
    const previous = additions.get(id)
    additions.delete(id)
    if (previous===undefined || !key) continue
    const added = history[previous].place
    if (!added.addedAtEstimated && readPlaceAddedAt(added.addedAt)?.toDateString()===day) {
      cancelled.add(previous)
      cancelled.add(index)
    } else {
      const removal = {addition:previous,removal:index}
      const candidates = removals.get(key)
      if (candidates) candidates.push(removal)
      else removals.set(key,[removal])
    }
  }
  if (!cancelled.size) return history
  return history.flatMap((event,index)=>{
    if (cancelled.has(index)) return []
    const place = returnedPlaces.get(index)
    return [place ? {...event,place:snapshot({...place,addedAt:event.place.addedAt,addedAtEstimated:event.place.addedAtEstimated})} : event]
  })
}

// The latest addition of a saved place reflects its current chart values.
export function completePlaceActivity(history:PlaceActivity[], places:ChartPlace[]) {
  places = places.filter(place => place.category)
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
  before = before.filter(place => place.category)
  after = after.filter(place => place.category)
  const beforeIds = new Set(before.map(place=>place.id))
  const afterIds = new Set(after.map(place=>place.id))
  const added = after.filter(place=>!beforeIds.has(place.id))
  const removed = before.filter(place=>!afterIds.has(place.id))
  if (!added.length && !removed.length) return history

  function event(place:ChartPlace,kind:PlaceActivity['kind']):PlaceActivity {
    return {id:`${operation.id}:${kind}:${place.id}`,kind,place:snapshot({...place,addedAt:operation.at,addedAtEstimated:false})}
  }

  const next = [...completePlaceActivity(history,removed),...added.map(place=>event(place,'added')),...removed.map(place=>event(place,'removed'))]
  return cancelSameDayActivity(next)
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
  return cancelSameDayActivity([...result.values()])
}
