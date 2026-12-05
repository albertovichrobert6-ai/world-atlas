import { translator } from './translate'
import { type Language, localeFor } from './language'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FlagImage } from './FlagImage'
import type { CountryProfile } from './countryProfile'
import { getCountryFacts, type CountryFactsView } from './countryFacts'
import { countryArea, countryAreaLabel, formatCountryArea } from './countryArea'

type Entry={id:string;code:string;name:string;color:string}
export function CountrySizeCard({entry,entries,point,language,onClose}:{entry:Entry;entries:Entry[];point:{x:number;y:number};language:Language;onClose:()=>void}){
 const [other,setOther]=useState(''),[position,setPosition]=useState(point)
 const root=useRef<HTMLDivElement>(null),otherEntry=entries.find(x=>x.id===other&&x.id!==entry.id)
 const first = getCountryFacts(entry.code, language)
 const second = otherEntry ? getCountryFacts(otherEntry.code, language) : null
 const firstArea = countryArea(entry.code), secondArea = countryArea(otherEntry?.code ?? '')
 const text=translator(language)
 const locale=localeFor(language), fmt=(n:number)=>n.toLocaleString(locale,{maximumFractionDigits:1})
 useEffect(()=>{setOther('')},[entry.id])
 useEffect(()=>{const outside=(e:PointerEvent)=>{if(root.current&&!root.current.contains(e.target as Node))onClose()};const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onClose()}};document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key,true);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key,true)}},[onClose])
 useLayoutEffect(()=>{const update=()=>{const box=root.current?.getBoundingClientRect();if(!box)return;const map=document.querySelector('.map')?.getBoundingClientRect(),dock=document.querySelector('.dock')?.getBoundingClientRect();const left=Math.max(8,map?.left||0),top=Math.max(8,map?.top||0),right=Math.min(window.innerWidth,map?.right||window.innerWidth),bottom=Math.min(window.innerHeight,map?.bottom||window.innerHeight,dock?.top??window.innerHeight);setPosition({x:Math.max(left,Math.min(point.x+12,right-box.width-8)),y:Math.max(top,Math.min(point.y+12,bottom-box.height-8))})};update();const observer=new ResizeObserver(update);if(root.current)observer.observe(root.current);const map=document.querySelector('.map'),dock=document.querySelector('.dock');if(map)observer.observe(map);if(dock)observer.observe(dock);window.addEventListener('resize',update);return()=>{observer.disconnect();window.removeEventListener('resize',update)}},[point.x,point.y,other])
 const value = (profile: CountryProfile | null, area: ReturnType<typeof countryArea>, field: 'area' | 'population' | 'density' | 'capital') => {
  if (field === 'area') {
   const result = formatCountryArea(area, language)
   return area?.landOnly ? `${result} (${text('суша','land')})` : result
  }
  if (field === 'population') return profile?.population ? `${fmt(profile.population.value)} (${profile.population.year})` : '—'
  if (field === 'density') return area && profile?.population
   ? `${fmt(profile.population.value / area.km2)} ${text('чел./км²','people/km²')}` : '—'
  return profile?.capitals.length ? profile.capitals.join(', ') : '—'
 }
 const ratio=(a:number|undefined,b:number|undefined)=>{if(!otherEntry||a==null||b==null||a<=0||b<=0)return '';const n=Math.max(a,b)/Math.min(a,b);return n<1.005?text('Примерно одинаково','Approximately equal'):text('В {1} раза больше: {0}','{0} is {1} times larger',a>b?entry.name:otherEntry.name,fmt(n))}
 const source = (facts: CountryFactsView | null) => {
  if (!facts) return null
  const links = [...new Set([...facts.sources.capitals, ...facts.sources.population].map(({ url }) => url))]
  return links.map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer">
   {text('Источник', 'Source')}{links.length > 1 ? ` ${index + 1}` : ''}
  </a>)
 }
 return createPortal(<div ref={root} className="country-size-card" style={{left:position.x,top:position.y}} role="dialog" aria-label={text('Сведения о стране','Country details')}>
 <header><FlagImage code={entry.code} width={24} alt=""/><strong>{entry.name}</strong><button type="button" onClick={onClose} aria-label={text('Закрыть','Close')}>×</button></header>
 {entries.some(x=>x.id!==entry.id)&&<label>{text('Сравнить с','Compare with')}<select value={otherEntry?.id||''} onChange={e=>setOther(e.target.value)}><option value="">{text('Выберите страну','Choose a country')}</option>{entries.filter(x=>x.id!==entry.id).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
 <div className={`country-size-card-table${otherEntry?' is-comparing':''}`}><div className="country-size-card-heading"><span/>{otherEntry&&<><b>{entry.name}</b><b>{otherEntry.name}</b></>}</div>{(['area','population','density','capital'] as const).map(field=><div className="country-size-card-row" key={field}><span>{field==='area'?text('Площадь','Area'):field==='population'?text('Население','Population'):field==='density'?text('Плотность','Density'):text('Столица','Capital')}</span><span>{value(first?.profile ?? null, firstArea, field)}</span>{otherEntry&&<span>{value(second?.profile ?? null, secondArea, field)}</span>}</div>)}</div>
 {otherEntry&&<div className="country-size-ratios">{ratio(firstArea?.km2, secondArea?.km2)&&<div>{text('Площадь','Area')}: {ratio(firstArea?.km2, secondArea?.km2)}</div>}{ratio(first?.profile.population?.value,second?.profile.population?.value)&&<div>{text('Население','Population')}: {ratio(first?.profile.population?.value,second?.profile.population?.value)}</div>}</div>}
 <footer>
 {firstArea && <a href={firstArea.source} target="_blank" rel="noreferrer">{entry.name} · {countryAreaLabel(firstArea, language)}</a>}
 {source(first)}
 {otherEntry && secondArea && <a href={secondArea.source} target="_blank" rel="noreferrer">{otherEntry.name} · {countryAreaLabel(secondArea, language)}</a>}
 {source(second)}
 </footer>
 </div>,document.querySelector('.app')||document.body)
}
