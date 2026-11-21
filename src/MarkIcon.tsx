import type { SVGProps } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'

// One pin silhouette, including its transparent hole, for the tab and map.
const markPath='M12 1C6.9 1 3 4.9 3 9.6c0 4.4 5.5 12 7.5 15 .7 1 2.3 1 3 0C15.5 21.6 21 14 21 9.6 21 4.9 17.1 1 12 1ZM12 5a4.2 4.2 0 1 1 0 8.4A4.2 4.2 0 0 1 12 5Z'

export function MarkIcon({size=16,className='',...props}:SVGProps<SVGSVGElement>&{size?:number}) {
  return <svg width={size} height={size} viewBox="0 0 24 26" fill="currentColor" aria-hidden="true" className={`atlas-mark-icon ${className}`.trim()} {...props}><path d={markPath} fillRule="evenodd"/></svg>
}

const starPath='M12 2l3 7 7.6.7-5.8 5 1.8 7.3-6.6-4-6.6 4 1.8-7.3-5.8-5L9 9Z'
const paths = new Map<string, Path2D>()
export function mapMarkImage(map:MapLibreMap,color:string,selected:boolean,favorite=false) {
  const id=`atlas-pin-${favorite?'star-':''}${encodeURIComponent(color.toLowerCase())}-${selected?'selected':'normal'}`
  if(map.hasImage(id))return id
  const canvas=document.createElement('canvas')
  canvas.width=64;canvas.height=64
  const context=canvas.getContext('2d')
  if(!context)return id
  const shape = favorite ? starPath : markPath
  let path = paths.get(shape)
  if (!path) { path = new Path2D(shape); paths.set(shape, path) }
  const scale=24/26
  context.scale(2,2)
  context.translate(16,16)
  context.scale(scale,scale)
  context.translate(-12,-13)
  context.lineJoin='round'
  context.lineCap='round'
  context.strokeStyle=selected?'#e9fff5':'#10151b'
  context.lineWidth=(selected?2.5:1.5)/scale
  context.stroke(path)
  context.fillStyle=color
  context.fill(path,'evenodd')
  map.addImage(id,context.getImageData(0,0,64,64),{pixelRatio:2})
  return id
}
