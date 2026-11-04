import type { CompareCountry, CriterionGroup, UserScore } from './comparisonModel'

type CountrySelection = { countries: CompareCountry[]; users: Record<string,Record<string,UserScore|number|null>> }

export function replaceComparisonCountries<T extends CountrySelection>(state: T, countries: CompareCountry[]): T {
  const previous=new Map(state.countries.map(country=>[country.code,country]))
  const selected=new Set(countries.map(country=>country.code))
  return {
    ...state,
    countries:countries.map(country=>({...country,experience:previous.get(country.code)?.experience||'never'})),
    users:Object.fromEntries(Object.entries(state.users).filter(([code])=>selected.has(code)&&previous.has(code))),
  }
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
