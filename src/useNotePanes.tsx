import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { translator } from './translate'
import type { Language } from './language'

type Split={rows:boolean;ratio:number;a:Tree;b:Tree}
type Tree=number|Split
type Edge='top'|'bottom'|'left'|'right'
type Drop={from:string;to?:string;edge?:Edge}
type Box={left:number;top:number;width:number;height:number}
type Divider={split:Split;box:Box;path:string;cut:number}
export type PaneLayout={ids?:unknown;ratio?:number;rows?:boolean;sizes?:number[];tree?:Tree}
const limit=(v:number)=>Number.isFinite(v)?Math.max(10,Math.min(90,v)):50
const branch=(rows:boolean,a:Tree,b:Tree,ratio=50):Split=>({rows,a,b,ratio:limit(ratio)})

// Leaves are slots, so exchanging documents retains the dimensions of each pane.
function valid(tree:Tree|undefined,count:number){
  const indices=new Set<number>()
  function visit(t:Tree|undefined,depth:number):boolean{
    if(typeof t==='number'){
      if(!Number.isInteger(t)||t<0||t>=count||indices.has(t))return false
      indices.add(t)
      return true
    }
    return !!t&&depth<3&&typeof t.rows==='boolean'&&Number.isFinite(t.ratio)&&limit(t.ratio)===t.ratio&&visit(t.a,depth+1)&&visit(t.b,depth+1)
  }
  return visit(tree,0)&&indices.size===count
}

function replace(tree:Tree,target:Tree,next:Tree):Tree{
  if(tree===target)return next
  if(typeof tree==='number')return tree
  return {...tree,a:replace(tree.a,target,next),b:replace(tree.b,target,next)}
}

function remove(tree:Tree,index:number):Tree|null{
  if(typeof tree==='number')return tree===index?null:tree>index?tree-1:tree
  const a=remove(tree.a,index),b=remove(tree.b,index)
  return a===null?b:b===null?a:{...tree,a,b}
}

function minimum(t:Tree,rows:boolean):number{
  if(typeof t==='number')return rows?91:261
  const a=minimum(t.a,rows),b=minimum(t.b,rows)
  return t.rows===rows?a+b:Math.max(a,b)
}

function handlePosition(divider:Divider,dividers:Divider[]):number|undefined{
  const {split,box,cut}=divider
  const horizontal=split.rows
  const axis=horizontal?'left':'top'
  const across=horizontal?'top':'left'
  const length=box[horizontal?'width':'height']
  const center=length/2
  const line=box[across]+cut
  const joints=dividers.flatMap(other=>{
    if(other.split.rows===horizontal)return []
    const start=other.box[across]
    const end=start+other.box[horizontal?'height':'width']
    if(line<start-1||line>end+1)return []
    const joint=other.box[axis]+other.cut-box[axis]
    return joint>=0&&joint<=length?[joint]:[]
  })
  // Fit the 24px handle with 8px of space between its end and each joint.
  const clearance=20
  if(joints.every(joint=>Math.abs(center-joint)>=clearance))return
  return joints.flatMap(joint=>[joint-clearance,joint+clearance])
    .filter(candidate=>candidate>=12&&candidate<=length-12&&joints.every(joint=>Math.abs(candidate-joint)>=clearance))
    .sort((a,b)=>Math.abs(a-center)-Math.abs(b-center)||a-b)[0]
}

export function useNotePanes(layout:PaneLayout,ids:string[],solo:boolean,swap:(ids:string[])=>void,language:Language,select:(id:string)=>void){
  const text=translator(language)
  const [custom,setCustom]=useState(layout.tree)
  const [orientation,setOrientation]=useState(layout.rows===true)
  const [sizes,setSizes]=useState(()=>Array.from({length:6},(_,i)=>limit(layout.sizes?.[i]??(i===0?layout.ratio??50:50))))
  const count=ids.length
  const standard=(horizontal:boolean)=>{
    const i=horizontal?3:0
    const a=count===4?branch(!horizontal,0,horizontal?1:2,sizes[i+1]):0
    const b=count===4?branch(!horizontal,horizontal?2:1,3,sizes[i+2]):count===3?branch(!horizontal,1,2,sizes[i+2]):1
    return count<2?0:branch(horizontal,a,b,sizes[i])
  }
  const tree=custom!==undefined&&valid(custom,count)?custom:standard(orientation)
  const rows=typeof tree==='number'?orientation:tree.rows
  const grid=useRef<HTMLDivElement>(null)
  const [size,setSize]=useState({width:0,height:0})
  useLayoutEffect(()=>{
    const node=grid.current
    if(!node)return
    const update=()=>setSize({width:node.clientWidth,height:node.clientHeight})
    const observer=new ResizeObserver(update)
    observer.observe(node);update()
    return()=>observer.disconnect()
  },[count>0])
  const positions:CSSProperties[]=[],dividerLayout:Divider[]=[]
  const enabled=count>1&&!solo
  const gridStyle=enabled?{minWidth:minimum(tree,false),minHeight:minimum(tree,true)}:undefined
  function place(t:Tree,box:Box,path:string){
    if(typeof t==='number'){positions[t]=box;return}
    const {rows:horizontal,a,b}=t
    const length=horizontal?box.height:box.width
    const cut=Math.max(minimum(a,horizontal),Math.min(length-minimum(b,horizontal),Math.round(length*t.ratio/100)))
    dividerLayout.push({split:t,box,path,cut})
    place(a,horizontal?{...box,height:cut-1}:{...box,width:cut-1},path+'a')
    place(b,horizontal?{...box,top:box.top+cut+1,height:length-cut-1}:{...box,left:box.left+cut+1,width:length-cut-1},path+'b')
  }
  if(enabled)place(tree,{left:0,top:0,...size},'')

  const dividers:ReactNode[]=dividerLayout.map(divider=>{
    const {split:t,box,path,cut}=divider
    const horizontal=t.rows
    const length=horizontal?box.height:box.width
    const style=(horizontal?{...box,top:box.top+cut,height:10}:{...box,left:box.left+cut,width:10}) as CSSProperties & {'--handle-position'?:string}
    const handle=count===4?handlePosition(divider,dividerLayout):undefined
    if(handle!==undefined)style['--handle-position']=handle+'px'
    const change=(value:number)=>{
      const ratio=limit(Math.round(value*10)/10)
      if(custom===tree)setCustom(replace(tree,t,{...t,ratio}))
      else setSizes(prev=>prev.map((n,j)=>j===(rows?3:0)+(path===''?0:path==='a'?1:2)?ratio:n))
    }
    return <div key={path} className="record-divider" style={style} role="separator" aria-orientation={horizontal?'horizontal':'vertical'}
      aria-label={horizontal?text('Высота панелей','Pane height'):text('Ширина панелей','Pane width')}
      title={text('Потяните для изменения размера. Двойной щелчок выравнивает области.','Drag to resize. Double-click to equalize.')}
      tabIndex={0} aria-valuenow={t.ratio} aria-valuemin={10} aria-valuemax={90}
      onPointerDown={event=>{if(event.button===0){event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId)}}}
      onPointerMove={event=>{
        if(!event.currentTarget.hasPointerCapture(event.pointerId))return
        const rect=grid.current!.getBoundingClientRect()
        change(100*(horizontal?event.clientY-rect.top-box.top:event.clientX-rect.left-box.left)/length)
      }}
      onDoubleClick={()=>change(50)}
      onKeyDown={event=>{
        const delta=event.key===(horizontal?'ArrowUp':'ArrowLeft')?-5:event.key===(horizontal?'ArrowDown':'ArrowRight')?5:0
        if(!delta)return
        event.preventDefault()
        change(t.ratio+delta)
      }}/>
  })

  const start=useRef<{x:number;y:number;id:string;moved:boolean}|null>(null)
  const [drag,setDrag]=useState<Drop|null>(null)
  const scrollTimer=useRef<number|undefined>(undefined)
  const cancel=()=>{window.clearTimeout(scrollTimer.current);start.current=null;setDrag(null)}
  const suppressClick=useRef(false)
  useLayoutEffect(()=>{
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')cancel()}
    window.addEventListener('keydown',escape,true)
    window.addEventListener('blur',cancel)
    return()=>{window.clearTimeout(scrollTimer.current);window.removeEventListener('keydown',escape,true);window.removeEventListener('blur',cancel)}
  },[])
  const target=(event:Pick<PointerEvent,"clientX"|"clientY">,from:string,sidebar:boolean):Drop=>{
    const {clientX:x,clientY:y}=event
    const pane=document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-editing-place]')
    if(!pane||pane.parentElement!==grid.current)return {from}
    const to=pane.dataset.editingPlace
    if(!sidebar||ids.includes(from)||count>=4||solo)return {from,to}
    const r=pane.getBoundingClientRect()
    const edges:[Edge,number][]=[['left',(x-r.left)/r.width],['right',(r.right-x)/r.width],['top',(y-r.top)/r.height],['bottom',(r.bottom-y)/r.height]]
    const [edge,distance]=edges.sort((a,b)=>a[1]-b[1])[0]
    return {from,to,edge:distance<.26?edge:undefined}
  }
  // Keep the drop target in sync even when the pointer rests by the viewport edge.
  const preview=(point:Pick<PointerEvent,"clientX"|"clientY">,id:string,sidebar:boolean,delay=240)=>{
    const next=target(point,id,sidebar)
    setDrag(prev=>prev?.from===id&&prev.to===next.to&&prev.edge===next.edge?prev:next)
    window.clearTimeout(scrollTimer.current)
    const viewport=grid.current?.parentElement
    if(!viewport||!next.to)return
    const rect=viewport.getBoundingClientRect()
    const dy=point.clientY>rect.bottom-20?7:point.clientY<rect.top+20?-7:0
    const dx=point.clientX>rect.right-20?7:point.clientX<rect.left+20?-7:0
    if(!dx&&!dy)return
    scrollTimer.current=window.setTimeout(()=>{
      const {scrollTop,scrollLeft}=viewport
      viewport.scrollBy(dx,dy)
      if(scrollTop!==viewport.scrollTop||scrollLeft!==viewport.scrollLeft)preview(point,id,sidebar,20)
    },delay)
  }
  const handle=(id:string,sidebar=false)=>solo&&!sidebar?{}:{
    title:sidebar?undefined:text('Перетащите на другую запись, чтобы поменять их местами','Drag onto another note to swap panes'),
    onPointerDown:(event:PointerEvent<HTMLElement>)=>{
      if(event.button!==0||!event.isPrimary||(!sidebar&&(event.target as Element).closest('button')))return
      suppressClick.current=false
      start.current={x:event.clientX,y:event.clientY,id,moved:false}
      event.currentTarget.setPointerCapture(event.pointerId)
    },
    onPointerMove:(event:PointerEvent<HTMLElement>)=>{
      const origin=start.current
      if(origin?.id!==id||!event.currentTarget.hasPointerCapture(event.pointerId))return
      if(!origin.moved&&Math.hypot(event.clientX-origin.x,event.clientY-origin.y)<5)return
      origin.moved=true
      suppressClick.current=sidebar
      preview({clientX:event.clientX,clientY:event.clientY},id,sidebar)
    },
    onPointerUp:(event:PointerEvent<HTMLElement>)=>{
      const {to,edge}=target(event,id,sidebar)
      if(start.current?.id===id&&start.current.moved&&to&&id!==to&&ids.includes(to)){
        if(edge){
          const index=ids.indexOf(to),first=edge==='left'||edge==='top'
          setCustom(replace(tree,index,branch(edge==='top'||edge==='bottom',first?count:index,first?index:count)))
          swap([...ids,id])
        }else swap(ids.map(key=>key===id?to:key===to?id:key))
        if(sidebar){
          select(id)
          requestAnimationFrame(()=>grid.current?.querySelector<HTMLElement>('[data-current=true]')?.scrollIntoView({block:'nearest',inline:'nearest'}))
        }
      }
      cancel()
    },
    onLostPointerCapture:cancel,onPointerCancel:cancel
  }
  return {rows,sizes,tree:custom===tree?custom:undefined,grid,gridStyle,position:(i:number)=>positions[i],handle,drag,dividers,
    suppressClick,closeSlot:(i:number)=>setCustom(remove(tree,i)??undefined),
    toggle:()=>{setCustom(undefined);setOrientation(!rows)}}
}
