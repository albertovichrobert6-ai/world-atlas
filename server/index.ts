import express from 'express'
import { Pool } from 'pg'

const pool = new Pool({ connectionString: process.env.DATABASE_URL || 'postgres://world_atlas:AtlasLocal2026@127.0.0.1:5433/world_atlas' })
await pool.query(`
  CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now());
  CREATE TABLE IF NOT EXISTS places (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, country TEXT NOT NULL DEFAULT '',
    longitude DOUBLE PRECISION NOT NULL, latitude DOUBLE PRECISION NOT NULL, category TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '', score SMALLINT NOT NULL DEFAULT 5,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS criterion_templates (
    id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE, weight DOUBLE PRECISION NOT NULL DEFAULT 1,
    inverted BOOLEAN NOT NULL DEFAULT false, sort_order INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS criterion_values (
    place_id TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
    criterion_id BIGINT NOT NULL REFERENCES criterion_templates(id) ON DELETE CASCADE,
    score DOUBLE PRECISION, note_md TEXT NOT NULL DEFAULT '', updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (place_id, criterion_id)
  );
  CREATE TABLE IF NOT EXISTS region_groups (id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS region_group_members (group_id TEXT NOT NULL REFERENCES region_groups(id) ON DELETE CASCADE, country_code TEXT NOT NULL, PRIMARY KEY(group_id,country_code));
  CREATE TABLE IF NOT EXISTS disputed_areas (id TEXT PRIMARY KEY, name TEXT NOT NULL, status TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
  CREATE INDEX IF NOT EXISTS places_name_country_idx ON places (lower(name), lower(country));
  INSERT INTO schema_migrations(version) VALUES(1) ON CONFLICT DO NOTHING;
`)

const app = express()
app.use(express.json({ limit: '5mb' }))
app.get('/api/status', async (_req, res) => {
  try { const { rows } = await pool.query('SELECT current_database() AS database, version() AS version'); res.json({ ok:true, database:rows[0].database, engine:'PostgreSQL', version:rows[0].version }) }
  catch { res.status(503).json({ ok:false, error:'PostgreSQL is not reachable' }) }
})
app.get('/api/places', async (_req, res) => {
  try { const { rows } = await pool.query('SELECT id,name,country,longitude AS lon,latitude AS lat,category,note,score FROM places ORDER BY updated_at DESC'); res.json(rows) }
  catch (e) { res.status(503).json({ error:'Database unavailable', detail:String(e) }) }
})
app.put('/api/places', async (req, res) => {
  const places = req.body?.places
  if (!Array.isArray(places) || places.length > 10000) return res.status(400).json({ error:'places must be an array (max 10000)' })
  const valid = places.every((p:any) => typeof p.id==='string' && typeof p.name==='string' && Number.isFinite(Number(p.lon)) && Number.isFinite(Number(p.lat)) && typeof p.category==='string')
  if (!valid) return res.status(400).json({ error:'invalid place fields' })
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    for (const p of places) await db.query(`INSERT INTO places(id,name,country,longitude,latitude,category,note,score)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,country=EXCLUDED.country,longitude=EXCLUDED.longitude,latitude=EXCLUDED.latitude,category=EXCLUDED.category,note=EXCLUDED.note,score=EXCLUDED.score,updated_at=now()`,
      [p.id,p.name,p.country||'',Number(p.lon),Number(p.lat),p.category,p.note||'',Math.max(1,Math.min(10,Number(p.score)||5))])
    const ids = places.map((p:any)=>p.id)
    if (ids.length) await db.query('DELETE FROM places WHERE NOT (id = ANY($1::text[]))',[ids])
    else await db.query('DELETE FROM places')
    await db.query('COMMIT')
    res.json({ saved:places.length })
  } catch (e) { await db.query('ROLLBACK'); res.status(500).json({ error:'Could not save places', detail:String(e) }) }
  finally { db.release() }
})
app.get('/api/search', async (req, res) => {
  const q = String(req.query.q||'').trim()
  if (!q) return res.json([])
  try { const { rows } = await pool.query('SELECT id,name,country,longitude AS lon,latitude AS lat FROM places WHERE name ILIKE $1 OR country ILIKE $1 OR note ILIKE $1 ORDER BY updated_at DESC LIMIT 30',[`%${q}%`]); res.json(rows) }
  catch { res.json([]) }
})
const port = Number(process.env.PORT||4174)
app.listen(port,'127.0.0.1',()=>console.log(`World Atlas API listening on http://127.0.0.1:${port}`))
