import { createRequire } from 'node:module'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { geoArea, geoContains } from 'd3'

const [mapshaperPath, inputDirectory] = process.argv.slice(2)
if (!mapshaperPath || !isAbsolute(mapshaperPath)) {
  throw new Error('Usage: node scripts/build-country-map.mjs <absolute path to mapshaper> [local source directory]')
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

const [units, rawLines, islands] = await Promise.all([
  loadSource('ne_10m_admin_0_map_units.geojson', 'units.json'),
  loadSource('ne_10m_admin_0_boundary_lines_land.geojson', 'lines.json'),
  loadSource('ne_10m_admin_0_scale_rank_minor_islands.geojson', 'minor-islands.json'),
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

const detail = JSON.parse(output['detail.geojson'])
const anchors = JSON.parse(output['anchors.geojson'])
const isArea = feature => feature.geometry?.type === 'Polygon' || feature.geometry?.type === 'MultiPolygon'
const overviewParts = detail.features.filter(isArea).flatMap(feature => {
  // Simplify substantial islands independently. Protecting only a country's
  // largest polygon can erase entire islands, including parts of Fiji.
  const parts = polygons(feature.geometry).map(coordinates => {
    const area = geoArea({ type: 'Polygon', coordinates: coordinates.map(ring => ring.slice().reverse()) }) * 6371 ** 2
    return { coordinates, area }
  }).sort((a, b) => b.area - a.area)
  return parts.filter((part, index) => index === 0 || part.area >= 150).map(({ coordinates }) => ({
    type: 'Feature', geometry: { type: 'Polygon', coordinates }, properties: feature.properties,
  }))
})
const overviewOutput = await mapshaper.applyCommands([
  '-i', 'parts.json', 'lines.json', 'combine-files',
  '-simplify', 'weighted', '0.6%', 'keep-shapes',
  '-dissolve', 'id', 'copy-fields=iso_a2', 'no-repair', 'target=parts',
  '-o', 'overview.geojson', 'format=geojson', 'combine-layers', 'precision=0.0001', 'fix-geometry',
], {
  'parts.json': JSON.stringify(collection(overviewParts)),
  'lines.json': JSON.stringify(collection(detail.features.filter(feature => feature.geometry && feature.properties.disputed))),
})
const overview = JSON.parse(overviewOutput['overview.geojson'])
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
await decorateMap(overview)

const detailByCode = new Map(detail.features.filter(isArea).map(feature => [feature.properties.iso_a2, feature]))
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

const smallParts = detail.features.filter(feature => isArea(feature) && feature.properties.iso_a2)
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
const overviewAreas = new Map(overview.features.filter(isArea).map(feature => [feature.properties.iso_a2, feature.geometry]))
const overviewAnchors = primary.map(anchor => {
  const code = anchor.properties.iso_a2
  const geometry = overviewAreas.get(code)
  if (!geometry) throw new Error(`Simplification removed ${code}`)
  const clockwise = polygons(geometry).map(polygon => polygon.map(ring => ring.slice().reverse()))
  if (geoContains({ type: 'MultiPolygon', coordinates: clockwise }, anchor.geometry.coordinates)) return anchor
  // Keep a target available if simplification shifted the coast off the
  // confirmed point and the detailed asset is still loading or unavailable.
  return { ...anchor, properties: { ...anchor.properties, maxZoom: 24 } }
})
overview.features.push(...overviewAnchors, ...partAnchors.filter(feature => feature.properties.minZoom === 0))
detail.features.push(...primary, ...partAnchors)
await mkdir(countryDirectory, { recursive: true })
for (const [name, world] of [['country-boundaries.json', overview], ['country-boundaries-detail.geojson', detail]]) {
  const data = JSON.stringify(world) + '\n'
  await writeFile(new URL(name, countryDirectory), data)
  console.log(`${name}  ${world.features.length} features  ${Buffer.byteLength(data)} bytes`)
}
