import { translate } from './translate'
import { isLanguage } from './language'
import { Node } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, useEditorState, type NodeViewProps } from '@tiptap/react'
import { Pencil } from 'lucide-react'
import { blankDrawing, parseDrawingScene, type DrawingScene } from './noteDrawingModel'
import DrawingSceneView from './DrawingSceneView'

function DrawingView({node,editor,getPos,extension}:NodeViewProps){
  const {editable,attribute}=useEditorState({editor,selector:({editor})=>({
    editable:editor.isEditable,attribute:typeof editor.options.editorProps.attributes==='object'&&editor.options.editorProps.attributes.lang,
  })}),scene=parseDrawingScene(node.attrs.scene)||blankDrawing()
  const edit=()=>{if(editor.isEditable)extension.options.onEdit(scene,getPos())}
  const language=isLanguage(attribute)?attribute:'ru'
  return <NodeViewWrapper className="record-drawing-block" contentEditable={false}>
    <svg viewBox={`0 0 ${scene.width} ${scene.height}`} role="img" aria-label={translate(language, "Рисунок в записи", "Note drawing")} onDoubleClick={edit}><DrawingSceneView scene={scene}/></svg>
    {editable&&<button type="button" className="record-drawing-edit" onClick={edit} title={translate(language, "Редактировать рисунок", "Edit drawing")} aria-label={translate(language, "Редактировать рисунок", "Edit drawing")}><Pencil size={13}/></button>}
  </NodeViewWrapper>
}
export const NoteDrawing=Node.create<{onEdit:(scene:DrawingScene,position:number|undefined)=>void}>({
  name:'noteDrawing',group:'block',atom:true,selectable:true,
  addOptions(){return {onEdit:()=>{}}},
  addAttributes(){return {scene:{default:blankDrawing(),parseHTML:element=>parseDrawingScene(element.getAttribute('data-note-drawing')),renderHTML:attrs=>({'data-note-drawing':JSON.stringify(attrs.scene)})}}},
  parseHTML(){return [{tag:'div[data-note-drawing]',getAttrs:element=>parseDrawingScene(element.getAttribute('data-note-drawing'))?null:false}]},
  renderHTML({HTMLAttributes}){return ['div',HTMLAttributes,['p',{},'[Drawing]']]},
  addNodeView(){return ReactNodeViewRenderer(DrawingView)},
})
