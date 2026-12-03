import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { geoArea } from 'd3'

const release = '2026.10'
const base = 'https://huggingface.co/buckets/geodataset/terrae/resolve/'
// Finer source geometry for the audited island groups, microstates and coastal territories.
const highDetail = 'BES BMU BVT CCK COK CXR FJI FRO GGY GIB HKG HMD ISL JEY KIR MAC MCO MDV MHL MLT MNP NCL NFK NIU PCN SGP SJM SYC TKL TUV TWN UMI VAT FSM'.split(' ').sort()
const collection = features => ({ type: 'FeatureCollection', features })
const area = feature => feature.geometry?.type === 'Polygon' || feature.geometry?.type === 'MultiPolygon'
const parts = geometry => geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates

async function fetchFile(path) {
  const response = await fetch(base + path, { signal: AbortSignal.timeout(120_000) })
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

// GeoPackage geometries consist of a header and an OGC WKB geometry.
function polygonGeometry(data) {
  const buffer = Buffer.from(data.buffer, data.byteOffset, data.byteLength)
  if (buffer.toString('ascii', 0, 2) !== 'GP') throw new Error('Invalid Terrae geometry')
  let offset = 8 + [0, 32, 48, 48, 64][(buffer[3] >> 1) & 7]
  function readGeometry() {
    const littleEndian = buffer[offset++] === 1
    const int = () => {
      const value = littleEndian ? buffer.readUInt32LE(offset) : buffer.readUInt32BE(offset)
      offset += 4
      return value
    }
    const coordinate = () => {
      const value = littleEndian ? buffer.readDoubleLE(offset) : buffer.readDoubleBE(offset)
      offset += 8
      return value
    }
    const type = int()
    if (type === 6) return Array.from({ length: int() }, () => readGeometry()[0])
    if (type !== 3) throw new Error(`Expected 2D polygon WKB, found ${type}`)
    return [Array.from({ length: int() }, () => Array.from({ length: int() }, () => [coordinate(), coordinate()]))]
  }
  return readGeometry()
}

function readPolygons(data, codes, minimumArea, omitted = new Set()) {
  const database = new DatabaseSync(':memory:')
  database.deserialize(data)
  try {
    const features = []
    for (const row of database.prepare('SELECT unit_key, code_a2, geom FROM reference ORDER BY unit_key').iterate()) {
      if (!codes.has(row.code_a2) || omitted.has(row.unit_key)) continue
      const coordinates = polygonGeometry(row.geom)
      for (const polygon of coordinates) {
        // Tiny rocks close to the shore are handled by the water-masked
        // coverage. Preserve the catalogue's original islands regardless of size.
        const steradians = geoArea({ type: 'Polygon', coordinates: polygon })
        if (Math.min(steradians, 4 * Math.PI - steradians) * 6_371_000 ** 2 < minimumArea) continue
        const properties = { id: row.code_a2, iso_a2: row.code_a2, minimumArea }
        features.push({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: polygon } })
        for (const shift of [-360, 360]) {
          const crosses = polygon[0].some(([lon]) => shift < 0 ? lon > 180 : lon < -180)
          if (crosses) features.push({
            type: 'Feature', properties, geometry: {
              type: 'Polygon', coordinates: polygon.map(ring => ring.map(([lon, lat]) => [lon + shift, lat])),
            },
          })
        }
      }
    }
    return features
  } finally { database.close() }
}

async function readTerrae(codes, directory) {
  const path = `adm0/${release}/world/terrae-adm0-${release}-medium-reference-polygons.gpkg`
  const load = (name, url) => directory ? readFile(join(directory, name)) : fetchFile(url)
  const data = await load('adm0-medium.gpkg', path)
  if (createHash('sha256').update(data).digest('hex') !== '563757e658a9df6e3ef7fa1dce45e23ef4305023ca488a3d6a4ea9630587d0d5') {
    throw new Error(`Unexpected Terrae ADM0 ${release} snapshot checksum`)
  }
  const features = readPolygons(data, codes, 20_000, new Set(highDetail))
  for (const code of highDetail) {
    const resource = `full/adm0/${release}/places/high/reference/polygons/${code}.gpkg`
    features.push(...readPolygons(await load(`${code}.gpkg`, resource), codes, 1500))
  }
  return collection(features)
}

export async function refineCountryCoasts(mapshaper, detail, ocean, codes, directory) {
  const reference = collection(detail.features.filter(area))
  const coast = await readTerrae(codes, directory)
  console.log(`Terrae ${release}: ${coast.features.length} land parts before coastal clipping`)
  const output = await mapshaper.applyCommands([
    '-i', 'coast.json', 'ocean.json', 'land.json', 'combine-files',
    '-clip', 'bbox=-180,-90,180,90', 'target=coast',
    '-clip', 'source=ocean', 'target=coast',
    '-erase', 'source=land', 'target=coast',
    '-explode', 'target=coast',
    '-filter', 'this.area >= minimumArea', 'target=coast',
    '-merge-layers', 'target=land,coast', 'force', 'name=refined',
    '-dissolve', 'id', 'copy-fields=iso_a2', 'no-repair', 'target=refined',
    '-simplify', 'dp', 'interval=35m', 'keep-shapes', 'target=refined',
    '-o', 'land.geojson', 'format=geojson', 'precision=0.00001', 'fix-geometry', 'target=refined', 'geojson-type=FeatureCollection',
  ], { 'coast.json': JSON.stringify(coast), 'ocean.json': JSON.stringify(ocean), 'land.json': JSON.stringify(reference) })
  const refined = JSON.parse(output['land.geojson'])
  const partCount = refined.features.reduce((count, feature) => count + (area(feature) ? parts(feature.geometry).length : 0), 0)
  console.log(`Refined land: ${refined.features.length} territories and special areas, ${partCount} parts`)
  refined.features.push(...detail.features.filter(feature => !area(feature)))
  return refined
}

// The expanded surfaces replace rather than overlap the regular land fills.
// Topological buffering keeps the shared borders and partitions offshore space.
export async function buildCoastalCover(mapshaper, world, distance) {
  const land = collection(world.features.filter(area))
  const output = await mapshaper.applyCommands([
    '-i', 'land.json',
    '-buffer', distance, 'topological', 'tolerance=8%', 'name=cover',
    '-clip', 'bbox=-180,-90,180,90', 'target=cover',
    '-filter', 'iso_a2 !== "" && this.area > 1', 'target=cover',
    '-o', 'cover.geojson', 'format=geojson', 'precision=0.00001', 'fix-geometry',
    'geojson-type=FeatureCollection', 'target=cover',
  ], { 'land.json': JSON.stringify(land) })
  const byCode = new Map(land.features.map(feature => [feature.properties.iso_a2, feature]))
  const cover = JSON.parse(output['cover.geojson']).features.filter(area).filter(feature => {
    const original = byCode.get(feature.properties.iso_a2)
    return original && JSON.stringify(original.geometry) !== JSON.stringify(feature.geometry)
  }).map(feature => {
    const code = feature.properties.iso_a2
    byCode.get(code).properties.hasCoastalCover = true
    return { ...feature, properties: { id: `coast:${code}`, iso_a2: code, coastalCover: true } }
  })
  return cover
}
