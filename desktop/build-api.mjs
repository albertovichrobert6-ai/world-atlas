import { build } from 'esbuild'

await build({
  entryPoints: ['server/index.ts'],
  outfile: 'desktop/generated/api.mjs',
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  packages: 'external',
})
