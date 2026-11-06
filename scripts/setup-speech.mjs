import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { access, mkdir, rename, rm } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..','.tools','speech'),run=promisify(execFile)
if(process.platform!=='win32'||process.arch!=='x64')throw new Error('This speech setup is for Windows x64. Configure ATLAS_WHISPER_BIN and ATLAS_WHISPER_MODEL on other systems.')
await mkdir(root,{recursive:true})
async function digest(file){const hash=createHash('sha256');for await(const part of createReadStream(file))hash.update(part);return hash.digest('hex')}
async function download(url,file,sha){
  try{if(await digest(file)===sha)return}catch{}
  console.log(`Downloading ${path.basename(file)} for local speech recognition…`)
  const response=await fetch(url,{signal:AbortSignal.timeout(600_000)});if(!response.ok||!response.body)throw new Error(`Download failed: ${response.status}`)
  const temporary=file+'.download'
  try{await pipeline(Readable.fromWeb(response.body),createWriteStream(temporary));if(await digest(temporary)!==sha)throw new Error('Speech download checksum mismatch');await rename(temporary,file)}catch(error){await rm(temporary,{force:true});throw error}
}
const archive=path.join(root,'whisper-v1.9.2-x64.zip'),bin=path.join(root,'bin')
try{await access(path.join(bin,'Release','whisper-cli.exe'))}catch{
  await download('https://github.com/ggml-org/whisper.cpp/releases/download/v1.9.2/whisper-bin-x64.zip',archive,'49dcc16de826f20bd53d44f947a1ae49dfa81f86cad67a64d80820cb192d674a')
  await run('powershell.exe',['-NoProfile','-NonInteractive','-Command',`Expand-Archive -LiteralPath '${archive.replaceAll("'","''")}' -DestinationPath '${bin.replaceAll("'","''")}' -Force`],{windowsHide:true})
}
await download('https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin',path.join(root,'ggml-small-q5_1.bin'),'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb')
console.log('Local multilingual speech model is ready.')
