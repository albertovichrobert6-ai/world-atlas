import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import type { Pool } from 'pg'
import { audioByteRange, registerNoteAudio } from '../server/noteAudio.ts'
import { isNoteAudioMime, isRecordingId, saveNoteAudio } from '../src/noteAudioStorage.ts'

test('audio seeking handles bounded, open and suffix ranges and rejects invalid requests',()=>{
  assert.deepEqual(audioByteRange('bytes=2-5',10),{start:2,end:5})
  assert.deepEqual(audioByteRange('bytes=5-',10),{start:5,end:9})
  assert.deepEqual(audioByteRange('bytes=-3',10),{start:7,end:9})
  assert.deepEqual(audioByteRange('bytes=0-99',10),{start:0,end:9})
  for(const range of ['bytes=10-','bytes=8-2','bytes=-0','bytes=-','bytes=0-1,4-6','garbage','bytes=99999999999999999999-'])assert.equal(audioByteRange(range,10),null,range)
})
test('recording assets reject executable content, arbitrary paths, empty and oversized payloads',async()=>{
  assert.equal(isRecordingId('b2cb8cae-813f-4bc3-ab00-f7fbb2b7ec03'),true)
  for(const id of ['../places','not-a-uuid','<script>',''])assert.equal(isRecordingId(id),false)
  for(const type of ['audio/webm;codecs=opus','audio/mp4','audio/ogg'])assert.equal(isNoteAudioMime(type),true)
  for(const type of ['text/html','image/svg+xml','application/javascript','audio/unknown'])assert.equal(isNoteAudioMime(type),false)
  await assert.rejects(saveNoteAudio('b2cb8cae-813f-4bc3-ab00-f7fbb2b7ec03',new Blob([],{type:'audio/webm'})))
  await assert.rejects(saveNoteAudio('b2cb8cae-813f-4bc3-ab00-f7fbb2b7ec03',new Blob(['bad'],{type:'text/html'})))
})
test('audio HTTP endpoint supports play/seek and validates uploads without writing user records',async()=>{
  const app=express(),id='b2cb8cae-813f-4bc3-ab00-f7fbb2b7ec03',bytes=Buffer.from([1,2,3,4,5,6]),writes:unknown[][]=[]
  const pool={query:async(sql:string,params:unknown[])=>{if(sql.startsWith('INSERT')){writes.push(params);return {rows:[]}}return {rows:params[0]===id?[{mime:'audio/webm',content:bytes}]:[]}}} as unknown as Pool
  registerNoteAudio(app,pool)
  const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve))
  const address=server.address();assert.ok(address&&typeof address==='object');const url=`http://127.0.0.1:${address.port}/api/note-audio/`
  try{
    let response=await fetch(url+id);assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'audio/webm');assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes)
    response=await fetch(url+id,{headers:{Range:'bytes=1-3'}});assert.equal(response.status,206);assert.equal(response.headers.get('content-range'),'bytes 1-3/6');assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes.subarray(1,4))
    response=await fetch(url+id,{headers:{Range:'bytes=99-'}});assert.equal(response.status,416)
    response=await fetch(url+'b2cb8cae-813f-4bc3-ab00-f7fbb2b7ec04');assert.equal(response.status,404)
    response=await fetch(url+'bad-id',{method:'PUT',headers:{'Content-Type':'audio/webm'},body:bytes});assert.equal(response.status,400)
    response=await fetch(url+id,{method:'PUT',headers:{'Content-Type':'text/html'},body:'<script>'});assert.equal(response.status,400);assert.equal(writes.length,0)
    response=await fetch(url+id,{method:'PUT',headers:{'Content-Type':'audio/webm;codecs=opus'},body:bytes});assert.equal(response.status,201);assert.equal(writes.length,1);assert.equal(writes[0][0],id);assert.equal(writes[0][1],'audio/webm');assert.deepEqual(writes[0][2],bytes)
  }finally{await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()))}
})
