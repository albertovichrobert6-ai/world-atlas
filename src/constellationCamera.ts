export type ConstellationCamera = { k: number; x: number; y: number }

/** Keep the grabbed bubble visible if the captured pointer leaves the actual canvas. */
export function boundConstellationPointer(x: number, y: number, width: number, height: number, radius: number) {
  const inset = Math.min(radius, width / 2, height / 2)
  return [
    Math.max(inset, Math.min(width - inset, x)),
    Math.max(inset, Math.min(height - inset, y)),
  ] as const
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
  const usableWidth = Math.max(1, width)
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
