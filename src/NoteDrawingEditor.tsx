import { translate, translator } from './translate'
import { type Language } from './language'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight, BringToFront, Check, Circle, Copy, Eraser, Hand, ImagePlus, Minus, MousePointer2, Pencil, Plus, Redo2, Scan, SendToBack, Square, Trash2, Type, Undo2, X } from 'lucide-react'
import { blankDrawing, fitDrawingImage, parseDrawingScene, type DrawingScene, type DrawingShape } from './noteDrawingModel'
import DrawingSceneView from './DrawingSceneView'
import { nearDrawingStroke } from './mapDrawingModel'
import './note-drawing.css'

type Tool='select'|'pen'|'erase'|'rect'|'ellipse'|'arrow'|'text'|'hand'
type Point={x:number;y:number}
type View={x:number;y:number;zoom:number}
type Drag={kind:'pan'|'draw'|'move'|'resize'|'erase';start:Point;client:Point;base:DrawingScene;view:View;id?:string;corner?:string;points?:Point[]}
type Props={initial:DrawingScene;initialTool?:Tool;initialTextPoint?:Point;language:Language;lightMode:boolean;onSave:(scene:DrawingScene)=>void;onClose:()=>void}
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value))
const tools:Array<[Tool,string,string,typeof Pencil,string]>=[['select','Выделение','Select',MousePointer2,'V'],['pen','Карандаш','Pencil',Pencil,'P'],['erase','Ластик','Eraser',Eraser,'E'],['rect','Прямоугольник','Rectangle',Square,'R'],['ellipse','Эллипс','Ellipse',Circle,'O'],['arrow','Стрелка','Arrow',ArrowUpRight,'A'],['text','Текст в точке','Text at point',Type,'T'],['hand','Перемещение холста','Pan canvas',Hand,'H']]
function textSize(value:string,size:number,bold=false){
  const context=document.createElement('canvas').getContext('2d')!
  context.font=`${bold?'700':'400'} ${size}px Arial`
  const lines=value.split('\n')
  return {width:Math.max(24,...lines.map(line=>context.measureText(line||' ').width+12)),height:Math.max(size*1.3,lines.length*size*1.3)}
}
export default function NoteDrawingEditor({initial,initialTool='pen',initialTextPoint,language,lightMode,onSave,onClose}:Props){
  const text=translator(language)
  const [scene,setScene]=useState<DrawingScene>(()=>parseDrawingScene(initial)||blankDrawing()),sceneRef=useRef(scene)
  const [past,setPast]=useState<DrawingScene[]>([]),[future,setFuture]=useState<DrawingScene[]>([]),[tool,setTool]=useState<Tool>(initialTool),[selected,setSelected]=useState<string|null>(null)
  const [color,setColor]=useState('#2463d5'),[fill,setFill]=useState('none'),[strokeWidth,setStrokeWidth]=useState(3),[fontSize,setFontSize]=useState(28),[bold,setBold]=useState(false),[editing,setEditing]=useState<string|null>(null)
  const [view,setView]=useState<View>({x:0,y:0,zoom:1}),viewRef=useRef(view),[space,setSpace]=useState(false),[error,setError]=useState('')
  const viewport=useRef<HTMLDivElement>(null),svg=useRef<SVGSVGElement>(null),root=useRef<HTMLElement>(null),input=useRef<HTMLTextAreaElement>(null),file=useRef<HTMLInputElement>(null),drag=useRef<Drag|null>(null),editBase=useRef<DrawingScene|null>(null)
  const selectedShape=scene.shapes.find(shape=>shape.id===selected),editedShape=scene.shapes.find(shape=>shape.id===editing)
  const show=(next:DrawingScene)=>{sceneRef.current=next;setScene(next)}
  const showView=(next:View)=>{viewRef.current=next;setView(next)}
  const remember=(before:DrawingScene)=>{setPast(items=>[...items.slice(-39),before]);setFuture([])}
  const commit=(next:DrawingScene)=>{if(JSON.stringify(next)===JSON.stringify(sceneRef.current))return;remember(sceneRef.current);show(next)}
  const updateShape=(id:string,patch:Partial<DrawingShape>,rememberChange=true)=>{
    const next={...sceneRef.current,shapes:sceneRef.current.shapes.map(shape=>shape.id===id?{...shape,...patch}:shape)}
    if(rememberChange)commit(next);else show(next)
  }
  const undo=()=>{if(!past.length)return;const previous=past[past.length-1],current=sceneRef.current;setFuture(items=>[current,...items]);setPast(items=>items.slice(0,-1));show(previous);setSelected(null);setEditing(null)}
  const redo=()=>{if(!future.length)return;remember(sceneRef.current);show(future[0]);setFuture(future.slice(1));setSelected(null);setEditing(null)}
  const fit=()=>{
    const rect=viewport.current?.getBoundingClientRect();if(!rect)return
    const current=sceneRef.current,zoom=Math.min(1.3,(rect.width-80)/current.width,(rect.height-80)/current.height)
    showView({x:(rect.width-current.width*zoom)/2,y:(rect.height-current.height*zoom)/2,zoom:Math.max(.15,zoom)})
  }
  const zoomTo=(next:number,anchor?:Point)=>{
    const rect=viewport.current?.getBoundingClientRect();if(!rect)return
    const current=viewRef.current,point=anchor||{x:rect.width/2,y:rect.height/2},zoom=clamp(next,.15,5),ratio=zoom/current.zoom
    showView({zoom,x:point.x-(point.x-current.x)*ratio,y:point.y-(point.y-current.y)*ratio})
  }
  useEffect(()=>{
    root.current?.focus();const observer=new ResizeObserver(fit);if(viewport.current)observer.observe(viewport.current)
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
    show(next);editBase.current=null;setEditing(null);setTool('select');root.current?.focus()
  }
  const startText=(point:Point,shape?:DrawingShape)=>{
    if(editing)finishText()
    const base=sceneRef.current,id=shape?.id||crypto.randomUUID()
    editBase.current=base
    if(!shape){const item:DrawingShape={id,type:'text',x:clamp(point.x,0,scene.width-20),y:clamp(point.y,0,scene.height-20),width:160,height:fontSize*1.3,color,strokeWidth,fill:'none',text:'',fontSize,bold};show({...base,shapes:[...base.shapes,item]})}
    setSelected(id);setEditing(id)
  }
  useEffect(()=>{if(initialTextPoint)startText({x:initialTextPoint.x*sceneRef.current.width,y:initialTextPoint.y*sceneRef.current.height})},[])
  const world=(event:{clientX:number;clientY:number})=>{
    const rect=viewport.current!.getBoundingClientRect(),current=viewRef.current
    return {x:(event.clientX-rect.left-current.x)/current.zoom,y:(event.clientY-rect.top-current.y)/current.zoom}
  }
  const eraseAt=(point:Point)=>{
    const radius=12/viewRef.current.zoom
    const remaining=sceneRef.current.shapes.filter(shape=>shape.type!=='pen'||!nearDrawingStroke((shape.points||[]).map(([x,y])=>({x:shape.x+x*shape.width,y:shape.y+y*shape.height})),point.x,point.y,radius+shape.strokeWidth/2))
    if(remaining.length!==sceneRef.current.shapes.length){show({...sceneRef.current,shapes:remaining});setSelected(null)}
  }
  const start=(event:ReactPointerEvent<SVGSVGElement>)=>{
    if(event.button!==0&&event.button!==1)return
    if((event.target as Element).closest('foreignObject'))return
    event.preventDefault();root.current?.focus();if(editing){finishText();return}
    const point=world(event),target=(event.target as Element).closest('[data-drawing-shape]'),id=target?.getAttribute('data-drawing-shape'),shape=sceneRef.current.shapes.find(item=>item.id===id),corner=(event.target as Element).closest('[data-drawing-resize]')?.getAttribute('data-drawing-resize')
    svg.current?.setPointerCapture(event.pointerId)
    const common={start:point,client:{x:event.clientX,y:event.clientY},base:sceneRef.current,view:viewRef.current}
    if(tool==='hand'||space||event.button===1){drag.current={...common,kind:'pan'};return}
    if(tool==='erase'){setSelected(null);drag.current={...common,kind:'erase'};eraseAt(point);return}
    if(tool==='select'&&corner&&selected){drag.current={...common,kind:'resize',id:selected,corner};return}
    if(tool==='select'){
      setSelected(id||null);if(shape)drag.current={...common,kind:'move',id:shape.id};return
    }
    if(point.x<0||point.x>scene.width||point.y<0||point.y>scene.height)return
    if(tool==='text'){startText(point,shape?.type==='text'?shape:undefined);return}
    const nextId=crypto.randomUUID(),item:DrawingShape={id:nextId,type:tool,x:point.x,y:point.y,width:1,height:1,color,strokeWidth,fill,...(tool==='pen'?{points:[[0,0]] as [number,number][]}:{})}
    show({...sceneRef.current,shapes:[...sceneRef.current.shapes,item]});setSelected(tool==='pen'?null:nextId);drag.current={...common,kind:'draw',id:nextId,points:[point]}
  }
  const move=(event:ReactPointerEvent<SVGSVGElement>)=>{
    const action=drag.current;if(!action)return
    const point=world(event)
    if(action.kind==='erase'){eraseAt(point);return}
    if(action.kind==='pan'){showView({...action.view,x:action.view.x+event.clientX-action.client.x,y:action.view.y+event.clientY-action.client.y});return}
    if(action.kind==='move'){
      const item=action.base.shapes.find(shape=>shape.id===action.id)!
      updateShape(item.id,{x:clamp(item.x+point.x-action.start.x,-4000,4000),y:clamp(item.y+point.y-action.start.y,-4000,4000)},false);return
    }
    if(action.kind==='resize'){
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
  const end=()=>{const action=drag.current;if(action&&action.kind!=='pan'&&JSON.stringify(sceneRef.current)!==JSON.stringify(action.base))remember(action.base);drag.current=null}
  const remove=()=>{if(selected){commit({...sceneRef.current,shapes:sceneRef.current.shapes.filter(shape=>shape.id!==selected)});setSelected(null)}}
  const duplicate=()=>{if(selectedShape){const copy={...selectedShape,id:crypto.randomUUID(),x:selectedShape.x+16,y:selectedShape.y+16};commit({...sceneRef.current,shapes:[...sceneRef.current.shapes,copy]});setSelected(copy.id)}}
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
      commit({...next,shapes:sceneRef.current.shapes});setError('');requestAnimationFrame(fit)
    }catch{setError(text('Не удалось открыть изображение.','Could not open the image.'))}
  }
  const save=()=>{
    if(editing)finishText()
    const valid=parseDrawingScene(sceneRef.current)
    if(!valid){setError(text('Рисунок слишком большой. Удалите часть объектов или упростите линии.','Drawing is too large. Remove some objects or simplify the lines.'));return}
    onSave(valid)
  }
  const key=(event:React.KeyboardEvent)=>{
    event.stopPropagation()
    if((event.target as HTMLElement).closest('input,textarea,select'))return
    if(event.code==='Space'){event.preventDefault();setSpace(true);return}
    if((event.ctrlKey||event.metaKey)&&(event.code==='KeyZ'||event.key.toLowerCase()==='z')){event.preventDefault();event.shiftKey?redo():undo();return}
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='y'){event.preventDefault();redo();return}
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='d'){event.preventDefault();duplicate();return}
    if(event.key==='Delete'||event.key==='Backspace'){event.preventDefault();remove();return}
    if(event.key==='Escape'){setSelected(null);setTool('select');return}
    if(event.key==='Enter'&&selectedShape?.type==='text'){event.preventDefault();startText({x:selectedShape.x,y:selectedShape.y},selectedShape);return}
    const next=tools.find(item=>item[4].toLowerCase()===event.key.toLowerCase());if(next){event.preventDefault();setTool(next[0])}
  }
  const button=(name:string,label:string,icon:React.ReactNode,action:()=>void,disabled=false,active=false)=><button type="button" data-drawing-tool={name} title={label} aria-label={label} aria-pressed={active} disabled={disabled} onClick={action}>{icon}</button>
  const fontSizes=[...new Set([12,16,20,24,28,32,40,48,64,80,120,Math.round(selectedShape?.fontSize||fontSize)])].sort((a,b)=>a-b)
  return createPortal(<section className={`note-drawing-modal${lightMode?' is-light':''}`} ref={root} role="dialog" aria-modal="true" aria-label={text('Редактор рисунка','Drawing editor')} tabIndex={-1} onPaste={event=>{const image=Array.from(event.clipboardData.items).find(item=>item.type.startsWith('image/'))?.getAsFile();if(image){event.preventDefault();void imageFile(image)}}} onKeyDown={key} onKeyUp={event=>{event.stopPropagation();if(event.code==='Space')setSpace(false)}}>
    <header><span><Pencil size={17}/><b>{text(scene.image?'Рисунок на изображении':'Рисунок',scene.image?'Draw on image':'Drawing')}</b><small>{scene.width} × {scene.height}</small></span><div><button type="button" className="drawing-cancel" onClick={onClose}>{text('Отмена','Cancel')}</button><button type="button" className="drawing-save" data-drawing-tool="save" onClick={save} disabled={!scene.image&&!scene.shapes.some(shape=>shape.type!=='text'||shape.text?.trim())}><Check size={15}/>{text('Сохранить в записи','Save to note')}</button><button type="button" aria-label={text('Закрыть рисунок','Close drawing')} onClick={onClose}><X size={18}/></button></div></header>
    <div className="drawing-toolbar" role="toolbar" aria-label={text('Инструменты рисунка','Drawing tools')}>
      <div>{tools.map(([name,ru,en,Icon,shortcut])=>button(name,`${text(ru,en)} · ${shortcut}`,<Icon size={17}/>,()=>{if(editing)finishText();setTool(name)},false,tool===name))}</div>
      <div>{button('image',text('Добавить изображение','Add image'),<ImagePlus size={17}/>,()=>file.current?.click())}{button('undo',text('Отменить','Undo'),<Undo2 size={17}/>,undo,!past.length)}{button('redo',text('Повторить','Redo'),<Redo2 size={17}/>,redo,!future.length)}</div>
      <label title={text('Цвет линии и текста','Stroke and text color')}><input type="color" aria-label={text('Цвет рисунка','Drawing color')} value={selectedShape?.color||color} onChange={event=>{setColor(event.target.value);if(selected)updateShape(selected,{color:event.target.value})}}/></label>
      <label>{text('Линия','Stroke')}<select aria-label={text('Толщина линии','Stroke width')} value={selectedShape?.strokeWidth||strokeWidth} onChange={event=>{const value=Number(event.target.value);setStrokeWidth(value);if(selected)updateShape(selected,{strokeWidth:value})}}>{[1,2,3,5,8,12,20].map(value=><option key={value}>{value}</option>)}</select></label>
      <label className="drawing-fill-label"><input type="checkbox" checked={(selectedShape?.fill||fill)!=='none'} onChange={event=>{const value=event.target.checked?color:'none';setFill(value);if(selectedShape&&['rect','ellipse'].includes(selectedShape.type))updateShape(selectedShape.id,{fill:value})}}/>{text('Заливка','Fill')}</label>
      <label>{text('Текст','Text')}<select aria-label={text('Размер надписи','Label font size')} value={Math.round(selectedShape?.fontSize||fontSize)} onChange={event=>{const value=Number(event.target.value);setFontSize(value);if(selectedShape?.type==='text')updateShape(selectedShape.id,{fontSize:value,...textSize(selectedShape.text||'',value,selectedShape.bold)})}}>{fontSizes.map(value=><option key={value}>{value}</option>)}</select></label>
      <button type="button" data-drawing-tool="bold" title={text('Жирная надпись','Bold label')} aria-pressed={selectedShape?.type==='text'?selectedShape.bold:bold} onClick={()=>{const next=!(selectedShape?.type==='text'?selectedShape.bold:bold);setBold(next);if(selectedShape?.type==='text')updateShape(selectedShape.id,{bold:next,...textSize(selectedShape.text||'',selectedShape.fontSize||28,next)})}}><b>{translate(language, "B", "B")}</b></button>
      <div className="drawing-object-tools">{button('front',text('На передний план','Bring to front'),<BringToFront size={16}/>,()=>reorder(true),!selectedShape)}{button('back',text('На задний план','Send to back'),<SendToBack size={16}/>,()=>reorder(false),!selectedShape)}{button('duplicate',text('Дублировать','Duplicate'),<Copy size={16}/>,duplicate,!selectedShape)}{button('delete',text('Удалить объект','Delete object'),<Trash2 size={16}/>,remove,!selectedShape)}</div>
      <input ref={file} hidden type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" onChange={event=>{void imageFile(event.target.files?.[0]);event.target.value=''}}/>
    </div>
    <div className="drawing-viewport" ref={viewport} data-drawing-viewport onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();void imageFile(event.dataTransfer.files[0])}}>
      <svg ref={svg} className="drawing-workspace" style={{cursor:space||tool==='hand'?'grab':tool==='select'?'default':tool==='text'?'text':tool==='erase'?'cell':'crosshair'}} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onDoubleClick={event=>{const id=(event.target as Element).closest('[data-drawing-shape]')?.getAttribute('data-drawing-shape'),shape=scene.shapes.find(item=>item.id===id);if(shape?.type==='text')startText({x:shape.x,y:shape.y},shape)}}>
        <defs><clipPath id="note-drawing-artboard"><rect width={scene.width} height={scene.height}/></clipPath></defs>
        <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          <rect width={scene.width} height={scene.height} className="drawing-artboard-shadow"/>
          <g clipPath="url(#note-drawing-artboard)"><DrawingSceneView scene={scene}/></g>
          {tool==='select'&&selectedShape&&!editing&&<g className="drawing-selection" fill="#fff" stroke="#4383f3" strokeWidth={1.2/view.zoom}><rect x={selectedShape.x-3/view.zoom} y={selectedShape.y-3/view.zoom} width={selectedShape.width+6/view.zoom} height={selectedShape.height+6/view.zoom} fill="none" pointerEvents="none"/>{[['nw',selectedShape.x,selectedShape.y],['ne',selectedShape.x+selectedShape.width,selectedShape.y],['se',selectedShape.x+selectedShape.width,selectedShape.y+selectedShape.height],['sw',selectedShape.x,selectedShape.y+selectedShape.height]].map(([corner,x,y])=><rect key={String(corner)} data-drawing-resize={corner} x={Number(x)-4/view.zoom} y={Number(y)-4/view.zoom} width={8/view.zoom} height={8/view.zoom} style={{cursor:`${corner}-resize`}}/>)}</g>}
        </g>
      </svg>
      {editedShape&&<textarea ref={input} className="drawing-text-input" aria-label={text('Надпись на рисунке','Drawing label')} placeholder={text('Введите текст','Type text')} value={editedShape.text} style={{left:view.x+editedShape.x*view.zoom,top:view.y+editedShape.y*view.zoom,width:Math.max(180,editedShape.width)*view.zoom,height:Math.max(editedShape.height,48)*view.zoom,fontSize:(editedShape.fontSize||28)*view.zoom,fontWeight:editedShape.bold?700:400,color:editedShape.color,lineHeight:1.3}} onChange={event=>updateShape(editedShape.id,{text:event.target.value,...textSize(event.target.value,editedShape.fontSize||28,editedShape.bold)},false)} onBlur={finishText} onKeyDown={event=>{event.stopPropagation();if(event.key==='Escape'||(event.key==='Enter'&&(event.ctrlKey||event.metaKey))){event.preventDefault();finishText()}}}/>}
    </div>
    <footer><span>{error||text(tool==='text'?'Нажмите в любой точке, чтобы добавить текст':'Пробел + мышь — перемещение · Колесо — масштаб · Ctrl+Z — отмена',tool==='text'?'Click anywhere to add text':'Space + drag — pan · Wheel — zoom · Ctrl+Z — undo')}</span><div>{button('zoom-out',text('Уменьшить','Zoom out'),<Minus size={14}/>,()=>zoomTo(viewRef.current.zoom/1.2))}<b>{Math.round(view.zoom*100)}%</b>{button('zoom-in',text('Увеличить','Zoom in'),<Plus size={14}/>,()=>zoomTo(viewRef.current.zoom*1.2))}{button('fit',text('Уместить холст','Fit canvas'),<Scan size={15}/>,fit)}</div></footer>
  </section>,document.body)
}
