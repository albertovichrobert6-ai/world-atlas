import concurrently from 'concurrently'

// The downloaded atlas has its own stable browser origin. Keep it separate
// from the developer server and its saved data at 127.0.0.1:5173.
const atlasPort = 39173
const apiPort = '39174'

const { result } = concurrently([
  {
    name: 'api',
    command: 'node --import tsx server/index.ts',
    env: { PORT: apiPort, ATLAS_SINGLE_USER_SYNC: '0' },
  },
  {
    name: 'atlas',
    command: `node node_modules/vite/bin/vite.js --host 127.0.0.1 --port ${atlasPort} --strictPort --open`,
    env: { ATLAS_API_PORT: apiPort },
  },
], { killOthersOn: ['failure', 'success'] })

try {
  await result
} catch {
  process.exitCode = 1
}
