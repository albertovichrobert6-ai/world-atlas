// The card has at most five facts, so consider every possible grouping.
// Trying earlier rows first keeps the original order when it already fits.
export function compactCountryFactOrder(widths: number[], available: number, gap: number): number[] {
  const rows: { width: number; indices: number[] }[] = []
  let best = widths.map((_, index) => [index])

  function place(index: number) {
    if (index === widths.length) {
      if (rows.length < best.length) best = rows.map(row => [...row.indices])
      return
    }
    const width = widths[index]
    for (const row of rows) {
      const previousWidth = row.width
      const next = previousWidth + gap + width
      if (next > available) continue
      row.width = next
      row.indices.push(index)
      place(index + 1)
      row.indices.pop()
      row.width = previousWidth
    }
    if (rows.length + 1 < best.length) {
      rows.push({ width, indices: [index] })
      place(index + 1)
      rows.pop()
    }
  }

  place(0)
  return best.flat()
}
