import express, { type Express } from 'express'
import type { Pool } from 'pg'
import { audioMime, isNoteAudioMime, isRecordingId, MAX_NOTE_AUDIO_BYTES } from '../src/noteAudioStorage.ts'

export function audioByteRange(header:string,length:number):{start:number;end:number}|null {
  const match=/^bytes=(\d*)-(\d*)$/.exec(header)
  if(!match||(!match[1]&&!match[2])||length<=0)return null
  const start=match[1]?Number(match[1]):Math.max(0,length-Number(match[2])),end=match[1]?(match[2]?Math.min(length-1,Number(match[2])):length-1):length-1
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=length||end<start)return null
  return {start,end}
}
export function registerNoteAudio(app:Express,pool:Pool){
  app.put('/api/note-audio/:id',express.raw({type:()=>true,limit:MAX_NOTE_AUDIO_BYTES}),async(req,res)=>{
    const id=String(req.params.id),mime=String(req.headers['content-type']||'')
    if(!isRecordingId(id)||!isNoteAudioMime(mime)||!Buffer.isBuffer(req.body)||!req.body.length)return res.status(400).json({error:'Invalid audio recording'})
    try{
      // UUID assets are immutable: an imported backup must not overwrite another note's sound.
      await pool.query('INSERT INTO note_audio(id,mime,content) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING',[id,audioMime(mime),req.body])
      res.status(201).json({id})
    }catch{res.status(503).json({error:'Audio storage unavailable'})}
  })
  app.get('/api/note-audio/:id',async(req,res)=>{
    const id=String(req.params.id);if(!isRecordingId(id))return res.status(400).end()
    try{
      const result=await pool.query<{mime:string;content:Buffer}>('SELECT mime,content FROM note_audio WHERE id=$1',[id]),audio=result.rows[0]
      if(!audio)return res.status(404).end()
      res.set({'Content-Type':audio.mime,'Accept-Ranges':'bytes','Cache-Control':'private, max-age=86400','X-Content-Type-Options':'nosniff'})
      if(req.headers.range){
        const range=audioByteRange(req.headers.range,audio.content.length)
        if(!range)return res.status(416).set('Content-Range',`bytes */${audio.content.length}`).end()
        res.status(206).set({'Content-Range':`bytes ${range.start}-${range.end}/${audio.content.length}`,'Content-Length':String(range.end-range.start+1)}).end(audio.content.subarray(range.start,range.end+1))
      }else res.set('Content-Length',String(audio.content.length)).end(audio.content)
    }catch{res.status(503).json({error:'Audio storage unavailable'})}
  })
}
