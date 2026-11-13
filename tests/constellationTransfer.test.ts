import test from 'node:test'
import assert from 'node:assert/strict'
import { forceLink, forceSimulation, type SimulationLinkDatum } from 'd3'
import { constellationCenters, constellationEdges, constellationForce, constellationRingPosition, type ConstellationBody, type ConstellationView } from '../src/constellationPhysics.ts'
import { reconcileConstellation } from '../src/constellationReconcile.ts'
import { constellationArrival } from '../src/constellationEntrance.ts'

type Node = ConstellationBody
type Link = SimulationLinkDatum<Node> & { category: string }
function scene(height: number, k = .45) {
  const view: ConstellationView = { width: 1440, height, k, x: 0, y: 0, layoutScale: .45 }
  const centers = constellationCenters(['a', 'b', 'c', 'd', 'e'], view.width, height)
  const nodes: Node[] = [...centers].flatMap(([category, center]) => Array.from({ length: 8 }, (_, index) => {
    const p = constellationRingPosition(index, 8, category, center, 70)
    return { id: `${category}-${index}`, place: { category }, radius: 7, x: p.x / k, y: p.y / k, vx: 0, vy: 0 }
  }))
  const footprint = (node: Node) => {
    const spread = Math.min(1, Math.sqrt(view.k / .45))
    return { left: -28 * spread, right: 28 * spread, top: -8 * spread, bottom: 20 * spread }
  }
  let now = 0
  const build = (bodies: Node[]) => {
    const layout = constellationForce<Node, Link>(bodies, { gap: 14, rep: 120, cross: 900 }, () => view, () => null, footprint, false, () => now)
    const links = constellationEdges(bodies)
    const link = forceLink<Node, Link>(links).id(node => node.id).distance(70 / k).strength(.045).iterations(2)
    const simulation = forceSimulation(bodies).force('link', link).force('layout', layout.force).velocityDecay(.32).alpha(.14).alphaTarget(.14).stop()
    const step = (count: number) => { for (let i = 0; i < count; i++) { now += 1000 / 60; simulation.tick(); if (layout.untangle(links)) link.links(links) } }
    return { layout, simulation, links, step }
  }
  const initial = build(nodes)
  initial.step(350)
  initial.layout.settled()
  initial.step(180)
  return { nodes, view, footprint, build, ...initial }
}

test('category changes attach locally and preserve every other node position and ring order', () => {
  for (const height of [114, 190, 430, 800]) for (const k of [.08, .45, 1.4]) {
    const s = scene(height, k), orders = s.layout.orders()
    const moved = s.nodes[0]
    const before = new Map(s.nodes.map(node => [node.id, { x: node.x, y: node.y, vx: node.vx, vy: node.vy }]))
    moved.place = { category: 'e' }
    const peers = s.nodes.filter(node => node !== moved && node.place.category === 'e')
    const next = reconcileConstellation(s.nodes, orders, new Set([moved.id]), s.view, s.footprint)
    for (const node of next.filter(node => node !== moved)) {
      assert.deepEqual({ x: node.x, y: node.y, vx: node.vx, vy: node.vy }, before.get(node.id), 'Only the arriving country is repositioned')
    }
    for (const category of ['b', 'c', 'd', 'e']) assert.deepEqual(next.filter(node => node !== moved && node.place.category === category).map(node => node.id), orders.get(category))
    assert.equal(moved.vx, 0); assert.equal(moved.vy, 0)
    const nearest = Math.min(...peers.map(peer => Math.hypot(moved.x! - peer.x!, moved.y! - peer.y!) * k))
    assert.ok(nearest < 115, `${height}/${k}: the country joins its destination locally, distance ${nearest}`)
    for (const edge of constellationEdges(next)) {
      const a = next.find(node => node.id === edge.source)!, b = next.find(node => node.id === edge.target)!
      assert.equal(a.place.category, b.place.category)
    }
    s.simulation.stop()
  }
})

test('incoming links stay short and unrelated groups receive no transfer impulse', () => {
  const s = scene(430), orders = s.layout.orders(), moved = s.nodes[0]
  moved.place = { category: 'd' }
  const next = reconcileConstellation(s.nodes, orders, new Set([moved.id]), s.view, s.footprint)
  const active = s.build(next)
  active.layout.settled()
  for (const edge of active.links.filter(edge => edge.source === moved || edge.target === moved)) {
    const a = edge.source as Node, b = edge.target as Node
    assert.ok(Math.hypot(a.x! - b.x!, a.y! - b.y!) * s.view.k < 200, 'A transfer never creates a spring across other groups')
  }
  const before = new Map(next.map(node => [node.id, { x: node.x!, y: node.y! }]))
  active.step(1)
  for (const node of next.filter(node => ['b', 'c', 'e'].includes(node.place.category))) {
    const old = before.get(node.id)!
    assert.ok(Math.hypot(node.x! - old.x, node.y! - old.y) * s.view.k < 4, 'An unrelated group receives no large impulse')
  }
  active.step(500)
  assert.ok(next.every(node => Number.isFinite(node.x) && Number.isFinite(node.y)))
  active.simulation.stop(); s.simulation.stop()
})

test('rapid category changes and empty or newly created categories retain every country once', () => {
  const s = scene(190)
  let nodes = s.nodes, orders = s.layout.orders()
  const moved = nodes[0]
  for (const category of ['b', 'e', 'c', 'new', 'a', 'd', 'e', 'new']) {
    moved.place = { category }
    nodes = reconcileConstellation(nodes, orders, new Set([moved.id]), s.view, s.footprint)
    assert.equal(new Set(nodes.map(node => node.id)).size, 40)
    assert.ok(nodes.every(node => Number.isFinite(node.x) && Number.isFinite(node.y)))
    const next = s.build(nodes)
    next.layout.settled(); next.step(3)
    orders = next.layout.orders()
    next.simulation.stop()
  }
  s.simulation.stop()
})

test('a local arrival fades monotonically without replaying the long startup reveal', () => {
  const values = [0, 40, 80, 160, 240, 360, 500].map(time => constellationArrival(1000 + time, 1000))
  assert.equal(values[0], 0)
  assert.equal(values[5], 1)
  assert.ok(values.every((value, index) => value >= 0 && value <= 1 && (!index || value >= values[index - 1])))
  assert.equal(constellationArrival(1000, 1000, true), 1)
})
