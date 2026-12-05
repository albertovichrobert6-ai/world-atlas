import { createRequire } from 'node:module'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { geoArea, geoContains } from 'd3'
import { buildCoastalCover, refineCountryCoasts } from './country-coasts.mjs'
import { writeCountryTiles } from './country-tiles.mjs'

const args = process.argv.slice(2)
const [mapshaperPath, inputDirectory] = args.filter(arg => arg !== '--size-only')
const sizeOnly = args.includes('--size-only')
if (!mapshaperPath || !isAbsolute(mapshaperPath)) {
  throw new Error('Usage: node scripts/build-country-map.mjs <absolute path to mapshaper> [local source directory] [--size-only]')
}
const mapshaper = createRequire(import.meta.url)(mapshaperPath)
const sourceUrl = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/'
const countryDirectory = new URL('../country-data/', import.meta.url)
const codes = new Set(JSON.parse(await readFile(new URL('country-codes.json', countryDirectory), 'utf8')))
const names = {
  en: new Intl.DisplayNames('en', { type: 'region' }),
  ru: new Intl.DisplayNames('ru', { type: 'region' }),
}
const collection = features => ({ type: 'FeatureCollection', features })

async function loadSource(filename, localFilename) {
  if (inputDirectory) return JSON.parse(await readFile(join(inputDirectory, localFilename), 'utf8'))
  const response = await fetch(sourceUrl + filename, { signal: AbortSignal.timeout(60_000) })
  if (!response.ok) throw new Error(`${filename}: HTTP ${response.status}`)
  return response.json()
}

const [units, rawLines, islands, ocean] = await Promise.all([
  loadSource('ne_10m_admin_0_map_units.geojson', 'units.json'),
  loadSource('ne_10m_admin_0_boundary_lines_land.geojson', 'lines.json'),
  loadSource('ne_10m_admin_0_scale_rank_minor_islands.geojson', 'minor-islands.json'),
  loadSource('ne_10m_ocean.geojson', 'ocean.json'),
])

// Natural Earth records the nine US Outlying Islands as separate map units.
const outlyingIslands = new Set(['BQI', 'DQI', 'FQI', 'HQI', 'JQI', 'KQI', 'LQI', 'MQI', 'WQI'])
const unitCodes = new Map(units.features.map(({ properties }) => [
  properties.GU_A3,
  outlyingIslands.has(properties.GU_A3) ? 'UM' :
    [properties.ISO_A2, properties.ISO_A2_EH].find(code => codes.has(code)) ?? '',
]))
const polygonInputs = units.features.map(({ geometry, properties }) => {
  const iso_a2 = unitCodes.get(properties.GU_A3)
  return { type: 'Feature', geometry, properties: { id: iso_a2 || `unit:${properties.GU_A3}`, iso_a2 } }
})

function polygons(geometry) {
  return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
}

// The minor-islands dataset repeats the mainland and large islands from map
// units. Keep additional components with an identified map unit and skip duplicates.
const vertexKey = ([x, y]) => `${Math.round(x * 1e6)},${Math.round(y * 1e6)}`
const knownVertices = new Set(polygonInputs.flatMap(feature => polygons(feature.geometry).flat(2).map(vertexKey)))
for (const { properties, geometry } of islands.features) {
  const code = unitCodes.get(properties.sr_gu_a3)
  if (!code || properties.featurecla !== 'Admin-0 scale ranks') continue
  for (const polygon of polygons(geometry)) {
    if (polygon[0].some(point => knownVertices.has(vertexKey(point)))) continue
    for (const point of polygon[0]) knownVertices.add(vertexKey(point))
    polygonInputs.push({
      type: 'Feature', geometry: { type: 'Polygon', coordinates: polygon },
      properties: { id: code, iso_a2: code },
    })
  }
}

const borderInputs = rawLines.features
  .filter(feature => !feature.properties.FEATURECLA.startsWith('International boundary'))
  .map(({ geometry }, index) => ({ type: 'Feature', geometry, properties: { id: `disputed:${index}`, disputed: true } }))
const output = await mapshaper.applyCommands([
  '-i', 'units.json', 'lines.json', 'combine-files',
  '-dissolve', 'id', 'copy-fields=iso_a2', 'no-repair', 'target=units',
  '-clean', 'gap-width=0', 'overlap-rule=min-area', 'target=units',
  '-simplify', 'dp', 'interval=35m', 'keep-shapes',
  '-o', 'detail.geojson', 'format=geojson', 'combine-layers', 'precision=0.00001', 'fix-geometry', 'target=units,lines',
  '-points', 'inner', '+', 'target=units', 'name=anchors',
  '-o', 'anchors.geojson', 'format=geojson', 'precision=0.000001', 'target=anchors',
], {
  'units.json': JSON.stringify(collection(polygonInputs)),
  'lines.json': JSON.stringify(collection(borderInputs)),
})

const naturalEarthDetail = JSON.parse(output['detail.geojson'])
const detail = await refineCountryCoasts(mapshaper, naturalEarthDetail, ocean, codes,
  inputDirectory && join(inputDirectory, 'terrae-2026.10'))
const isArea = feature => feature.geometry?.type === 'Polygon' || feature.geometry?.type === 'MultiPolygon'
const anchors = JSON.parse(output['anchors.geojson'])
const splitCountries = world => world.features.filter(isArea).flatMap(feature => {
  const parts = polygons(feature.geometry).map(coordinates => {
    const area = geoArea({ type: 'Polygon', coordinates: coordinates.map(ring => ring.slice().reverse()) }) * 6371 ** 2
    return { coordinates, area }
  }).sort((a, b) => b.area - a.area)
  return parts.map(({ coordinates, area }, part) => ({ area, part, feature: {
    type: 'Feature', geometry: { type: 'Polygon', coordinates }, properties: feature.properties,
  } }))
})

async function simplifyWorld(world, countryParts, minimumArea, tolerance, precision) {
  // Give each island its own feature during simplification so keep-shapes
  // does not protect only the mainland of a multipolygon.
  const retained = countryParts.filter(({ area, part }) => part === 0 || area >= minimumArea)
  const result = await mapshaper.applyCommands([
    '-i', 'parts.json', 'lines.json', 'combine-files',
    '-simplify', ...tolerance, 'keep-shapes',
    '-dissolve', 'id', 'copy-fields=iso_a2', 'no-repair', 'target=parts',
    '-o', 'tier.geojson', 'format=geojson', 'combine-layers', `precision=${precision}`, 'fix-geometry',
  ], {
    'parts.json': JSON.stringify(collection(retained.map(({ feature }) => feature))),
    'lines.json': JSON.stringify(collection(world.features.filter(feature => feature.geometry && feature.properties.disputed))),
  })
  return JSON.parse(result['tier.geojson'])
}
const countryParts = splitCountries(detail)
const regional = await simplifyWorld(detail, countryParts, 0.8, ['dp', 'interval=650m'], 0.00001)
const countryShapes = world => new Map(world.features.filter(isArea)
  .map(feature => [feature.properties.iso_a2, feature.geometry]))
const outlines = countryShapes(detail)
const previews = countryShapes(regional)
const outlineIndex = {}
const outlineBlocks = []
let outlineOffset = 0
for (const code of codes) {
  const geometry = outlines.get(code)
  if (!geometry) throw new Error(`Missing detailed outline for ${code}`)
  const vertices = polygons(geometry).reduce((total, polygon) => total + polygon.reduce((sum, ring) => sum + ring.length, 0), 0)
  // Store each country separately so selecting it only reads and decodes that shape.
  const block = gzipSync(JSON.stringify({ geometry, preview: vertices > 15_000 ? previews.get(code) : undefined }))
  outlineIndex[code] = [outlineOffset, block.length]
  outlineBlocks.push(block)
  outlineOffset += block.length
}
await Promise.all([
  writeFile(new URL('country-size-outlines.bin', countryDirectory), Buffer.concat(outlineBlocks)),
  writeFile(new URL('country-size-outlines-index.json', countryDirectory), JSON.stringify(outlineIndex) + '\n'),
])
if (sizeOnly) process.exit(0)

const bootstrap = await simplifyWorld(naturalEarthDetail, splitCountries(naturalEarthDetail), 150, ['weighted', '0.6%'], 0.0001)
const overview = await simplifyWorld(detail, countryParts, 64, ['dp', 'interval=6km'], 0.0001)
const lineParts = geometry => geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates
const edgeKey = (a, b) => {
  const start = vertexKey(a), end = vertexKey(b)
  return start < end ? `${start}:${end}` : `${end}:${start}`
}
async function decorateMap(world) {
  // Rebuild the line topology after rounding and geometry repair, so the
  // visible solid borders follow exactly the edges the picker receives.
  const shared = await mapshaper.applyCommands([
    '-i', 'areas.json', '-innerlines', '-o', 'shared.geojson', 'format=geojson', 'geojson-type=FeatureCollection',
  ], { 'areas.json': JSON.stringify(collection(world.features.filter(isArea))) })
  world.features.push(...JSON.parse(shared['shared.geojson']).features.map(feature => ({
    ...feature, properties: { shared: true },
  })))
  const disputed = new Set()
  for (const feature of world.features.filter(feature => feature.geometry && feature.properties.disputed)) {
    for (const line of lineParts(feature.geometry)) {
      for (let i = 1; i < line.length; i++) disputed.add(edgeKey(line[i - 1], line[i]))
    }
  }
  world.features = world.features.flatMap((feature, index) => {
    if (!feature.geometry) return []
    if (feature.properties.shared) {
      // Use shared polygon edges for solid borders. Remove segments present in
      // the disputed line layer so that the dashed gaps stay visible.
      const pieces = []
      for (const line of lineParts(feature.geometry)) {
        let start = 0
        for (let i = 1; i < line.length; i++) {
          if (!disputed.has(edgeKey(line[i - 1], line[i]))) continue
          if (i - start >= 2) pieces.push(line.slice(start, i))
          start = i
        }
        if (line.length - start >= 2) pieces.push(line.slice(start))
      }
      if (!pieces.length) return []
      return [{
        type: 'Feature', geometry: { type: 'MultiLineString', coordinates: pieces },
        properties: { id: `border:${index}`, disputed: false },
      }]
    }
    const { iso_a2 } = feature.properties
    if (isArea(feature) && iso_a2) {
      feature.properties.name_en = names.en.of(iso_a2)
      feature.properties.name_ru = names.ru.of(iso_a2)
    }
    return [feature]
  })
}
await decorateMap(detail)
await decorateMap(bootstrap)
await decorateMap(overview)
await decorateMap(regional)

const detailByCode = new Map(naturalEarthDetail.features.filter(isArea).map(feature => [feature.properties.iso_a2, feature]))
const anchorByCode = new Map(anchors.features.map(feature => [feature.properties.iso_a2, feature.geometry?.coordinates]))
const mercatorDegrees = lat => 180 / Math.PI * Math.asinh(Math.tan(Math.PI / 180 * Math.max(-85, Math.min(85, lat))))
function dotUntil(polygon) {
  let west = 180, east = -180, south = 90, north = -90
  for (const [lon, lat] of polygon[0]) {
    west = Math.min(west, lon)
    east = Math.max(east, lon)
    south = Math.min(south, lat)
    north = Math.max(north, lat)
  }
  // A thin island needs a target longer than a compact island of the same length.
  const span = Math.sqrt((east - west) * (mercatorDegrees(north) - mercatorDegrees(south)))
  return Math.min(18, Math.max(0, Math.ceil(Math.log2(14 * 360 / (512 * span)))))
}

function makeAnchor(code, point, maxZoom, minZoom, suffix = '') {
  const properties = { id: `anchor:${code}${suffix}`, iso_a2: code, maxZoom, minZoom }
  if (!suffix) {
    properties.name_en = names.en.of(code)
    properties.name_ru = names.ru.of(code)
  }
  return { type: 'Feature', geometry: { type: 'Point', coordinates: point }, properties }
}

const primary = [...codes].map(code => {
  const area = detailByCode.get(code)
  const point = anchorByCode.get(code)
  if (!area || !point) throw new Error(`Missing boundary or anchor for ${code}`)
  const maxZoom = Math.min(...polygons(area.geometry).map(dotUntil))
  return makeAnchor(code, point, maxZoom, 0)
})

// Preserve the existing optional dot targets. New coastal rocks participate
// through their area and do not create extra markers across the map.
const smallParts = naturalEarthDetail.features.filter(feature => isArea(feature) && feature.properties.iso_a2)
  .flatMap(feature => polygons(feature.geometry).map((polygon, index) => {
    const code = feature.properties.iso_a2
    return {
      type: 'Feature', geometry: { type: 'Polygon', coordinates: polygon },
      properties: { iso_a2: code, maxZoom: dotUntil(polygon), part: index + 1 },
    }
  })).filter(({ properties }) => properties.maxZoom > 6 || properties.iso_a2 === 'UM')
const partOutput = await mapshaper.applyCommands([
  '-i', 'parts.json', '-points', 'inner', '-o', 'format=geojson', 'precision=0.000001',
], { 'parts.json': JSON.stringify(collection(smallParts)) })
const partAnchors = JSON.parse(partOutput['parts.json']).features.flatMap(({ geometry, properties }) => {
  const { iso_a2: code, maxZoom, part } = properties
  const [x, y] = anchorByCode.get(code)
  if (!geometry || Math.hypot(x - geometry.coordinates[0], y - geometry.coordinates[1]) < 0.002) return []
  return [makeAnchor(code, geometry.coordinates, maxZoom, code === 'UM' ? 0 : Math.max(6, maxZoom - 2), `:${part}`)]
})
for (const world of [bootstrap, overview, regional]) {
  const areas = new Map(world.features.filter(isArea).map(feature => [feature.properties.iso_a2, feature.geometry]))
  const tierAnchors = primary.map(anchor => {
    const code = anchor.properties.iso_a2
    const geometry = areas.get(code)
    if (!geometry) throw new Error(`Simplification removed ${code}`)
    const clockwise = polygons(geometry).map(polygon => polygon.map(ring => ring.slice().reverse()))
    if (geoContains({ type: 'MultiPolygon', coordinates: clockwise }, anchor.geometry.coordinates)) return anchor
    return { ...anchor, properties: { ...anchor.properties, maxZoom: 24 } }
  })
  world.features.push(...tierAnchors, ...partAnchors.filter(feature => feature.properties.minZoom === 0))
}
detail.features.push(...primary, ...partAnchors)
await mkdir(countryDirectory, { recursive: true })
await writeFile(new URL('country-boundaries.json', countryDirectory), JSON.stringify(bootstrap) + '\n')

const tiledWorlds = [[overview, '10km'], [regional, '5km'], [detail, '2km']].map(([world, distance]) => async () => {
  console.log(`Building ${distance} coastal coverage`)
  world.features.push(...await buildCoastalCover(mapshaper, world, distance))
  return world
})
await writeCountryTiles(tiledWorlds, fileURLToPath(new URL('country-boundaries.pmtiles', countryDirectory)))
