import { translator } from './translate'
import { type Language } from './language'
﻿import { useEffect, useRef, useState } from 'react'
import type { Editor } from '@tiptap/react'
import { MAX_NOTE_AUDIO_BYTES, saveNoteAudio } from './noteAudioStorage'
import { openNoteMicrophone, type MicrophoneCapture } from './noteMicrophone'
import { encodeDictationWav, sampleRms } from './notePcm'
import { useWorkspace } from './WorkspaceContext'

export const timeLabel=(seconds:number)=>`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`
type Mode='idle'|'requesting'|'recording'|'saving'|'dictating'|'transcribing'|'testing'
type Dictation={parts:Float32Array[];frames:number;rate:number;heard:boolean;silentFrames:number;stopped:boolean;chain:Promise<void>;onText:(text:string)=>void;onAudio:(id:string,duration:number)=>void;failed:boolean}
export function useNoteVoice(editor:Editor|null,language:Language,readonly:boolean,onAudio:(id:string,duration:number)=>void,onText:(text:string)=>void){
  const {storage}=useWorkspace()
  const text=translator(language)
  const [mode,setMode]=useState<Mode>('idle'),[seconds,setSeconds]=useState(0),[interim,setInterim]=useState(''),[message,setMessage]=useState('')
  const [level,setLevel]=useState(0),[silent,setSilent]=useState(false),[microphoneLabel,setMicrophoneLabel]=useState(''),[devices,setDevices]=useState<MediaDeviceInfo[]>([]),[engineReady,setEngineReady]=useState<boolean|null>(null)
  const [deviceId,setDevice]=useState(()=>{try{return storage.getItem('world-atlas-microphone')||''}catch{return ''}})
  const mounted=useRef(true),recorder=useRef<MediaRecorder|null>(null),capture=useRef<MicrophoneCapture|null>(null),dictation=useRef<Dictation|null>(null),timer=useRef<number|undefined>(undefined),cancelled=useRef(false),request=useRef(0),peak=useRef(0),meterTick=useRef(0),audioCallback=useRef(onAudio),textCallback=useRef(onText)
  audioCallback.current=onAudio;textCallback.current=onText
  const recordingSupported=!!navigator.mediaDevices?.getUserMedia&&typeof MediaRecorder!=='undefined'&&typeof AudioWorkletNode!=='undefined',dictationSupported=recordingSupported
  const refreshDevices=async()=>{try{const list=await navigator.mediaDevices.enumerateDevices();if(mounted.current)setDevices(list.filter(item=>item.kind==='audioinput'&&item.deviceId!=='communications'))}catch{}}
  const selectDevice=(id:string)=>{setDevice(id);try{storage.setItem('world-atlas-microphone',id)}catch{}}
  const release=()=>{capture.current?.stop();capture.current=null;if(timer.current!==undefined){clearInterval(timer.current);timer.current=undefined}if(mounted.current)setLevel(0)}
  const flush=(session:Dictation)=>{
    if(!session.heard||session.frames<session.rate*.35){session.parts=[];session.frames=0;session.heard=false;session.silentFrames=0;return}
    const samples=session.parts,duration=session.frames/session.rate,buffer=encodeDictationWav(samples,session.rate)
    session.parts=[];session.frames=0;session.heard=false;session.silentFrames=0
    session.chain=session.chain.then(async()=>{
      if(mounted.current&&dictation.current===session)setInterim(text('Распознаю фразу — можно продолжать говорить…','Recognizing the phrase — you can keep speaking…'))
      try{
        const response=await fetch(`/api/speech/transcribe?lang=${language}`,{method:'POST',headers:{'Content-Type':'audio/wav'},body:buffer,signal:AbortSignal.timeout(110_000)})
        if(!response.ok)throw new Error('Speech service unavailable')
        const result=await response.json()
        if(typeof result.text!=='string')throw new Error('Invalid speech response')
        if(result.text.trim())session.onText(result.text.trim())
        else if(mounted.current&&dictation.current===session)setMessage(text('Фраза не распознана. Проверьте уровень микрофона и попробуйте говорить чётче.','No phrase recognized. Check microphone level and try speaking clearly.'))
      }catch{
        session.failed=true
        try{const id=crypto.randomUUID();await saveNoteAudio(id,new Blob([buffer],{type:'audio/wav'}));session.onAudio(id,duration);if(mounted.current&&dictation.current===session)setMessage(text('Не удалось распознать фразу. Её аудио сохранено в записи.','Could not transcribe the phrase. Its audio was saved in the note.'))}catch{if(mounted.current&&dictation.current===session)setMessage(text('Распознавание недоступно. Проверьте, что локальный сервер атласа запущен.','Recognition unavailable. Check that the local atlas server is running.'))}
      }finally{if(mounted.current&&dictation.current===session)setInterim('')}
    })
  }
  const finishDictation=(session:Dictation)=>{
    if(session.stopped)return
    session.stopped=true;flush(session);release()
    if(mounted.current)setMode('transcribing')
    void session.chain.finally(()=>{if(dictation.current===session){dictation.current=null;if(mounted.current){setMode('idle');setInterim('');if(peak.current<.00015)setMessage(text('Звук с микрофона не поступил. Выберите другой микрофон в настройках рядом с кнопкой.','No microphone sound received. Choose another microphone next to the record button.'))}}})
  }
  const stop=()=>{
    request.current++
    if(recorder.current&&recorder.current.state!=='inactive'){recorder.current.stop();release();if(mounted.current)setMode('saving')}
    else if(dictation.current)finishDictation(dictation.current)
    else {release();if(mounted.current)setMode('idle')}
  }
  useEffect(()=>{
    mounted.current=true;void refreshDevices()
    const change=()=>{void refreshDevices()};navigator.mediaDevices?.addEventListener?.('devicechange',change)
    void fetch('/api/speech/status').then(response=>response.json()).then(result=>{if(mounted.current)setEngineReady(result.ready===true)}).catch(()=>{if(mounted.current)setEngineReady(false)})
    return()=>{mounted.current=false;request.current++;navigator.mediaDevices?.removeEventListener?.('devicechange',change);if(dictation.current)finishDictation(dictation.current);if(recorder.current&&recorder.current.state!=='inactive')recorder.current.stop();release()}
  },[])
  useEffect(()=>{if(readonly)stop()},[readonly])
  const open=async(kind:'recording'|'dictating'|'testing')=>{
    if(!recordingSupported||readonly||mode!=='idle')return null
    setMessage('');setMode('requesting');setSeconds(0);setLevel(0);setSilent(false);peak.current=0;cancelled.current=false
    const ticket=++request.current,begin=Date.now()
    try{
      const input=await openNoteMicrophone(deviceId,(samples,rate)=>{
        const rms=sampleRms(samples);peak.current=Math.max(peak.current,rms)
        if(mounted.current&&performance.now()-meterTick.current>80){meterTick.current=performance.now();setLevel(Math.min(1,Math.sqrt(rms)*2.8));setSilent(Date.now()-begin>3000&&peak.current<.00015)}
        const session=dictation.current
        if(session&&!session.stopped){
          session.rate=rate;session.parts.push(samples);session.frames+=samples.length
          if(rms>.0007){session.heard=true;session.silentFrames=0}else session.silentFrames+=samples.length
          if(session.heard&&((session.frames/rate>1.2&&session.silentFrames/rate>.75)||session.frames/rate>=12))flush(session)
          else if(!session.heard&&session.frames/rate>.45){session.parts=session.parts.slice(-4);session.frames=session.parts.reduce((sum,part)=>sum+part.length,0)}
        }
      })
      if(!mounted.current||ticket!==request.current){input.stop();return null}
      capture.current=input;setMicrophoneLabel(input.label);void refreshDevices();setMode(kind)
      timer.current=window.setInterval(()=>{const elapsed=Math.floor((Date.now()-begin)/1000);if(mounted.current){setSeconds(elapsed);setSilent(elapsed>=3&&peak.current<.00015)}if(elapsed>=(kind==='testing'?15:600))stop()},200)
      return input
    }catch(error){release();if(mounted.current&&ticket===request.current){setMode('idle');setMessage(error instanceof DOMException&&['NotAllowedError','SecurityError'].includes(error.name)?text('Разрешите доступ к микрофону в браузере и настройках конфиденциальности Windows.','Allow microphone access in the browser and Windows privacy settings.'):error instanceof DOMException&&['NotFoundError','OverconstrainedError'].includes(error.name)?text('Выбранный микрофон недоступен. Выберите другой в настройках записи.','Selected microphone unavailable. Choose another recording input.'):text('Не удалось получить звук. Проверьте микрофон и настройки сайта.','Could not capture audio. Check the microphone and site settings.'))}return null}
  }
  const startRecording=async()=>{
    const saveAudio=audioCallback.current,input=await open('recording');if(!input)return
    try{
      const mimeType=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/webm'].find(type=>MediaRecorder.isTypeSupported(type)),instance=new MediaRecorder(input.stream,{...(mimeType?{mimeType}:{}),audioBitsPerSecond:128_000})
      recorder.current=instance;const chunks:BlobPart[]=[];let bytes=0,failed=false;const begin=performance.now()
      instance.ondataavailable=event=>{if(event.data.size){chunks.push(event.data);bytes+=event.data.size;if(bytes>MAX_NOTE_AUDIO_BYTES){failed=true;stop();if(mounted.current)setMessage(text('Запись слишком большая. Запишите более короткий фрагмент.','Recording too large. Try a shorter clip.'))}}}
      instance.onerror=()=>{failed=true;stop();if(mounted.current)setMessage(text('Не удалось записать звук. Проверьте микрофон.','Could not record audio. Check your microphone.'))}
      instance.onstop=()=>{
        release();recorder.current=null
        const blob=new Blob(chunks,{type:instance.mimeType||mimeType||'audio/webm'}),duration=(performance.now()-begin)/1000
        if(cancelled.current||failed||!blob.size){if(mounted.current)setMode('idle');return}
        if(peak.current<.00015){if(mounted.current){setMode('idle');setMessage(text('Записалась тишина: микрофон не передаёт звук. Выберите другой вход или включите микрофон.','Only silence captured: the microphone is not sending sound. Choose another input or unmute the microphone.'))}return}
        const id=crypto.randomUUID()
        void saveNoteAudio(id,blob).then(()=>{saveAudio(id,duration);if(mounted.current)setMessage(text('Голосовая запись добавлена.','Voice recording added.'))}).catch(()=>{if(mounted.current)setMessage(text('Не удалось сохранить аудио. Скачайте его, чтобы не потерять.','Could not save audio. Download it to keep a copy.'));const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`voice-${id}.${blob.type.includes('mp4')?'m4a':'webm'}`;link.click();setTimeout(()=>URL.revokeObjectURL(url),30_000)}).finally(()=>{if(mounted.current)setMode('idle')})
      }
      instance.start(500)
    }catch{release();if(mounted.current){setMode('idle');setMessage(text('Браузер не смог начать запись аудио.','The browser could not start audio recording.'))}}
  }
  const startDictation=async()=>{
    if(!editor||editor.isDestroyed||readonly||mode!=='idle')return
    editor.chain().focus().createParagraphNear().run()
    const session:Dictation={parts:[],frames:0,rate:48000,heard:false,silentFrames:0,stopped:false,chain:Promise.resolve(),onText:textCallback.current,onAudio:audioCallback.current,failed:false}
    const input=await open('dictating');if(!input)return
    dictation.current=session;setInterim('')
  }
  return {mode,seconds,interim,message,level,silent,microphoneLabel,devices,deviceId,selectDevice,refreshDevices,engineReady,recordingSupported,dictationSupported,startRecording,startDictation,startTest:()=>open('testing'),stop,dismiss:()=>setMessage(''),cancel:()=>{cancelled.current=true;stop()},busy:mode!=='idle'}
}
