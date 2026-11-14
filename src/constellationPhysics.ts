import { visitNearbyPairs } from './constellationSpatial'
import type { Force, SimulationLinkDatum, SimulationNodeDatum } from 'd3'

export type ConstellationBody = SimulationNodeDatum & { id:string; radius:number; place:{category:string}; kind?:'note'; parentId?:string; entranceOrigin?:{x:number;y:number} }
export type ConstellationView = { width:number; height:number; k:number; x:number; y:number; layoutScale?:number }
export type ConstellationFootprint = { left:number; right:number; top:number; bottom:number }
export type ConstellationTuning = { gap:number; rep:number; cross:number; dist?:number }
const clamp=(value:number,low:number,high:number)=>Math.max(low,Math.min(high,value))
export function graphPhase(id:string) { let hash=2166136261;for(const char of id)hash=Math.imul(hash^char.charCodeAt(0),16777619);return (hash>>>0)/4294967296*Math.PI*2 }
export function constellationCenters(categories:string[],width:number,height:number) {
  // Moving the first saved country must not reorder every category on screen.
  categories=[...new Set(categories)].sort()
  const usable=Math.max(1,width-82),count=categories.length
  const transition=clamp((height-200)/120,0,1)
  const roundness=transition*transition*(3-2*transition)
  const mix=(short:number,tall:number)=>short+(tall-short)*roundness
  const centers=new Map<string,{x:number;y:number;width:number;height:number}>()
  categories.forEach((category,index)=>{
    if(count===1){centers.set(category,{x:usable/2,y:height/2,width:usable,height});return}
    const angle=count===2?Math.PI+index*Math.PI:-Math.PI/2+index*Math.PI*2/count
    centers.set(category,{
      x:mix(usable*(index+.5)/count,usable/2+Math.cos(angle)*usable*.3),
      y:mix(height*(.5+Math.sin(index*2.399963)*.055),height/2+Math.sin(angle)*height*.27),
      width:mix(usable/count,usable/(count>3?2.6:2)),
      height:mix(height,height/(count>3?2.25:1.7)),
    })
  })
  return centers
}

function centersForView(categories:string[],view:ConstellationView) {
  const centers=constellationCenters(categories,view.width,view.height)
  const spread=view.layoutScale?Math.min(1,view.k/view.layoutScale):1
  const middleX=(view.width-82)/2,middleY=view.height/2
  for(const center of centers.values()){
    center.x=middleX+(center.x-middleX)*spread
    center.y=middleY+(center.y-middleY)*spread
    center.width*=spread
    center.height*=spread
  }
  return centers
}

export function resizeConstellation<N extends ConstellationBody>(nodes:N[],from:ConstellationView,to:ConstellationView) {
  const categories=[...new Set(nodes.map(node=>node.place.category))]
  const previous=centersForView(categories,from),next=centersForView(categories,to)
  for(const node of nodes){
    const before=previous.get(node.place.category)!,after=next.get(node.place.category)!
    const project=(x:number,y:number)=>({
      x:(after.x+(x*from.k+from.x-before.x)*Math.min(1.5,after.width/before.width)-to.x)/to.k,
      y:(after.y+(y*from.k+from.y-before.y)*Math.min(1.5,after.height/before.height)-to.y)/to.k,
    })
    const position=project(node.x??0,node.y??0)
    node.x=position.x;node.y=position.y
    if(node.entranceOrigin)node.entranceOrigin=project(node.entranceOrigin.x,node.entranceOrigin.y)
    node.vx=(node.vx??0)*.3;node.vy=(node.vy??0)*.3
    if(node.fx!=null)node.fx=node.x
    if(node.fy!=null)node.fy=node.y
  }
}

export function constellationRingPosition(index:number,count:number,category:string,center:{x:number;y:number;width:number;height:number},spacing:number) {
  if(count<2)return {x:center.x,y:center.y}
  const angle=(count===2?0:-Math.PI/2)+graphPhase(category)*.12+index*Math.PI*2/count
  const radius=spacing/(2*Math.sin(Math.PI/count))
  return {x:center.x+Math.cos(angle)*Math.min(center.width*.42,radius),y:center.y+Math.sin(angle)*Math.min(center.height*.37,radius)}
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
  // Keep the separating axis for each contact. Switching between X and Y
  // every tick makes neighbouring captions visibly chatter.
  const contactAxes=new Map<string,boolean>()
  const blockedContacts=new Map<string,number>(),escapeAxes=new Map<string,{horizontal:boolean;until:number}>()
  const crossingSince=new Map<string,number>()
  let tick=0
  let warming=true
  const push=(node:N,dx:number,dy:number,k:number)=>{if(node.fx==null)node.vx=(node.vx??0)+dx/k;if(node.fy==null)node.vy=(node.vy??0)+dy/k}
  const force=(()=>{
    const v=view(),k=Math.max(.03,v.k),time=clock()/1000,active=dragged()
    tick++
    if(v.width<1||v.height<1)return
    const centers=centersForView([...groups.keys()],v)
    const spread=v.layoutScale?Math.min(1,k/v.layoutScale):1
    const footprints=new Map(nodes.map(node=>[node,footprint(node)]))
    const clusters:{category:string;peers:N[];x:number;y:number;radius:number}[]=[]
    for(const [category,group] of groups){
      const peers=group.filter(node=>node.kind!=='note'),center=centers.get(category)!
      if(!peers.length)continue
      const cx=peers.reduce((sum,node)=>sum+(node.x??0)*k+v.x,0)/peers.length,cy=peers.reduce((sum,node)=>sum+(node.y??0)*k+v.y,0)/peers.length
      clusters.push({category,peers:group,x:cx,y:cy,radius:Math.max(28,Math.sqrt(peers.length)*24)*spread})
      const following=active?.place.category===category,phase=phases.get(peers[0].id)??0
      const idle=!quiet&&!warming
      const homeX=center.x+(idle?Math.sin(time*.19+phase)*7:0),homeY=center.y+(idle?Math.cos(time*.16+phase)*5:0)
      const meanWidth=peers.reduce((sum,peer)=>sum+footprints.get(peer)!.right-footprints.get(peer)!.left,0)/peers.length
      const spacing=Math.max(36*spread,(tuning.dist??64)*k,meanWidth*.85+tuning.gap*.5*spread)*(idle?1+Math.sin(time*.16+phase)*.018:1)
      for(const node of group){
        if(node===active)continue
        const x=(node.x??0)*k+v.x,y=(node.y??0)*k+v.y,p=phases.get(node.id)??0
        const index=peers.indexOf(node)
        const target=index<0?{x:cx,y:cy}:constellationRingPosition(index,peers.length,category,{...center,x:cx,y:cy},spacing)
        const cohesion=node.kind==='note'?.0025:following?.012:.025,home=following?0:.0018
        let dx=(target.x-x)*cohesion+(homeX-cx)*home,dy=(target.y-y)*cohesion+(homeY-cy)*home
        if(idle){dx+=Math.sin(time*.53+p)*.028;dy+=Math.cos(time*.43+p*1.7)*.024}
        push(node,clamp(dx,-1.4,1.4),clamp(dy,-1.4,1.4),k)
      }
    }
    // A compact group moves as a whole when two category clusters overlap.
    // This lets tangled categories untangle instead of trapping each other's labels.
    for(let i=0;i<clusters.length;i++)for(let j=i+1;j<clusters.length;j++){
      const a=clusters[i],b=clusters[j],reach=a.radius+b.radius
      let dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)
      if(d>=reach)continue
      if(d<1){const ac=centers.get(a.category)!,bc=centers.get(b.category)!;dx=bc.x-ac.x;dy=bc.y-ac.y;d=Math.hypot(dx,dy)||1}
      const magnitude=(1-Math.min(1,Math.hypot(b.x-a.x,b.y-a.y)/reach))*.75*spread
      for(const node of a.peers)push(node,-dx/d*magnitude,-dy/d*magnitude,k)
      for(const node of b.peers)push(node,dx/d*magnitude,dy/d*magnitude,k)
    }
    // Finite-range repulsion: distant categories do not react to a grabbed node.
    visitNearbyPairs(nodes, node => {
      const extent=node.radius*k+(Math.max(4,tuning.gap*.35)+Math.max(22+tuning.rep*.045,28+tuning.cross*.015))*spread/2+1
      const x=(node.x??0)*k+v.x,y=(node.y??0)*k+v.y
      return {left:x-extent,right:x+extent,top:y-extent,bottom:y+extent}
    }, (a,b,i,j)=>{
      const same=a.place.category===b.place.category
      let dx=((b.x??0)-(a.x??0))*k,dy=((b.y??0)-(a.y??0))*k,d=Math.hypot(dx,dy)
      if(d<.001){const p=(phases.get(a.id)??0)+j;dx=Math.cos(p)*.01;dy=Math.sin(p)*.01;d=.01}
      const touching=a.radius*k+b.radius*k+Math.max(4,tuning.gap*.35)*spread,reach=touching+(same?22+tuning.rep*.045:28+tuning.cross*.015)*spread
      if(d>=reach)return
      const magnitude=Math.min(2.5,(reach-d)/reach*(same?.18+tuning.rep*.0005:.22+tuning.cross*.00012)+(d<touching?(touching-d)*.22:0))
      const aw=a.fx==null?(b.fx==null?.5:1):0,bw=b.fx==null?(a.fx==null?.5:1):0
      push(a,-dx/d*magnitude*aw,-dy/d*magnitude*aw,k);push(b,dx/d*magnitude*bw,dy/d*magnitude*bw,k)
    })
    // Resolve contacts in the *next* frame, then feed the correction into
    // velocity. Never teleport the current position to separate neighbours.
    // .68 is the velocity retained by the simulation's .32 decay.
    const retained=.68
    const projected=new Map(nodes.map(node=>[node,{x:(node.fx??((node.x??0)+(node.vx??0)*retained))*k+v.x,y:(node.fy??((node.y??0)+(node.vy??0)*retained))*k+v.y}]))
    const contactBounds=(node:N)=>{const p=projected.get(node)!,f=footprints.get(node)!;return {left:p.x+f.left-2,right:p.x+f.right+2,top:p.y+f.top-2,bottom:p.y+f.bottom+2}}
    // Crowded atlases distribute contact resolution over successive ticks.
    const contactPasses=nodes.length>64?3:8
    for(let iteration=0;iteration<contactPasses;iteration++){
      for(const node of nodes){
        const p=projected.get(node)!,f=footprints.get(node)!
        if(node.fx==null)p.x=clamp(p.x,4-f.left,Math.max(4-f.left,v.width-86-f.right))
        if(node.fy==null)p.y=clamp(p.y,4-f.top,Math.max(4-f.top,v.height-4-f.bottom))
      }
      visitNearbyPairs(nodes, contactBounds, (a,b,i,j)=>{
        const fa=footprints.get(a)!,fb=footprints.get(b)!
        const pa=projected.get(a)!,pb=projected.get(b)!,ax=pa.x,ay=pa.y,bx=pb.x,by=pb.y
        const overlapX=Math.min(ax+fa.right,bx+fb.right)-Math.max(ax+fa.left,bx+fb.left)+3
        const overlapY=Math.min(ay+fa.bottom,by+fb.bottom)-Math.max(ay+fa.top,by+fb.top)+3
        if(overlapX<=0||overlapY<=0)return
        const bounds=(f:ConstellationFootprint)=>({left:4-f.left,right:v.width-82-4-f.right,top:4-f.top,bottom:v.height-4-f.bottom})
        const ba=bounds(fa),bb=bounds(fb)
        const sx=ax+(fa.left+fa.right)/2<bx+(fb.left+fb.right)/2?-1:1
        const sy=ay+(fa.top+fa.bottom)/2<by+(fb.top+fb.bottom)/2?-1:1
        const room=(p:number,low:number,high:number,direction:number,fixed:boolean)=>fixed?0:Math.max(0,direction<0?p-low:high-p)
        const xRoomA=room(ax,ba.left,ba.right,sx,a.fx!=null),xRoomB=room(bx,bb.left,bb.right,-sx,b.fx!=null)
        const yRoomA=room(ay,ba.top,ba.bottom,sy,a.fy!=null),yRoomB=room(by,bb.top,bb.bottom,-sy,b.fy!=null)
        const key=`${i}:${j}`,last=contactAxes.get(key)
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
    }
    // A stack can fill the available height even though there is space beside
    // it. After sustained pressure, let that contact slide along the other
    // axis; hold the choice long enough to escape instead of alternating.
    const activeContacts=new Set<string>()
    visitNearbyPairs(nodes, contactBounds, (a,b,i,j)=>{
      const pa=projected.get(a)!,pb=projected.get(b)!,fa=footprints.get(a)!,fb=footprints.get(b)!,key=`${i}:${j}`
      const ox=Math.min(pa.x+fa.right,pb.x+fb.right)-Math.max(pa.x+fa.left,pb.x+fb.left)
      const oy=Math.min(pa.y+fa.bottom,pb.y+fb.bottom)-Math.max(pa.y+fa.top,pb.y+fb.top)
      const pressure=ox>2&&oy>2?(blockedContacts.get(key)??0)+1:0
      if(pressure)activeContacts.add(key)
      blockedContacts.set(key,pressure)
      if(pressure>24&&(escapeAxes.get(key)?.until??0)<=tick){
        escapeAxes.set(key,{horizontal:!contactAxes.get(key),until:tick+90})
        blockedContacts.set(key,0)
      }
    })
    for(const key of blockedContacts.keys())if(!activeContacts.has(key)){blockedContacts.delete(key);contactAxes.delete(key);escapeAxes.delete(key)}
    for(const node of nodes){
      const f=footprints.get(node)!,p=projected.get(node)!,x=(node.x??0)*k+v.x,y=(node.y??0)*k+v.y
      const left=4-f.left,right=Math.max(left,v.width-82-4-f.right),top=4-f.top,bottom=Math.max(top,v.height-4-f.bottom)
      const outside=Math.max(0,left-x,x-right,top-y,y-bottom),farOutside=Math.max(0,outside-80)
      p.x=clamp(p.x,left,right);p.y=clamp(p.y,top,bottom)
      if(node.fx==null)node.vx=(p.x-x)/(k*retained)
      if(node.fy==null)node.vy=(p.y-y)/(k*retained)
      const speed=Math.hypot((node.vx??0)*k,(node.vy??0)*k),limit=warming?9:active?7:4+Math.min(8,farOutside*.03)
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
  return { force,settled:()=>{warming=false},untangle,
    orders:()=>new Map([...groups].map(([category,group])=>[category,group.filter(node=>node.kind!=='note').map(node=>node.id)])),
    follow:(node:N,dx:number,dy:number)=>{
    const k=view().k,distance=Math.hypot(dx,dy)*k
    if(!distance)return
    for(const peer of groups.get(node.place.category)||[]){
      if(peer===node)continue
      const factor=peer.kind==='note'&&peer.parentId===node.id ? .4 : .3
      push(peer,clamp(dx*k*factor,-5,5),clamp(dy*k*factor,-5,5),k)
    }
  } }
}
