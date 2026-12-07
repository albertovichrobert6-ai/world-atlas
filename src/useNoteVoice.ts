import { translator } from './translate'
import { type Language } from './language'
﻿import { useEffect, useRef, useState } from 'react'
import { MAX_NOTE_AUDIO_BYTES, saveNoteAudio } from './noteAudioStorage'
import { openNoteMicrophone, type MicrophoneCapture } from './noteMicrophone'
import { sampleRms } from './notePcm'
import { useWorkspace } from './WorkspaceContext'

export const timeLabel=(seconds:number)=>`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`
type Mode='idle'|'requesting'|'recording'|'saving'|'testing'
export function useNoteVoice(language:Language,readonly:boolean,onAudio:(id:string,duration:number)=>void){
  const {storage}=useWorkspace()
  const text=translator(language)
  const [mode,setMode]=useState<Mode>('idle'),[seconds,setSeconds]=useState(0),[message,setMessage]=useState('')
  const [level,setLevel]=useState(0),[silent,setSilent]=useState(false),[microphoneLabel,setMicrophoneLabel]=useState(''),[devices,setDevices]=useState<MediaDeviceInfo[]>([])
  const [deviceId,setDevice]=useState(()=>{try{return storage.getItem('world-atlas-microphone')||''}catch{return ''}})
  const mounted=useRef(true),recorder=useRef<MediaRecorder|null>(null),capture=useRef<MicrophoneCapture|null>(null),timer=useRef<number|undefined>(undefined),cancelled=useRef(false),request=useRef(0),peak=useRef(0),meterTick=useRef(0),audioCallback=useRef(onAudio)
  audioCallback.current=onAudio
  const recordingSupported=!!navigator.mediaDevices?.getUserMedia&&typeof MediaRecorder!=='undefined'&&typeof AudioWorkletNode!=='undefined'
  const refreshDevices=async()=>{try{const list=await navigator.mediaDevices.enumerateDevices();if(mounted.current)setDevices(list.filter(item=>item.kind==='audioinput'&&item.deviceId!=='communications'))}catch{}}
  const selectDevice=(id:string)=>{setDevice(id);try{storage.setItem('world-atlas-microphone',id)}catch{}}
  const release=()=>{capture.current?.stop();capture.current=null;if(timer.current!==undefined){clearInterval(timer.current);timer.current=undefined}if(mounted.current)setLevel(0)}
  const stop=()=>{
    request.current++
    if(recorder.current&&recorder.current.state!=='inactive'){recorder.current.stop();release();if(mounted.current)setMode('saving')}
    else {release();if(mounted.current)setMode('idle')}
  }
  useEffect(()=>{
    mounted.current=true;void refreshDevices()
    const change=()=>{void refreshDevices()};navigator.mediaDevices?.addEventListener?.('devicechange',change)
    return()=>{mounted.current=false;request.current++;navigator.mediaDevices?.removeEventListener?.('devicechange',change);if(recorder.current&&recorder.current.state!=='inactive')recorder.current.stop();release()}
  },[])
  useEffect(()=>{if(readonly)stop()},[readonly])
  const open=async(kind:'recording'|'testing')=>{
    if(!recordingSupported||readonly||mode!=='idle')return null
    setMessage('');setMode('requesting');setSeconds(0);setLevel(0);setSilent(false);peak.current=0;cancelled.current=false
    const ticket=++request.current,begin=Date.now()
    try{
      const input=await openNoteMicrophone(deviceId,samples=>{
        const rms=sampleRms(samples);peak.current=Math.max(peak.current,rms)
        if(mounted.current&&performance.now()-meterTick.current>80){meterTick.current=performance.now();setLevel(Math.min(1,Math.sqrt(rms)*2.8));setSilent(Date.now()-begin>3000&&peak.current<.00015)}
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
  return {mode,seconds,message,level,silent,microphoneLabel,devices,deviceId,selectDevice,refreshDevices,recordingSupported,startRecording,startTest:()=>open('testing'),stop,dismiss:()=>setMessage(''),cancel:()=>{cancelled.current=true;stop()},busy:mode!=='idle'}
}
