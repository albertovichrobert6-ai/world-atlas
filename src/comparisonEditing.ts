import type { CompareCountry, CriterionGroup, UserScore } from './comparisonModel'
import { MAX_COMPARISON_COUNTRIES } from './comparisonLimits'

type RatingSlot = { code: string; criterionId: string }
export type RatingReset = RatingSlot & { scope: 'all' | 'section'; value: number }
type CountrySelection = { countries: CompareCountry[]; users: Record<string,Record<string,UserScore|number|null>>; ratingResets?: RatingReset[] }
type RatingSelection = CountrySelection & { groups: CriterionGroup[] }

export function replaceComparisonCountries<T extends CountrySelection>(state: T, requested: CompareCountry[]): T {
  const seen = new Set<string>()
  const countries = requested.filter(country => {
    if (seen.has(country.code)) return false
    seen.add(country.code)
    return true
  }).slice(0, MAX_COMPARISON_COUNTRIES)
  const previous=new Map(state.countries.map(country=>[country.code,country]))
  const selected=new Set(countries.map(country=>country.code))
  return {
    ...state,
    countries:countries.map(country=>({...country,experience:previous.get(country.code)?.experience||'never'})),
    users:Object.fromEntries(Object.entries(state.users).filter(([code])=>selected.has(code)&&previous.has(code))),
    ...(state.ratingResets&&{ratingResets:state.ratingResets.filter(entry=>selected.has(entry.code)&&previous.has(entry.code))}),
  }
}

const ratingValue = (rating: UserScore | number | undefined) => typeof rating==='number'?rating:rating?.value??null
const sameSlot = (a: RatingSlot, b: RatingSlot) => a.code===b.code&&a.criterionId===b.criterionId

function ratingScope(state: RatingSelection, groupId: string | null) {
  const criteria = state.groups.filter(group=>groupId===null||group.id===groupId).flatMap(group=>group.criteria)
  return state.countries.flatMap(({code})=>criteria.map(({id:criterionId})=>({code,criterionId})))
}

function ratingsToReset(state: RatingSelection, groupId: string | null): RatingReset[] {
  const scope=groupId===null?'all':'section'
  return ratingScope(state,groupId).flatMap(slot=>{
    const value=ratingValue(state.users[slot.code]?.[slot.criterionId])
    return value==null?[]:[{...slot,scope,value}]
  })
}

function ratingsToRestore(state: RatingSelection, groupId: string | null) {
  const slots = ratingScope(state,groupId)
  const scope=groupId===null?'all':'section'
  return (state.ratingResets??[]).filter(entry=>entry.scope===scope&&slots.some(slot=>sameSlot(slot,entry))
    &&ratingValue(state.users[entry.code]?.[entry.criterionId])==null)
}

export function comparisonRatingActions(state: RatingSelection, groupId: string | null) {
  return { canReset:ratingsToReset(state,groupId).length>0, canRestore:ratingsToRestore(state,groupId).length>0 }
}

export function updateComparisonRating<T extends CountrySelection>(state: T, code: string, criterionId: string, value: number | null, note: string, updatedAt: string): T {
  return writeComparisonRating(state,code,criterionId,value,note.trim()||undefined,updatedAt)
}

function writeComparisonRating<T extends CountrySelection>(state: T, code: string, criterionId: string, value: number | null, note: string | undefined, updatedAt: string): T {
  const users={...state.users,[code]:{...state.users[code]}}
  if(value==null&&!note)delete users[code][criterionId]
  else users[code][criterionId]={value,note,updatedAt}
  if(!Object.keys(users[code]).length)delete users[code]
  const ratingResets=value==null?state.ratingResets:state.ratingResets?.filter(entry=>!sameSlot(entry,{code,criterionId}))
  return {...state,users,ratingResets}
}

export function resetComparisonRatings<T extends RatingSelection>(state: T, groupId: string | null, updatedAt: string): T {
  const resets=ratingsToReset(state,groupId)
  if(!resets.length)return state
  const cleared=resets.reduce((next,{code,criterionId})=>{
    const existing=state.users[code]?.[criterionId]
    return writeComparisonRating(next,code,criterionId,null,typeof existing==='object'?existing?.note:undefined,updatedAt)
  },state)
  return {...cleared,ratingResets:[...(state.ratingResets??[]).filter(entry=>!resets.some(reset=>sameSlot(entry,reset))),...resets]}
}

export function restoreComparisonRatings<T extends RatingSelection>(state: T, groupId: string | null, updatedAt: string): T {
  return ratingsToRestore(state,groupId).reduce((next,{code,criterionId,value})=>{
    const existing=next.users[code]?.[criterionId]
    return writeComparisonRating(next,code,criterionId,value,typeof existing==='object'?existing?.note:undefined,updatedAt)
  },state)
}

export function moveById<T extends { id: string }>(items: T[], id: string, direction: -1|1): T[] {
  const index=items.findIndex(item=>item.id===id),next=index+direction
  if(index<0||next<0||next>=items.length)return items
  const reordered=[...items]
  ;[reordered[index],reordered[next]]=[reordered[next],reordered[index]]
  return reordered
}

export function transferCriterion(groups: CriterionGroup[], sourceId: string, targetId: string, criterionId: string): CriterionGroup[] {
  if(sourceId===targetId)return groups
  const criterion=groups.find(group=>group.id===sourceId)?.criteria.find(item=>item.id===criterionId)
  if(!criterion||!groups.some(group=>group.id===targetId))return groups
  return groups.map(group=>group.id===sourceId?{...group,criteria:group.criteria.filter(item=>item.id!==criterionId)}
    :group.id===targetId?{...group,criteria:[...group.criteria,{...criterion,groupId:targetId}]}:group)
}
