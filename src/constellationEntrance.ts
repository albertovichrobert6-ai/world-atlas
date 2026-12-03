export const CONSTELLATION_ENTRANCE_DURATION = 1350
export const CONSTELLATION_ARRIVAL_DURATION = 360

// Advance normally on steady frames and keep long startup stalls from skipping the reveal.
export function constellationOpeningStep(elapsed: number) {
  return Math.min(elapsed, 50)
}

// Neighbours unfold along their links without resetting the physics.
export function constellationEntrance(now:number,bornAt:number,reducedMotion=false) {
  const progress=reducedMotion?1:Math.max(0,Math.min(1,(now-bornAt)/CONSTELLATION_ENTRANCE_DURATION))
  const ease=1-(1-progress)**3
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
    const start = Math.min(112, component++ * 28)
    plan.set(root,{delay:0})
    const queue=[root]
    for(let i=0;i<queue.length;i++){
      const parentId=queue[i],parent=plan.get(parentId)!
      for(const id of adjacent.get(parentId)??[]){
        if(plan.has(id))continue
        plan.set(id,{parentId,delay:parent.delay+1});queue.push(id)
      }
    }
    const longest = queue.reduce((depth, id) => Math.max(depth, plan.get(id)!.delay), 0)
    const spacing = Math.min(92, 540 / Math.max(1, longest))
    for (const id of queue) {
      const step = plan.get(id)!
      step.delay = start + step.delay * spacing
    }
  }
  return plan
}

export function constellationEntrancePoint(target:{x:number;y:number},origin:{x:number;y:number},spread:number){
  return {x:origin.x+(target.x-origin.x)*spread,y:origin.y+(target.y-origin.y)*spread}
}

/** Category transfers use a short local fade. */
export function constellationArrival(now:number,startedAt:number,reducedMotion=false) {
  const progress=reducedMotion?1:Math.max(0,Math.min(1,(now-startedAt)/CONSTELLATION_ARRIVAL_DURATION))
  return progress*progress*(3-2*progress)
}
