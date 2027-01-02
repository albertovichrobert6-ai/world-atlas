import type { Geometry } from 'geojson'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { mercatorY } from './countrySizeGeometry'

// At a fixed, flat Mercator camera, moving the outline is a screen translation.
// Rasterize once and let the compositor move it while the map stays untouched.
export function createCountryDragOverlay(map: MapLibreMap, geometry: Geometry, color: string) {
  if (map.getProjection().type !== 'mercator' || map.getPitch() !== 0 ||
      map.getBearing() !== 0 || !map.getRenderWorldCopies()) return null
  if (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon') return null

  const host = map.getContainer()
  const width = host.clientWidth, height = host.clientHeight
  if (!width || !height) return null
  // Keep the surrounding map area in the bitmap so a drag can reveal the
  // portions of a large country that began just outside the viewport.
  const world = map.project([180, 0]).x - map.project([-180, 0]).x
  if (!Number.isFinite(world) || world <= 0) return null
  const origin=map.project([0,0])
  const longitudeScale=world/360,latitudeScale=world/(2*Math.PI)

  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  // Fill and stroke as one path per world. Rings retain their holes, and
  // subpixel points can share a vertex in this temporary bitmap.
  const worlds = new Map<number, Path2D>()
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity
  for (const polygon of polygons) {
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
    const path=new Path2D()
    for (const ring of polygon) {
      let prevX=0,prevY=0
      ring.forEach(([lng, lat], index) => {
        const x=origin.x+lng*longitudeScale, y=origin.y-mercatorY(lat)*latitudeScale
        left = Math.min(left,x)
        right = Math.max(right,x)
        top = Math.min(top,y)
        bottom = Math.max(bottom,y)
        if (index === 0) path.moveTo(x,y)
        else {
          if(ring.length>6 && (x-prevX)**2+(y-prevY)**2<.45)return
          path.lineTo(x,y)
        }
        prevX=x
        prevY=y
      })
      path.closePath()
    }
    if (bottom < -height || top > 2 * height) continue
    const first = Math.ceil((-width - right) / world)
    const last = Math.floor((2 * width - left) / world)
    for (let copy=first; copy<=last; copy++) {
      const combined=worlds.get(copy) ?? new Path2D()
      combined.addPath(path)
      worlds.set(copy,combined)
      minX=Math.min(minX,left+copy*world)
      maxX=Math.max(maxX,right+copy*world)
      minY=Math.min(minY,top)
      maxY=Math.max(maxY,bottom)
    }
  }
  if (!worlds.size) return null
  const left=Math.max(-width,Math.floor(minX)-2), top=Math.max(-height,Math.floor(minY)-2)
  const bitmapWidth=Math.min(2*width,Math.ceil(maxX)+2)-left
  const bitmapHeight=Math.min(2*height,Math.ceil(maxY)+2)-top
  if (bitmapWidth<=0 || bitmapHeight<=0) return null
  const maxScale=host.hasAttribute('data-software-renderer') ? 1 : 1.5
  const scale=Math.min(window.devicePixelRatio || 1,maxScale,Math.sqrt(8_000_000/(bitmapWidth*bitmapHeight)))
  const canvas=document.createElement('canvas')
  canvas.width=Math.ceil(bitmapWidth*scale)
  canvas.height=Math.ceil(bitmapHeight*scale)
  const ctx=canvas.getContext('2d')
  if (!ctx) return null
  ctx.setTransform(scale,0,0,scale,-left*scale,-top*scale)
  ctx.fillStyle=color
  ctx.strokeStyle=color
  ctx.lineWidth=3
  ctx.lineJoin='round'
  for (const [copy,path] of worlds) {
    ctx.save()
    ctx.translate(copy * world,0)
    ctx.globalAlpha=.35
    ctx.fill(path,'evenodd')
    ctx.globalAlpha=1
    ctx.stroke(path)
    ctx.restore()
  }

  const clip = document.createElement('div')
  clip.className='country-drag-overlay'
  canvas.style.width=`${bitmapWidth}px`
  canvas.style.height=`${bitmapHeight}px`
  canvas.style.left=`${left}px`
  canvas.style.top=`${top}px`
  clip.append(canvas)
  host.append(clip)
  return {
    move(x: number, y: number) { canvas.style.transform=`translate3d(${x}px,${y}px,0)` },
    remove() { clip.remove() },
  }
}
