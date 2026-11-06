import { safeNoteImage } from './noteImageSafety'

export type DrawingShape={id:string;type:'pen'|'rect'|'ellipse'|'arrow'|'text';x:number;y:number;width:number;height:number;color:string;strokeWidth:number;fill:string;points?:[number,number][];text?:string;fontSize?:number;bold?:boolean;flipX?:boolean;flipY?:boolean}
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
      if(!shape||typeof shape.id!=='string'||!shape.id.length||shape.id.length>80||ids.has(shape.id)||!['pen','rect','ellipse','arrow','text'].includes(shape.type)||!finite(shape.x,-5000,5000)||!finite(shape.y,-5000,5000)||!finite(shape.width,.1,5000)||!finite(shape.height,.1,5000)||!finite(shape.strokeWidth,1,30)||!color(shape.color)||!color(shape.fill,true))return null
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
      if(shape.type==='arrow'){item.flipX=shape.flipX===true;item.flipY=shape.flipY===true}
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
