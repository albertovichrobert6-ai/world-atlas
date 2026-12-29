import { AtlasActionIcon } from './AtlasActionIcon'
import { translate, translator } from './translate'
import { type Language } from './language'
import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { ArrowUpRight, BringToFront, Diamond, Grid3X3, Magnet, Slash, StickyNote, Circle, Copy, Eraser, Hand, ImagePlus, Maximize2, Minimize2, Minus, MousePointer2, Pencil, Plus, Redo2, SendToBack, Square, Type, Undo2 } from 'lucide-react'
import { blankDrawing, drawingNodeAt, linkDrawingShapes, fitDrawingImage, parseDrawingScene, type DrawingScene, type DrawingShape } from './noteDrawingModel'
import { createPortal } from 'react-dom'
import { NoteToolStrip } from './NoteToolStrip'
import DrawingSceneView from './DrawingSceneView'
import { nearDrawingStroke } from './mapDrawingModel'
import './note-drawing.css'

type Tool='select'|'pen'|'erase'|'rect'|'ellipse'|'diamond'|'line'|'arrow'|'text'|'hand'
type Point={x:number;y:number}
type View={x:number;y:number;zoom:number}
export type DrawingCamera={view:View;width:number;height:number}
type Drag={kind:'pan'|'draw'|'move'|'resize'|'erase';start:Point;client:Point;base:DrawingScene;view:View;id?:string;corner?:string;points?:Point[]}
// Only the active board renders controls in the note toolbar.
type Props={toolbarHost:HTMLDivElement|null;initial:DrawingScene;initialTool?:Tool;initialTextPoint?:Point;initialFilled:boolean;language:Language;lightMode:boolean;camera:RefObject<DrawingCamera|null>;onSaveCamera:(camera:DrawingCamera)=>void;onFillChange:(filled:boolean)=>void;onSave:(scene:DrawingScene)=>void}
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value))
const tools:Array<[Tool,string,string,typeof Pencil,string]>=[['select','Выделение','Select',MousePointer2,'V'],['pen','Карандаш','Pencil',Pencil,'P'],['erase','Ластик','Eraser',Eraser,'E'],['rect','Прямоугольник','Rectangle',Square,'R'],['ellipse','Эллипс','Ellipse',Circle,'O'],['diamond','Ромб','Diamond',Diamond,'D'],['line','Линия','Line',Slash,'L'],['arrow','Стрелка','Arrow',ArrowUpRight,'A'],['text','Текст в точке','Text at point',Type,'T'],['hand','Перемещение холста','Pan canvas',Hand,'H']]
function textSize(value:string,size:number,bold=false){
  const context=document.createElement('canvas').getContext('2d')!
  context.font=`${bold?'700':'400'} ${size}px Arial`
  const lines=value.split('\n')
  return {width:Math.max(24,...lines.map(line=>context.measureText(line||' ').width+12)),height:Math.max(size*1.3,lines.length*size*1.3)}
}
export default function NoteDrawingEditor({toolbarHost,initial,initialTool='pen',initialTextPoint,initialFilled,language,lightMode,camera,onSaveCamera,onFillChange,onSave}:Props){
  const text=translator(language)
  const [scene,setScene]=useState<DrawingScene>(()=>parseDrawingScene(initial)||blankDrawing()),sceneRef=useRef(scene)
  const [past,setPast]=useState<DrawingScene[]>([]),[future,setFuture]=useState<DrawingScene[]>([]),[tool,setTool]=useState<Tool>(initialTool),[selected,setSelected]=useState<string|null>(null)
  const clip=useId(),gridId=useId()
  const [grid,setGrid]=useState(false),[snap,setSnap]=useState(false)
  const [fillColor,setFillColor]=useState('#ffdc88')
  const [color,setColor]=useState(initial.background==='#202b33'?'#95ddbd':'#2463d5'),[fill,setFill]=useState('none'),[strokeWidth,setStrokeWidth]=useState(3),[fontSize,setFontSize]=useState(28),[bold,setBold]=useState(false),[editing,setEditing]=useState<string|null>(null)
  const [view,setView]=useState<View>({x:0,y:0,zoom:1}),viewRef=useRef(view),[space,setSpace]=useState(false),[error,setError]=useState('')
  const [filled,setFilled]=useState(initialFilled),filledRef=useRef(initialFilled)
  const viewport=useRef<HTMLDivElement>(null),svg=useRef<SVGSVGElement>(null),root=useRef<HTMLElement>(null),input=useRef<HTMLTextAreaElement>(null),file=useRef<HTMLInputElement>(null),drag=useRef<Drag|null>(null),editBase=useRef<DrawingScene|null>(null)
  const selectedShape=scene.shapes.find(shape=>shape.id===selected),editedShape=scene.shapes.find(shape=>shape.id===editing)
  const show=(next:DrawingScene)=>{sceneRef.current=linkDrawingShapes(next);setScene(sceneRef.current)}
  const lastSaved=useRef(JSON.stringify(initial))
  const persist=(next:DrawingScene)=>{
    const data=JSON.stringify(next)
    if(data===lastSaved.current)return
    const valid=parseDrawingScene(data)
    if(!valid){
      setError(text('Холст слишком большой. Отмените последнее действие.','Canvas too large. Undo the last change.'))
      return
    }
    lastSaved.current=data
    setError('')
    onSave(valid)
  }
  const showView=(next:View)=>{
    viewRef.current=next;setView(next)
    const rect=viewport.current?.getBoundingClientRect()
    if(!filledRef.current&&rect?.width&&rect.height)camera.current={view:next,width:rect.width,height:rect.height}
  }
  const saveView=()=>{if(!filledRef.current&&camera.current)onSaveCamera(camera.current)}
  const remember=(before:DrawingScene)=>{setPast(items=>[...items.slice(-39),before]);setFuture([])}
  const commit=(next:DrawingScene)=>{if(JSON.stringify(next)===JSON.stringify(sceneRef.current))return;remember(sceneRef.current);show(next);persist(sceneRef.current)}
  const updateShape=(id:string,patch:Partial<DrawingShape>,rememberChange=true)=>{
    const next={...sceneRef.current,shapes:sceneRef.current.shapes.map(shape=>shape.id===id?{...shape,...patch}:shape)}
    if(rememberChange)commit(next);else show(next)
  }
  const undo=()=>{if(!past.length)return;const previous=past[past.length-1],current=sceneRef.current;setFuture(items=>[current,...items]);setPast(items=>items.slice(0,-1));show(previous);persist(sceneRef.current);setSelected(null);setEditing(null)}
  const redo=()=>{if(!future.length)return;remember(sceneRef.current);show(future[0]);persist(sceneRef.current);setFuture(future.slice(1));setSelected(null);setEditing(null)}
  const fit=()=>{
    const rect=viewport.current?.getBoundingClientRect();if(!rect?.width||!rect.height)return
    const current=sceneRef.current
    const zoom=filledRef.current
      ?Math.max(rect.width/current.width,rect.height/current.height)
      :Math.max(.06,Math.min(1.6,(rect.width-24)/current.width,(rect.height-18)/current.height))
    showView({x:(rect.width-current.width*zoom)/2,y:(rect.height-current.height*zoom)/2,zoom})
  }
  const restoreView=()=>{
    const rect=viewport.current?.getBoundingClientRect();if(!rect?.width||!rect.height)return
    const previous=camera.current
    if(!previous){fit();return}
    const {x,y,zoom}=previous.view
    showView({x:x+(rect.width-previous.width)/2,y:y+(rect.height-previous.height)/2,zoom})
  }
  const setFillMode=(value:boolean)=>{filledRef.current=value;setFilled(value);onFillChange(value)}
  const toggleFillMode=()=>{
    setFillMode(!filledRef.current)
    if(filledRef.current)fit()
    else restoreView()
  }
  const fitAndSave=()=>{fit();saveView()}
  const zoomTo=(next:number,anchor?:Point)=>{
    const rect=viewport.current?.getBoundingClientRect();if(!rect)return
    const current=viewRef.current,point=anchor||{x:rect.width/2,y:rect.height/2},zoom=clamp(next,.06,5),ratio=zoom/current.zoom
    showView({zoom,x:point.x-(point.x-current.x)*ratio,y:point.y-(point.y-current.y)*ratio})
    saveView()
  }
  useEffect(()=>{
    if(root.current?.closest('[data-current=true]'))root.current.focus({preventScroll:true})
    const observer=new ResizeObserver(()=>{
      if(filledRef.current)fit()
      else restoreView()
    });if(viewport.current)observer.observe(viewport.current)
    const wheel=(event:WheelEvent)=>{event.preventDefault();event.stopPropagation();const rect=viewport.current!.getBoundingClientRect();zoomTo(viewRef.current.zoom*Math.exp(-event.deltaY*.0015),{x:event.clientX-rect.left,y:event.clientY-rect.top})}
    viewport.current?.addEventListener('wheel',wheel,{passive:false})
    const releaseSpace=()=>setSpace(false);window.addEventListener('blur',releaseSpace)
    return()=>{observer.disconnect();viewport.current?.removeEventListener('wheel',wheel);window.removeEventListener('blur',releaseSpace)}
  },[])
  useEffect(()=>{if(editing){input.current?.focus();input.current?.setSelectionRange(input.current.value.length,input.current.value.length)}},[editing])
  const finishText=()=>{
    if(!editing||!editBase.current)return
    const next={...sceneRef.current,shapes:sceneRef.current.shapes.filter(shape=>shape.id!==editing||shape.text?.trim())}
    if(JSON.stringify(next)!==JSON.stringify(editBase.current))remember(editBase.current)
    show(next);persist(sceneRef.current);editBase.current=null;setEditing(null);setTool('select')
  }
  const startText=(point:Point,shape?:DrawingShape,card=false)=>{
    if(editing)finishText()
    const base=sceneRef.current,id=shape?.id||crypto.randomUUID()
    editBase.current=base
    if(!shape){const item:DrawingShape={id,type:'text',x:clamp(point.x,0,scene.width-20),y:clamp(point.y,0,scene.height-20),width:160,height:fontSize*1.3,color:card?'#23313a':color,strokeWidth,fill:card?fillColor:'none',text:'',fontSize,bold};show({...base,shapes:[...base.shapes,item]})}
    setSelected(id);setEditing(id)
  }
  useEffect(()=>{if(initialTextPoint)startText({x:initialTextPoint.x*sceneRef.current.width,y:initialTextPoint.y*sceneRef.current.height})},[])
  const align=(n:number)=>snap?Math.round(n/20)*20:n
  const world=(event:{clientX:number;clientY:number})=>{
    const rect=viewport.current!.getBoundingClientRect(),current=viewRef.current
    const x=(event.clientX-rect.left-current.x)/current.zoom,y=(event.clientY-rect.top-current.y)/current.zoom
    return ['erase','pen','hand','select'].includes(tool)?{x,y}:{x:align(x),y:align(y)}
  }
  const eraseAt=(point:Point)=>{
    const radius=12/viewRef.current.zoom
    const current=sceneRef.current
    const node=drawingNodeAt(current,point)
    const remaining=current.shapes.filter(shape=>{
      if(shape.id===node?.id)return false
      let points:Point[]
      if(shape.type==='pen')points=(shape.points||[]).map(([x,y])=>({x:shape.x+x*shape.width,y:shape.y+y*shape.height}))
      else if(shape.type==='line'||shape.type==='arrow')points=[
        {x:shape.x+(shape.flipX?shape.width:0),y:shape.y+(shape.flipY?shape.height:0)},
        {x:shape.x+(shape.flipX?0:shape.width),y:shape.y+(shape.flipY?0:shape.height)},
      ]
      else return true
      return !nearDrawingStroke(points,point.x,point.y,radius+shape.strokeWidth/2)
    })
    if(remaining.length!==sceneRef.current.shapes.length){show({...sceneRef.current,shapes:remaining});setSelected(null)}
  }
  const start=(event:ReactPointerEvent<SVGSVGElement>)=>{
    if(event.button!==0&&event.button!==1)return
    if((event.target as Element).closest('foreignObject'))return
    event.preventDefault();root.current?.focus({preventScroll:true});if(editing){finishText();return}
    const point=world(event),target=(event.target as Element).closest('[data-drawing-shape]'),id=target?.getAttribute('data-drawing-shape'),shape=sceneRef.current.shapes.find(item=>item.id===id),corner=(event.target as Element).closest('[data-drawing-resize]')?.getAttribute('data-drawing-resize')
    svg.current?.setPointerCapture(event.pointerId)
    const common={start:point,client:{x:event.clientX,y:event.clientY},base:sceneRef.current,view:viewRef.current}
    if(tool==='hand'||space||event.button===1){drag.current={...common,kind:'pan'};return}
    if(tool==='erase'){setSelected(null);drag.current={...common,kind:'erase'};eraseAt(point);return}
    if(tool==='select'&&corner&&selected){drag.current={...common,kind:'resize',id:selected,corner};return}
    if(tool==='select'){
      const hit=shape||drawingNodeAt(common.base,point)
      setSelected(hit?.id||null)
      if(hit&&!hit.link)drag.current={...common,kind:'move',id:hit.id}
      return
    }
    if(point.x<0||point.x>scene.width||point.y<0||point.y>scene.height)return
    if(tool==='text'){startText(point,shape?.type==='text'?shape:undefined);return}
    const nextId=crypto.randomUUID(),item:DrawingShape={id:nextId,type:tool,x:point.x,y:point.y,width:1,height:1,color,strokeWidth,fill,...(tool==='pen'?{points:[[0,0]] as [number,number][]}:{})}
    show({...sceneRef.current,shapes:[...sceneRef.current.shapes,item]});setSelected(tool==='pen'?null:nextId);drag.current={...common,kind:'draw',id:nextId,points:[point]}
  }
  const move=(event:ReactPointerEvent<SVGSVGElement>)=>{
    const action=drag.current;if(!action)return
    const point=world(event)
    if(action.kind==='erase'){
      const distance=Math.hypot(point.x-action.start.x,point.y-action.start.y)
      const steps=Math.max(1,Math.ceil(distance*viewRef.current.zoom/8))
      for(let step=1;step<=steps;step++)eraseAt({
        x:action.start.x+(point.x-action.start.x)*step/steps,
        y:action.start.y+(point.y-action.start.y)*step/steps,
      })
      action.start=point
      return
    }
    if(action.kind==='pan'){showView({...action.view,x:action.view.x+event.clientX-action.client.x,y:action.view.y+event.clientY-action.client.y});return}
    if(action.kind==='move'){
      const item=action.base.shapes.find(shape=>shape.id===action.id)!
      updateShape(item.id,{x:clamp(align(item.x+point.x-action.start.x),0,Math.max(0,scene.width-item.width)),y:clamp(align(item.y+point.y-action.start.y),0,Math.max(0,scene.height-item.height))},false);return
    }
    point.x=clamp(point.x,0,scene.width)
    point.y=clamp(point.y,0,scene.height)
    if(action.kind==='resize'){
      point.x=align(point.x);point.y=align(point.y)
      const item=action.base.shapes.find(shape=>shape.id===action.id)!,left=action.corner!.includes('w'),top=action.corner!.includes('n')
      const x=left?Math.min(point.x,item.x+item.width-8):item.x,y=top?Math.min(point.y,item.y+item.height-8):item.y,width=clamp(left?item.x+item.width-x:point.x-item.x,8,4000),height=clamp(top?item.y+item.height-y:point.y-item.y,8,4000)
      if(item.type==='text'){const size=clamp((item.fontSize||28)*width/item.width,8,180);updateShape(item.id,{x,y,fontSize:size,...textSize(item.text||'',size,item.bold)},false)}else updateShape(item.id,{x,y,width,height},false)
      return
    }
    const current=sceneRef.current.shapes.find(shape=>shape.id===action.id)!
    if(current.type==='pen'){
      const previous=action.points![action.points!.length-1];if(Math.hypot(point.x-previous.x,point.y-previous.y)<1.2/viewRef.current.zoom)return
      if(action.points!.length>=10000)return
      action.points!.push(point);const points=action.points!,xs=points.map(item=>item.x),ys=points.map(item=>item.y),x=Math.min(...xs),y=Math.min(...ys),width=Math.max(1,Math.max(...xs)-x),height=Math.max(1,Math.max(...ys)-y)
      updateShape(current.id,{x,y,width,height,points:points.map(item=>[(item.x-x)/width,(item.y-y)/height])},false)
    }else updateShape(current.id,{x:Math.min(point.x,action.start.x),y:Math.min(point.y,action.start.y),width:Math.max(1,Math.abs(point.x-action.start.x)),height:Math.max(1,Math.abs(point.y-action.start.y)),flipX:point.x<action.start.x,flipY:point.y<action.start.y},false)
  }
  const end=()=>{
    const action=drag.current
    drag.current=null
    if(!action)return
    if(action.kind==='pan'){saveView();return}
    const shape=sceneRef.current.shapes.find(item=>item.id===action.id)
    if(action.kind==='draw'&&shape?.type==='arrow'){
      const from=drawingNodeAt(action.base,action.start)
      const to=drawingNodeAt(action.base,{x:shape.x+(shape.flipX?0:shape.width),y:shape.y+(shape.flipY?0:shape.height)})
      if(from&&to&&from.id!==to.id)updateShape(shape.id,{link:[from.id,to.id]},false)
    }
    if(JSON.stringify(sceneRef.current)!==JSON.stringify(action.base)){
      remember(action.base)
      persist(sceneRef.current)
    }
  }
  const remove=()=>{if(selected){commit({...sceneRef.current,shapes:sceneRef.current.shapes.filter(shape=>shape.id!==selected)});setSelected(null)}}
  const duplicate=()=>{if(selectedShape){const copy={...selectedShape,link:undefined,id:crypto.randomUUID(),x:selectedShape.x+16,y:selectedShape.y+16};commit({...sceneRef.current,shapes:[...sceneRef.current.shapes,copy]});setSelected(copy.id)}}
  const reorder=(front:boolean)=>{if(selectedShape){const rest=sceneRef.current.shapes.filter(shape=>shape.id!==selected);commit({...sceneRef.current,shapes:front?[...rest,selectedShape]:[selectedShape,...rest]})}}
  const imageFile=async(value?:File)=>{
    if(!value)return
    if(!value.type.startsWith('image/')&&!/\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(value.name)){setError(text('Выберите растровое изображение.','Choose a raster image.'));return}
    try{
      let src=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(value)})
      const image=await new Promise<HTMLImageElement>((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=src})
      if(src.length>=1_200_000||!/^data:image\/(png|jpeg|webp|gif|avif);base64,/i.test(src)){
        const scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight)),canvas=document.createElement('canvas')
        canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale))
        const ctx=canvas.getContext('2d');if(!ctx)throw new Error('canvas unavailable');ctx.drawImage(image,0,0,canvas.width,canvas.height)
        for(const quality of [.9,.8,.7,.6,.45]){src=canvas.toDataURL('image/webp',quality);if(src.length<1_200_000)break}
        if(src.length>=1_200_000)throw new Error('image too large')
      }
      const next=fitDrawingImage(image.naturalWidth,image.naturalHeight,src)
      commit({...next,shapes:sceneRef.current.shapes});setError('');requestAnimationFrame(fitAndSave)
    }catch{setError(text('Не удалось открыть изображение.','Could not open the image.'))}
  }
  const key=(event:React.KeyboardEvent)=>{
    event.stopPropagation()
    if((event.target as HTMLElement).closest('input,textarea,select'))return
    if(event.code==='Space'){event.preventDefault();setSpace(true);return}
    if((event.ctrlKey||event.metaKey)&&(event.code==='KeyZ'||event.key.toLowerCase()==='z')){event.preventDefault();event.shiftKey?redo():undo();return}
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='y'){event.preventDefault();redo();return}
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='d'){event.preventDefault();duplicate();return}
    if(selectedShape&&!selectedShape.link&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)){
      event.preventDefault()
      const delta=snap?20:event.shiftKey?10:1
      updateShape(selectedShape.id,{
        x:clamp(selectedShape.x+(event.key==='ArrowRight'?delta:event.key==='ArrowLeft'?-delta:0),0,Math.max(0,scene.width-selectedShape.width)),
        y:clamp(selectedShape.y+(event.key==='ArrowDown'?delta:event.key==='ArrowUp'?-delta:0),0,Math.max(0,scene.height-selectedShape.height))
      })
      return
    }
    if(event.key==='Delete'||event.key==='Backspace'){event.preventDefault();remove();return}
    if(event.key==='Escape'){setSelected(null);setTool('select');return}
    if(event.key==='Enter'&&selectedShape?.type==='text'){event.preventDefault();startText({x:selectedShape.x,y:selectedShape.y},selectedShape);return}
    const next=tools.find(item=>item[4].toLowerCase()===event.key.toLowerCase());if(next){event.preventDefault();setTool(next[0])}
  }
  const button=(name:string,label:string,icon:React.ReactNode,action:()=>void,disabled=false,active=false)=><button key={name} type="button" data-drawing-tool={name} title={label} aria-label={label} aria-pressed={active} disabled={disabled} onClick={()=>{action();if(!input.current?.matches(':focus'))root.current?.focus({preventScroll:true})}}>{icon}</button>
  const fontSizes=[...new Set([12,16,20,24,28,32,40,48,64,80,120,Math.round(selectedShape?.fontSize||fontSize)])].sort((a,b)=>a-b)
  const palette=toolbarHost&&createPortal(
    <div className="canvas-palette" role="group" aria-label={text('Инструменты рисунка','Drawing tools')}>
      <NoteToolStrip className="drawing-toolbar" language={language}>
      <div>{tools.map(([name,ru,en,Icon,shortcut])=>button(name,`${text(ru,en)} · ${shortcut}`,<Icon size={17}/>,()=>{if(editing)finishText();setTool(name)},false,tool===name))}
        {button('card',text('Цветная карточка','Sticky note'),<StickyNote size={16}/>,()=>{
          const rect=viewport.current!.getBoundingClientRect()
          const center=world({clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2})
          startText({x:align(center.x-80),y:align(center.y-18)},undefined,true)
        })}
      </div>
      <div>
        {button('grid',text('Сетка','Grid'),<Grid3X3 size={16}/>,()=>{setGrid(!grid);if(grid)setSnap(false)},false,grid)}
        {button('snap',text('Привязка к сетке','Snap to grid'),<Magnet size={16}/>,()=>{setSnap(!snap);if(!snap)setGrid(true)},false,snap)}
      </div>
      <div>{button('image',text('Добавить изображение','Add image'),<ImagePlus size={17}/>,()=>file.current?.click())}{button('undo',text('Отменить','Undo'),<Undo2 size={17}/>,undo,!past.length)}{button('redo',text('Повторить','Redo'),<Redo2 size={17}/>,redo,!future.length)}</div>
      <label title={text('Цвет линии и текста','Stroke and text color')}><input type="color" aria-label={text('Цвет рисунка','Drawing color')} value={selectedShape?.color||color} onChange={event=>{setColor(event.target.value);if(selected)updateShape(selected,{color:event.target.value})}}/></label>
      <label>{text('Линия','Stroke')}<select aria-label={text('Толщина линии','Stroke width')} value={selectedShape?.strokeWidth||strokeWidth} onChange={event=>{const value=Number(event.target.value);setStrokeWidth(value);if(selected)updateShape(selected,{strokeWidth:value})}}>{[1,2,3,5,8,12,20].map(value=><option key={value}>{value}</option>)}</select></label>
      <label className="drawing-fill-label"><input type="checkbox" checked={(selectedShape?.fill||fill)!=='none'} onChange={event=>{const value=event.target.checked?fillColor:'none';setFill(value);if(selectedShape&&['rect','ellipse','diamond','text'].includes(selectedShape.type))updateShape(selectedShape.id,{fill:value})}}/>{text('Заливка','Fill')}</label>
      <label title={text('Цвет заливки','Fill color')}><input type="color" aria-label={text('Цвет заливки','Fill color')}
        value={selectedShape&&selectedShape.fill!=='none'?selectedShape.fill:fillColor} onChange={event=>{
          const value=event.target.value;setFillColor(value);setFill(value)
          if(selectedShape&&['rect','ellipse','diamond','text'].includes(selectedShape.type))updateShape(selectedShape.id,{fill:value})
        }}/></label>
      <label>{text('Фон','Background')}<input type="color" aria-label={text('Цвет фона','Background color')} value={scene.background==='none'?'#ffffff':scene.background}
        onChange={event=>commit({...scene,background:event.target.value})}/></label>
      <label><span className="drawing-page-size-label">{text('Формат','Page size')}</span>
        <span className="drawing-page-size-control" title={text('Формат','Page size')+' · '+scene.width+' × '+scene.height}>
          <Square size={14} aria-hidden="true"/>
          <select aria-label={text('Формат','Page size')} className="drawing-page-size" value={scene.width+'x'+scene.height} disabled={!!scene.image}
        onChange={event=>{
          const [width,height]=event.target.value.split('x').map(Number)
          const scale=Math.min(width/scene.width,height/scene.height)
          const shapes=scene.shapes.map(shape=>({...shape,x:shape.x*scale,y:shape.y*scale,width:shape.width*scale,height:shape.height*scale,
            ...(shape.fontSize?{fontSize:clamp(shape.fontSize*scale,8,180)}:{})}))
          commit({...scene,width,height,shapes});requestAnimationFrame(fitAndSave)
        }}>
        {Array.from(new Set([scene.width+'x'+scene.height,'960x600','1440x810','1000x1000','800x1200','1920x1200'])).map(size=><option key={size} value={size}>{size.replace('x',' × ')}</option>)}
      </select></span></label>
      <label>{text('Текст','Text')}<select aria-label={text('Размер надписи','Label font size')} value={Math.round(selectedShape?.fontSize||fontSize)} onChange={event=>{const value=Number(event.target.value);setFontSize(value);if(selectedShape?.type==='text')updateShape(selectedShape.id,{fontSize:value,...textSize(selectedShape.text||'',value,selectedShape.bold)})}}>{fontSizes.map(value=><option key={value}>{value}</option>)}</select></label>
      <button type="button" data-drawing-tool="bold" title={text('Жирная надпись','Bold label')} aria-pressed={selectedShape?.type==='text'?selectedShape.bold:bold} onClick={()=>{const next=!(selectedShape?.type==='text'?selectedShape.bold:bold);setBold(next);if(selectedShape?.type==='text')updateShape(selectedShape.id,{bold:next,...textSize(selectedShape.text||'',selectedShape.fontSize||28,next)})}}><b>{translate(language, "B", "B")}</b></button>
      <div className="drawing-object-tools">{button('front',text('На передний план','Bring to front'),<BringToFront size={16}/>,()=>reorder(true),!selectedShape)}{button('back',text('На задний план','Send to back'),<SendToBack size={16}/>,()=>reorder(false),!selectedShape)}{button('duplicate',text('Дублировать','Duplicate'),<Copy size={16}/>,duplicate,!selectedShape)}{button('delete',text('Удалить объект','Delete object'),<AtlasActionIcon action="delete" size={16}/>,remove,!selectedShape)}</div>
      <input ref={file} hidden type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" onChange={event=>{void imageFile(event.target.files?.[0]);event.target.value=''}}/>
      </NoteToolStrip>
    </div>,toolbarHost
  )
  return <section className={`note-canvas${lightMode?' is-light':''}`} ref={root} role="region" aria-label={text('Редактор рисунка','Drawing editor')} tabIndex={-1} onPaste={event=>{const image=Array.from(event.clipboardData.items).find(item=>item.type.startsWith('image/'))?.getAsFile();if(image){event.preventDefault();void imageFile(image)}}} onKeyDown={key} onKeyUp={event=>{event.stopPropagation();if(event.code==='Space')setSpace(false)}}>
    {palette}
    <div className="drawing-viewport" ref={viewport} data-drawing-viewport onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();void imageFile(event.dataTransfer.files[0])}}>
      <svg ref={svg} className="drawing-workspace" style={{cursor:space||tool==='hand'?'grab':tool==='select'?'default':tool==='text'?'text':tool==='erase'?'cell':'crosshair'}} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onDoubleClick={event=>{const id=(event.target as Element).closest('[data-drawing-shape]')?.getAttribute('data-drawing-shape'),shape=scene.shapes.find(item=>item.id===id);if(shape?.type==='text')startText({x:shape.x,y:shape.y},shape)}}>
        <defs><clipPath id={clip}><rect width={scene.width} height={scene.height}/></clipPath>
          <pattern id={gridId} width={20} height={20} patternUnits="userSpaceOnUse"><path d="M0 20V0H20" fill="none" stroke="#829eb4" strokeOpacity=".5" strokeWidth={1/view.zoom}/></pattern>
        </defs>
        <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          <rect width={scene.width} height={scene.height} className="drawing-artboard-shadow"/>
          <g clipPath={`url(#${clip})`}><DrawingSceneView scene={scene}/>
            {grid&&<rect width={scene.width} height={scene.height} fill={`url(#${gridId})`} pointerEvents="none"/>}
          </g>
          {tool==='select'&&selectedShape&&!editing&&<g className="drawing-selection" fill="#fff" stroke="#4383f3" strokeWidth={1.2/view.zoom}><rect x={selectedShape.x-3/view.zoom} y={selectedShape.y-3/view.zoom} width={selectedShape.width+6/view.zoom} height={selectedShape.height+6/view.zoom} fill="none" pointerEvents="none"/>{!selectedShape.link&&[['nw',selectedShape.x,selectedShape.y],['ne',selectedShape.x+selectedShape.width,selectedShape.y],['se',selectedShape.x+selectedShape.width,selectedShape.y+selectedShape.height],['sw',selectedShape.x,selectedShape.y+selectedShape.height]].map(([corner,x,y])=><rect key={String(corner)} data-drawing-resize={corner} x={Number(x)-4/view.zoom} y={Number(y)-4/view.zoom} width={8/view.zoom} height={8/view.zoom} style={{cursor:`${corner}-resize`}}/>)}</g>}
        </g>
      </svg>
      {editedShape&&<textarea ref={input} className="drawing-text-input" aria-label={text('Надпись на рисунке','Drawing label')} placeholder={text('Введите текст','Type text')} value={editedShape.text} style={{left:view.x+editedShape.x*view.zoom,top:view.y+editedShape.y*view.zoom,width:Math.max(180,editedShape.width)*view.zoom,height:Math.max(editedShape.height,48)*view.zoom,fontSize:(editedShape.fontSize||28)*view.zoom,fontWeight:editedShape.bold?700:400,background:editedShape.fill==='none'?scene.background:editedShape.fill,color:editedShape.color,lineHeight:1.3}} onChange={event=>{
          updateShape(editedShape.id,{text:event.target.value,...textSize(event.target.value,editedShape.fontSize||28,editedShape.bold)},false)
          if(event.target.value.trim())persist(sceneRef.current)
        }} onBlur={finishText} onKeyDown={event=>{event.stopPropagation();if(event.key==='Escape'||(event.key==='Enter'&&(event.ctrlKey||event.metaKey))){event.preventDefault();finishText()}}}/>}
    </div>
    <footer><span>{error||(tool==='arrow'?text('Протяните стрелку между двумя фигурами, чтобы связать их','Drag between two shapes to connect them'):text(tool==='text'?'Нажмите в любой точке, чтобы добавить текст':'Пробел + мышь — перемещение · Колесо — масштаб · Ctrl+Z — отмена',tool==='text'?'Click anywhere to add text':'Space + drag — pan · Wheel — zoom · Ctrl+Z — undo'))}</span><div>
      {button('zoom-out',text('Уменьшить','Zoom out'),<Minus size={14}/>,()=>zoomTo(viewRef.current.zoom/1.2))}
      {button('fit',text('Уместить холст','Fit canvas'),<b>{Math.round(view.zoom*100)}%</b>,()=>{setFillMode(false);fitAndSave()})}
      {button('zoom-in',text('Увеличить','Zoom in'),<Plus size={14}/>,()=>zoomTo(viewRef.current.zoom*1.2))}
      {button('fullscreen',filled?text('Вернуть прежний масштаб холста','Restore previous canvas zoom'):text('Заполнить область холстом','Fill the canvas area'),filled?<Minimize2 size={15}/>:<Maximize2 size={15}/>,toggleFillMode,false,filled)}
    </div></footer>
  </section>
}
