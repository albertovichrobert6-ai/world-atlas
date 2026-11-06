import type { Express } from 'express'
import type { Pool } from 'pg'
import { validWorkspaceId } from '../src/workspaceModel.ts'

export const workspaceSchema=`CREATE TABLE IF NOT EXISTS atlas_workspace_places (
  workspace_id TEXT PRIMARY KEY,
  places JSONB NOT NULL DEFAULT '[]',
  deleted BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
)`

export function registerWorkspaces(app:Express,pool:Pool){
  app.get('/api/workspaces/:id/places',async(req,res)=>{
    const id=String(req.params.id)
    if(!validWorkspaceId(id)||id==='main')return res.status(400).json({error:'Invalid workspace'})
    try{
      const {rows}=await pool.query('SELECT places,deleted FROM atlas_workspace_places WHERE workspace_id=$1',[id])
      if(rows[0]?.deleted)return res.status(410).json({error:'Workspace removed'})
      res.setHeader('Cache-Control','no-store');res.json(rows[0]?.places??[])
    }catch{res.status(503).json({error:'Workspace storage unavailable'})}
  })
  app.put('/api/workspaces/:id/places',async(req,res)=>{
    const id=String(req.params.id),places=req.body?.places
    if(!validWorkspaceId(id)||id==='main')return res.status(400).json({error:'Invalid workspace'})
    if(!Array.isArray(places)||places.length>10000||!places.every(place=>place&&typeof place.id==='string'&&typeof place.name==='string'&&typeof place.category==='string'&&Number.isFinite(Number(place.lon))&&Number.isFinite(Number(place.lat))))return res.status(400).json({error:'Invalid places'})
    try{
      const result=await pool.query(`INSERT INTO atlas_workspace_places(workspace_id,places) VALUES($1,$2::jsonb)
        ON CONFLICT(workspace_id) DO UPDATE SET places=EXCLUDED.places,updated_at=now()
        WHERE NOT atlas_workspace_places.deleted RETURNING workspace_id`,[id,JSON.stringify(places)])
      if(!result.rows.length)return res.status(410).json({error:'Workspace removed'})
      res.json({saved:places.length})
    }catch{res.status(503).json({error:'Workspace storage unavailable'})}
  })
  app.delete('/api/workspaces/:id',async(req,res)=>{
    const id=String(req.params.id)
    if(!validWorkspaceId(id))return res.status(400).json({error:'Invalid workspace'})
    let db
    try{
      db=await pool.connect();await db.query('BEGIN')
      await db.query(`INSERT INTO atlas_workspace_places(workspace_id,places,deleted) VALUES($1,'[]',true)
        ON CONFLICT(workspace_id) DO UPDATE SET places='[]',deleted=true,updated_at=now()`,[id])
      // The initial workspace retains the existing places table for compatibility.
      if(id==='main')await db.query('DELETE FROM places')
      await db.query('COMMIT');res.json({removed:id})
    }catch{await db?.query('ROLLBACK').catch(()=>{});res.status(503).json({error:'Workspace storage unavailable'})}
    finally{db?.release()}
  })
}
