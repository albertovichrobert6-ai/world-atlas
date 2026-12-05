import { geoClipAntimeridian, geoDistance, geoInterpolate } from 'd3'
import type { LineString, MultiLineString } from 'geojson'

export type MeasurePoint = [number, number]

const radians = Math.PI / 180

export function measurementRoute(points: readonly MeasurePoint[]): LineString | MultiLineString {
  const lines: MeasurePoint[][] = []
  let line: MeasurePoint[] = []
  // Cut the great-circle path at ±180° before the map projects the segments.
  const clip = geoClipAntimeridian({
    lineStart() { line = [] },
    point(lon, lat) { line.push([lon / radians, lat / radians]) },
    lineEnd() { if (line.length > 1) lines.push(line) },
    polygonStart() {},
    polygonEnd() {},
  })

  clip.lineStart()
  for (const [index, point] of points.entries()) {
    if (index > 0) {
      const start = points[index - 1]
      const distance = geoDistance(start, point)
      const steps = distance < 1e-8 ? 1 : Math.max(12, Math.ceil(distance * 24))
      const interpolate = geoInterpolate(start, point)
      for (let step = 1; step < steps; step++) {
        const [lon, lat] = interpolate(step / steps)
        clip.point(lon * radians, lat * radians)
      }
    }
    clip.point(point[0] * radians, point[1] * radians)
  }
  clip.lineEnd()

  return lines.length > 1
    ? { type: 'MultiLineString', coordinates: lines }
    : { type: 'LineString', coordinates: lines[0] ?? [] }
}
