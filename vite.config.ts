import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    open: process.env.ATLAS_OPEN_BROWSER === '1',
    proxy: { '/api': `http://127.0.0.1:${Number(process.env.ATLAS_API_PORT || 4174)}` },
    watch: { ignored: ['**/.tools/**', '**/data/**', '**/.logs/**'] },
  },
})
