import { geoEquirectangular, geoStream } from 'd3'
import type { Feature, Geometry, MultiPolygon } from 'geojson'

const rad = Math.PI / 180
const mercatorY = (latitude:number) => Math.log(Math.tan(Math.PI/4+Math.max(-85.051128,Math.min(85.051128,latitude))*rad/2))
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
  const angle=degrees*rad, c=Math.cos(angle), s=Math.sin(angle)
  const transform=(point:number[])=>{
    const x=wrap(point[0]-origin[0])*rad, y=mercatorY(point[1])-originY
    return [wrap(destination[0]+(x*c-y*s)/rad),latitudeFromY(destinationY+x*s+y*c)]
  }
  const geometry=feature.geometry as Geometry
  if(geometry.type!=='Polygon'&&geometry.type!=='MultiPolygon')throw new Error('Unsupported geometry')
  const polygons=geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates
  const coordinates = polygons.map(polygon => polygon.map((ring, index) => {
    const points = ring.map(transform)
    // D3's spherical clipper takes clockwise exteriors and counterclockwise holes.
    return (signedArea(ring) < 0) === (index === 0) ? points : points.reverse()
  }))
  const mapped:Feature<MultiPolygon>={type:'Feature',properties:feature.properties,geometry:{type:'MultiPolygon',coordinates}}
  // D3's spherical clipper splits rings at the antimeridian; projecting to
  // degrees and rebuilding GeoJSON prevents long lines across the world.
  const result:number[][][][]=[];let rings:number[][][]=[];let ring:number[][]=[]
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
  geoStream(mapped,projection.stream(sink))
  return {...mapped,geometry:{type:'MultiPolygon',coordinates:result}}
}
