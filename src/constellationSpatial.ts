export type SpatialBounds = { left: number; right: number; top: number; bottom: number }

// Index full footprints, including captions. Long captions can span several cells.
export function indexNearbyPairs<T>(items: T[], bounds: (item: T, index: number) => SpatialBounds) {
  const cells = new Map<number, Set<number>>()
  const memberships: number[][] = []
  const ranges: number[][] = []
  const keys = (index: number) => {
    const box = bounds(items[index], index)
    const left = Math.floor(box.left/48),right = Math.floor(box.right/48),top = Math.floor(box.top/48),bottom = Math.floor(box.bottom/48)
    const previous = ranges[index]
    if(previous && previous[0]===left && previous[1]===right && previous[2]===top && previous[3]===bottom)return null
    ranges[index]=[left,right,top,bottom]
    const result: number[] = []
    for (let x = left; x <= right; x++) {
      for (let y = top; y <= bottom; y++) result.push(x * 100000 + y)
    }
    return result
  }
  const update = (index: number) => {
    const next = keys(index), previous = memberships[index]
    if (!next) return
    previous?.forEach(key => cells.get(key)?.delete(index))
    memberships[index] = next
    for (const key of next) {
      let bucket = cells.get(key)
      if (!bucket) cells.set(key, bucket = new Set())
      bucket.add(index)
    }
  }
  items.forEach((_, index) => update(index))
  // Large footprints touch several cells. Deduplicate without allocating a
  // Set for every node, and retain the original pair order for the solver.
  const seen = new Uint32Array(items.length)
  const candidates: number[] = []
  return {
    visit(visit: (a: T, b: T, i: number, j: number) => boolean | void, moving = false) {
      seen.fill(0)
      for (let i = 0; i < items.length; i++) {
        candidates.length = 0
        for (const key of memberships[i]) for (const j of cells.get(key)!) if (j > i && seen[j] !== i + 1) {
          candidates.push(j)
          seen[j] = i + 1
        }
        candidates.sort((a, b) => a - b)
        for (const j of candidates) {
          const moved = visit(items[i], items[j], i, j)
          if (moving && moved) { update(i); update(j) }
        }
      }
    }
  }
}
