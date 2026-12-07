import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { IncomingMessage } from 'node:http'
import test from 'node:test'
import express from 'express'
import { isLocalAtlasRequest, readSyncToken, registerPrivateSyncAccess, syncTokenHeader } from '../server/localApiAccess.ts'

const syncToken = 'a'.repeat(64)

test('sync requires explicit configuration and a valid token', () => {
  const env = { ATLAS_SINGLE_USER_SYNC: '1', DATABASE_URL: 'postgres://localhost/atlas', ATLAS_SYNC_TOKEN: syncToken }
  assert.equal(readSyncToken(env), syncToken)
  assert.equal(readSyncToken({ ...env, ATLAS_SINGLE_USER_SYNC: '0' }), undefined)
  assert.equal(readSyncToken({ ...env, DATABASE_URL: undefined }), undefined)
  assert.equal(readSyncToken({ ...env, ATLAS_SYNC_TOKEN: 'short' }), undefined)
})

test('private sync gates normal reads and writes while public routes stay available', async () => {
  const privateRequests = [
    ['GET', '/api/places'],
    ['PUT', '/api/places'],
    ['GET', '/api/workspaces/atlas/places'],
    ['DELETE', '/api/workspaces/atlas'],
    ['GET', '/api/note-audio/recording'],
    ['GET', '/api/search'],
    ['GET', '/api/status'],
  ] as const
  for (const token of [syncToken, undefined]) {
    const app = express()
    let operations = 0
    registerPrivateSyncAccess(app, token)
    app.get('/api/meta', (_req, res) => res.status(204).end())
    app.use((_req, res) => {
      operations++
      res.status(204).end()
    })
    const server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const url = `http://127.0.0.1:${address.port}`
    try {
      for (const [method, path] of privateRequests) {
        const request = await fetch(url + path, { method })
        assert.equal(request.status, token ? 403 : 503)
        assert.equal(request.headers.get('Cache-Control'), 'no-store')
        await request.arrayBuffer()
      }
      assert.equal(operations, 0)
      const headers = { [syncTokenHeader]: syncToken }
      for (const [method, path] of privateRequests) {
        const response = await fetch(url + path, { method, headers })
        assert.equal(response.status, token ? 204 : 503)
        await response.arrayBuffer()
      }
      assert.equal(operations, token ? privateRequests.length : 0)
      assert.equal((await fetch(url + '/api/meta')).status, 204)
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  }
})

test('the sync proxy supplies credentials only to local requests from its own origin', () => {
  const localHost = '127.0.0.1:5173'
  const request = (headers: IncomingMessage['headers'], remoteAddress = '127.0.0.1') => ({
    headers: { host: localHost, ...headers },
    socket: { localPort: 5173, remoteAddress },
  }) as IncomingMessage
  assert.equal(isLocalAtlasRequest(request({})), true)
  assert.equal(isLocalAtlasRequest(request({ origin: `http://${localHost}`, 'sec-fetch-site': 'same-origin' })), true)
  assert.equal(isLocalAtlasRequest(request({ origin: 'http://localhost:5173' })), false)
  assert.equal(isLocalAtlasRequest(request({ host: '127.0.0.1:5174' })), false)
  assert.equal(isLocalAtlasRequest(request({ 'sec-fetch-site': 'cross-site' })), false)
  assert.equal(isLocalAtlasRequest(request({}, '192.0.2.10')), false)
})
