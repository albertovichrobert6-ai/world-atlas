import test from 'node:test'
import assert from 'node:assert/strict'
import { forceLink, forceSimulation, type SimulationLinkDatum } from 'd3'
import { constellationCenters, constellationEdges, constellationForce, constellationStartPosition, resizeConstellation, type ConstellationBody, type ConstellationView } from '../src/constellationPhysics.ts'
import { constellationEntrance, CONSTELLATION_ENTRANCE_DURATION } from '../src/constellationEntrance.ts'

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
  const footprint=(node:Node)=>{
    const spread=view.layoutScale?Math.min(1,view.k/view.layoutScale):1
    return {left:-Math.max(34*spread,node.radius*view.k+4),right:Math.max(34*spread,node.radius*view.k+4),top:-node.radius*view.k-7*spread,bottom:node.radius*view.k+23*spread}
  }
  const layout=constellationForce<Node,Link>(nodes,{gap:14,rep:120,cross:900},()=>view,()=>drag,footprint,false,()=>now)
  const links=constellationEdges(nodes)
  const simulation=forceSimulation(nodes).force('link',forceLink<Node,Link>(links).id(node=>node.id).distance(()=>Math.max(68,78/view.k)).strength(.08).iterations(2)).force('layout',layout.force).velocityDecay(.32).alpha(.45).alphaTarget(.14).alphaDecay(.035).stop()
  const step=(count:number)=>{for(let i=0;i<count;i++){now+=1000/60;simulation.tick();if(layout.untangle(links))(simulation.force('link') as ReturnType<typeof forceLink<Node,Link>>).links(links)}}
  return {nodes,view,layout,simulation,footprint,step,drag:(node:Node|null)=>{drag=node}}
}

function countCrossings(s:ReturnType<typeof scene>) {
  const links=(s.simulation.force('link') as ReturnType<typeof forceLink<Node,Link>>).links()
  const orientation=(a:Node,b:Node,c:Node)=>(b.x!-a.x!)*(c.y!-a.y!)-(b.y!-a.y!)*(c.x!-a.x!)
  let crossings=0
  for(let i=0;i<links.length;i++)for(let j=i+1;j<links.length;j++){
    const a=links[i],b=links[j]
    if(a.category!==b.category||a.source===b.source||a.source===b.target||a.target===b.source||a.target===b.target)continue
    const p=a.source as Node,q=a.target as Node,r=b.source as Node,t=b.target as Node
    if(orientation(p,q,r)*orientation(p,q,t)<-1e-6&&orientation(r,t,p)*orientation(r,t,q)<-1e-6)crossings++
  }
  return crossings
}
function assertUsable(s:ReturnType<typeof scene>) {
  const {nodes,view,footprint}=s
  for(const node of nodes){
    const x=node.x!*view.k+view.x,y=node.y!*view.k+view.y,f=footprint(node)
    assert.ok(Number.isFinite(x)&&Number.isFinite(y),'Coordinates stay finite')
    assert.ok(x+f.left>=-5&&x+f.right<=view.width+5,`${node.id} stays inside horizontal bounds`)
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

test('category centers move continuously when the panel crosses its compact height',()=>{
  const categories=['a','b','c','d','e']
  for(let height=190;height<330;height++){
    const before=constellationCenters(categories,1440,height),after=constellationCenters(categories,1440,height+1)
    for(const category of categories){
      const a=before.get(category)!,b=after.get(category)!
      assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<12,'A one-pixel resize never teleports a group')
    }
  }
})

test('short panels give densely populated categories a larger share of the horizontal space',()=>{
  const groups = new Map([['a',102],['b',35],['c',24],['d',7]])
  const centers = constellationCenters([...groups.keys()],1440,170,groups)
  const thick = centers.get('a')!, thin = centers.get('d')!
  assert.ok(thick.width > 1440 * .55)
  assert.ok(thin.x - thin.width / 2 > thick.x + thick.width / 2)
  assert.ok(thin.x + thin.width / 2 <= 1440 + .01)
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
test('releasing a node past the usable text margin eases it back without snapping',()=>{
  const s=scene(14,['a','b'])
  s.step(180);s.layout.settled()
  const node=s.nodes[0]
  s.drag(node)
  s.layout.beginPull(node)
  node.fx=s.view.width-5
  node.fy=s.view.height-5
  s.step(10)
  assert.equal(node.x,node.fx)
  s.layout.endPull()
  s.drag(null)
  node.fx=node.fy=null
  s.step(1)
  assert.ok(node.x!>s.view.width-20 && node.y!>s.view.height-20)
  s.step(600)
  assertUsable(s)
})

test('the nearest spokes pull first and the next neighbours follow without tugging other groups',()=>{
  const a=scene(28,['a','b']),b=scene(28,['a','b']);a.step(500);b.step(500)
  const node=a.nodes[0],control=b.nodes[0]
  a.drag(node)
  b.drag(control)
  a.layout.beginPull(node)
  const spokes=a.layout.pullSpokes()
  assert.equal(spokes.length,12)
  assert.ok(spokes.every(peer=>peer!==node&&peer.place.category===node.place.category))
  node.fx=control.fx=node.x!+65
  node.fy=control.fy=node.y!-28
  const distances=()=>spokes.map(peer=>{
    const other=b.nodes.find(candidate=>candidate.id===peer.id)!
    return Math.hypot(peer.x!-other.x!,peer.y!-other.y!)
  })
  a.step(1);b.step(1)
  const first=distances()
  assert.ok(first.slice(0,3).some(distance=>distance>1))
  assert.ok(Math.max(...first.slice(0,3))>Math.max(...first.slice(6)))
  a.step(5);b.step(5)
  assert.ok(distances().slice(6).some((distance,index)=>distance>first[index+6]+.5))
  for(let index=0;index<a.nodes.length;index++){
    if(a.nodes[index].place.category===node.place.category)continue
    assert.ok(Math.hypot(a.nodes[index].x!-b.nodes[index].x!,a.nodes[index].y!-b.nodes[index].y!)<.5,'Distant groups receive no drag impulse')
  }
  a.layout.endPull()
  assert.equal(a.layout.pullSpokes().length,0)
})
test('repeated short and full panel sizes preserve finite positions and label spacing',()=>{
  const s=scene();s.step(300);s.layout.settled()
  for(const height of [190,800,190,600,200,430]){
    resizeConstellation(s.nodes,s.view,{...s.view,height})
    s.view.height=height;s.step(800);assertUsable(s)
  }
})

test('persistent crossed links reconnect without moving or pinning the countries',()=>{
  const s=scene();s.step(500);s.layout.settled()
  const group=s.nodes.filter(node=>node.place.category==='a')
  const first={x:group[1].x,y:group[1].y}
  group[1].x=group[4].x;group[1].y=group[4].y
  group[4].x=first.x;group[4].y=first.y
  assert.ok(countCrossings(s)>0)
  s.drag(group[0]);s.step(60)
  assert.ok(countCrossings(s)>0,'Dragging leaves the current links attached')
  s.drag(null)
  const linkForce=s.simulation.force('link') as ReturnType<typeof forceLink<Node,Link>>
  let reconnected=false
  for(let frame=0;frame<60;frame++){
    s.simulation.tick()
    const positions=s.nodes.map(node=>({x:node.x,y:node.y}))
    if(s.layout.untangle(linkForce.links())){
      assert.deepEqual(s.nodes.map(node=>({x:node.x,y:node.y})),positions,'Reconnecting links never teleports a country')
      linkForce.links(linkForce.links())
      reconnected=true
    }
  }
  assert.ok(reconnected)
  assert.equal(countCrossings(s),0)
  for(const node of s.nodes)assert.ok(node.fx==null&&node.fy==null)
  const edges=(s.simulation.force('link') as ReturnType<typeof forceLink<Node,Link>>).links()
  for(const node of s.nodes)assert.equal(edges.filter(edge=>edge.source===node||edge.target===node).length,2,'The repair preserves a closed category ring')
})

test('large layouts assign groups to the full height and width instead of a central ring',()=>{
  const groups=new Map([['a',102],['b',35],['c',24],['d',7]])
  const regions=[...constellationCenters([...groups.keys()],1440,780,groups).values()]
  assert.ok(regions.some(region=>region.y+region.height/2>=779))
  assert.ok(regions.some(region=>region.y-region.height/2<1))
  assert.ok(regions.some(region=>region.x+region.width/2>=1439))
  assert.ok(regions.some(region=>region.x-region.width/2<1))
  assert.ok(regions[0].width>720)
})

test('followers bend and change vertical direction after a diagonal reversal',()=>{
  const s=scene(14,['a'])
  s.step(480);s.layout.settled()
  const node=s.nodes[0],start={x:node.x!,y:node.y!}
  s.drag(node)
  s.layout.beginPull(node)
  const peers=s.layout.pullSpokes().slice(0,6)
  node.fx=start.x+140
  node.fy=start.y-150
  s.step(24)
  const up=peers.map(peer=>({x:peer.x!,y:peer.y!}))
  node.fx=start.x+195
  node.fy=start.y+180
  s.step(25)
  const movements=peers.map((peer,index)=>({x:peer.x!-up[index].x,y:peer.y!-up[index].y}))
  assert.ok(movements.filter(move=>move.y>24).length>=4)
  assert.ok(movements.some(move=>Math.abs(move.x)>18))
  assert.ok(Math.max(...movements.map(move=>move.y))-Math.min(...movements.map(move=>move.y))>14)
})

test('single and paired countries do not create duplicate or self links',()=>{
  const s=scene(2,['pair']);assert.equal(constellationEdges(s.nodes).length,1)
  assert.equal(constellationEdges(s.nodes.slice(0,1)).length,0)
})

test('crowded groups start in spaced rows across the available height and expand on resize',()=>{
  const count=105,width=920,height=130
  const compact:ConstellationView={width,height,k:1,x:0,y:0}
  const tall={...compact,height:340}
  const center=constellationCenters(['a'],width,height).get('a')!
  const nodes=Array.from({length:count},(_,index)=>{
    const id=`node-${index}`
    return {id,place:{category:'a'},radius:4,...constellationStartPosition(id,index,count,'a',center,40)}
  })
  const span=()=>Math.max(...nodes.map(node=>node.y))-Math.min(...nodes.map(node=>node.y))
  assert.ok(span()>height*.7)
  assert.ok(nodes.some(node=>node.x<width*.1&&node.y<height*.2))
  assert.ok(nodes.some(node=>node.x>width*.9&&node.y>height*.8))
  resizeConstellation(nodes,compact,tall)
  assert.ok(span()>tall.height*.7)
})

test('crowded contacts remain calm frame by frame in compact and expanded panels',()=>{
  const s=scene();s.step(500);s.layout.settled()
  for(const height of [190,430,800,190]){
    resizeConstellation(s.nodes,s.view,{...s.view,height});s.view.height=height;s.layout.rebase();s.step(1300)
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
  assert.equal(constellationEntrance(200+CONSTELLATION_ENTRANCE_DURATION*.25,200).labelOpacity,0,'Captions wait until the cluster has room')
  assert.equal(constellationEntrance(0,-Infinity).progress,1,'Returning to an existing layout skips the opening')
  assert.equal(constellationEntrance(0,Infinity).opacity,0,'A hidden panel waits before starting')
  assert.equal(constellationEntrance(0,200,true).progress,1)
})

test('the startup reveal keeps bubble sizes constant and completed nodes fully visible',()=>{
  for(let now=200;now<=2700;now+=50)assert.equal(constellationEntrance(now,200).size,1)
  assert.equal(constellationEntrance(200,-Infinity).opacity,1)
  assert.equal(constellationEntrance(200,-Infinity).spread,1)
})
