import { groupTimeline } from './chartModel'
import type { PlaceActivity } from './placeActivity'

export type TimelinePeriod = {start:number;end:number}

export function dayStamp(date:Date) {
  const day=new Date(date)
  day.setHours(0,0,0,0)
  return day.getTime()
}

export function monthPeriod(month:Date):TimelinePeriod {
  return {
    start:dayStamp(new Date(month.getFullYear(),month.getMonth(),1)),
    end:dayStamp(new Date(month.getFullYear(),month.getMonth()+1,0)),
  }
}

export function activityCounts(events:PlaceActivity[]) {
  const added=events.filter(event=>event.kind==='added').length
  return {added,removed:events.length-added}
}

export function activityBalances(events:PlaceActivity[],currentTotal:number) {
  const {days,undated}=groupTimeline(events,'newest')
  const latestEstimated=days.find(day=>day.entries.some(event=>event.place.addedAtEstimated))?.date.getTime()??-Infinity
  const today=dayStamp(new Date())
  let total=currentTotal
  const balances=days.map(day=>{
    const {added,removed}=activityCounts(day.entries)
    const value={day:day.date.getTime(),total}
    total+=removed-added
    return value
  })
  return (day:number)=>{
    const next=balances.find(balance=>balance.day<=day)
    return {total:next?.total??total,approximate:day<today&&(undated.length>0||day<latestEstimated)}
  }
}
