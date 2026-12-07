import { timingSafeEqual } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { Express, RequestHandler } from 'express'

export const syncTokenHeader = 'x-atlas-sync-token'
const privateSyncPaths = ['/api/places', '/api/workspaces', '/api/search', '/api/note-audio', '/api/status']
const loopbackAddresses = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

export function readSyncToken(env: NodeJS.ProcessEnv) {
  const token = env.ATLAS_SYNC_TOKEN
  if (env.ATLAS_SINGLE_USER_SYNC === '1' && env.DATABASE_URL && token && /^[a-f\d]{64}$/i.test(token)) return token
}

export function requireApiToken(header: string, token: string): RequestHandler {
  const expected = Buffer.from(token)
  return (req, res, next) => {
    const supplied = Buffer.from(req.get(header) ?? '')
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      res.status(403).end()
      return
    }
    next()
  }
}

export function registerPrivateSyncAccess(app: Express, token: string | undefined) {
  app.use(privateSyncPaths, (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store')
    if (token) next()
    else res.status(503).json({ error: 'Private PostgreSQL sync is disabled. Atlas data stays in this browser.' })
  })
  if (token) app.use(privateSyncPaths, requireApiToken(syncTokenHeader, token))
}

export function isLocalAtlasRequest(request: IncomingMessage) {
  const { localPort, remoteAddress } = request.socket
  const { host, origin, 'sec-fetch-site': fetchSite } = request.headers
  if (!localPort || !remoteAddress || !loopbackAddresses.has(remoteAddress)) return false
  if (host !== `127.0.0.1:${localPort}` && host !== `localhost:${localPort}` && host !== `[::1]:${localPort}`) return false
  return (!origin || origin === `http://${host}`) && (!fetchSite || fetchSite === 'same-origin' || fetchSite === 'none')
}
