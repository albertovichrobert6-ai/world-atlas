export type SpatialBounds = { left: number; right: number; top: number; bottom: number }

// Index full footprints, including captions. Long captions can span several cells.
export function visitNearbyPairs<T>(items: T[], bounds: (item: T) => SpatialBounds,
  visit: (a: T, b: T, i: number, j: number) => boolean | void, moving = false) {
  const cells = new Map<number, Set<number>>()
  const memberships: number[][] = []
  const ranges: number[][] = []
  const keys = (index: number) => {
    const box = bounds(items[index]), range=[Math.floor(box.left/48), Math.floor(box.right/48), Math.floor(box.top/48), Math.floor(box.bottom/48)]
    if(ranges[index]?.every((value,i)=>value===range[i]))return null
    ranges[index]=range
    const result: number[] = []
    for (let x = range[0]; x <= range[1]; x++) {
      for (let y = range[2]; y <= range[3]; y++) result.push(x * 100000 + y)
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
  for (let i = 0; i < items.length; i++) {
    const candidates = new Set<number>()
    for (const key of memberships[i]) for (const j of cells.get(key)!) if (j > i) candidates.add(j)
    for (const j of [...candidates].sort((a, b) => a - b)) {
      const moved = visit(items[i], items[j], i, j)
      if (moving && moved) { update(i); update(j) }
    }
  }
}
