import { isLanguage, languages, type Language } from '../src/language'
import express, { type Express } from 'express'
import { execFile } from 'node:child_process'
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { availableParallelism, tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),run=promisify(execFile)
const executable=process.env.ATLAS_WHISPER_BIN||path.join(root,'.tools','speech','bin','Release','whisper-cli.exe'),model=process.env.ATLAS_WHISPER_MODEL||path.join(root,'.tools','speech','ggml-small-q5_1.bin')
export async function speechReady(){try{await Promise.all([access(executable),access(model)]);return true}catch{return false}}
export function dictationSignal(input:Buffer){
  if(input.length<46||input.toString('ascii',0,4)!=='RIFF'||input.toString('ascii',8,12)!=='WAVE'||input.toString('ascii',12,16)!=='fmt '||input.readUInt32LE(16)!==16||input.readUInt16LE(20)!==1||input.readUInt16LE(22)!==1||input.readUInt32LE(24)!==16000||input.readUInt16LE(34)!==16||input.toString('ascii',36,40)!=='data')throw new Error('invalid_wav')
  const bytes=input.readUInt32LE(40)
  if(bytes<2||bytes%2||bytes+44!==input.length||bytes>16000*2*30)throw new Error('invalid_wav')
  let sum=0,peak=0
  for(let offset=44;offset<input.length;offset+=2){const value=input.readInt16LE(offset)/32768;sum+=value*value;peak=Math.max(peak,Math.abs(value))}
  return {rms:Math.sqrt(sum/(bytes/2)),peak,duration:bytes/32000}
}
let queue=Promise.resolve(),pending=0
const lifetime = new AbortController()
export const stopNoteSpeech = () => lifetime.abort()
export async function transcribeNoteAudio(input:Buffer,language:Language){
  const signal=dictationSignal(input)
  if(signal.rms<0.00015||signal.peak<0.0005)return {text:'',silent:true}
  if(!await speechReady())throw new Error('speech_unavailable')
  if(pending>=4)throw new Error('speech_busy')
  pending++
  const previous=queue;let release!:()=>void;queue=new Promise<void>(resolve=>{release=resolve})
  await previous
  let directory:string|undefined
  try{
    lifetime.signal.throwIfAborted()
    directory=await mkdtemp(path.join(tmpdir(),'world-atlas-speech-'))
    const file=path.join(directory,'speech.wav'),output=path.join(directory,'transcript'),normalized=Buffer.from(input),gain=Math.min(8,.85/Math.max(signal.peak,.01))
    if(gain>1.1)for(let offset=44;offset<normalized.length;offset+=2)normalized.writeInt16LE(Math.max(-32768,Math.min(32767,Math.round(normalized.readInt16LE(offset)*gain))),offset)
    await writeFile(file,normalized)
    await run(executable,['-m',model,'-f',file,'-l',language,'-t',String(Math.min(8,Math.max(2,availableParallelism()-1))),'-bo','1','-bs','1','-nf','-sns','-nt','-np','-otxt','-of',output],{windowsHide:true,timeout:90_000,maxBuffer:1024*1024,signal:lifetime.signal})
    const result=(await readFile(output+'.txt','utf8')).replace(/\[(?:BLANK_AUDIO|SILENCE|MUSIC|NO_SPEECH)\]/gi,'').trim()
    return {text:result,silent:false}
  }finally{try{if(directory&&path.dirname(path.resolve(directory))===path.resolve(tmpdir())&&path.basename(directory).startsWith('world-atlas-speech-'))await rm(directory,{recursive:true,force:true})}finally{pending--;release()}}
}
export function registerNoteSpeech(app:Express){
  app.get('/api/speech/status',async(_req,res)=>res.json({ready:await speechReady(),engine:'local',languages:languages.map(({code})=>code)}))
  app.post('/api/speech/transcribe',express.raw({type:'audio/wav',limit:'1mb'}),async(req,res)=>{
    if(!Buffer.isBuffer(req.body))return res.status(400).json({error:'invalid_wav'})
    try{res.json(await transcribeNoteAudio(req.body,isLanguage(req.query.lang)?req.query.lang:'ru'))}
    catch(error){const code=error instanceof Error?error.message:'';res.status(code==='invalid_wav'?400:code==='speech_busy'?429:503).json({error:['invalid_wav','speech_busy','speech_unavailable'].includes(code)?code:'speech_failed'})}
  })
}
