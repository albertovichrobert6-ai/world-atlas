import { safeNoteImage } from './noteImageSafety'

export type DrawingShape={id:string;type:'pen'|'rect'|'ellipse'|'diamond'|'line'|'arrow'|'text';x:number;y:number;width:number;height:number;color:string;strokeWidth:number;fill:string;points?:[number,number][];text?:string;fontSize?:number;bold?:boolean;flipX?:boolean;flipY?:boolean;link?:[string,string]}
export type DrawingScene={version:1;width:number;height:number;background:string;image?:string;shapes:DrawingShape[]}
export const blankDrawing=():DrawingScene=>({version:1,width:960,height:600,background:'#ffffff',shapes:[]})
const finite=(value:unknown,min:number,max:number)=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max
const color=(value:unknown,transparent=false):value is string=>typeof value==='string'&&(/^#[\da-f]{6}$/i.test(value)||(transparent&&value==='none'))
export function parseDrawingScene(value:unknown):DrawingScene|null {
  try{
    if(typeof value==='string'){if(value.length>1_700_000)return null;value=JSON.parse(value)}
    const scene=value as DrawingScene
    if(!scene||scene.version!==1||!finite(scene.width,100,2400)||!finite(scene.height,100,2400)||!color(scene.background,true)||!Array.isArray(scene.shapes)||scene.shapes.length>800||(scene.image!==undefined&&(typeof scene.image!=='string'||!safeNoteImage(scene.image))))return null
    const ids=new Set<string>();let pointCount=0
    const shapes:DrawingShape[]=[]
    for(const shape of scene.shapes){
      if(!shape||typeof shape.id!=='string'||!shape.id.length||shape.id.length>80||ids.has(shape.id)||!['pen','rect','ellipse','diamond','line','arrow','text'].includes(shape.type)||!finite(shape.x,-5000,5000)||!finite(shape.y,-5000,5000)||!finite(shape.width,.1,5000)||!finite(shape.height,.1,5000)||!finite(shape.strokeWidth,1,30)||!color(shape.color)||!color(shape.fill,true))return null
      ids.add(shape.id)
      const item:DrawingShape={id:shape.id,type:shape.type,x:shape.x,y:shape.y,width:shape.width,height:shape.height,color:shape.color,strokeWidth:shape.strokeWidth,fill:shape.fill}
      if(shape.type==='pen'){
        if(!Array.isArray(shape.points)||shape.points.length<1||shape.points.length>10000)return null
        pointCount+=shape.points.length;if(pointCount>50000)return null
        if(shape.points.some(point=>!Array.isArray(point)||point.length!==2||!finite(point[0],0,1)||!finite(point[1],0,1)))return null
        item.points=shape.points.map(point=>[point[0],point[1]])
      }
      if(shape.type==='text'){
        if(typeof shape.text!=='string'||shape.text.length>10000||!finite(shape.fontSize,8,180))return null
        item.text=shape.text;item.fontSize=shape.fontSize;item.bold=shape.bold===true
      }
      if(shape.type==='arrow'||shape.type==='line'){item.flipX=shape.flipX===true;item.flipY=shape.flipY===true}
      if(shape.link!==undefined){
        if(shape.type!=='arrow'||!Array.isArray(shape.link)||shape.link.length!==2||shape.link.some(id=>typeof id!=='string'||id.length>80))return null
        item.link=[shape.link[0],shape.link[1]]
      }
      shapes.push(item)
    }
    return {version:1,width:scene.width,height:scene.height,background:scene.background,...(scene.image?{image:scene.image}:{}),shapes}
  }catch{return null}
}
export function drawingText(scene:DrawingScene){return scene.shapes.filter(shape=>shape.type==='text').map(shape=>shape.text||'').join('\n')}
export function fitDrawingImage(width:number,height:number,src:string):DrawingScene {
  const scale=Math.min(1,1600/Math.max(width,height))
  return {version:1,width:Math.max(100,Math.round(width*scale)),height:Math.max(100,Math.round(height*scale)),background:'#ffffff',image:src,shapes:[]}
}

export function drawingNodeAt(scene:DrawingScene,point:{x:number;y:number}){
  for(let i=scene.shapes.length-1;i>=0;i--){
    const s=scene.shapes[i]
    if(!['rect','ellipse','diamond','text'].includes(s.type))continue
    const x=Math.abs(2*(point.x-s.x)/s.width-1),y=Math.abs(2*(point.y-s.y)/s.height-1)
    if(s.type==='diamond'?x+y<=1:s.type==='ellipse'?x*x+y*y<=1:x<=1&&y<=1)return s
  }
}

// Intersect the ray between centres with each object's outline.
function port(s:DrawingShape,dx:number,dy:number){
  const inset=s.type==='text'&&s.fill!=='none'?9:s.strokeWidth/2+2
  const x=Math.abs(dx)/(s.width/2+inset),y=Math.abs(dy)/(s.height/2+inset)
  const scale=s.type==='diamond'?x+y:s.type==='ellipse'?Math.hypot(x,y):Math.max(x,y)
  const k=scale?Math.min(.5,1/scale):0
  return {x:s.x+s.width/2+dx*k,y:s.y+s.height/2+dy*k}
}

export function linkDrawingShapes(scene:DrawingScene):DrawingScene{
  if(!scene.shapes.some(s=>s.link))return scene
  const nodes=new Map(scene.shapes.filter(s=>['rect','ellipse','diamond','text'].includes(s.type)).map(s=>[s.id,s]))
  const shapes:DrawingShape[]=[]
  for(const s of scene.shapes){
    if(!s.link){shapes.push(s);continue}
    const from=nodes.get(s.link[0]),to=nodes.get(s.link[1])
    if(!from||!to||from===to)continue
    const dx=to.x-from.x+(to.width-from.width)/2,dy=to.y-from.y+(to.height-from.height)/2
    const a=port(from,dx,dy),b=port(to,-dx,-dy)
    shapes.push({...s,x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.max(.1,Math.abs(a.x-b.x)),
      height:Math.max(.1,Math.abs(a.y-b.y)),flipX:a.x>b.x,flipY:a.y>b.y})
  }
  return {...scene,shapes}
}
