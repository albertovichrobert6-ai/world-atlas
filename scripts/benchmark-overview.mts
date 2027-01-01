// node --import tsx scripts/benchmark-overview.mts
// Fixed clock and positions make it possible to compare the same motion on
// different revisions. This measures simulation CPU time, not renderer FPS.
import { forceLink, forceSimulation } from 'd3'
import { constellationEdges, constellationForce, type ConstellationBody } from '../src/constellationPhysics.ts'

function measure(count:number) {
  const view = {width:1440,height:430,k:1,x:0,y:0}
  const nodes:ConstellationBody[] = Array.from({length:count}, (_,i) => ({
    id:`node-${i}`, place:{category:'abcde'[i%5]}, radius:9, x:i*83%1400, y:i*53%415,
  }))
  let time = 0
  const layout = constellationForce(nodes,{gap:14,rep:120,cross:900},()=>view,()=>null,
    ()=>({left:-34,right:34,top:-16,bottom:32}),false,()=>time)
  const edges = constellationEdges(nodes)
  const link = forceLink<ConstellationBody,typeof edges[number]>(edges).id(node=>node.id)
    .distance(78).strength(.08).iterations(2)
  const simulation = forceSimulation(nodes).force('link',link).force('layout',layout.force)
    .velocityDecay(.32).alpha(.45).alphaTarget(.14).alphaDecay(.035).stop()
  const start = performance.now()
  simulation.tick(15)
  const opening = performance.now()-start
  layout.rebase()
  layout.settled()
  const ticks = Array.from({length:100},()=>{
    const before = performance.now()
    time += 1000/60
    simulation.tick()
    if(layout.untangle(edges))link.links(edges)
    return performance.now()-before
  })
  return {opening,ticks}
}

function percentile(samples:number[], p:number) {
  samples.sort((a,b)=>a-b)
  return samples[Math.floor(samples.length*p)].toFixed(3)
}

for (const count of [154,240]) {
  const runs = Array.from({length:10},()=>measure(count)).slice(2)
  const ticks = runs.flatMap(run=>run.ticks)
  console.log({count, warmup15Ms:percentile(runs.map(run=>run.opening),.5),
    tickMedianMs:percentile(ticks,.5), tickP95Ms:percentile(ticks,.95)})
}
