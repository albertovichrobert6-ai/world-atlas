import { constellationCenters } from './constellationPhysics'

export type ConstellationCamera = { k: number; x: number; y: number }

type ZoomBody = { x?: number; y?: number; place: { category: string } }
type ZoomFootprint = { left: number; right: number; top: number; bottom: number }

/** Let a whole group meet the viewport edge without stacking its nodes on that edge. */
export function containConstellationZoom<N extends ZoomBody>(nodes: N[], camera: ConstellationCamera, width: number, height: number, footprint: (node: N) => ZoomFootprint) {
  const groups = new Map<string, N[]>()
  for (const node of nodes) {
    const group = groups.get(node.place.category) ?? []
    group.push(node)
    groups.set(node.place.category, group)
  }
  const centers = constellationCenters([...groups.keys()],width,height)
  const confinement = Math.max(0,Math.min(1,camera.k/.45-1))
  for (const [category,group] of groups) {
    const points = group.map(node => ({ node, x: (node.x ?? 0) * camera.k + camera.x, y: (node.y ?? 0) * camera.k + camera.y, bounds: footprint(node) }))
    const minX = Math.min(...points.map(point => point.x)), maxX = Math.max(...points.map(point => point.x))
    const minY = Math.min(...points.map(point => point.y)), maxY = Math.max(...points.map(point => point.y))
    const center = centers.get(category)!
    const cellLeft = Math.max(0,center.x-center.width/2)*confinement
    const cellRight = (width-82)*(1-confinement)+Math.min(width-82,center.x+center.width/2)*confinement
    const cellTop = Math.max(0,center.y-center.height/2)*confinement
    const cellBottom = height*(1-confinement)+Math.min(height,center.y+center.height/2)*confinement
    const left = cellLeft + 4 - Math.min(...points.map(point => point.bounds.left))
    const right = Math.max(left,cellRight - 4 - Math.max(...points.map(point => point.bounds.right)))
    const top = cellTop + 4 - Math.min(...points.map(point => point.bounds.top))
    const bottom = Math.max(top,cellBottom - 4 - Math.max(...points.map(point => point.bounds.bottom)))
    const scale = Math.min(1, (right - left) / Math.max(1, maxX - minX), (bottom - top) / Math.max(1, maxY - minY))
    const centerX = (minX + maxX) / 2, centerY = (minY + maxY) / 2
    const halfWidth = (maxX - minX) * scale / 2, halfHeight = (maxY - minY) * scale / 2
    const targetX = Math.max(left + halfWidth, Math.min(right - halfWidth, centerX))
    const targetY = Math.max(top + halfHeight, Math.min(bottom - halfHeight, centerY))
    for (const point of points) {
      point.node.x = (targetX + (point.x - centerX) * scale - camera.x) / camera.k
      point.node.y = (targetY + (point.y - centerY) * scale - camera.y) / camera.k
    }
  }
}

/** Advance camera and physics together, even when wheel events arrive in a burst. */
export function easeConstellationCamera(current: ConstellationCamera, target: ConstellationCamera, elapsed: number) {
  const amount = 1 - Math.exp(-Math.max(0, Math.min(40, elapsed)) / 85)
  const difference = Math.log(target.k / current.k)
  const scaleStep = Math.max(-.12, Math.min(.12, difference * amount))
  const k = Math.abs(difference) < .0001 ? target.k : current.k * Math.exp(scaleStep)
  // Interpolating translation by the same scale fraction preserves the zoom anchor.
  const fraction = Math.abs(target.k - current.k) > .00001
    ? (k - current.k) / (target.k - current.k)
    : amount
  const x = current.x + (target.x - current.x) * fraction
  const y = current.y + (target.y - current.y) * fraction
  return {
    k,
    x: Math.abs(target.x - x) < .02 ? target.x : x,
    y: Math.abs(target.y - y) < .02 ? target.y : y,
  }
}

// Keep the logical canvas in reach even after restoring an older camera.
export function constrainConstellationCamera(camera: ConstellationCamera, width: number, height: number, layoutScale: number) {
  const usableWidth = Math.max(1, width - 82)
  const scaledWidth = usableWidth * camera.k / layoutScale
  const scaledHeight = height * camera.k / layoutScale
  const offset = (value: number, viewport: number, content: number) => {
    const margin = viewport * .4
    return Math.max(Math.min(0, viewport - content) - margin, Math.min(Math.max(0, viewport - content) + margin, value))
  }
  return {
    k: camera.k,
    x: offset(camera.x, usableWidth, scaledWidth),
    y: offset(camera.y, height, scaledHeight),
  }
}
