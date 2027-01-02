import { geoEquirectangular, geoStream } from 'd3'
import type { Feature, Geometry, MultiPolygon, Polygon } from 'geojson'
import outlineIndex from '../country-data/country-size-outlines-index.json'

export type CountrySizeOutline = { geometry: Polygon | MultiPolygon; preview?: Polygon | MultiPolygon }
const ranges: Partial<Record<string, number[]>> = outlineIndex
const outlines = new Map<string, Promise<CountrySizeOutline>>()
let completeArchive: Blob | undefined

async function readOutline(start: number, length: number): Promise<CountrySizeOutline> {
  const end = start + length
  let block: Blob
  if (completeArchive) {
    block = completeArchive.slice(start, end)
  } else {
    const response = await fetch(new URL('../country-data/country-size-outlines.bin', import.meta.url), {
      headers: { Range: `bytes=${start}-${end - 1}` },
    })
    if (!response.ok) throw new Error('Country size outlines are unavailable')
    block = await response.blob()
    // Keep serving local outlines on hosts that return the full file for a range request.
    if (response.status === 200) {
      completeArchive = block
      block = block.slice(start, end)
    }
  }
  if (block.size !== length) throw new Error('Country size outline is incomplete')
  return await new Response(block.stream().pipeThrough(new DecompressionStream('gzip'))).json() as CountrySizeOutline
}

export async function loadCountrySizeOutline(code: string) {
  if (!Object.prototype.hasOwnProperty.call(ranges, code)) return
  const [offset, length] = ranges[code]!
  const cached = outlines.get(code)
  if (cached) return cached
  const outline = readOutline(offset, length).catch(error => {
    outlines.delete(code)
    throw error
  })
  outlines.set(code, outline)
  return outline
}

const rad = Math.PI / 180
export const mercatorY = (latitude:number) => Math.log(Math.tan(Math.PI/4+Math.max(-85.051128,Math.min(85.051128,latitude))*rad/2))
const latitudeFromY = (y:number) => (2*Math.atan(Math.exp(y))-Math.PI/2)/rad
const wrap = (longitude:number) => ((longitude+180)%360+360)%360-180
const signedArea = (ring: number[][]) => ring.reduce((sum, p, i) => {
  const q = ring[(i + 1) % ring.length]
  return sum + p[0] * q[1] - q[0] * p[1]
}, 0)
export function moveAnchor(origin:number[], start:number[], pointer:number[]):number[] {
  return [origin[0]+wrap(pointer[0]-start[0]),latitudeFromY(mercatorY(origin[1])+mercatorY(pointer[1])-mercatorY(start[1]))]
}

// Translate and rotate in projected map coordinates. The outline retains its
// displayed dimensions on the flat Mercator map instead of changing latitude scale.
export function moveCountry(feature:Feature, origin:number[], destination:number[], degrees=0):Feature<MultiPolygon> {
  const originY=mercatorY(origin[1]), destinationY=mercatorY(destination[1])
  const longitude = wrap(destination[0])
  const angle=degrees*rad, c=Math.cos(angle), s=Math.sin(angle)
  const transform=(point:number[])=>{
    const x=wrap(point[0]-origin[0])*rad, y=mercatorY(point[1])-originY
    return [longitude+(x*c-y*s)/rad,latitudeFromY(destinationY+x*s+y*c)]
  }
  const geometry=feature.geometry as Geometry
  if(geometry.type!=='Polygon'&&geometry.type!=='MultiPolygon')throw new Error('Unsupported geometry')
  const polygons=geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates
  const result:number[][][][]=[]
  const crossing:number[][][][]=[]
  for (const polygon of polygons) {
    let west = Infinity, east = -Infinity
    const coordinates = polygon.map((ring, index) => {
      const points = ring.map(point => {
        const moved = transform(point)
        west = Math.min(west, moved[0])
        east = Math.max(east, moved[0])
        return moved
      })
      // D3's spherical clipper takes clockwise exteriors and counterclockwise holes.
      return (signedArea(ring) < 0) === (index === 0) ? points : points.reverse()
    })
    const offset = 360 * Math.floor((west + 180) / 360)
    if (east - west <= 180 && east <= offset + 180) {
      // Keep every vertex and island intact when the polygon needs no clipping.
      result.push(offset ? coordinates.map(ring => ring.map(([x, y]) => [x - offset, y])) : coordinates)
    } else {
      crossing.push(coordinates.map(ring => ring.map(([x, y]) => [wrap(x), y])))
    }
  }
  // D3's spherical clipper splits rings at the antimeridian; projecting to
  // degrees and rebuilding GeoJSON prevents long lines across the world.
  let rings:number[][][]=[];let ring:number[][]=[]
  const contains=(r:number[][],point:number[])=>{let inside=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>point[1])!==(b[1]>point[1])&&point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside}return inside}
  const sink={point(x:number,y:number){ring.push([x,-y])},lineStart(){ring=[]},lineEnd(){if(ring.length>=3){ring.push([...ring[0]]);rings.push(ring)}},polygonStart(){rings=[]},polygonEnd(){
    // Clipping can produce several exterior rings from one polygon. Treating
    // the second exterior as a hole creates giant triangles when tiles simplify.
    const exteriors=rings.filter(r=>signedArea(r)<0).map(r=>[r])
    for(const hole of rings.filter(r=>signedArea(r)>0)){
      const candidates=exteriors.filter(p=>contains(p[0],hole[0])).sort((a,b)=>Math.abs(signedArea(a[0]))-Math.abs(signedArea(b[0])))
      if(candidates[0])candidates[0].push(hole)
    }
    result.push(...exteriors)
  },sphere(){}}
  const projection=geoEquirectangular().scale(180/Math.PI).translate([0,0]).precision(0)
  if (crossing.length) geoStream({type:'MultiPolygon',coordinates:crossing},projection.stream(sink))
  return {...feature,geometry:{type:'MultiPolygon',coordinates:result}}
}
