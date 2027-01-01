export type SpatialBounds = { left: number; right: number; top: number; bottom: number }

// One bit per node. Unioning the cells touched by a caption gives a sorted,
// duplicate-free snapshot, even if the solver moves both nodes during a visit.
export function indexNearbyPairs<T>(items: T[], bounds: (item: T, index: number) => SpatialBounds) {
  const words = Math.ceil(items.length / 32)
  const cells = new Map<number, Uint32Array>()
  const memberships = items.map(() => [] as number[])
  const ranges = new Int32Array(items.length * 4)
  const candidates = new Uint32Array(words)
  const update = (i: number) => {
    const box = bounds(items[i], i)
    const left = Math.floor(box.left / 48), right = Math.floor(box.right / 48)
    const top = Math.floor(box.top / 48), bottom = Math.floor(box.bottom / 48)
    const offset = i * 4, keys = memberships[i]
    if (keys.length && ranges[offset] === left && ranges[offset+1] === right &&
        ranges[offset+2] === top && ranges[offset+3] === bottom) return
    ranges[offset] = left
    ranges[offset+1] = right
    ranges[offset+2] = top
    ranges[offset+3] = bottom
    const word = i >>> 5, bit = 1 << (i & 31)
    for (const key of keys) {
      const bucket = cells.get(key)!
      bucket[word] &= ~bit
      if (--bucket[words] === 0) cells.delete(key)
    }
    keys.length = 0
    for (let x = left; x <= right; x++) {
      for (let y = top; y <= bottom; y++) {
        const key = x * 100000 + y
        let bucket = cells.get(key)
        // The last word counts members so abandoned cells can be released.
        if (!bucket) cells.set(key, bucket = new Uint32Array(words + 1))
        bucket[word] |= bit
        bucket[words]++
        keys.push(key)
      }
    }
  }
  const refresh = (next: typeof bounds) => {
    bounds = next
    for (let i = 0; i < items.length; i++) update(i)
  }
  refresh(bounds)
  return {
    refresh,
    visit(visit: (a: T, b: T, i: number, j: number) => boolean | void, moving = false) {
      for (let i = 0; i + 1 < items.length; i++) {
        const first = (i + 1) >>> 5
        candidates.fill(0, first)
        for (const key of memberships[i]) {
          const bucket = cells.get(key)!
          for (let w = first; w < words; w++) candidates[w] |= bucket[w]
        }
        candidates[first] &= ~0 << ((i + 1) & 31)
        for (let w = first; w < words; w++) {
          // Consume the least significant bit first to preserve solver order.
          for (let bits = candidates[w]; bits; bits &= bits - 1) {
            const j = w * 32 + 31 - Math.clz32(bits & -bits)
            const moved = visit(items[i], items[j], i, j)
            if (moving && moved) { update(i); update(j) }
          }
        }
      }
    }
  }
}
