import express from 'express'
import { registerNoteAudio } from './noteAudio.ts'
import { registerNoteSpeech } from './noteSpeech.ts'
export { stopNoteSpeech } from './noteSpeech.ts'
import { registerWorkspaces, workspaceSchema } from './workspaces.ts'
import { Pool } from 'pg'
import { inflateRawSync } from 'node:zlib'
import { timingSafeEqual } from 'node:crypto'
import { comparisonMeta, comparisonScores, comparisonSnapshot } from './comparisonData.ts'
import { countryProfile } from './countryProfile.ts'
import { normalizeCountryCode } from '../src/countryCatalog.ts'
import { isLanguage } from '../src/language.ts'
import { MAX_COMPARISON_COUNTRIES } from '../src/comparisonLimits.ts'
import { readPlaceAddedAt } from '../src/placeAddedAt.ts'

// The legacy database is a single-user store. Never discover or mount it
// automatically when a source checkout is used in another browser.
const privateDatabaseUrl = process.env.ATLAS_SINGLE_USER_SYNC === '1' ? process.env.DATABASE_URL : undefined
const pool = new Pool({ connectionString: privateDatabaseUrl })
if (privateDatabaseUrl) try {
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
  ALTER TABLE places ALTER COLUMN score TYPE DOUBLE PRECISION;
  ALTER TABLE places ADD COLUMN IF NOT EXISTS note_html TEXT NOT NULL DEFAULT '';
  ALTER TABLE places ADD COLUMN IF NOT EXISTS note_title TEXT NOT NULL DEFAULT '';
  ALTER TABLE places ADD COLUMN IF NOT EXISTS favorite BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE places ADD COLUMN IF NOT EXISTS favorite_added_at TIMESTAMPTZ;
  ALTER TABLE places ADD COLUMN IF NOT EXISTS score_explicit BOOLEAN;
  ALTER TABLE places ADD COLUMN IF NOT EXISTS added_at TIMESTAMPTZ;
  ALTER TABLE places ADD COLUMN IF NOT EXISTS added_at_estimated BOOLEAN NOT NULL DEFAULT false;
  CREATE TABLE IF NOT EXISTS note_audio (id UUID PRIMARY KEY, mime TEXT NOT NULL, content BYTEA NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
  INSERT INTO schema_migrations(version) VALUES(1) ON CONFLICT DO NOTHING;
  WITH migration AS (INSERT INTO schema_migrations(version) VALUES(2) ON CONFLICT DO NOTHING RETURNING version)
  UPDATE places SET added_at=created_at,added_at_estimated=true FROM migration WHERE added_at IS NULL;
`)
await pool.query(workspaceSchema)
} catch (error) {
  console.warn('PostgreSQL is unavailable; continuing with browser-local storage.', error)
}

const app = express()
app.disable('x-powered-by')
const desktopToken = process.env.ATLAS_DESKTOP_TOKEN
if (desktopToken) {
  const expected = Buffer.from(desktopToken)
  app.use((req, res, next) => {
    const supplied = Buffer.from(req.get('X-Atlas-Desktop-Token') ?? '')
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      res.status(403).end()
      return
    }
    next()
  })
}
if (!privateDatabaseUrl) {
  app.use(['/api/places', '/api/workspaces', '/api/search', '/api/note-audio', '/api/status'], (_req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.status(503).json({ error: 'Private PostgreSQL sync is disabled. Atlas data stays in this browser.' })
  })
}
app.use(express.json({ limit: '5mb' }))
registerNoteAudio(app,pool)
registerNoteSpeech(app)
registerWorkspaces(app,pool)
app.get('/api/country/:code', async (req, res) => {
  const code = normalizeCountryCode(String(req.params.code))
  if (!code) return res.status(400).json({ error: 'Unsupported country code' })
  try { res.json(await countryProfile(code, isLanguage(req.query.lang) ? req.query.lang : 'ru', req.query.refresh === '1', req.query.stage === 'facts')) }
  catch { res.status(503).json({ error: 'Country information is temporarily unavailable' }) }
})
type ConflictFeature = { type: 'Feature'; geometry: { type: 'Point'; coordinates: [number, number] }; properties: Record<string, unknown> }
let conflictCache: { updatedAt: string; features: ConflictFeature[] } | null = null
let conflictRefresh: Promise<{ updatedAt: string; features: ConflictFeature[] }> | null = null

app.get('/api/compare', async (req, res) => {
  const codes=[...new Set(String(req.query.countries||'').split(',').map(code=>code.trim().toUpperCase()).filter(code=>/^[A-Z]{2}$/.test(code)))].slice(0,MAX_COMPARISON_COUNTRIES)
  res.setHeader('Cache-Control','no-store')
  if(req.query.format==='snapshot'&&(!codes.length||codes.some(code=>!normalizeCountryCode(code))))return res.status(400).json({error:'Supported country codes are required'})
  try { res.json(req.query.format === 'snapshot' ? await comparisonSnapshot(codes) : await comparisonScores(codes)) }
  catch (error) { res.status(503).json({ error:'Country comparison data is temporarily unavailable', detail:String(error) }) }
})
app.get('/api/meta', (_req, res) => {
  res.setHeader('Cache-Control','no-store')
  res.json(comparisonMeta())
})
function unzipFirstEntry(zip: Uint8Array) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
  if (view.getUint32(0, true) !== 0x04034b50) throw new Error('GDELT zip архив имеет неизвестный формат')
  const method = view.getUint16(8, true)
  const compressedSize = view.getUint32(18, true)
  const nameLength = view.getUint16(26, true)
  const extraLength = view.getUint16(28, true)
  const start = 30 + nameLength + extraLength
  const payload = zip.subarray(start, start + compressedSize)
  if (method === 0) return new TextDecoder().decode(payload)
  if (method !== 8) throw new Error(`Неподдерживаемое сжатие ZIP: ${method}`)
  return inflateRawSync(payload).toString('utf8')
}
function gdeltDate(value: string) {
  const m = value.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/)
  return m ? new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`) : null
}
async function getConflictSignals() {
  if (conflictCache && Date.now() - Date.parse(conflictCache.updatedAt) < 15 * 60_000) return conflictCache
  if (conflictRefresh) return conflictRefresh
  conflictRefresh = (async () => {
    const latest = await fetch('https://data.gdeltproject.org/gdeltv2/lastupdate.txt', { signal: AbortSignal.timeout(15_000) })
    if (!latest.ok) throw new Error(`GDELT lastupdate HTTP ${latest.status}`)
    const line = (await latest.text()).split(/\r?\n/).find(row => row.includes('.export.CSV.zip'))
    const fileUrl = line?.match(/https?:\/\/\S+/)?.[0]?.replace(/^http:/, 'https:')
    if (!fileUrl) throw new Error('В списке обновлений GDELT не найден файл событий')
    const newestStamp = fileUrl.match(/(\d{14})\.export\.CSV\.zip/)?.[1]
    if (!newestStamp) throw new Error('Не удалось определить дату пакета GDELT')
    const newest = gdeltDate(newestStamp)!
    const files = conflictCache ? [fileUrl] : Array.from({ length: 8 }, (_, i) => {
      const stampDate = new Date(newest.getTime() - i * 15 * 60_000)
      const stamp = `${stampDate.getUTCFullYear()}${String(stampDate.getUTCMonth()+1).padStart(2,'0')}${String(stampDate.getUTCDate()).padStart(2,'0')}${String(stampDate.getUTCHours()).padStart(2,'0')}${String(stampDate.getUTCMinutes()).padStart(2,'0')}00`
      return fileUrl.replace(/\d{14}\.export\.CSV\.zip/, `${stamp}.export.CSV.zip`)
    })
    const csvFiles = await Promise.all(files.map(async url => {
      const download = await fetch(url, { signal: AbortSignal.timeout(30_000) })
      if (!download.ok) throw new Error(`GDELT data HTTP ${download.status}`)
      return unzipFirstEntry(new Uint8Array(await download.arrayBuffer()))
    }))
    const keepFrom = Date.now() - 24 * 60 * 60_000
    const features = new Map<string, ConflictFeature>((conflictCache?.features || []).map(f => [String(f.properties.id), f]))
    for (const csv of csvFiles) for (const row of csv.split(/\r?\n/)) {
      const cols = row.split('\t')
      if (cols.length < 58 || cols[29] !== '4') continue // CAMEO QuadClass 4: material conflict
      const lon = Number(cols[57]), lat = Number(cols[56]), occurred = gdeltDate(cols[59])
      if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90 || (!lon && !lat) || !occurred || occurred.getTime() < keepFrom) continue
      const id = cols[0]
      const action = cols[52] || cols[36] || cols[44] || 'Место не определено'
      const actors = [cols[6], cols[16]].filter(Boolean).join(' → ')
      const sourceUrl = cols[60]
      const mentions = Number(cols[31]) || 1
      features.set(id, { type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { id, name: action, actors, eventCode: cols[26], quadClass: cols[29], count: mentions, mentions, occurredAt: occurred.toISOString(), articles: sourceUrl ? [{ url: sourceUrl, title: `${actors || action} · CAMEO ${cols[26]}` }] : [], source: 'GDELT Event Database' } })
    }
    const freshFeatures = [...features.values()].filter(f => Date.parse(String(f.properties.occurredAt)) >= keepFrom)
    conflictCache = { updatedAt: new Date().toISOString(), features: freshFeatures }
    return conflictCache
  })().finally(() => { conflictRefresh = null })
  return conflictRefresh
}
app.get('/api/status', async (_req, res) => {
  try { const { rows } = await pool.query('SELECT current_database() AS database, version() AS version'); res.json({ ok:true, database:rows[0].database, engine:'PostgreSQL', version:rows[0].version }) }
  catch { res.status(503).json({ ok:false, error:'PostgreSQL is not reachable' }) }
})
app.get('/api/conflicts', async (_req, res) => {
  try { res.setHeader('Cache-Control', 'no-store'); res.json(await getConflictSignals()) }
  catch (e) { res.status(502).json({ error: 'Не удалось обновить ленту геопривязанных упоминаний GDELT', detail: String(e), source: 'GDELT GEO 2.0' }) }
})
app.get('/api/places', async (_req, res) => {
  try { const { rows } = await pool.query('SELECT id,name,country,longitude AS lon,latitude AS lat,category,note,note_html AS "noteHtml",note_title AS "noteTitle",score,favorite,favorite_added_at AS "favoriteAddedAt",score_explicit AS "scoreExplicit",added_at AS "addedAt",added_at_estimated AS "addedAtEstimated" FROM places ORDER BY updated_at DESC'); res.json(rows) }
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
    for (const p of places) {
      const addedAt=readPlaceAddedAt(p.addedAt)
      const favoriteAddedAt=p.favorite===true?readPlaceAddedAt(p.favoriteAddedAt):null
      await db.query(`INSERT INTO places(id,name,country,longitude,latitude,category,note,note_html,score,note_title,added_at,added_at_estimated,favorite,favorite_added_at,score_explicit)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$11,$13,$14,COALESCE($15,false),$16,$17) ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,country=EXCLUDED.country,longitude=EXCLUDED.longitude,latitude=EXCLUDED.latitude,category=EXCLUDED.category,note=EXCLUDED.note,note_html=CASE WHEN $10 OR places.note IS DISTINCT FROM EXCLUDED.note THEN EXCLUDED.note_html ELSE places.note_html END,note_title=CASE WHEN $12 THEN EXCLUDED.note_title ELSE places.note_title END,score=EXCLUDED.score,favorite=COALESCE($15,places.favorite),updated_at=now(),
        favorite_added_at=CASE WHEN COALESCE($15,places.favorite) THEN COALESCE(EXCLUDED.favorite_added_at,places.favorite_added_at) ELSE NULL END,
        score_explicit=CASE WHEN EXCLUDED.score IS DISTINCT FROM places.score THEN EXCLUDED.score_explicit ELSE COALESCE(EXCLUDED.score_explicit,places.score_explicit) END,
        (added_at,added_at_estimated)=(SELECT CASE WHEN use_incoming THEN EXCLUDED.added_at ELSE places.added_at END, CASE WHEN use_incoming THEN EXCLUDED.added_at_estimated ELSE places.added_at_estimated END FROM (SELECT EXCLUDED.added_at IS NOT NULL AND (places.added_at IS NULL OR (places.added_at_estimated AND NOT EXCLUDED.added_at_estimated)) AS use_incoming) chosen)`,
        [p.id,p.name,p.country||'',Number(p.lon),Number(p.lat),p.category,p.note||'',typeof p.noteHtml==='string'?p.noteHtml:'',Number.isFinite(Number(p.score)) ? Math.max(0,Math.min(10,Number(p.score))) : 5,typeof p.noteHtml==='string',typeof p.noteTitle==='string'?p.noteTitle:'',typeof p.noteTitle==='string',addedAt,!!addedAt&&p.addedAtEstimated===true,typeof p.favorite==='boolean'?p.favorite:null,favoriteAddedAt,typeof p.scoreExplicit==='boolean'?p.scoreExplicit:null])
    }
    const ids = places.map((p:any)=>p.id)
    if (ids.length) await db.query('DELETE FROM places WHERE NOT (id = ANY($1::text[]))',[ids])
    else await db.query('DELETE FROM places')
    await db.query('COMMIT')
    res.json({ saved:places.length })
  } catch (e) { await db.query('ROLLBACK'); res.status(500).json({ error:'Could not save places', detail:String(e) }) }
  finally { db.release() }
})
app.get('/api/geosearch', async (req, res) => {
  const q = String(req.query.q || '').trim()
  if (q.length < 2) return res.json({ features: [] })
  const language = isLanguage(req.query.lang) ? req.query.lang : 'ru'
  const languages = [language, language === 'en' ? 'ru' : 'en']
  const fetchLanguage = async (language: string) => {
    const params = new URLSearchParams({ q, limit: '8' })
    const lat = Number(req.query.lat), lon = Number(req.query.lon)
    if (Number.isFinite(lat) && Math.abs(lat) <= 90) params.set('lat', String(lat))
    if (Number.isFinite(lon) && Math.abs(lon) <= 180) params.set('lon', String(lon))
    const response = await fetch(`https://photon.komoot.io/api/?${params}`, { signal: AbortSignal.timeout(4500), headers: { 'Accept-Language': language } })
    if (!response.ok) throw new Error(`Photon HTTP ${response.status}`)
    const body = await response.json() as { features?: unknown[] }
    return body.features || []
  }
  const results = await Promise.allSettled(languages.map(fetchLanguage))
  const features = results.flatMap(result => result.status === 'fulfilled' ? result.value : [])
  if (!features.length && results.every(result => result.status === 'rejected')) return res.status(502).json({ error: 'Place search is temporarily unavailable' })
  res.setHeader('Cache-Control', 'no-store')
  res.json({ features })
})
app.get('/api/search', async (req, res) => {
  const q = String(req.query.q||'').trim()
  if (!q) return res.json([])
  try { const { rows } = await pool.query('SELECT id,name,country,longitude AS lon,latitude AS lat FROM places WHERE name ILIKE $1 OR country ILIKE $1 OR note ILIKE $1 ORDER BY updated_at DESC LIMIT 30',[`%${q}%`]); res.json(rows) }
  catch { res.json([]) }
})
const port = Number(process.env.PORT||4174)
export const server = app.listen(port,'127.0.0.1',()=>{
  const address = server.address()
  if (address && typeof address !== 'string') console.log(`World Atlas API listening on http://127.0.0.1:${address.port}`)
})
