export type DrawingPoint=[number,number]
export type DrawingStroke={points:DrawingPoint[];color:string}
const pointValid=(value:unknown):value is DrawingPoint=>Array.isArray(value)&&value.length===2&&value.every(Number.isFinite)&&Math.abs(value[1])<=90
export function parseMapDrawings(value:unknown):DrawingStroke[]|null {
  if(!Array.isArray(value))return null
  const result:DrawingStroke[]=[]
  for(const item of value){
    const points=Array.isArray(item)?item:item?.points
    const color=Array.isArray(item)?'#3188ec':item?.color
    if(!Array.isArray(points)||!points.length||!points.every(pointValid)||typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color))return null
    result.push({points,color})
  }
  return result
}
export function nearDrawingStroke(points:{x:number;y:number}[],x:number,y:number,radius:number){
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[Math.max(0,i-1)],dx=a.x-b.x,dy=a.y-b.y
    const u=dx||dy?Math.max(0,Math.min(1,((x-b.x)*dx+(y-b.y)*dy)/(dx*dx+dy*dy))):0
    if(Math.hypot(x-(b.x+u*dx),y-(b.y+u*dy))<=radius)return true
  }
  return false
}
