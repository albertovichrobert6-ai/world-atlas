export type ConstellationCaption = {
  id: string
  x: number
  y: number
  radius: number
  width: number
  height: number
}

/** Country names stay attached to their bubbles at every zoom level. */
export function placeConstellationCaptions(items: ConstellationCaption[], width: number, height: number) {
  const result = new Map<string, { x: number; y: number; width: number; height: number }>()
  for (const item of items) {
    const captionWidth = Math.min(item.width, Math.max(1, width - 4))
    const captionHeight = Math.min(item.height, Math.max(1, height - 4))
    const below = item.y + item.radius + 5
    const above = item.y - item.radius - 5 - captionHeight
    result.set(item.id, {
      x: Math.max(2, Math.min(width - captionWidth - 2, item.x - captionWidth / 2)),
      y: Math.max(2, Math.min(height - captionHeight - 2, below + captionHeight <= height - 2 ? below : above)),
      width: captionWidth,
      height: captionHeight,
    })
  }
  return result
}
