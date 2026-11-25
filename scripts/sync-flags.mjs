import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir } from 'node:fs/promises'

const codes = JSON.parse(await readFile(new URL('../country-data/country-codes.json', import.meta.url), 'utf8'))
const directory = new URL('../public/flags/svg/', import.meta.url)
await mkdir(directory, { recursive: true })
const manifest = {}
let cursor = 0
await Promise.all(Array.from({ length: 4 }, async () => {
  while (cursor < codes.length) {
    const code = codes[cursor++]
    const source = `https://flagcdn.com/${code.toLowerCase()}.svg`
    const response = await fetch(source, { signal: AbortSignal.timeout(20000) })
    if (!response.ok) throw new Error(`${code}: HTTP ${response.status}`)
    let svg = await response.text()
    if (!/<svg\b/.test(svg) || /<script\b|\bon\w+\s*=|(?:href|src)\s*=\s*["'](?:https?:|\/\/)/i.test(svg)) throw new Error(`${code}: invalid SVG`)
    let viewBox = svg.match(/viewBox=["']([^"']+)/)?.[1].trim().split(/[ ,]+/).map(Number)
    if (!viewBox) {
      const root = svg.match(/<svg\b[^>]*>/)?.[0] || ''
      const width = Number(root.match(/\bwidth=["']([\d.]+)/)?.[1])
      const height = Number(root.match(/\bheight=["']([\d.]+)/)?.[1])
      if (width > 0 && height > 0) {
        viewBox = [0, 0, width, height]
        svg = svg.replace('<svg', `<svg viewBox="0 0 ${width} ${height}"`)
      }
    }
    if (!viewBox || viewBox.length !== 4 || viewBox[2] <= 0 || viewBox[3] <= 0) throw new Error(`${code}: missing viewBox`)
    // Explicit intrinsic dimensions prevent SVG source-crop failures in Canvas
    // for files whose root originally specified only a viewBox.
    svg = svg.replace(/<svg\b[^>]*>/, root => root.replace(/\s(?:width|height)=["'][^"']*["']/g, '').replace(/>$/, ` width="960" height="${960 * viewBox[3] / viewBox[2]}">`))
    await writeFile(new URL(`${code.toLowerCase()}.svg`, directory), svg)
    manifest[code] = { source, aspectRatio: viewBox[2] / viewBox[3], sha256: createHash('sha256').update(svg).digest('hex') }
  }
}))
await writeFile(new URL('../public/flags/manifest.json', import.meta.url), JSON.stringify({
  retrievedAt: new Date().toISOString(), publisher: 'Flagpedia / Flagcdn, based on Wikimedia Commons',
  attribution: 'https://flagpedia.net/download/api', flags: Object.fromEntries(codes.map(code => [code, manifest[code]])),
  rendering: 'Explicit 960px intrinsic width, proportional height, unchanged viewBox',
}, null, 2) + '\n')
console.log(`Downloaded and validated ${codes.length} local SVG flags.`)
