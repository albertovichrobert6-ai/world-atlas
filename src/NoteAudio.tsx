import { AtlasActionIcon } from './AtlasActionIcon'
import { useEffect, useRef, useState } from 'react'
import { Node, mergeAttributes } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, useEditorState, type NodeViewProps } from '@tiptap/react'
import { RotateCw, AudioLines } from 'lucide-react'
import { isRecordingId, loadNoteAudio, recordingUrl, audioMime } from './noteAudioStorage'
import { isLanguage } from './language'
import { translator } from './translate'

function AudioView({node,editor,deleteNode}:NodeViewProps){
  const {editable,attribute}=useEditorState({editor,selector:({editor})=>({
    editable:editor.isEditable,attribute:typeof editor.options.editorProps.attributes==='object'&&editor.options.editorProps.attributes.lang,
  })})
  const [source,setSource]=useState(''),[error,setError]=useState(false),[retry,setRetry]=useState(0)
  const text=translator(isLanguage(attribute)?attribute:'ru')
  const [extension,setExtension]=useState('webm')
  const audioElement=useRef<HTMLAudioElement>(null),[playbackError,setPlaybackError]=useState(false)
  useEffect(()=>{setPlaybackError(false);if(audioElement.current){audioElement.current.muted=false;audioElement.current.volume=1}},[source])
  useEffect(()=>{
    let active=true,url='';setSource('');setError(false)
    void loadNoteAudio(node.attrs.recordingId).then(blob=>{if(!active)return;url=URL.createObjectURL(blob);setSource(url);setExtension(({ 'audio/mp4':'m4a','audio/mpeg':'mp3' } as Record<string,string>)[audioMime(blob.type)]||audioMime(blob.type).split('/')[1])}).catch(()=>{if(active)setError(true)})
    return()=>{active=false;if(url)URL.revokeObjectURL(url)}
  },[node.attrs.recordingId,retry])
  return <NodeViewWrapper className="record-audio-block" contentEditable={false}>
    <div className="record-audio-heading"><AudioLines size={16}/><b>{text('Голосовая запись','Voice recording')}</b><small>{node.attrs.duration>0?`${Math.floor(node.attrs.duration/60)}:${String(Math.floor(node.attrs.duration%60)).padStart(2,'0')}`:''}</small>
      {source&&<a href={source} download={`voice-${node.attrs.recordingId}.${extension}`} title={text('Скачать аудио','Download audio')} aria-label={text('Скачать аудио','Download audio')}><AtlasActionIcon action="download" size={14}/></a>}
      {editable&&<button type="button" onClick={()=>{if(editor.isEditable)deleteNode()}} title={text('Удалить аудио из записи','Remove audio from note')} aria-label={text('Удалить аудио из записи','Remove audio from note')}><AtlasActionIcon action="delete" size={14}/></button>}
    </div>
    {source?<audio ref={audioElement} controls preload="metadata" src={source} onError={()=>setPlaybackError(true)} aria-label={text('Прослушать голосовую запись','Play voice recording')}/>:error?<button className="record-audio-retry" type="button" onClick={()=>setRetry(n=>n+1)}><RotateCw size={13}/>{text('Аудио недоступно. Повторить загрузку','Audio unavailable. Retry')}</button>:<span className="record-audio-loading">{text('Загружаю аудио…','Loading audio…')}</span>}
    {playbackError&&<p className="record-audio-playback-error">{text('Браузер не смог воспроизвести файл. Скачайте аудио и откройте его в плеере.','The browser could not play this file. Download it and open it in an audio player.')}</p>}
  </NodeViewWrapper>
}
export const NoteAudio=Node.create({
  name:'noteAudio',group:'block',atom:true,selectable:true,
  addAttributes(){return {
    recordingId:{default:null,parseHTML:element=>element.getAttribute('data-recording-id'),renderHTML:attrs=>({'data-recording-id':attrs.recordingId})},
    duration:{default:0,parseHTML:element=>Number(element.getAttribute('data-duration'))||0,renderHTML:attrs=>({'data-duration':attrs.duration})},
  }},
  parseHTML(){return [{tag:'audio[data-recording-id]',getAttrs:element=>isRecordingId(element.getAttribute('data-recording-id'))?null:false}]},
  renderHTML({HTMLAttributes,node}){return ['audio',mergeAttributes(HTMLAttributes,{controls:'',preload:'metadata',src:recordingUrl(node.attrs.recordingId)})]},
  addNodeView(){return ReactNodeViewRenderer(AudioView)},
})
