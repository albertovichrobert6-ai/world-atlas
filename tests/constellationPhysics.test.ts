import test from 'node:test'
import assert from 'node:assert/strict'
import { forceLink, forceSimulation, type SimulationLinkDatum } from 'd3'
import { constellationCenters, constellationEdges, constellationForce, resizeConstellation, type ConstellationBody, type ConstellationView } from '../src/constellationPhysics.ts'
import { constellationEntrance } from '../src/constellationEntrance.ts'

type Node=ConstellationBody
type Link=SimulationLinkDatum<Node>&{category:string}
function scene(count=42,categories=['a','b','c','d','e']) {
  const view:ConstellationView={width:1440,height:430,k:1,x:0,y:0}
  const centers=constellationCenters(categories,view.width,view.height)
  const nodes:Node[]=Array.from({length:count},(_,index)=>{
    const category=categories[index%categories.length],center=centers.get(category)!,i=Math.floor(index/categories.length)
    return {id:`node-${index}`,place:{category},radius:9,x:center.x+(i%3-1)*70,y:center.y+(Math.floor(i/3)-1)*56}
  })
  let now=0,drag:Node|null=null
  const footprint=(node:Node)=>({left:-Math.max(34,node.radius*view.k+4),right:Math.max(34,node.radius*view.k+4),top:-node.radius*view.k-7,bottom:node.radius*view.k+23})
  const layout=constellationForce<Node,Link>(nodes,{gap:14,rep:120,cross:900},()=>view,()=>drag,footprint,false,()=>now)
  const links=constellationEdges(nodes)
  const simulation=forceSimulation(nodes).force('link',forceLink<Node,Link>(links).id(node=>node.id).distance(()=>Math.max(68,78/view.k)).strength(.08).iterations(2)).force('layout',layout.force).velocityDecay(.32).alpha(.45).alphaTarget(.14).alphaDecay(.035).stop()
  const step=(count:number)=>{for(let i=0;i<count;i++){now+=1000/60;simulation.tick()}}
  return {nodes,view,layout,simulation,footprint,step,drag:(node:Node|null)=>{drag=node}}
}
function assertUsable(s:ReturnType<typeof scene>) {
  const {nodes,view,footprint}=s
  for(const node of nodes){
    const x=node.x!*view.k+view.x,y=node.y!*view.k+view.y,f=footprint(node)
    assert.ok(Number.isFinite(x)&&Number.isFinite(y),'Coordinates stay finite')
    assert.ok(x+f.left>=-5&&x+f.right<=view.width-82+5,`${node.id} stays inside horizontal bounds`)
    assert.ok(y+f.top>=-5&&y+f.bottom<=view.height+5,`${node.id} stays inside vertical bounds: ${y+f.top}, ${y+f.bottom}`)
  }
  let severe=0;const overlaps:unknown[]=[]
  for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){
    const a=nodes[i],b=nodes[j],fa=footprint(a),fb=footprint(b),k=view.k
    const x=Math.min(a.x!*k+fa.right,b.x!*k+fb.right)-Math.max(a.x!*k+fa.left,b.x!*k+fb.left)
    const y=Math.min(a.y!*k+fa.bottom,b.y!*k+fb.bottom)-Math.max(a.y!*k+fa.top,b.y!*k+fb.top)
    // The footprint includes a 4px gutter on each side; retain at least 2px
    // between the actual captions even under spring pressure.
    if(x>6&&y>6){severe++;overlaps.push([a.id,b.id,x,y])}
  }
  assert.equal(severe,0,'Labels keep a readable distance '+JSON.stringify(overlaps))
}

test('category links form closed rings with no cross-category edges',()=>{
  const s=scene(),edges=constellationEdges(s.nodes),byId=new Map(s.nodes.map(node=>[node.id,node]))
  assert.equal(edges.length,42)
  for(const node of s.nodes)assert.equal(edges.filter(edge=>edge.source===node.id||edge.target===node.id).length,2)
  for(const edge of edges)assert.equal(byId.get(edge.source)!.place.category,byId.get(edge.target)!.place.category)
  for(const category of ['a','b','c','d','e']){
    const group=s.nodes.filter(node=>node.place.category===category),seen=new Set([group[0].id])
    for(let i=0;i<group.length;i++)for(const edge of edges)if(seen.has(edge.source)||seen.has(edge.target)){seen.add(edge.source);seen.add(edge.target)}
    assert.ok(group.every(node=>seen.has(node.id)))
  }
})

test('changing the first country category does not reorder unrelated category centers',()=>{
  const first=constellationCenters(['a','b','c'],1440,430)
  const reordered=constellationCenters(['c','a','b'],1440,430)
  for(const category of ['a','b','c'])assert.deepEqual(reordered.get(category),first.get(category))
})

test('resizing during local emergence carries the entrance anchor with its country',()=>{
  const s=scene(10,['a','b'])
  const node=s.nodes[0]
  node.entranceOrigin={x:node.x!-15,y:node.y!-8}
  const anchor:Node={id:'anchor',radius:node.radius,place:node.place,x:node.entranceOrigin.x,y:node.entranceOrigin.y}
  resizeConstellation([...s.nodes,anchor],s.view,{...s.view,height:800})
  assert.deepEqual(node.entranceOrigin,{x:anchor.x!,y:anchor.y!})
})
test('settled bubbles remain gently animated without collapsing into boundary rows',()=>{
  const s=scene();s.step(400);s.layout.settled();s.step(1600);assertUsable(s)
  const before=s.nodes.map(node=>({x:node.x!,y:node.y!}));s.step(90)
  const distances=s.nodes.map((node,index)=>Math.hypot(node.x!-before[index].x,node.y!-before[index].y))
  assert.ok(distances.filter(distance=>distance>.1).length>30,'Most nodes keep moving after the initial cooling period')
  assert.ok(Math.max(...distances)<35,'Idle animation stays calm')
  assert.ok(s.simulation.alpha()>.1)
})
test('local collisions separate a completely overlapping starting layout',()=>{
  const s=scene(20);s.nodes.forEach(node=>{node.x=650;node.y=200;node.vx=0;node.vy=0});s.step(1600);assertUsable(s)
})
test('zoomed layouts resolve back into the visible viewport with readable spacing',()=>{
  const s=scene();s.step(400);s.layout.settled()
  s.view.k=2.3;s.view.x=-500;s.view.y=-170;(s.simulation.force('link') as ReturnType<typeof forceLink<Node,Link>>).distance(()=>Math.max(68,78/s.view.k));s.step(1500);assertUsable(s)
  s.view.k=.4;s.view.x=100;s.view.y=75;(s.simulation.force('link') as ReturnType<typeof forceLink<Node,Link>>).distance(()=>Math.max(68,78/s.view.k));s.step(1500);assertUsable(s)
})
test('drag following affects the grabbed category and leaves distant categories alone',()=>{
  const a=scene(12,['a','b']),b=scene(12,['a','b']);a.step(500);b.step(500)
  const node=a.nodes[0];a.drag(node)
  node.fx=node.x!+30;node.fy=node.y!+20
  a.layout.follow(node,30,20)
  const peers=a.nodes.filter(peer=>peer!==node&&peer.place.category===node.place.category)
  assert.ok(peers.every(peer=>Math.hypot(peer.vx!,peer.vy!)>1))
  a.step(1);b.step(1)
  for(let index=0;index<a.nodes.length;index++){
    if(a.nodes[index].place.category===node.place.category)continue
    assert.ok(Math.hypot(a.nodes[index].x!-b.nodes[index].x!,a.nodes[index].y!-b.nodes[index].y!)<1e-8,'Distant groups receive no drag impulse')
  }
})
test('repeated short and full panel sizes preserve finite positions and label spacing',()=>{
  const s=scene();s.step(300);s.layout.settled()
  for(const height of [190,800,190,600,200,430]){
    resizeConstellation(s.nodes,s.view,{...s.view,height})
    s.view.height=height;s.step(800);assertUsable(s)
  }
})


test('circular groups form gradually and grow as countries are added',()=>{
  const small=scene(10,['round']),large=scene(16,['round'])
  for(const s of [small,large]){s.step(400);s.layout.settled();s.step(600);assertUsable(s)}
  const radii=(s:ReturnType<typeof scene>)=>{const x=s.nodes.reduce((sum,n)=>sum+n.x!,0)/s.nodes.length,y=s.nodes.reduce((sum,n)=>sum+n.y!,0)/s.nodes.length;return s.nodes.map(n=>Math.hypot(n.x!-x,n.y!-y))}
  const a=radii(small),b=radii(large),mean=a.reduce((sum,r)=>sum+r,0)/a.length
  const deviation=Math.sqrt(a.reduce((sum,r)=>sum+(r-mean)**2,0)/a.length)
  assert.ok(deviation/mean<.25,'A category relaxes into a rounded shape')
  assert.ok(b.reduce((sum,r)=>sum+r,0)/b.length>mean*1.2,'Adding peers expands the category ring')
})

test('single and paired countries do not create duplicate or self links',()=>{
  const s=scene(2,['pair']);assert.equal(constellationEdges(s.nodes).length,1)
  assert.equal(constellationEdges(s.nodes.slice(0,1)).length,0)
})

test('crowded contacts remain calm frame by frame in compact and expanded panels',()=>{
  const s=scene();s.step(500);s.layout.settled()
  for(const height of [190,430,800,190]){
    resizeConstellation(s.nodes,s.view,{...s.view,height});s.view.height=height;s.step(1300)
    let before=s.nodes.map(n=>({x:n.x!,y:n.y!})),velocity=s.nodes.map(()=>({x:0,y:0}))
    const accelerations:number[]=[],speeds:number[]=[]
    for(let frame=0;frame<120;frame++){
      s.step(1)
      s.nodes.forEach((n,i)=>{
        const dx=n.x!-before[i].x,dy=n.y!-before[i].y
        if(frame)accelerations.push(Math.hypot(dx-velocity[i].x,dy-velocity[i].y))
        speeds.push(Math.hypot(dx,dy));velocity[i]={x:dx,y:dy};before[i]={x:n.x!,y:n.y!}
      })
    }
    accelerations.sort((a,b)=>a-b)
    assert.ok(accelerations[Math.floor(accelerations.length*.99)]<.15,`No frame-to-frame contact jitter at height ${height}: ${accelerations[Math.floor(accelerations.length*.99)]}`)
    assert.ok(Math.max(...speeds)<1,`Idle steps stay below a pixel at height ${height}`)
    assertUsable(s)
  }
})

test('opening grows and fades in monotonically without overshoot and respects reduced motion',()=>{
  let previous=constellationEntrance(100,200)
  assert.equal(previous.opacity,0)
  for(let now=200;now<=2700;now+=10){
    const next=constellationEntrance(now,200)
    assert.ok(next.opacity>=previous.opacity&&next.spread>=previous.spread&&next.size>=previous.size)
    assert.ok(next.opacity<=1&&next.spread<=1&&next.size<=1)
    previous=next
  }
  assert.deepEqual(constellationEntrance(2700,200),{progress:1,opacity:1,spread:1,size:1,labelOpacity:1})
  assert.ok(constellationEntrance(200,200).spread<.05,'Starts as a small central cluster')
  assert.equal(constellationEntrance(800,200).labelOpacity,0,'Captions wait until the cluster has room')
  assert.equal(constellationEntrance(0,-Infinity).progress,1,'Returning to an existing layout skips the opening')
  assert.equal(constellationEntrance(0,Infinity).opacity,0,'A hidden panel waits before starting')
  assert.equal(constellationEntrance(0,200,true).progress,1)
})

test('a newly added neighbour emerges locally in under a second without overshoot',()=>{
  let previous=constellationEntrance(200,200,false,true)
  assert.equal(previous.opacity,0)
  assert.equal(previous.size,.82)
  for(let now=210;now<=1050;now+=10){
    const next=constellationEntrance(now,200,false,true)
    assert.ok(next.opacity>=previous.opacity&&next.spread>=previous.spread&&next.size>=previous.size)
    assert.ok(next.spread<=1&&next.size<=1)
    previous=next
  }
  assert.equal(previous.progress,1)
  assert.equal(previous.labelOpacity,1)
  assert.equal(constellationEntrance(200,200,true,true).size,1)
})
