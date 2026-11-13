// Neighbours unfold along their links. This is presentation only, never a
// physics reset: zooming and dragging keep using the live settled simulation.
export function constellationEntrance(now:number,bornAt:number,reducedMotion=false) {
  const progress=reducedMotion?1:Math.max(0,Math.min(1,(now-bornAt)/2300))
  const ease=progress*progress*(3-2*progress)
  const visible=Math.min(1,progress/.18),caption=Math.max(0,Math.min(1,(progress-.32)/.32))
  return {progress,opacity:visible*visible*(3-2*visible),spread:ease,size:1,labelOpacity:caption*caption*(3-2*caption)}
}

/** Traverse real links: every new bubble unfolds from an already visible neighbour. */
export function constellationEntrancePlan(ids:string[],edges:{source:string;target:string}[]) {
  const adjacent=new Map(ids.map(id=>[id,[] as string[]]))
  for(const edge of edges){adjacent.get(edge.source)?.push(edge.target);adjacent.get(edge.target)?.push(edge.source)}
  const plan=new Map<string,{parentId?:string;delay:number}>()
  let component=0
  for(const root of ids){
    if(plan.has(root))continue
    plan.set(root,{delay:component++*140})
    const queue=[root]
    for(let i=0;i<queue.length;i++){
      const parentId=queue[i],parent=plan.get(parentId)!
      for(const id of adjacent.get(parentId)??[]){
        if(plan.has(id))continue
        plan.set(id,{parentId,delay:parent.delay+290});queue.push(id)
      }
    }
  }
  return plan
}

export function constellationEntrancePoint(target:{x:number;y:number},origin:{x:number;y:number},spread:number){
  return {x:origin.x+(target.x-origin.x)*spread,y:origin.y+(target.y-origin.y)*spread}
}

/** Category transfers use a short local fade. */
export function constellationArrival(now:number,startedAt:number,reducedMotion=false) {
  const progress=reducedMotion?1:Math.max(0,Math.min(1,(now-startedAt)/360))
  return progress*progress*(3-2*progress)
}
