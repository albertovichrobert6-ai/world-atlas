import type { SVGProps } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'

// One pin silhouette, including its transparent hole, for the tab and map.
const markPath='M12 1C6.9 1 3 4.9 3 9.6c0 4.4 5.5 12 7.5 15 .7 1 2.3 1 3 0C15.5 21.6 21 14 21 9.6 21 4.9 17.1 1 12 1ZM12 5a4.2 4.2 0 1 1 0 8.4A4.2 4.2 0 0 1 12 5Z'

export function MarkIcon({size=16,className='',...props}:SVGProps<SVGSVGElement>&{size?:number}) {
  return <svg width={size} height={size} viewBox="0 0 24 26" fill="currentColor" aria-hidden="true" className={`atlas-mark-icon ${className}`.trim()} {...props}><path d={markPath} fillRule="evenodd"/></svg>
}

const starPath='M12 2l3 7 7.6.7-5.8 5 1.8 7.3-6.6-4-6.6 4 1.8-7.3-5.8-5L9 9Z'
const paths = new Map<string, Path2D>()
function cachedPath(shape: string) {
  let path = paths.get(shape)
  if (!path) { path = new Path2D(shape); paths.set(shape, path) }
  return path
}

const renderedColors = new WeakMap<MapLibreMap, Map<string, string>>()
const pinImageSize = 64
let pinContext: CanvasRenderingContext2D | null = null

function renderPinImage(map: MapLibreMap, id: string, color: string, shape: string, selected: boolean, label?: string) {
  let colors = renderedColors.get(map)
  if (!colors) { colors = new Map(); renderedColors.set(map, colors) }
  const exists = map.hasImage(id)
  if (exists && colors.get(id) === color) return id
  if (!pinContext) {
    const canvas = document.createElement('canvas')
    canvas.width = pinImageSize
    canvas.height = pinImageSize
    pinContext = canvas.getContext('2d', { willReadFrequently: true })
  }
  const context = pinContext
  if (!context) return id

  context.reset()
  context.scale(2, 2)
  const scale = 24 / 26
  context.translate(16, 16)
  context.scale(scale, scale)
  context.translate(-12, -13)
  const path = cachedPath(shape)
  context.lineJoin = 'round'
  context.lineCap = 'round'
  context.strokeStyle = selected ? '#e9fff5' : '#10151b'
  context.lineWidth = (selected ? 2.5 : 1.5) / scale
  context.stroke(path)
  context.fillStyle = color
  context.fill(path, 'evenodd')
  if (label !== undefined) {
    context.font = '10.5px Arial, sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.strokeStyle = 'rgba(20, 31, 37, .7)'
    context.lineWidth = 1.1
    context.strokeText(label, 12, 9.6)
    context.fillStyle = '#fff'
    context.fillText(label, 12, 9.6)
  }
  const image = context.getImageData(0, 0, pinImageSize, pinImageSize)
  // Keep the sprite ID stable while scrubbing so existing map tiles can repaint in place.
  if (exists) map.updateImage(id, image)
  else map.addImage(id, image, { pixelRatio: 2 })
  colors.set(id, color)
  return id
}

export function mapMarkImage(map: MapLibreMap, category: string, color: string, selected: boolean, favorite: boolean) {
  const id = `atlas-pin-${favorite ? 'star' : 'dot'}-${encodeURIComponent(category)}-${selected ? 'selected' : 'normal'}`
  return renderPinImage(map, id, color, favorite ? starPath : markPath, selected)
}

const ratingPinPath = 'M12 1C7.03 1 3 4.55 3 8.93C3 12.56 6.54 18.42 12 25.18C17.46 18.42 21 12.56 21 8.93C21 4.55 16.97 1 12 1Z'

export function mapRatingMarkImage(map: MapLibreMap, category: string, color: string, label: string, selected: boolean) {
  const id = `atlas-rated-pin-${encodeURIComponent(category)}-${encodeURIComponent(label)}-${selected ? 'selected' : 'normal'}`
  return renderPinImage(map, id, color, ratingPinPath, selected, label)
}
