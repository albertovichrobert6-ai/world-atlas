import { defineConfig, type ProxyOptions } from 'vite'
import react from '@vitejs/plugin-react'
import { isLocalAtlasRequest, readSyncToken, syncTokenHeader } from './server/localApiAccess.ts'

export default defineConfig(() => {
  const syncToken = readSyncToken(process.env)
  const proxy: ProxyOptions = {
    target: `http://127.0.0.1:${Number(process.env.ATLAS_API_PORT || 4174)}`,
    configure(proxy) {
      proxy.on('proxyReq', (outgoing, request) => {
        outgoing.removeHeader(syncTokenHeader)
        if (syncToken && isLocalAtlasRequest(request)) outgoing.setHeader(syncTokenHeader, syncToken)
      })
    },
  }
  return {
    plugins: [react()],
    server: {
      open: process.env.ATLAS_OPEN_BROWSER === '1',
      proxy: { '/api': proxy },
      watch: { ignored: ['**/.tools/**', '**/data/**', '**/.logs/**'] },
    },
  }
})
