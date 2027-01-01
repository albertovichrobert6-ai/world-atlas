import { translate, translator } from './translate'
import { type Language } from './language'
import { FlagImage } from './FlagImage'
import { NotePinIcon } from './NotePinIcon'
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import { NodeSelection, type SelectionBookmark } from '@tiptap/pm/state'
import StarterKit from '@tiptap/starter-kit'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { TableKit } from '@tiptap/extension-table'
import { Color, FontSize, TextStyle } from '@tiptap/extension-text-style'
import TextAlign from '@tiptap/extension-text-align'
import Highlight from '@tiptap/extension-highlight'
import Image from '@tiptap/extension-image'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
import { Placeholder } from '@tiptap/extensions'
import { PanelTopClose, PanelTopOpen, GripVertical, AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, BookOpen, Braces, Check, Code2, FilePlus2, Heading2, Heading3, Highlighter, ImagePlus, IndentDecrease, IndentIncrease, Italic, Link2, List, ListOrdered, ListTodo, Minus, PencilRuler, TextCursorInput, PanelLeftClose, PanelLeftOpen, Quote, Redo2, Search, Strikethrough, Subscript as SubscriptIcon, Superscript as SuperscriptIcon, Table2, Type, Underline, Undo2, X } from 'lucide-react'
import { cleanNoteHtml, initialNoteHtml, safeNoteImage, safeNoteLink } from './noteFormatting'
import './record-editor.css'
import { NoteToolStrip } from './NoteToolStrip'
import { NoteAudio } from './NoteAudio'
import { NoteDrawing } from './NoteDrawing'
import { NoteLongRuns } from './NoteLongRuns'
import { blankDrawing, drawingText, fitDrawingImage, parseDrawingScene, type DrawingScene } from './noteDrawingModel'
import type { DrawingCamera } from './NoteDrawingEditor'
import { useWorkspace } from './WorkspaceContext'
import { NOTE_CAMERAS_KEY, readWorkspaceJson } from './workspaceModel'
const NoteDrawingEditor=lazy(()=>import('./NoteDrawingEditor'))

type SavedCanvas=Partial<DrawingCamera>&{open?:boolean;filled?:boolean}

function isDrawingCamera(camera:SavedCanvas|undefined):camera is DrawingCamera {
  if(!camera?.view)return false
  const {width,height,view:{x,y,zoom}}=camera
  return typeof width==='number'&&typeof height==='number'&&width>0&&height>0
    &&[width,height,x,y,zoom].every(Number.isFinite)&&zoom>=.06&&zoom<=5
}

export type ToolbarPlacement='top'|'left'|'right'|'header'
export type ToolbarCountryAnchor={id:string;offset:number;keyboard:boolean}

type Props={toolbarCountryAnchor:RefObject<ToolbarCountryAnchor|null>;showCountryTabs:boolean;headerHidden:boolean;onToggleHeader:()=>void;countSlotId:string;toolbarPlacement:ToolbarPlacement;moveToolbar:(position:ToolbarPlacement)=>void;toolHost:HTMLDivElement|null;active:boolean;split:boolean;canSplit:boolean;onSplit:()=>void;id:string;countryName:string;focusRequest:{id:string}|null;onFocusHandled:(request:{id:string})=>void;note:string;noteHtml?:string;language:Language;lightMode:boolean;focusMode:boolean;setFocusMode:(value:boolean)=>void;onFindCountry:()=>void;countryTabs:{id:string;name:string;code:string;pinned:boolean;canPin:boolean}[];onSelectCountry:(id:string)=>void;onTogglePin:(id:string)=>void;onChange:(note:string,html:string)=>void}
type Menu='link'|'image'|'table'|'color'|'highlight'|null
const palette=['#25333b','#6b7b86','#dce7ed','#c44e52','#cf852b','#3f9a70','#3976c6','#8060b7']
const highlights=['#fff0a8','#c5ebd7','#c9e1fa','#e5d5f5','#f9cbd2','#f8d9b7']

export default function RecordEditor(props:Props) {
  const {storage}=useWorkspace()
  const {id,countryName,focusRequest,onFocusHandled,note,noteHtml,language,lightMode,onChange,focusMode,setFocusMode,onFindCountry,countryTabs,onSelectCountry,onTogglePin}=props
  const text=translator(language)
  const showCountryTabs=props.active&&props.showCountryTabs
  const verticalToolbar=props.toolbarPlacement==='left'||props.toolbarPlacement==='right'
  const headerToggleLabel=props.headerHidden?text('Показать верхнюю панель атласа','Show atlas header'):text('Скрыть верхнюю панель атласа','Hide atlas header')
  const localeRef=useRef({language,countryName})
  localeRef.current={language,countryName}
  const [countHost,setCountHost]=useState<HTMLElement|null>(null)
  useLayoutEffect(()=>{
    setCountHost(document.getElementById(props.countSlotId))
  },[props.countSlotId])
  const [canvasHost,setCanvasHost]=useState<HTMLDivElement|null>(null)
  const [preview,setPreview]=useState(false),[menu,setMenu]=useState<Menu>(null),[error,setError]=useState(''),[imageTextMode,setImageTextMode]=useState(false)
  const [board,setBoard]=useState<{scene:DrawingScene;tool:'pen'|'select'|'text';point?:{x:number;y:number};filled:boolean}|null>(null)
  const drawingCamera=useRef<DrawingCamera|null>(null)
  const saveCanvas=(patch:SavedCanvas)=>{
    try {
      const saved=readWorkspaceJson<Record<string,SavedCanvas>>(storage,NOTE_CAMERAS_KEY,{})
      storage.setItem(NOTE_CAMERAS_KEY,JSON.stringify({...saved,[id]:{...saved[id],...patch}}))
    } catch {}
  }
  const [url,setUrl]=useState(''),[label,setLabel]=useState(''),[rows,setRows]=useState(3),[columns,setColumns]=useState(3)
  const [popupStyle,setPopupStyle]=useState<CSSProperties>({}),[customColor,setCustomColor]=useState('#3976c6')
  const root=useRef<HTMLDivElement>(null),popup=useRef<HTMLElement>(null),anchor=useRef<HTMLButtonElement|null>(null),selection=useRef({from:1,to:1})
  const changeRef=useRef(onChange),lastEmitted=useRef({note:note||'',html:noteHtml||''}),editorRef=useRef<Editor|null>(null)
  const countryTabsRef=useRef<HTMLDivElement>(null)
  const [countryMenu,setCountryMenu]=useState<{id:string;x:number;y:number}|null>(null)
  useEffect(()=>{
    if(!countryMenu)return
    const close=(event:PointerEvent)=>{if(!(event.target as HTMLElement).closest('.record-country-menu'))setCountryMenu(null)}
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setCountryMenu(null)}}
    document.addEventListener('pointerdown',close);document.addEventListener('keydown',escape,true)
    return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape,true)}
  },[countryMenu])
  const boardBookmark=useRef<SelectionBookmark|null>(null),drawingEdit=useRef<(scene:DrawingScene,position?:number,tool?:'pen'|'select'|'text',point?:{x:number;y:number})=>void>(()=>{}),imageAction=useRef<(image:HTMLImageElement,event?:MouseEvent)=>boolean>(()=>false),imageMode=useRef(false)
  changeRef.current=onChange;imageMode.current=imageTextMode
  // Only seed a newly created editor. The sync effect below handles external edits.
  const initialContent=useMemo(()=>initialNoteHtml(note,noteHtml),[id])
  const editor=useEditor({
    extensions:[
      StarterKit.configure({heading:{levels:[1,2,3,4,5,6]},link:{openOnClick:false,autolink:true,defaultProtocol:'https',isAllowedUri:url=>safeNoteLink(url)}}),
      TaskList,TaskItem.configure({nested:true,onReadOnlyChecked:()=>false}),TableKit.configure({table:{resizable:true}}),
      TextStyle,Color,FontSize,TextAlign.configure({types:['heading','paragraph']}),Highlight.configure({multicolor:true}),
      Image.configure({allowBase64:true}),Subscript,Superscript,NoteAudio,NoteLongRuns,NoteDrawing.configure({onEdit:(scene,position)=>drawingEdit.current(scene,position,'select')}),
      Placeholder.configure({placeholder:()=>translate(localeRef.current.language, 'Что вы хотите запомнить о стране «{0}»?', 'What would you like to remember about {0}?', localeRef.current.countryName)}),
    ],
    content:initialContent,shouldRerenderOnTransaction:true,
    editorProps:{
      attributes:{class:'records-editor record-edit-surface',role:'textbox','aria-multiline':'true','aria-label':text("Текст записи: {0}", "Note text: {0}", countryName),lang:language,spellcheck:'true'},
      transformPastedHTML:cleanNoteHtml,
      handleDOMEvents:{click:(_view,event)=>{const image=(event.target as HTMLElement).closest('img');return imageMode.current&&image?imageAction.current(image,event):false},dblclick:(_view,event)=>{const image=(event.target as HTMLElement).closest('img');return image?imageAction.current(image):false}},
    },
    onUpdate:({editor:instance})=>{
      const html=instance.isEmpty?'':cleanNoteHtml(instance.getHTML())
      const plain=instance.isEmpty?'':instance.getText({blockSeparator:'\n\n',textSerializers:{image:({node})=>node.attrs.alt||text('[Изображение]','[Image]'),noteAudio:()=>text('[Голосовая запись]','[Voice recording]'),noteDrawing:({node})=>{const scene=parseDrawingScene(node.attrs.scene);return [text('[Рисунок]','[Drawing]'),scene?drawingText(scene):''].filter(Boolean).join('\n')}}}).trim()||text('[Таблица или медиа]','[Table or media]')
      lastEmitted.current={note:plain,html};changeRef.current(plain,html)
    },
  },[id])
  editorRef.current=editor
  useEffect(()=>{
    if(!editor||editor.isDestroyed)return
    const editorProps=editor.options.editorProps
    editor.setOptions({editorProps:{...editorProps,attributes:{...editorProps.attributes,lang:language,
      'aria-label':translate(language,'Текст записи: {0}','Note text: {0}',countryName)}}})
    editor.view.dispatch(editor.state.tr)
  },[editor,language,countryName])
  useEffect(()=>{
    const tabs=countryTabsRef.current
    if(!tabs||verticalToolbar)return
    const wheel=(event:WheelEvent)=>{
      if(event.ctrlKey||event.metaKey||tabs.scrollWidth<=tabs.clientWidth||Math.abs(event.deltaX)>Math.abs(event.deltaY))return
      event.preventDefault()
      tabs.scrollLeft+=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?tabs.clientWidth:1)
    }
    tabs.addEventListener('wheel',wheel,{passive:false})
    return()=>tabs.removeEventListener('wheel',wheel)
  },[showCountryTabs,editor,props.split,props.toolbarPlacement,props.toolHost])
  useEffect(()=>{
    const container=countryTabsRef.current, active=container?.querySelector<HTMLElement>('[aria-current="true"]')
    if(container && active && !verticalToolbar)container.scrollLeft=Math.max(0,container.scrollLeft+active.getBoundingClientRect().left-container.getBoundingClientRect().left-(container.clientWidth-active.offsetWidth)/2)
  },[id,showCountryTabs,editor,props.split,props.toolbarPlacement,props.toolHost])
  const {toolbarCountryAnchor,toolHost}=props
  useLayoutEffect(()=>{
    const anchor=toolbarCountryAnchor.current
    if(!verticalToolbar||!showCountryTabs||!toolHost||anchor?.id!==id)return
    const activeTab=countryTabsRef.current?.querySelector<HTMLElement>('[aria-current="true"]')
    if(!activeTab)return
    const restore=()=>{
      if(toolbarCountryAnchor.current!==anchor)return
      toolbarCountryAnchor.current=null
      toolHost.scrollTop+=activeTab.getBoundingClientRect().top-toolHost.getBoundingClientRect().top-anchor.offset
      if(anchor.keyboard)activeTab.focus({preventScroll:true})
    }
    // The canvas tools are portalled in after their slot mounts.
    if(board){
      if(!canvasHost)return
      if(!canvasHost.firstElementChild){
        const observer=new MutationObserver(()=>{
          if(!canvasHost.firstElementChild)return
          observer.disconnect()
          restore()
        })
        observer.observe(canvasHost,{childList:true})
        return()=>observer.disconnect()
      }
    }
    restore()
  },[board,canvasHost,editor,id,showCountryTabs,toolHost,toolbarCountryAnchor,verticalToolbar])

  const selectToolbarCountry=(event:ReactMouseEvent<HTMLButtonElement>,countryId:string)=>{
    if(verticalToolbar&&toolHost&&countryId!==id){
      toolbarCountryAnchor.current={
        id:countryId,
        offset:event.currentTarget.getBoundingClientRect().top-toolHost.getBoundingClientRect().top,
        keyboard:event.detail===0,
      }
    }
    onSelectCountry(countryId)
  }

  drawingEdit.current=(scene,position,tool='pen',point)=>{
    const instance=editorRef.current;if(!instance||instance.isDestroyed||!instance.isEditable)return
    const target=position===undefined?null:instance.state.doc.nodeAt(position)
    const saved=readWorkspaceJson<Record<string,SavedCanvas>>(storage,NOTE_CAMERAS_KEY,{})[id]
    drawingCamera.current=isDrawingCamera(saved)?saved:null
    boardBookmark.current=target&&position!==undefined?NodeSelection.create(instance.state.doc,position).getBookmark():instance.state.selection.getBookmark()
    setBoard({scene,tool,point,filled:saved?.filled===true});setImageTextMode(false);setMenu(null)
    if(saved?.open!==true)saveCanvas({open:true})
  }
  const openCanvas=()=>{
    if(!editor||board)return
    let first:number|undefined
    editor.state.doc.descendants((node,pos)=>{
      if(first===undefined&&node.type.name==='noteDrawing')first=pos
    })
    if(first!==undefined){
      drawingEdit.current(editor.state.doc.nodeAt(first)!.attrs.scene,first,'select')
    }else{
      drawingEdit.current({...blankDrawing(),background:lightMode?'#ffffff':'#202b33'})
      boardBookmark.current=null
    }
  }
  imageAction.current=(image,event)=>{
    const instance=editorRef.current;if(!instance||!instance.isEditable)return false
    let position=instance.view.posAtDOM(image,0)
    if(instance.state.doc.nodeAt(position)?.type.name!=='image'){let found:number|undefined;instance.state.doc.descendants((node,pos)=>{if(found===undefined&&node.type.name==='image'&&node.attrs.src===image.getAttribute('src'))found=pos});if(found===undefined)return false;position=found}
    const rect=image.getBoundingClientRect(),point=event?{x:Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width)),y:Math.max(0,Math.min(1,(event.clientY-rect.top)/rect.height))}:undefined
    drawingEdit.current(fitDrawingImage(image.naturalWidth||image.width||960,image.naturalHeight||image.height||600,image.getAttribute('src')||image.src),position,'text',point);event?.preventDefault();return true
  }
  useEffect(()=>{
    if(!editor)return
    const map=({transaction}:{transaction:import('@tiptap/pm/state').Transaction})=>{if(boardBookmark.current)boardBookmark.current=boardBookmark.current.map(transaction.mapping)}
    editor.on('transaction',map);return()=>{editor.off('transaction',map)}
  },[editor])
  useEffect(()=>{editorRef.current=editor;return()=>{editorRef.current=null}},[editor])
  useEffect(()=>{
    if(!editor||editor.isDestroyed)return
    if((note||'')===lastEmitted.current.note&&(noteHtml||'')===lastEmitted.current.html)return
    setBoard(null);boardBookmark.current=null
    editor.commands.setContent(initialNoteHtml(note,noteHtml),{emitUpdate:false})
    lastEmitted.current={note:note||'',html:noteHtml||''}
  },[editor,note,noteHtml])
  useEffect(()=>{if(editor&&!editor.isDestroyed){editor.setEditable(!preview,false);editor.view.dispatch(editor.state.tr.setMeta('addToHistory',false))}},[editor,preview])
  useEffect(()=>{
    if(editor&&readWorkspaceJson<Record<string,SavedCanvas>>(storage,NOTE_CAMERAS_KEY,{})[id]?.open===true)openCanvas()
  },[editor,id,storage])
  useEffect(() => {
    if (!editor || !focusRequest) return
    if(board){onFocusHandled(focusRequest);return}
    if (preview) {
      setPreview(false)
      return
    }
    editor.commands.focus('end', { scrollIntoView: false })
    onFocusHandled(focusRequest)
  }, [editor, focusRequest, onFocusHandled, preview])
  useEffect(()=>{
    if(!props.active||board||(!menu&&!focusMode&&!imageTextMode))return
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(imageTextMode)setImageTextMode(false);else if(menu){setMenu(null);editor?.commands.focus()}else setFocusMode(false)}}
    document.addEventListener('keydown',escape,true)
    return()=>document.removeEventListener('keydown',escape,true)
  },[menu,focusMode,imageTextMode,board,editor,props.active])
  useEffect(()=>{
    if(!props.active){setMenu(null);return}
    if(!menu)return
    const position=()=>{
      const rect=anchor.current?.getBoundingClientRect();if(!rect)return
      const width=Math.min(menu==='table'?340:320,innerWidth-24),below=innerHeight-rect.bottom-18,above=rect.top-18,up=below<260&&above>below
      setPopupStyle({width,left:Math.max(12,Math.min(rect.left,innerWidth-width-12)),top:up?rect.top-7:rect.bottom+7,maxHeight:Math.max(120,Math.min(480,up?above:below)),transform:up?'translateY(-100%)':undefined})
    }
    const outside=(event:PointerEvent)=>{if(!popup.current?.contains(event.target as Node)&&!(event.target as HTMLElement).closest('[data-record-menu]'))setMenu(null)}
    position();document.addEventListener('pointerdown',outside);window.addEventListener('resize',position)
    return()=>{document.removeEventListener('pointerdown',outside);window.removeEventListener('resize',position)}
  },[menu,focusMode,props.active])
  if(!editor)return <div className="records-editor-loading">{text('Открываю редактор…','Opening editor…')}</div>
  const readonly=preview
  const run=(command:(editor:Editor)=>unknown)=>{if(!readonly)command(editor)}
  const can=editor.can()
  const availability:Record<string,boolean>={bold:can.toggleBold(),italic:can.toggleItalic(),strike:can.toggleStrike(),underline:can.toggleUnderline(),'inline-code':can.toggleCode(),subscript:can.toggleSubscript(),superscript:can.toggleSuperscript(),'bullet-list':can.toggleBulletList(),'ordered-list':can.toggleOrderedList(),'task-list':can.toggleTaskList(),quote:can.toggleBlockquote(),'code-block':can.toggleCodeBlock()}
  const tool=(name:string,ru:string,en:string,icon:ReactNode,action:()=>void,active=false,disabled=false)=> <button key={name} type="button" data-record-tool={name} title={text(ru,en)} aria-label={text(ru,en)} aria-pressed={active} disabled={disabled||readonly||availability[name]===false} onClick={action}>{icon}</button>
  const open=(kind:Exclude<Menu,null>,button:HTMLButtonElement)=>{
    if(kind==='link'&&editor.isActive('link'))editor.chain().focus().extendMarkRange('link').run()
    anchor.current=button;selection.current={from:editor.state.selection.from,to:editor.state.selection.to};setError('')
    if(kind==='link'){setUrl(editor.getAttributes('link').href||'');setLabel(editor.state.doc.textBetween(selection.current.from,selection.current.to,' '))}
    if(kind==='image'){setUrl('');setLabel('')}
    setMenu(current=>current===kind?null:kind)
  }
  const menuTool=(kind:Exclude<Menu,null>,ru:string,en:string,icon:ReactNode)=> <button type="button" data-record-tool={kind} data-record-menu={kind} title={text(ru,en)} aria-label={text(ru,en)} aria-expanded={menu===kind} aria-haspopup="dialog" disabled={readonly||((kind==='color'||kind==='highlight'||kind==='link')&&editor.isActive('codeBlock'))} onClick={event=>open(kind,event.currentTarget)}>{icon}</button>
  const withSelection=()=>editor.chain().focus().setTextSelection(selection.current)
  const insertLink=()=>{
    const href=url.trim();if(!safeNoteLink(href)){setError(text('Введите ссылку https://, http:// или mailto:.','Enter an https://, http:// or mailto: link.'));return}
    const value=label.trim()||href,old=editor.state.doc.textBetween(selection.current.from,selection.current.to,' ')
    if(old===value&&old)withSelection().setLink({href}).run()
    else withSelection().insertContent({type:'text',text:value,marks:[{type:'link',attrs:{href,target:'_blank',rel:'noopener noreferrer'}}]}).run()
    setMenu(null)
  }
  const insertImage=()=>{
    if(!safeNoteImage(url.trim())){setError(text('Нужен адрес изображения http(s) или выбранный файл.','Use an http(s) image URL or choose a file.'));return}
    withSelection().setImage({src:url.trim(),alt:label.trim()||text('Изображение','Image')}).run();setMenu(null)
  }
  const imageFile=async(file?:File)=>{
    if(!file)return
    setUrl('');setError('')
    if(!file.type.startsWith('image/')&&!/\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(file.name)){setError(text('Выберите изображение.','Choose an image.'));return}
    try{
      let src=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(file)})
      if(!safeNoteImage(src)){
        const image=await new Promise<HTMLImageElement>((resolve,reject)=>{const img=new window.Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=src})
        const canvas=document.createElement('canvas'),context=canvas.getContext('2d');if(!context)throw new Error('canvas unavailable')
        let scale=Math.min(1,2000/Math.max(image.naturalWidth,image.naturalHeight))
        for(let attempt=0;attempt<6;attempt++){
          canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale))
          context.drawImage(image,0,0,canvas.width,canvas.height)
          for(const quality of [.9,.8,.7,.6,.45]){src=canvas.toDataURL('image/webp',quality);if(safeNoteImage(src))break}
          if(safeNoteImage(src))break
          scale*=.75
        }
        if(!safeNoteImage(src))throw new Error('image too large')
      }
      setUrl(src);if(!label)setLabel(file.name);setError('')
    }catch{setError(text('Не удалось открыть изображение. Попробуйте другой файл.','Could not open the image. Try another file.'))}
  }
  const startDrawing=(textMode=false)=>{
    const selected=editor.state.selection instanceof NodeSelection?editor.state.selection.node:null,position=editor.state.selection.from
    if(selected?.type.name==='noteDrawing'){drawingEdit.current(parseDrawingScene(selected.attrs.scene)||blankDrawing(),position,textMode?'text':'select');return}
    if(selected?.type.name==='image'){const dom=editor.view.nodeDOM(position),image=dom instanceof HTMLImageElement?dom:dom instanceof HTMLElement?dom.querySelector('img'):null;if(image){imageAction.current(image);if(!textMode)setBoard(current=>current?{...current,tool:'pen'}:null);return}}
    if(textMode){setImageTextMode(value=>!value);return}
    drawingEdit.current(blankDrawing())
  }
  const saveDrawing=(scene:DrawingScene)=>{
    if(editor.isDestroyed)return
    const {state,view}=editor
    const target=boardBookmark.current?.resolve(state.doc)
    const replace=target instanceof NodeSelection&&['image','noteDrawing'].includes(target.node.type.name)
    const drawing=state.schema.nodes.noteDrawing.create({scene})
    // Never replace a text selection when switching views.
    const at=replace?target.from:state.doc.content.size
    const tr=state.tr.replaceWith(at,replace?target.to:at,drawing)
    view.dispatch(tr)
    boardBookmark.current=NodeSelection.create(editor.state.doc,at).getBookmark()
  }
  const closeCanvas=()=>{
    if(board)saveCanvas({open:false})
    boardBookmark.current=null
    setBoard(null)
  }
  const noteText=countHost?editor.getText():''
  const words=noteText.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)?.length||0
  const countLabel=(value:number,one:string,few:string,many:string)=>{const form=new Intl.PluralRules('ru').select(value);return form==='one'?one:form==='few'?few:many}
  const alignment=editor.getAttributes('paragraph').textAlign||editor.getAttributes('heading').textAlign||'left'
  const listType=editor.isActive('taskItem')?'taskItem':'listItem'
  const toolbar=props.active&&(
    <div className="record-format-bar" role="toolbar" aria-orientation={verticalToolbar?"vertical":"horizontal"} aria-label={props.split||board?text('Инструменты записи «{0}»','Note tools for {0}',countryName):text('Форматирование записи','Note formatting')}
      onMouseDown={event=>{
        const target=event.target as HTMLElement
        if(target.closest('button')&&!target.closest('.canvas-palette'))event.preventDefault()
      }}>
      <ToolbarGrip placement={props.toolbarPlacement} move={props.moveToolbar} language={language}/>
      <div className="record-editor-modes"><button type="button" data-record-tool="country-search" aria-label={text('Найти страну для записи','Find a country for a note')} title={text('Найти страну','Find country')} onClick={onFindCountry}><Search size={15}/></button><button type="button" data-record-view="edit" aria-label={text('Редактировать текст','Edit text')} title={text('Текст','Edit')} aria-pressed={!preview&&!board} onClick={()=>{closeCanvas();setPreview(false)}}><Type size={15}/></button><button type="button" data-record-view="canvas" data-record-tool="drawing" aria-pressed={!!board}
        title={text('Холст','Canvas')} aria-label={text('Холст','Canvas')} onClick={()=>{if(preview)editor.setEditable(true,false);setPreview(false);openCanvas()}}><PencilRuler/></button>
      <button type="button" data-record-view="preview" aria-label={text('Просмотр записи','Preview note')} title={text('Просмотр','Preview')} aria-pressed={preview} onClick={()=>{closeCanvas();setPreview(true)}}><BookOpen size={15}/></button></div>
      {board ? <div className="canvas-tools-slot" ref={setCanvasHost}/>
      : preview&&props.split ? <span className="record-canvas-title">{text('Просмотр','Preview')}</span>
      : <NoteToolStrip className="record-format-scroll" language={language}>

        <div className="record-tool-group">
          {tool('undo','Отменить · Ctrl+Z','Undo · Ctrl+Z',<Undo2/>,()=>editor.chain().focus().undo().run(),false,!editor.can().undo())}
          {tool('redo','Повторить · Ctrl+Shift+Z','Redo · Ctrl+Shift+Z',<Redo2/>,()=>editor.chain().focus().redo().run(),false,!editor.can().redo())}
          {tool('new-drawing','Добавить рисунок','Add drawing',<FilePlus2/>,()=>startDrawing())}
          {tool('image-text','Текст на изображении','Text on image',<TextCursorInput/>,()=>startDrawing(true),imageTextMode)}
        </div>
        <div className="record-tool-group">
          {tool('h2','Заголовок 2','Heading 2',<Heading2/>,()=>editor.chain().focus().toggleHeading({level:2}).run(),editor.isActive('heading',{level:2}))}
          {tool('h3','Заголовок 3','Heading 3',<Heading3/>,()=>editor.chain().focus().toggleHeading({level:3}).run(),editor.isActive('heading',{level:3}))}
          <select className="record-heading-select" aria-label={text('Уровень заголовка','Heading level')} title={text('Уровень заголовка','Heading level')} disabled={readonly} value={editor.isActive('heading')?String(editor.getAttributes('heading').level):'0'} onChange={event=>run(e=>event.target.value==='0'?e.chain().focus().setParagraph().run():e.chain().focus().setHeading({level:Number(event.target.value) as 1|2|3|4|5|6}).run())}><option value="0">{verticalToolbar?'T':text('Текст','Text')}</option>{[1,2,3,4,5,6].map(level=><option value={level} key={level}>H{level}</option>)}</select>
        </div>
        <div className="record-tool-group">
          {tool('bold','Жирный · Ctrl+B','Bold · Ctrl+B',<Bold/>,()=>editor.chain().focus().toggleBold().run(),editor.isActive('bold'))}
          {tool('italic','Курсив · Ctrl+I','Italic · Ctrl+I',<Italic/>,()=>editor.chain().focus().toggleItalic().run(),editor.isActive('italic'))}
          {tool('strike','Зачёркнутый','Strikethrough',<Strikethrough/>,()=>editor.chain().focus().toggleStrike().run(),editor.isActive('strike'))}
          {tool('underline','Подчёркнутый · Ctrl+U','Underline · Ctrl+U',<Underline/>,()=>editor.chain().focus().toggleUnderline().run(),editor.isActive('underline'))}
          {tool('subscript','Подстрочный индекс','Subscript',<SubscriptIcon/>,()=>editor.chain().focus().unsetSuperscript().toggleSubscript().run(),editor.isActive('subscript'))}
          {tool('superscript','Надстрочный индекс','Superscript',<SuperscriptIcon/>,()=>editor.chain().focus().unsetSubscript().toggleSuperscript().run(),editor.isActive('superscript'))}
          {menuTool('color','Цвет текста','Text color',<Type style={{color:editor.getAttributes('textStyle').color||undefined}}/>)}
          {menuTool('highlight','Цвет выделения','Highlight color',<Highlighter/>)}
          <select className="record-font-size" aria-label={text('Размер текста','Text size')} title={text('Размер текста','Text size')} disabled={readonly||editor.isActive('codeBlock')} value={editor.getAttributes('textStyle').fontSize||''} onChange={event=>run(e=>event.target.value?e.chain().focus().setFontSize(event.target.value).run():e.chain().focus().unsetFontSize().run())}><option value="">{verticalToolbar?'S':text('Кегль','Size')}</option>{[12,14,16,18,20,24,28,32].map(size=><option key={size} value={`${size}px`}>{size}</option>)}</select>
        </div>
        <div className="record-tool-group">
          {tool('inline-code','Код в строке','Inline code',<Code2/>,()=>editor.chain().focus().toggleCode().run(),editor.isActive('code'))}
          {tool('code-block','Блок кода','Code block',<Braces/>,()=>editor.chain().focus().toggleCodeBlock().run(),editor.isActive('codeBlock'))}
          {menuTool('link','Вставить или изменить ссылку','Insert or edit link',<Link2/>)}
          {menuTool('image','Вставить изображение','Insert image',<ImagePlus/>)}
          {menuTool('table','Таблица','Table',<Table2/>)}
          {tool('task-list','Список задач','Task list',<ListTodo/>,()=>editor.chain().focus().toggleTaskList().run(),editor.isActive('taskList'))}
          {tool('quote','Цитата','Blockquote',<Quote/>,()=>editor.chain().focus().toggleBlockquote().run(),editor.isActive('blockquote'))}
          {tool('rule','Разделительная линия','Horizontal rule',<Minus/>,()=>editor.chain().focus().setHorizontalRule().run())}
        </div>
        <div className="record-tool-group">
          {tool('bullet-list','Маркированный список','Bullet list',<List/>,()=>editor.chain().focus().toggleBulletList().run(),editor.isActive('bulletList'))}
          {tool('ordered-list','Нумерованный список','Ordered list',<ListOrdered/>,()=>editor.chain().focus().toggleOrderedList().run(),editor.isActive('orderedList'))}
          {tool('indent','Увеличить отступ списка · Tab','Indent list · Tab',<IndentIncrease/>,()=>editor.chain().focus().sinkListItem(listType).run(),false,!editor.can().sinkListItem(listType))}
          {tool('outdent','Уменьшить отступ списка · Shift+Tab','Outdent list · Shift+Tab',<IndentDecrease/>,()=>editor.chain().focus().liftListItem(listType).run(),false,!editor.can().liftListItem(listType))}
          <span className="record-align-select">{alignment==='center'?<AlignCenter/>:alignment==='right'?<AlignRight/>:alignment==='justify'?<AlignJustify/>:<AlignLeft/>}<select aria-label={text('Выравнивание текста','Text alignment')} title={text('Выравнивание текста','Text alignment')} disabled={readonly} value={alignment} onChange={event=>run(e=>e.chain().focus().setTextAlign(event.target.value).run())}><option value="left">{text('По левому краю','Align left')}</option><option value="center">{text('По центру','Center')}</option><option value="right">{text('По правому краю','Align right')}</option><option value="justify">{text('По ширине','Justify')}</option></select></span>
        </div>
      </NoteToolStrip>}
      {showCountryTabs ? <div className="record-country-tabs" ref={countryTabsRef} role="group" aria-label={text('Страны с записями','Countries with notes')}>
        {countryTabs.map(country=><div className="record-country-tab-wrap" key={country.id} onContextMenu={event=>{if(!country.canPin)return;event.preventDefault();setCountryMenu({id:country.id,x:Math.min(event.clientX,window.innerWidth-190),y:Math.min(event.clientY,window.innerHeight-50)})}}><button type="button" className="record-country-tab" aria-current={country.id===id} aria-label={country.name} title={country.name} onClick={event=>selectToolbarCountry(event,country.id)}><FlagImage code={country.code} width={21} alt=""/><span>{country.name}</span></button>{country.canPin&&!verticalToolbar&&<button type="button" className="record-country-pin-button" aria-pressed={country.pinned} aria-label={country.pinned?text('Открепить страну','Unpin country'):text('Закрепить страну','Pin country')} title={country.pinned?text('Открепить страну','Unpin country'):text('Закрепить страну','Pin country')} onClick={()=>onTogglePin(country.id)}><NotePinIcon size={10} filled={country.pinned}/></button>}</div>)}
      </div> : null}
      <div className="record-editor-layout">
        <button type="button" data-record-tool="atlas-header" aria-pressed={props.headerHidden}
          title={headerToggleLabel} aria-label={headerToggleLabel} onClick={props.onToggleHeader}>
          {props.headerHidden?<PanelTopOpen/>:<PanelTopClose/>}
        </button>
        <button type="button" data-record-tool="split" disabled={!props.canSplit} onClick={props.onSplit}
          title={text('Открыть запись рядом','Open note side by side')} aria-label={text('Открыть запись рядом','Open note side by side')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 6H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8M11 6v16"/>
            <path d="M18 2v6m-3-3h6"/>
          </svg>
        </button>
        <button type="button" data-record-tool="focus" aria-pressed={focusMode}
          title={text(focusMode?'Показать список стран':'Сосредоточиться на записи',focusMode?'Show countries':'Focus on note')}
          aria-label={text('Скрыть или показать список стран','Toggle country list')}
          onClick={()=>setFocusMode(!focusMode)}>
          {focusMode ? <PanelLeftOpen/> : <PanelLeftClose/>}
        </button>
      </div>
    </div>
  )
  return <div className="records-rich-editor" ref={root} data-focus={focusMode} data-preview={preview} data-board={!!board} data-image-text={imageTextMode}>
    {props.split||props.toolbarPlacement!=='top' ? toolbar&&props.toolHost&&createPortal(toolbar,props.toolHost) : toolbar}
    {imageTextMode&&<div className="record-painter-hint">{text('Нажмите на изображение в том месте, где нужна надпись. Для обычной надписи откройте рисование и выберите «Текст».','Click the image where you want to add text. For a plain label, open Drawing and choose Text.')}<button type="button" onClick={()=>setImageTextMode(false)} aria-label={text('Отменить выбор изображения','Cancel image selection')}><X size={12}/></button></div>}
    {countryMenu&&createPortal(<div className="record-country-menu" role="menu" style={{left:countryMenu.x,top:countryMenu.y}}><button type="button" role="menuitem" onClick={()=>{onTogglePin(countryMenu.id);setCountryMenu(null)}}>{countryTabs.find(country=>country.id===countryMenu.id)?.pinned?text('Открепить страну','Unpin country'):text('Закрепить страну','Pin country')}</button></div>,document.body)}
    <div className="record-editor-content">
      <EditorContent editor={editor} className="record-editor-prose" onClick={event=>{if(!preview&&!event.ctrlKey)return;const link=(event.target as HTMLElement).closest('a');if(link&&safeNoteLink(link.getAttribute('href')||'')){event.preventDefault();window.open(link.href,'_blank','noopener,noreferrer')}}}/>
    </div>
    {countHost&&createPortal(<span className="records-country-count">{words} {words===1?text('слово','word'):text(countLabel(words,'слово','слова','слов'),'words')} · {noteText.length} {noteText.length===1?text('знак','character'):text(countLabel(noteText.length,'знак','знака','знаков'),'characters')}</span>,countHost)}
    {board&&<Suspense fallback={null}><NoteDrawingEditor toolbarHost={props.active ? canvasHost : null} initial={board.scene} initialTool={board.tool} initialTextPoint={board.point} initialFilled={board.filled} language={language} lightMode={lightMode} camera={drawingCamera} onSaveCamera={saveCanvas} onFillChange={filled=>saveCanvas({...drawingCamera.current,filled})} onSave={saveDrawing}/></Suspense>}
    {menu&&createPortal(<section ref={popup} className={`record-editor-popover${lightMode?' is-light':''}`} style={popupStyle} role="dialog" aria-label={text(({link:'Ссылка',image:'Изображение',table:'Таблица',color:'Цвет текста',highlight:'Цвет выделения'})[menu],({link:'Link',image:'Image',table:'Table',color:'Text color',highlight:'Highlight color'})[menu])}>
      <header><b>{text(({link:'Ссылка',image:'Изображение',table:'Таблица',color:'Цвет текста',highlight:'Цвет выделения'})[menu],({link:'Link',image:'Image',table:'Table',color:'Text color',highlight:'Highlight color'})[menu])}</b><button type="button" onClick={()=>{setMenu(null);editor.commands.focus()}} aria-label={text('Закрыть инструмент','Close tool')}><X size={15}/></button></header>
      {(menu==='link'||menu==='image')&&<form onSubmit={event=>{event.preventDefault();if(menu==='link')insertLink();else insertImage()}}><label>{menu==='link'?text('Адрес ссылки','Link URL'):text('Адрес изображения','Image URL')}<input autoFocus value={url.startsWith('data:')?'':url} onChange={event=>setUrl(event.target.value)} placeholder="https://…" aria-label={text('Адрес','URL')}/></label><label>{menu==='link'?text('Текст ссылки','Link text'):text('Описание изображения','Image description')}<input value={label} onChange={event=>setLabel(event.target.value)} aria-label={text('Описание','Description')}/></label>{menu==='image'&&<label className="record-image-file">{url.startsWith('data:')?<><Check size={13}/>{text('Файл выбран','File selected')}</>:text('Или выберите изображение','Or choose an image')}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp" onChange={event=>void imageFile(event.target.files?.[0])}/></label>}<div className="record-popover-actions">{menu==='link'&&editor.isActive('link')&&<button type="button" onClick={()=>{withSelection().unsetLink().run();setMenu(null)}}>{text('Убрать ссылку','Remove link')}</button>}<button className="record-apply" type="submit">{text('Применить','Apply')}</button></div></form>}
      {menu==='table'&&<><form onSubmit={event=>{event.preventDefault();withSelection().insertTable({rows:Math.max(1,Math.min(20,rows)),cols:Math.max(1,Math.min(8,columns)),withHeaderRow:true}).run();setMenu(null)}}><div className="record-table-size"><label>{text('Строки','Rows')}<input aria-label={text('Число строк','Number of rows')} type="number" min="1" max="20" value={rows} onChange={event=>setRows(Number(event.target.value))}/></label><label>{text('Столбцы','Columns')}<input aria-label={text('Число столбцов','Number of columns')} type="number" min="1" max="8" value={columns} onChange={event=>setColumns(Number(event.target.value))}/></label></div><button className="record-apply" type="submit">{text('Вставить таблицу','Insert table')}</button></form>{editor.isActive('table')&&<div className="record-table-tools">{[
        ['Добавить строку','Add row',()=>editor.chain().focus().addRowAfter().run()],['Убрать строку','Delete row',()=>editor.chain().focus().deleteRow().run()],['Добавить столбец','Add column',()=>editor.chain().focus().addColumnAfter().run()],['Убрать столбец','Delete column',()=>editor.chain().focus().deleteColumn().run()],['Строка заголовка','Toggle header row',()=>editor.chain().focus().toggleHeaderRow().run()],['Объединить / разделить','Merge / split cells',()=>editor.chain().focus().mergeOrSplit().run()],['Удалить таблицу','Delete table',()=>editor.chain().focus().deleteTable().run()],
      ].map(([ru,en,action])=><button key={String(en)} type="button" disabled={en==='Merge / split cells'&&!editor.can().mergeOrSplit()} onClick={()=>{(action as ()=>unknown)();setMenu(null)}}>{text(String(ru),String(en))}</button>)}</div>}</>}
      {(menu==='color'||menu==='highlight')&&<><div className="record-color-palette">{(menu==='color'?palette:highlights).map(color=><button type="button" key={color} title={color} aria-label={`${text('Цвет','Color')} ${color}`} style={{background:color}} onClick={()=>{const chain=withSelection();if(menu==='color')chain.setColor(color).run();else chain.setHighlight({color}).run();setMenu(null)}}/>)}</div><label className="record-custom-color">{text('Свой цвет','Custom color')}<input type="color" aria-label={text('Выбрать свой цвет','Choose custom color')} value={customColor} onChange={event=>setCustomColor(event.target.value)}/><button type="button" className="record-apply" onClick={()=>{const chain=withSelection();if(menu==='color')chain.setColor(customColor).run();else chain.setHighlight({color:customColor}).run();setMenu(null)}}>{text('Применить','Apply')}</button></label><button className="record-color-reset" type="button" onClick={()=>{const chain=withSelection();if(menu==='color')chain.unsetColor().run();else chain.unsetHighlight().run();setMenu(null)}}>{text('Сбросить цвет','Reset color')}</button></>}
      {error&&<p className="record-tool-error" role="alert">{error}</p>}
    </section>,document.body)}
  </div>
}

function toolbarDropTarget(dock:HTMLElement,x:number,y:number):ToolbarPlacement|undefined{
  const header=dock.querySelector('.note-dock')?.getBoundingClientRect()
  if(header?.width&&x>=header.left-6&&x<=header.right+6&&y>=header.top-7&&y<=header.bottom+7)return 'header'
  const workspace=dock.querySelector('.records-workspace')?.getBoundingClientRect()
  const panel=dock.querySelector('.records-panel')?.getBoundingClientRect()
  if(!workspace||!panel||x<panel.left||x>workspace.right||y<workspace.top-7||y>workspace.bottom)return
  const edge=Math.min(84,workspace.width*.2)
  if(y>workspace.top+26){
    if(x<=workspace.left+edge)return 'left'
    if(x>=workspace.right-edge)return 'right'
  }
  if(y<=workspace.top+55)return 'top'
}

function ToolbarGrip({placement,move,language}:{placement:ToolbarPlacement;move:(position:ToolbarPlacement)=>void;language:Language}){
  const text=translator(language)
  const label=text('Переместить панель инструментов','Move note toolbar')
  const hint=text('Перетащите панель к краю. Можно использовать клавиши ←, → и ↑.','Drag to an edge. You can also use Left, Right and Up.')
  const origin=useRef<{x:number;y:number;dock:HTMLElement}|null>(null)
  const dragged=useRef(false)
  const cancel=()=>{
    if(origin.current)delete origin.current.dock.dataset.movingTools
    origin.current=null
  }
  useEffect(()=>{
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')cancel()}
    window.addEventListener('keydown',escape,true)
    window.addEventListener('blur',cancel)
    return()=>{cancel();window.removeEventListener('keydown',escape,true);window.removeEventListener('blur',cancel)}
  },[])
  return <button type="button" className="note-toolbar-grip" title={hint} aria-label={label} aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp"
    onKeyDown={event=>{
      const position=event.key==='ArrowLeft'?'left':event.key==='ArrowRight'?'right':event.key==='ArrowUp'?'top':null
      if(position){
        event.preventDefault()
        move(position)
        requestAnimationFrame(()=>document.querySelector<HTMLElement>('.dock .note-toolbar-grip')?.focus({preventScroll:true}))
      }
    }}
    onPointerDown={event=>{
      const dock=event.currentTarget.closest<HTMLElement>('.dock')
      if(!dock||event.button!==0||!event.isPrimary)return
      dragged.current=false
      origin.current={x:event.clientX,y:event.clientY,dock}
      event.currentTarget.setPointerCapture(event.pointerId)
    }}
    onPointerMove={event=>{
      const start=origin.current
      if(!start||!event.currentTarget.hasPointerCapture(event.pointerId))return
      if(!dragged.current&&Math.hypot(event.clientX-start.x,event.clientY-start.y)<4)return
      dragged.current=true
      start.dock.dataset.movingTools=toolbarDropTarget(start.dock,event.clientX,event.clientY)??'drag'
    }}
    onPointerUp={event=>{
      const drop=origin.current&&dragged.current&&toolbarDropTarget(origin.current.dock,event.clientX,event.clientY)
      cancel()
      if(drop)move(drop)
    }}
    onPointerCancel={cancel} onLostPointerCapture={cancel}
    onClick={event=>{if(!event.detail||!dragged.current)move(placement==='top'?'header':'top')}}>
    <GripVertical/>
  </button>
}
