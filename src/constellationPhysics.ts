import { indexNearbyPairs } from './constellationSpatial'
import type { Force, SimulationLinkDatum, SimulationNodeDatum } from 'd3'

export type ConstellationBody = SimulationNodeDatum & { id:string; radius:number; place:{category:string}; kind?:'note'; parentId?:string; entranceOrigin?:{x:number;y:number} }
export type ConstellationFootprint = { left:number; right:number; top:number; bottom:number }
export type ConstellationView = { width:number; height:number; k:number; x:number; y:number; layoutScale?:number; overlay?:ConstellationFootprint }
export type ConstellationTuning = { gap:number; rep:number; cross:number; dist?:number }
const clamp=(value:number,low:number,high:number)=>Math.max(low,Math.min(high,value))
export function graphPhase(id:string) { let hash=2166136261;for(const char of id)hash=Math.imul(hash^char.charCodeAt(0),16777619);return (hash>>>0)/4294967296*Math.PI*2 }

type CategoryRegion = { x: number; y: number; width: number; height: number }
const DENSE_CATEGORY_SIZE = 18

function splitCategoryRegions(
  groups: { category: string; weight: number }[], area: CategoryRegion, regions: Map<string, CategoryRegion>, horizontal = true,
) {
  if (groups.length < 2) {
    if (groups.length) regions.set(groups[0].category, area)
    return
  }
  const total = groups.reduce((sum, group) => sum + group.weight, 0)
  let firstWeight = groups[0].weight
  let cut = 1
  while (cut < groups.length - 1 && firstWeight + groups[cut].weight / 2 < total / 2) firstWeight += groups[cut++].weight
  const share = firstWeight / total
  if (horizontal) {
    const width = area.width * share
    splitCategoryRegions(groups.slice(0, cut), { ...area, width }, regions, false)
    splitCategoryRegions(groups.slice(cut), { ...area, x: area.x + width, width: area.width - width }, regions, false)
  } else {
    const height = area.height * share
    splitCategoryRegions(groups.slice(0, cut), { ...area, height }, regions, true)
    splitCategoryRegions(groups.slice(cut), { ...area, y: area.y + height, height: area.height - height }, regions, true)
  }
}

export function constellationCenters(categories:string[],width:number,height:number,populations?:ReadonlyMap<string,number>) {
  // Moving the first saved country must not reorder every category on screen.
  categories=[...new Set(categories)].sort()
  const usable=Math.max(1,width),count=categories.length
  const transition=clamp((height-160)/210,0,1)
  const roundness=transition*transition*(3-2*transition)
  const mix=(short:number,tall:number)=>short+(tall-short)*roundness
  const centers=new Map<string,{x:number;y:number;width:number;height:number}>()
  const weights = categories.map(category => Math.max(7,populations?.get(category) ?? 7))
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  const regions = new Map<string, CategoryRegion>()
  splitCategoryRegions(categories.map((category,index)=>({category,weight:weights[index]})), { x: 0, y: 0, width: usable, height }, regions)
  let left = 0
  categories.forEach((category,index)=>{
    if(count===1){centers.set(category,{x:usable/2,y:height/2,width:usable,height});return}
    const share = weights[index] / total
    const band = usable * share
    const region = regions.get(category)!
    centers.set(category,{
      x:mix(left + band / 2,region.x + region.width / 2),
      y:mix(height*(.5+Math.sin(index*2.399963)*.035),region.y + region.height / 2),
      width:mix(band,region.width),
      height:mix(height,region.height),
    })
    left += band
  })
  return centers
}

function centersForView(populations:ReadonlyMap<string,number>,view:ConstellationView) {
  const centers=constellationCenters([...populations.keys()],view.width,view.height,populations)
  const spread=view.layoutScale?Math.min(1,view.k/view.layoutScale):1
  const middleX=view.width/2,middleY=view.height/2
  for(const center of centers.values()){
    center.x=middleX+(center.x-middleX)*spread
    center.y=middleY+(center.y-middleY)*spread
    center.width*=spread
    center.height*=spread
  }
  return centers
}

function fitAfterResize(value: number, span: number) {
  const inset=Math.min(6,span/4)
  if(value<inset)return inset+Math.min(span*.17,(inset-value)*.35)
  if(value>span-inset)return span-inset-Math.min(span*.17,(value-span+inset)*.35)
  return value
}

export function resizeConstellation<N extends ConstellationBody>(nodes:N[],from:ConstellationView,to:ConstellationView) {
  const populations = new Map<string, number>()
  for (const node of nodes) {
    const category = node.place.category
    populations.set(category, (populations.get(category) ?? 0) + Number(node.kind !== 'note'))
  }
  const previous=centersForView(populations,from),next=centersForView(populations,to)
  for(const node of nodes){
    const category=node.place.category
    const before=previous.get(category)!,after=next.get(category)!
    const project=(x:number,y:number)=>{
      const oldX=x*from.k+from.x,oldY=y*from.k+from.y
      const dx=(oldX-before.x)/Math.max(1,before.width)
      const dy=(oldY-before.y)/Math.max(1,before.height)
      const newX=after.x+dx*after.width,newY=after.y+dy*after.height
      const visibleX=oldX>=0&&oldX<=from.width?fitAfterResize(newX,to.width):newX
      const visibleY=oldY>=0&&oldY<=from.height?fitAfterResize(newY,to.height):newY
      return {x:(visibleX-to.x)/to.k,y:(visibleY-to.y)/to.k}
    }
    const position=project(node.x??0,node.y??0)
    node.x=position.x;node.y=position.y
    if(node.entranceOrigin)node.entranceOrigin=project(node.entranceOrigin.x,node.entranceOrigin.y)
    node.vx=(node.vx??0)*.3;node.vy=(node.vy??0)*.3
    if(node.fx!=null)node.fx=node.x
    if(node.fy!=null)node.fy=node.y
  }
}

export function constellationRingPosition(index:number,count:number,category:string,center:CategoryRegion,spacing:number) {
  if(count<2)return {x:center.x,y:center.y}
  const angle=(count===2?0:-Math.PI/2)+graphPhase(category)*.12+index*Math.PI*2/count
  const radius=spacing/(2*Math.sin(Math.PI/count))
  return {x:center.x+Math.cos(angle)*Math.min(center.width*.48,radius),y:center.y+Math.sin(angle)*Math.min(center.height*.47,radius)}
}

export function constellationStartPosition(id:string,index:number,count:number,category:string,center:CategoryRegion,spacing:number) {
  if(count<DENSE_CATEGORY_SIZE)return constellationRingPosition(index,count,category,center,spacing)
  // Lay out the ring in alternating rows through the region's interior.
  // The rows preserve category order while leaving room for country captions.
  const rows=clamp(Math.round(Math.sqrt(count*center.height*2/Math.max(1,center.width))),1,
    Math.min(count,Math.max(1,Math.floor(center.height/24))))
  const row=Math.floor(index*rows/count)
  const first=Math.ceil(row*count/rows)
  const length=Math.ceil((row+1)*count/rows)-first
  const indexInRow=index-first
  const column=row%2===0?indexInRow:length-1-indexInRow
  const phase=graphPhase(id)
  const stepX=center.width/length
  const stepY=center.height/rows
  return {
    x:center.x+((column+.5)/length-.5)*center.width+Math.sin(phase)*Math.min(6,stepX*.10),
    y:center.y+((row+.5)/rows-.5)*center.height+Math.cos(phase)*Math.min(3,stepY*.10),
  }
}

/** A category grows into a closed elastic ring as countries are added. */
export function constellationEdges<N extends ConstellationBody>(nodes:N[]) {
  const groups=new Map<string,N[]>(),edges:{source:string;target:string;category:string}[]=[]
  nodes.filter(node=>node.kind!=='note').forEach(node=>{const group=groups.get(node.place.category)||[];group.push(node);groups.set(node.place.category,group)})
  for(const [category,group] of groups){
    if(group.length<2)continue
    const count=group.length===2?1:group.length
    for(let index=0;index<count;index++)edges.push({source:group[index].id,target:group[(index+1)%group.length].id,category})
  }
  return edges
}

/** Forces operate in screen pixels so labels and the visible edges stay meaningful at every zoom. */
export function constellationForce<N extends ConstellationBody,L extends SimulationLinkDatum<N>>(
  nodes:N[],tuning:ConstellationTuning,view:()=>ConstellationView,dragged:()=>N|null,
  footprint:(node:N)=>ConstellationFootprint,quiet:boolean,clock=()=>performance.now(),
) {
  const groups=new Map<string,N[]>()
  nodes.forEach(node=>{const group=groups.get(node.place.category)||[];group.push(node);groups.set(node.place.category,group)})
  const phases=new Map(nodes.map(node=>[node.id,graphPhase(node.id)]))
  const position = (node: N) => ({ x: node.x ?? 0, y: node.y ?? 0 })
  const resting = new Map(nodes.map(node => [node, position(node)]))
  // Keep the separating axis for each contact. Switching between X and Y
  // every tick makes neighbouring captions visibly chatter.
  const contactAxes=new Map<number,boolean>()
  const blockedContacts=new Map<number,number>(),escapeAxes=new Map<number,{horizontal:boolean;until:number}>()
  const crossingSince=new Map<string,number>()
  let tick=0
  let warming=true
  const push=(node:N,dx:number,dy:number,k:number)=>{if(node.fx==null)node.vx=(node.vx??0)+dx/k;if(node.fy==null)node.vy=(node.vy??0)+dy/k}
  type Pull = {
    anchor: N
    trail: { x: number; y: number }[]
    spokes: N[]
    followers: { node: N; rest: number; delay: number; strength: number }[]
  }
  let pull: Pull | undefined

  function beginPull(anchor: N) {
    const group = groups.get(anchor.place.category) ?? []
    const index = group.indexOf(anchor)
    const x = anchor.x ?? 0, y = anchor.y ?? 0
    const nearest = group.filter(node => node !== anchor).sort((a, b) =>
      Math.hypot((a.x ?? 0) - x, (a.y ?? 0) - y) - Math.hypot((b.x ?? 0) - x, (b.y ?? 0) - y))
    const spokes = nearest.slice(0, 12)
    const order = new Map(spokes.map((node, rank) => [node, rank]))
    const followers = group.flatMap((node, position) => {
      if (node === anchor) return []
      const steps = Math.min(Math.abs(position - index), group.length - Math.abs(position - index))
      const rank = order.get(node)
      const delay = rank === undefined ? Math.min(9, 4 + Math.floor(steps / 2)) : Math.floor(rank / 3)
      const strength = rank === undefined ? .025 + .035 / (1 + steps * .09) : .23 - rank * .009
      const rest = Math.hypot((node.x ?? 0) - x, (node.y ?? 0) - y)
      return [{ node, rest, delay, strength }]
    })
    pull = { anchor, trail: [], spokes, followers }
  }

  function applyPull(active: N | null, k: number) {
    if (!active || pull?.anchor !== active) return
    const { trail, followers } = pull
    trail.unshift({ x: active.fx ?? active.x ?? 0, y: active.fy ?? active.y ?? 0 })
    if (trail.length > 11) trail.pop()
    for (const follower of followers) {
      const target = trail[follower.delay]
      if (!target) continue
      const { node, rest, strength } = follower
      const dx = target.x - (node.x ?? 0), dy = target.y - (node.y ?? 0)
      const distance = Math.hypot(dx, dy)
      if (distance < .001) continue
      // Each connection pulls along its current angle, including when the pointer changes course.
      const tension = clamp((distance - rest) * k * strength, -4, 21)
      const previous = trail[follower.delay + 1] ?? target
      const flow = Math.min(.3, strength * 1.6) * k
      push(node, tension * dx / distance + (target.x - previous.x) * flow,
        tension * dy / distance + (target.y - previous.y) * flow, k)
    }
  }
  // Node order is fixed for this simulation. Only reindex changed cell ranges.
  let repulsionPairs: ReturnType<typeof indexNearbyPairs<N>> | undefined
  let contactPairs: ReturnType<typeof indexNearbyPairs<N>> | undefined
  const force=(()=>{
    const v=view(),k=Math.max(.03,v.k),time=clock()/1000,active=dragged()
    tick++
    if(v.width<1||v.height<1)return
    const spread=v.layoutScale?Math.min(1,k/v.layoutScale):1
    const footprints=nodes.map(node=>footprint(node))
    const limits=footprints.map(f=>({
      left: 2-f.left, right: Math.max(2-f.left,v.width-2-f.right),
      top: 2-f.top, bottom: Math.max(2-f.top,v.height-2-f.bottom),
    }))
    const edgeForce = (value: number, low: number, high: number) => {
      const cushion = Math.min(12, (high - low) / 3)
      return clamp((Math.max(0, low + cushion - value) - Math.max(0, value - high + cushion)) * .16, -22, 22)
    }
    for (const [index,node] of nodes.entries()) {
      if (node === active) continue
      const { x, y } = position(node)
      const home = resting.get(node)!
      const area = limits[index]
      const following = active?.place.category === node.place.category
      const phase = phases.get(node.id) ?? 0
      const idleX = quiet || warming ? 0 : Math.sin(time * .69 + phase) * .095
      const idleY = quiet || warming ? 0 : Math.cos(time * .56 + phase * 1.7) * .085
      const anchor = following ? 0 : ((groups.get(node.place.category)?.length ?? 0)>=DENSE_CATEGORY_SIZE ? .003 : .0009) * k
      const screenX=x*k+v.x, screenY=y*k+v.y
      let edgeX = following ? 0 : edgeForce(screenX,area.left,area.right)
      let edgeY = following ? 0 : edgeForce(screenY,area.top,area.bottom)
      if (!following && v.overlay) {
        const f = footprints[index]
        const { left, right, top, bottom } = v.overlay
        const dx = left - screenX - f.right - 4
        const dy = bottom - screenY - f.top + 4
        if (dx < 0 && dy > 0 && screenX + f.left < right + 4 && screenY + f.bottom > top - 4) {
          // The stats sit in the upper-right corner. Leave the rest of the canvas open.
          if (Math.abs(dx) < dy) edgeX += Math.max(-18,dx * .2)
          else edgeY += Math.min(18,dy * .2)
        }
      }
      push(node, (home.x-x)*anchor + edgeX + idleX, (home.y-y)*anchor + edgeY + idleY, k)
    }
    applyPull(active, k)
    // Finite-range repulsion: distant categories do not react to a grabbed node.
    const repulsionBounds=(node:N) => {
      const extent=node.radius*k+(Math.max(4,tuning.gap*.35)+Math.max(22+tuning.rep*.045,28+tuning.cross*.015))*spread/2+1
      const x=(node.x??0)*k+v.x,y=(node.y??0)*k+v.y
      return {left:x-extent,right:x+extent,top:y-extent,bottom:y+extent}
    }
    if(repulsionPairs) repulsionPairs.refresh(repulsionBounds)
    else repulsionPairs=indexNearbyPairs(nodes,repulsionBounds)
    repulsionPairs.visit((a,b,i,j)=>{
      const same=a.place.category===b.place.category
      let dx=((b.x??0)-(a.x??0))*k,dy=((b.y??0)-(a.y??0))*k
      const touching=a.radius*k+b.radius*k+Math.max(4,tuning.gap*.35)*spread,reach=touching+(same?22+tuning.rep*.045:28+tuning.cross*.015)*spread
      if(Math.abs(dx)>=reach||Math.abs(dy)>=reach)return
      let d=Math.hypot(dx,dy)
      if(d<.001){const p=(phases.get(a.id)??0)+j;dx=Math.cos(p)*.01;dy=Math.sin(p)*.01;d=.01}
      if(d>=reach)return
      const magnitude=Math.min(2.5,(reach-d)/reach*(same?.18+tuning.rep*.0005:.22+tuning.cross*.00012)+(d<touching?(touching-d)*.22:0))
      const aw=a.fx==null?(b.fx==null?.5:1):0,bw=b.fx==null?(a.fx==null?.5:1):0
      push(a,-dx/d*magnitude*aw,-dy/d*magnitude*aw,k);push(b,dx/d*magnitude*bw,dy/d*magnitude*bw,k)
    })
    // Resolve contacts in the *next* frame, then feed the correction into
    // velocity. Never teleport the current position to separate neighbours.
    // .68 is the velocity retained by the simulation's .32 decay.
    const retained=.68
    const projected=nodes.map(node=>({x:(node.fx??((node.x??0)+(node.vx??0)*retained))*k+v.x,y:(node.fy??((node.y??0)+(node.vy??0)*retained))*k+v.y}))
    const contactBounds=(_node:N,index:number)=>{
      const p=projected[index],f=footprints[index]
      return {left:p.x+f.left-2,right:p.x+f.right+2,top:p.y+f.top-2,bottom:p.y+f.bottom+2}
    }
    if(contactPairs) contactPairs.refresh(contactBounds)
    else contactPairs=indexNearbyPairs(nodes,contactBounds)
    const room=(p:number,low:number,high:number,direction:number,fixed:boolean)=>fixed?0:active?Infinity:Math.max(0,direction<0?p-low:high-p)
    // Crowded atlases distribute contact resolution over successive ticks.
    const contactPasses=nodes.length>64?3:8
    let hasContacts=false
    for(let iteration=0;iteration<contactPasses;iteration++){
      hasContacts=false
      contactPairs.visit((a,b,i,j)=>{
        const fa=footprints[i],fb=footprints[j]
        const pa=projected[i],pb=projected[j],ax=pa.x,ay=pa.y,bx=pb.x,by=pb.y
        const overlapX=Math.min(ax+fa.right,bx+fb.right)-Math.max(ax+fa.left,bx+fb.left)+3
        const overlapY=Math.min(ay+fa.bottom,by+fb.bottom)-Math.max(ay+fa.top,by+fb.top)+3
        if(overlapX<=0||overlapY<=0)return
        hasContacts=true
        const ba=limits[i],bb=limits[j]
        const sx=ax+(fa.left+fa.right)/2<bx+(fb.left+fb.right)/2?-1:1
        const sy=ay+(fa.top+fa.bottom)/2<by+(fb.top+fb.bottom)/2?-1:1
        const xRoomA=room(ax,ba.left,ba.right,sx,a.fx!=null),xRoomB=room(bx,bb.left,bb.right,-sx,b.fx!=null)
        const yRoomA=room(ay,ba.top,ba.bottom,sy,a.fy!=null),yRoomB=room(by,bb.top,bb.bottom,-sy,b.fy!=null)
        const key=i*nodes.length+j,last=contactAxes.get(key)
        const escape=escapeAxes.get(key)
        const horizontal=escape&&escape.until>tick?escape.horizontal:last==null?overlapX<overlapY*1.15:last?overlapX<overlapY*1.5:overlapX<overlapY*.67
        const useX=horizontal?(xRoomA+xRoomB>=overlapX||yRoomA+yRoomB<overlapY):(yRoomA+yRoomB<overlapY&&xRoomA+xRoomB>=overlapX)
        contactAxes.set(key,useX)
        const overlap=useX?overlapX:overlapY,sign=useX?sx:sy,roomA=useX?xRoomA:yRoomA,roomB=useX?xRoomB:yRoomB
        const amount=Math.min(warming?12:4,overlap*.85)
        let moveA=Math.min(roomA,amount/2),moveB=Math.min(roomB,amount/2)
        moveA=Math.min(roomA,amount-moveB);moveB=Math.min(roomB,amount-moveA)
        if(useX){pa.x+=sign*moveA;pb.x-=sign*moveB}
        else {pa.y+=sign*moveA;pb.y-=sign*moveB}
        return moveA+moveB>0
      }, true)
      // An empty contact pass cannot change positions in later passes.
      if(!hasContacts)break
    }
    // A stack can fill the available height even though there is space beside
    // it. After sustained pressure, let that contact slide along the other
    // axis; hold the choice long enough to escape instead of alternating.
    const activeContacts=new Set<number>()
    if(hasContacts)contactPairs.visit((_a,_b,i,j)=>{
      const pa=projected[i],pb=projected[j],fa=footprints[i],fb=footprints[j],key=i*nodes.length+j
      const ox=Math.min(pa.x+fa.right,pb.x+fb.right)-Math.max(pa.x+fa.left,pb.x+fb.left)
      const oy=Math.min(pa.y+fa.bottom,pb.y+fb.bottom)-Math.max(pa.y+fa.top,pb.y+fb.top)
      const pressure=ox>2&&oy>2?(blockedContacts.get(key)??0)+1:0
      // A non-contact never needs a temporary zero entry in the history.
      if(!pressure){
        contactAxes.delete(key)
        escapeAxes.delete(key)
        return
      }
      activeContacts.add(key)
      blockedContacts.set(key,pressure)
      if(pressure>24&&(escapeAxes.get(key)?.until??0)<=tick){
        escapeAxes.set(key,{horizontal:!contactAxes.get(key),until:tick+90})
        blockedContacts.set(key,0)
      }
    })
    for(const key of blockedContacts.keys())if(!activeContacts.has(key)){blockedContacts.delete(key);contactAxes.delete(key);escapeAxes.delete(key)}
    for(const [index,node] of nodes.entries()){
      const p=projected[index],x=(node.x??0)*k+v.x,y=(node.y??0)*k+v.y
      const {left,right,top,bottom}=limits[index]
      const outside=Math.max(0,left-x,x-right,top-y,y-bottom),farOutside=Math.max(0,outside-80)
      if(node.fx==null)node.vx=(p.x-x)/(k*retained)
      if(node.fy==null)node.vy=(p.y-y)/(k*retained)
      const speed=Math.hypot((node.vx??0)*k,(node.vy??0)*k),limit=warming?9:active?.place.category===node.place.category?19:4+Math.min(8,farOutside*.03)
      if(speed>limit){node.vx=(node.vx??0)*limit/speed;node.vy=(node.vy??0)*limit/speed}
    }
  }) as Force<N,L>
  force.initialize=()=>{}
  const untangle=(links:L[])=>{
    // Reconnect a persistently crossed ring in place. Moving nodes through
    // each other's captions to restore insertion order traps crowded rings.
    if(dragged()||tick%12!==0)return false
    let changed=false
    const orientation=(a:N,b:N,c:N)=>((b.x??0)-(a.x??0))*((c.y??0)-(a.y??0))-((b.y??0)-(a.y??0))*((c.x??0)-(a.x??0))
    const crossing=(a:N,b:N,c:N,d:N)=>orientation(a,b,c)*orientation(a,b,d)<-1e-6&&orientation(c,d,a)*orientation(c,d,b)<-1e-6
    const nodeById=new Map(nodes.map(node=>[node.id,node]))
    const endpoint=(value:L['source'])=>typeof value==='object'?value:nodeById.get(String(value))
    for(const [category,group] of groups){
      const peers=group.filter(node=>node.kind!=='note')
      if(peers.length<4)continue
      let repaired=false,hasCrossing=false
      for(let pass=0;pass<2;pass++){
        let pair:{first:number;last:number}|undefined
        for(let first=0;first<peers.length-2&&!pair;first++){
          for(let last=first+2;last<peers.length;last++){
            if(first===0&&last===peers.length-1)continue
            if(crossing(peers[first],peers[first+1],peers[last],peers[(last+1)%peers.length])){
              pair={first,last}
              break
            }
          }
        }
        if(!pair)break
        hasCrossing=true
        if(!crossingSince.has(category))crossingSince.set(category,tick)
        if(tick-crossingSince.get(category)!<24)break
        const reversed=peers.slice(pair.first+1,pair.last+1).reverse()
        peers.splice(pair.first+1,reversed.length,...reversed)
        repaired=true
      }
      if(!repaired){
        if(!hasCrossing)crossingSince.delete(category)
        continue
      }
      const ringLinks=links.filter(link=>endpoint(link.source)?.place.category===category&&endpoint(link.target)?.place.category===category)
      if(ringLinks.length!==peers.length)continue
      ringLinks.forEach((link,index)=>{link.source=peers[index];link.target=peers[(index+1)%peers.length]})
      groups.set(category,[...peers,...group.filter(node=>node.kind==='note')])
      crossingSince.delete(category)
      contactAxes.clear()
      blockedContacts.clear()
      escapeAxes.clear()
      changed=true
    }
    return changed
  }
  return { force,settled:()=>{warming=false},untangle,beginPull,
    rebase:()=>{for(const node of nodes)resting.set(node,position(node))},
    endPull:()=>{
      if (pull) {
        resting.set(pull.anchor,position(pull.anchor))
        for (const {node} of pull.followers) resting.set(node,position(node))
      }
      pull=undefined
    },
    pullSpokes:()=>pull?.spokes ?? [],
    orders:()=>new Map([...groups].map(([category,group])=>[category,group.filter(node=>node.kind!=='note').map(node=>node.id)])),
  }
}
