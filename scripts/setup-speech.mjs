import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { access, mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import extract from '@electron-internal/extract-zip'

async function digest(file){const hash=createHash('sha256');for await(const part of createReadStream(file))hash.update(part);return hash.digest('hex')}
async function download(url,file,sha,signal,onProgress){
  try{if(await digest(file)===sha)return}catch{}
  const response=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(600_000)])})
  if(!response.ok||!response.body)throw new Error(`Download failed: ${response.status}`)
  const total=Number(response.headers.get('content-length'))||0
  let loaded=0
  async function* progress(stream){
    for await(const chunk of stream){loaded+=chunk.length;onProgress(path.basename(file),total?loaded/total:null);yield chunk}
  }
  const temporary=file+'.download'
  try{await pipeline(Readable.fromWeb(response.body),progress,createWriteStream(temporary),{signal});if(await digest(temporary)!==sha)throw new Error('Speech download checksum mismatch');await rename(temporary,file)}catch(error){await rm(temporary,{force:true});throw error}
}
export async function setupSpeech(root,{signal=new AbortController().signal,onProgress=()=>{}}={}){
  if(process.platform!=='win32'||process.arch!=='x64')throw new Error('Speech setup requires Windows x64.')
  await mkdir(root,{recursive:true})
  const archive=path.join(root,'whisper-v1.9.2-x64.zip'),bin=path.join(root,'bin')
  try{await access(path.join(bin,'Release','whisper-cli.exe'))}catch{
    await download('https://github.com/ggml-org/whisper.cpp/releases/download/v1.9.2/whisper-bin-x64.zip',archive,'49dcc16de826f20bd53d44f947a1ae49dfa81f86cad67a64d80820cb192d674a',signal,onProgress)
    const stage=await mkdtemp(path.join(root,'unpack-'))
    try{
      await extract(archive,{dir:stage})
      await access(path.join(stage,'Release','whisper-cli.exe'))
      signal.throwIfAborted()
      await rm(bin,{recursive:true,force:true})
      await rename(stage,bin)
    }finally{await rm(stage,{recursive:true,force:true})}
  }
  await download('https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin',path.join(root,'ggml-small-q5_1.bin'),'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb',signal,onProgress)
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..','.tools','speech')
  await setupSpeech(root)
  console.log('Local multilingual speech model is ready.')
}
