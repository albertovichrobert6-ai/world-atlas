import { constellationCenters, type ConstellationBody, type ConstellationFootprint, type ConstellationView } from './constellationPhysics'

type Point = { x: number; y: number }

/** Preserve settled rings and attach arrivals in a nearby free gap. */
export function reconcileConstellation<N extends ConstellationBody>(
  nodes: N[], previousOrders: ReadonlyMap<string, readonly string[]>, arrivals: ReadonlySet<string>,
  view: ConstellationView, footprint: (node: N) => ConstellationFootprint,
): N[] {
  const groups = new Map<string, N[]>()
  for (const node of nodes) {
    const group = groups.get(node.place.category) || []
    group.push(node)
    groups.set(node.place.category, group)
  }
  const k = Math.max(.03, view.k)
  const screen = (node: N): Point => ({ x: (node.x ?? 0) * k + view.x, y: (node.y ?? 0) * k + view.y })
  const footprints = new Map(nodes.map(node => [node, footprint(node)]))
  const placed = nodes.filter(node => !arrivals.has(node.id))
  const populations = new Map([...groups].map(([category, group]) => [category, group.length]))
  const centers = constellationCenters([...groups.keys()], view.width, view.height, populations)
  const spread = view.layoutScale ? Math.min(1, k / view.layoutScale) : 1
  const middle = { x: view.width / 2, y: view.height / 2 }
  const ordered: N[] = []

  for (const [category, group] of groups) {
    const byId = new Map(group.filter(node => !arrivals.has(node.id)).map(node => [node.id, node]))
    const ring = (previousOrders.get(category) || []).flatMap(id => byId.has(id) ? [byId.get(id)!] : [])
    const included = new Set(ring.map(node => node.id))
    ring.push(...group.filter(node => !arrivals.has(node.id) && !included.has(node.id)))
    for (const node of group.filter(node => arrivals.has(node.id))) {
      const f = footprints.get(node)!
      const left = 4 - f.left, right = Math.max(left, view.width - 4 - f.right)
      const top = 4 - f.top, bottom = Math.max(top, view.height - 4 - f.bottom)
      const bound = (point: Point): Point => ({ x: Math.max(left, Math.min(right, point.x)), y: Math.max(top, Math.min(bottom, point.y)) })
      const points = ring.map(screen)
      const center = centers.get(category)!
      const home = { x: middle.x + (center.x - middle.x) * spread, y: middle.y + (center.y - middle.y) * spread }
      const centroid = points.length ? {
        x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
        y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
      } : home
      const candidates: Point[] = []
      if (!ring.length) {
        candidates.push(home)
        for (const radius of [32, 64, 96]) for (let step = 0; step < 12; step++) {
          const angle = step * Math.PI / 6
          candidates.push({ x: home.x + Math.cos(angle) * radius, y: home.y + Math.sin(angle) * radius })
        }
      }
      ring.forEach((peer, index) => {
        const p = points[index], next = points[(index + 1) % points.length], pf = footprints.get(peer)!
        candidates.push(
          { x: p.x + pf.left - f.right - 6, y: p.y },
          { x: p.x + pf.right - f.left + 6, y: p.y },
          { x: p.x, y: p.y + pf.top - f.bottom - 6 },
          { x: p.x, y: p.y + pf.bottom - f.top + 6 },
        )
        if (ring.length < 2) return
        const midpoint = { x: (p.x + next.x) / 2, y: (p.y + next.y) / 2 }
        let dx = midpoint.x - centroid.x, dy = midpoint.y - centroid.y
        if (Math.hypot(dx, dy) < 1) { dx = next.y - p.y; dy = p.x - next.x }
        const distance = Math.hypot(dx, dy) || 1
        const offset = Math.max(16, (f.bottom - f.top) * .7)
        for (const amount of [0, offset, -offset, offset * 1.6]) candidates.push({ x: midpoint.x + dx / distance * amount, y: midpoint.y + dy / distance * amount })
      })
      let best = { point: bound(home), index: ring.length, cost: Infinity }
      for (const candidate of candidates) {
        const point = bound(candidate)
        let overlap = 0
        for (const peer of placed) {
          const p = screen(peer), pf = footprints.get(peer)!
          const ox = Math.min(point.x + f.right, p.x + pf.right) - Math.max(point.x + f.left, p.x + pf.left) + 4
          const oy = Math.min(point.y + f.bottom, p.y + pf.bottom) - Math.max(point.y + f.top, p.y + pf.top) + 4
          if (ox > 0 && oy > 0) overlap += ox * oy * (peer.place.category === category ? 1 : 4)
        }
        const edges = Math.max(1, ring.length)
        for (let edge = 0; edge < edges; edge++) {
          const a = points[edge], b = points[(edge + 1) % points.length]
          const insertion = a && b ? Math.hypot(point.x - a.x, point.y - a.y) + Math.hypot(point.x - b.x, point.y - b.y) - Math.hypot(a.x - b.x, a.y - b.y) : 0
          const cost = overlap * 100 + insertion + Math.hypot(point.x - centroid.x, point.y - centroid.y) * .05
          if (cost < best.cost) best = { point, index: edge + 1, cost }
        }
      }
      node.x = (best.point.x - view.x) / k
      node.y = (best.point.y - view.y) / k
      node.vx = 0; node.vy = 0; node.fx = null; node.fy = null
      node.entranceOrigin = undefined
      ring.splice(best.index, 0, node)
      placed.push(node)
    }
    ordered.push(...ring)
  }
  return ordered
}
