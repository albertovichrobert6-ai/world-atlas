import { useMemo, useState } from 'react'
import { Star } from 'lucide-react'
import type { ChartPlace, ChartSettings } from './chartModel'
import { FlagImage } from './FlagImage'

type Props = {
  places: ChartPlace[]
  settings: ChartSettings
  width: number
  height: number
  language: 'en' | 'ru'
  lightMode: boolean
  number: (value:number) => string
  color: (place:ChartPlace) => string
  getLabel: (place:ChartPlace) => string
  getFlagCode: (place:ChartPlace) => string
  getCategoryLabel: (category:string) => string
  onSelect: (place:ChartPlace) => void
}

type Point = {x:number; y:number}
const polygon = (points:Point[]) => points.map(({x,y})=>`${x},${y}`).join(' ')

function faceGrain(from:Point,to:Point,height:number) {
  return [.18,.36,.57,.76,.91].map(weight=>{
    const x=from.x+(to.x-from.x)*weight
    const y=from.y+(to.y-from.y)*weight
    return `M ${x} ${y} v ${height}`
  }).join(' ')
}

function pyramid(places:ChartPlace[]) {
  const columns = Math.max(3,Math.ceil(Math.cbrt(places.length)*2.2)) | 1
  const rows = Math.max(3,Math.ceil(columns*.69)) | 1
  const stacks = Array.from({length:columns*rows},(_,index)=>{
    const column=index%columns
    const row=Math.floor(index/columns)
    const x=column-(columns-1)/2
    const z=row-(rows-1)/2
    const weight=Math.hypot(x*.84,z*1.15)+.12*Math.sin(column*3+row*2)
    return {column,row,weight,places:[] as ChartPlace[]}
  })
  const ranked=[...places].sort((a,b)=>a.score-b.score)
  for(const place of ranked) {
    const stack=stacks.reduce((best,current)=>
      current.weight+current.places.length*.45 < best.weight+best.places.length*.45 ? current : best)
    stack.places.push(place)
  }
  // The next layer is always above an existing layer or on the shared base.
  const built=stacks.filter(stack=>stack.places.length)
  const max=Math.max(1,...built.map(stack=>stack.places.length))
  const bounds={
    left:Math.min(...built.map(stack=>stack.column)),
    right:Math.max(...built.map(stack=>stack.column))+1,
    back:Math.min(...built.map(stack=>stack.row)),
    front:Math.max(...built.map(stack=>stack.row))+1,
  }
  return {bounds,max,stacks:built.sort((a,b)=>a.column+a.row-b.column-b.row)}
}

function projectTerrain(width:number,height:number,bounds:ReturnType<typeof pyramid>['bounds'],max:number) {
  const columns=bounds.right-bounds.left
  const rows=bounds.front-bounds.back
  const span=Math.max(1,width-76)
  const pitch=span/(columns+rows*.86)
  const depth=height*.46/(columns+rows*.8)
  const step=height*.56/max
  const project=(column:number,row:number,level=0):Point=>{
    const x=column-(bounds.left+bounds.right)/2
    const z=row-(bounds.back+bounds.front)/2
    return {x:width/2+(x-z*.86)*pitch,y:height*.705+(x+z*.8)*depth-level*step}
  }
  return {project,pitch}
}

export default function RatingTerrain({places,settings,width:availableWidth,height:availableHeight,language,lightMode,number,color,getLabel,getFlagCode,getCategoryLabel,onSelect}:Props) {
  const width=Math.max(1,availableWidth)
  const height=Math.max(225,availableHeight-1)
  const {bounds,max,stacks}=useMemo(()=>pyramid(places),[places])
  const {project,pitch}=projectTerrain(width,height,bounds,max)
  const {left:plotLeft,right:plotRight,back:plotBack,front:plotFront}=bounds
  const [hovered,setHovered]=useState<string|null>(null)
  const [focused,setFocused]=useState<string|null>(null)
  const blocks=stacks.flatMap(({column,row,places:stack})=>{
    const halfWidth=Math.min(.115+.075*(1-stack.length/max),height*.029/pitch)
    const halfDepth=halfWidth*.77
    const centerX=column+.5
    const centerZ=row+.5
    const left=centerX-halfWidth, right=centerX+halfWidth
    const back=centerZ-halfDepth, front=centerZ+halfDepth
    return stack.map((place,layer)=>{
      const top=layer+1
      const roof=top===stack.length
      const corners=[project(left,back,top),project(right,back,top),project(right,front,top),project(left,front,top)]
      const [a,b,c,d]=corners
      const bottom=project(right,front,layer)
      const beacon=roof&&top>=Math.max(4,max*.58)?project(centerX,centerZ,top):null
      const shift=bottom.y-c.y
      const score=Math.max(0,Math.min(1,place.score/10))
      const elevation=top/max
      const heat=Math.min(1,.16*score+1.14*elevation)
      const hue=255+157*Math.min(1,heat*1.14)
      const saturation=76-25*elevation
      const brightness=lightMode?25+21*score+33*elevation:20+22*score+62*elevation
      return {place,layer,roof,beacon,x:c.x,y:c.y,grain:`${faceGrain(b,c,shift)} ${faceGrain(c,d,shift)}`,faces:[polygon([b,c,bottom,{x:b.x,y:b.y+shift}]),
        polygon([c,d,{x:d.x,y:d.y+shift},bottom]),polygon([a,b,c,d])],
        colors:[.66,1,1.18].map(shade=>`hsl(${hue} ${saturation}% ${Math.min(97,brightness*shade)}%)`)}
    })
  })
  const active=blocks.find(block=>block.place.id===(hovered??focused))
  const mean=places.reduce((sum,place)=>sum+place.score,0)/places.length
  const floor=[project(plotLeft,plotBack),project(plotRight,plotBack),project(plotRight,plotFront),project(plotLeft,plotFront)]
  const countStep=Math.max(1,Math.ceil(max/5))
  const counts=Array.from({length:Math.floor((max-1)/countStep)+1},(_,index)=>index*countStep).concat(max)
  const ru=language==='ru'
  const activeFlag=active&&getFlagCode(active.place)
  return <div className="ac-terrain" data-chart-scroll="vertical" role="group" aria-label={ru?'Пирамида оценок стран':'Country rating pyramid'}>
    <div className="ac-terrain-plot" style={{height}}>
      {settings.showValues&&<div className="ac-terrain-average"><span>{ru?'Средняя':'Average'}</span><strong>{number(mean)}<small>/10</small></strong></div>}
      <svg className="ac-terrain-surface" viewBox={`0 0 ${width} ${height}`} role="group" aria-label={ru?'Слои стран':'Country layers'}>
        <g className="ac-terrain-grid" aria-hidden="true">
          <polygon points={polygon(floor)}/>
          {Array.from({length:plotRight-plotLeft+1},(_,i)=><polyline key={i} points={polygon([project(plotLeft+i,plotBack),project(plotLeft+i,plotFront)])}/>)}
          {Array.from({length:plotFront-plotBack+1},(_,i)=><polyline key={i} points={polygon([project(plotLeft,plotBack+i),project(plotRight,plotBack+i)])}/>)}
          <polyline className="ac-terrain-baseline" points={polygon([project(plotLeft,plotFront),project(plotLeft,plotFront,max)])}/>
          {counts.map(count=>{
            const {x,y}=project(plotLeft,plotFront,count)
            return <g key={count}><polyline points={polygon([{x:x-4,y:y+1},{x,y}])}/><text x={x-8} y={y+3} textAnchor="end">{count}</text></g>
          })}
        </g>
        <g className="ac-terrain-blocks">
          {blocks.map(block=>{
            const {place,faces,colors,grain,roof,beacon}=block
            const selected=active?.place.id===place.id
            const label=`${getLabel(place)} · ${number(place.score)}/10 · ${getCategoryLabel(place.category)}`
            return <g className="ac-terrain-point" key={place.id} tabIndex={0} role="button" aria-label={label}
              data-place={place.id} data-active={selected} data-layer={block.layer}
              onMouseEnter={()=>setHovered(place.id)} onMouseLeave={()=>setHovered(null)}
              onFocus={()=>setFocused(place.id)} onBlur={()=>setFocused(null)} onClick={()=>onSelect(place)}
              onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelect(place)}}}>
              {faces.map((face,index)=><polygon key={index} points={face} fill={colors[index]}
                className={roof&&index===2?'ac-terrain-roof':undefined}/>)}
              <path className="ac-terrain-grain" d={grain} aria-hidden="true"/>
              {beacon&&<g className="ac-terrain-beacon" aria-hidden="true">
                <line x1={beacon.x} y1={beacon.y} x2={beacon.x} y2={beacon.y-height*.068}/>
                <circle cx={beacon.x} cy={beacon.y-height*.068} r="1.55"/>
              </g>}
            </g>
          })}
        </g>
        {active&&<polygon className="ac-terrain-outline" points={active.faces[1]} aria-hidden="true"/>}
      </svg>
      {active&&(settings.showNames||settings.showValues)&&<div className="ac-terrain-detail" data-below={active.y<84} style={{left:`clamp(104px, ${active.x/width*100}%, calc(100% - 104px))`,top:active.y}} aria-hidden="true">
        {activeFlag&&<FlagImage code={activeFlag} alt="" width="20" height="14" hideTooltip/>}
        {settings.showNames&&<strong>{getLabel(active.place)}</strong>}
        {active.place.favorite&&<Star size={11} color={color(active.place)} fill={color(active.place)}/>}
        {settings.showValues&&<b>{number(active.place.score)}<small>/10</small></b>}
        <span>{getCategoryLabel(active.place.category)}</span>
      </div>}
    </div>
  </div>
}
