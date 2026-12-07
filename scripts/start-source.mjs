import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { register } from 'tsx/esm/api'
import { build, preview } from 'vite'

// The downloaded atlas has its own stable browser origin. Keep it separate
// from the developer server and its saved data at 127.0.0.1:5173.
// The portable launcher already has user profiles on the legacy port.
const portable = process.argv.includes('--portable')
const atlasPort = portable ? 5173 : 39173
if (!portable) Object.assign(process.env, { PORT: '39174', ATLAS_API_PORT: '39174', ATLAS_SINGLE_USER_SYNC: '0' })
if (portable && process.env.ATLAS_SINGLE_USER_SYNC === '1' && process.env.DATABASE_URL) {
  process.env.ATLAS_SYNC_TOKEN = randomBytes(32).toString('hex')
}

let api
try {
  register()
  const backend = await import('../server/index.ts')
  api = backend.server
  if (!api.listening) await once(api, 'listening')

  console.log('Building World Atlas…')
  await build({ logLevel: 'error' })
  const atlas = await preview({ preview: { host: '127.0.0.1', port: atlasPort, strictPort: true, open: true } })
  atlas.printUrls()
} catch (error) {
  api?.close()
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
