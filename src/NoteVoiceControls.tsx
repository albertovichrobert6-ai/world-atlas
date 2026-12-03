import { translate, translator } from './translate'
import { type Language } from './language'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { Mic, Speech, Square, SlidersHorizontal, X } from 'lucide-react'
import type { useNoteVoice } from './useNoteVoice'

export function MicrophoneMeter({level,silent=false,language}:{level:number;silent?:boolean;language:Language}){
  return <span className="record-microphone-meter" data-silent={silent} role="meter" aria-label={translate(language, 'Уровень микрофона', 'Microphone level')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level*100)}><i style={{width:`${Math.round(level*100)}%`}}/></span>
}
export default function NoteVoiceControls({voice,readonly,language,lightMode}:{voice:ReturnType<typeof useNoteVoice>;readonly:boolean;language:Language;lightMode:boolean}){
  const text=translator(language)
  const [open,setOpen]=useState(false),[style,setStyle]=useState<CSSProperties>({}),anchor=useRef<HTMLButtonElement>(null),popup=useRef<HTMLElement>(null)
  useEffect(()=>{
    if(!open)return
    const position=()=>{const rect=anchor.current?.getBoundingClientRect();if(!rect)return;const width=320,below=innerHeight-rect.bottom-12,up=below<300&&rect.top>below;setStyle({width,left:Math.max(12,Math.min(innerWidth-width-12,rect.right-width)),top:up?rect.top-8:rect.bottom+8,transform:up?'translateY(-100%)':undefined,maxHeight:Math.max(120,Math.min(400,up?rect.top-20:below))})}
    const outside=(event:PointerEvent)=>{if(!popup.current?.contains(event.target as Node)&&!anchor.current?.contains(event.target as Node))setOpen(false)}
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.stopPropagation();setOpen(false)}}
    void voice.refreshDevices();position();document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape,true);window.addEventListener('resize',position)
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape,true);window.removeEventListener('resize',position)}
  },[open])
  return <div className="record-tool-group record-voice-tools">
    <button type="button" data-record-tool="voice" title={text('Записать голосовую заметку','Record a voice note')} aria-label={text('Записать голосовую заметку','Record a voice note')} aria-pressed={voice.mode==='recording'} disabled={readonly||!voice.recordingSupported||(voice.busy&&voice.mode!=='recording')} onClick={()=>voice.mode==='recording'?voice.stop():void voice.startRecording()}>{voice.mode==='recording'?<Square/>:<Mic/>}</button>
    <button type="button" data-record-tool="dictate" title={text('Диктовка в текст · локальное распознавание','Dictate text · local speech recognition')} aria-label={text('Диктовка в текст','Dictate text')} aria-pressed={voice.mode==='dictating'} disabled={readonly||!voice.dictationSupported||(voice.busy&&voice.mode!=='dictating')} onClick={()=>voice.mode==='dictating'?voice.stop():void voice.startDictation()}>{voice.mode==='dictating'?<Square/>:<Speech/>}</button>
    <button type="button" ref={anchor} data-record-tool="microphone-settings" title={text('Микрофон и проверка звука','Microphone and sound check')} aria-label={text('Микрофон и проверка звука','Microphone and sound check')} aria-expanded={open} onClick={()=>setOpen(value=>!value)}><SlidersHorizontal/></button>
    {open&&createPortal(<section ref={popup} role="dialog" className={`record-editor-popover record-microphone-settings${lightMode?' is-light':''}`} style={style} aria-label={text('Настройки микрофона','Microphone settings')}>
      <header><b>{text('Микрофон','Microphone')}</b><button type="button" onClick={()=>setOpen(false)} aria-label={text('Закрыть настройки микрофона','Close microphone settings')}><X size={15}/></button></header>
      <label>{text('Источник звука','Audio input')}<select aria-label={text('Источник звука','Audio input')} value={voice.deviceId} disabled={voice.busy} onChange={event=>voice.selectDevice(event.target.value)}><option value="">{text('Системный микрофон','System default microphone')}</option>{voice.devices.filter(device=>device.deviceId!=='default').map((device,index)=><option key={device.deviceId} value={device.deviceId}>{device.label||text("Микрофон {0}", "Microphone {0}", index+1)}</option>)}</select></label>
      <div className="record-microphone-check"><MicrophoneMeter level={voice.level} silent={voice.silent} language={language}/><button type="button" className="record-apply" disabled={readonly||(voice.busy&&voice.mode!=='testing')} onClick={()=>voice.mode==='testing'?voice.stop():void voice.startTest()}>{voice.mode==='testing'?text('Остановить','Stop'):text('Проверить микрофон','Test microphone')}</button></div>
      <p>{voice.silent?text('Звук не поступает. Выберите другой микрофон и проверьте, не выключен ли он кнопкой на устройстве или в Windows.','No sound received. Choose another input and check the microphone mute button and Windows settings.'):voice.mode==='testing'?text('Произнесите несколько слов: индикатор должен двигаться.','Say a few words: the level meter should move.'):text('Выберите свой микрофон и проверьте звук перед записью. Названия устройств появятся после разрешения доступа.','Choose your microphone and test it before recording. Device names appear after microphone access is allowed.')}</p>
      <small>{text('Речь распознаётся на вашем компьютере.','Speech is recognized on your computer.')}</small>
    </section>,document.body)}
  </div>
}
