import { writeFile } from 'node:fs/promises'

const sourceUrl = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_geography_marine_polys.geojson'
const response = await fetch(sourceUrl)
if (!response.ok) throw new Error(`Natural Earth download failed: ${response.status}`)
const source = await response.json()

function ringAreaAndCentroid(ring) {
  let area = 0, x = 0, y = 0
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i], [x2, y2] = ring[i + 1]
    const cross = x1 * y2 - x2 * y1
    area += cross
    x += (x1 + x2) * cross
    y += (y1 + y2) * cross
  }
  area /= 2
  return { area, point: Math.abs(area) < 1e-9 ? ring[0] : [x / (6 * area), y / (6 * area)] }
}

function insideRing(point, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j]
    if ((yi > point[1]) !== (yj > point[1]) && point[0] < (xj - xi) * (point[1] - yi) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function anchorForPolygon(polygon) {
  const rings = polygon.map(ring => {
    const unwrapped = [ring[0]]
    for (let i = 1; i < ring.length; i++) {
      let lon = ring[i][0]
      while (lon - unwrapped[i - 1][0] > 180) lon -= 360
      while (lon - unwrapped[i - 1][0] < -180) lon += 360
      unwrapped.push([lon, ring[i][1]])
    }
    return unwrapped
  })
  const { point } = ringAreaAndCentroid(rings[0])
  const valid = candidate => insideRing(candidate, rings[0]) && !rings.slice(1).some(hole => insideRing(candidate, hole))
  let anchor = point
  if (!valid(anchor)) {
    const xs = rings[0].map(p => p[0]), ys = rings[0].map(p => p[1])
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
    let bestDistance = -Infinity
    for (let iy = 0; iy <= 40; iy++) for (let ix = 0; ix <= 40; ix++) {
      const candidate = [minX + (maxX - minX) * ix / 40, minY + (maxY - minY) * iy / 40]
      if (!valid(candidate)) continue
      const distance = Math.min(...rings[0].slice(0, -1).map(([x, y]) => (x - candidate[0]) ** 2 + (y - candidate[1]) ** 2))
      if (distance > bestDistance) { bestDistance = distance; anchor = candidate }
    }
  }
  const lon = ((anchor[0] + 180) % 360 + 360) % 360 - 180
  return [Number(lon.toFixed(5)), Number(anchor[1].toFixed(5))]
}

const polygonsOf = geometry => geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : []
let features = source.features.flatMap(feature => {
  const p = feature.properties
  if (!p.name_en || !p.name_ru || !Number.isFinite(Number(p.min_label))) return []
  const polygons = polygonsOf(feature.geometry)
  if (!polygons.length) return []
  const polygon = polygons.reduce((best, current) => Math.abs(ringAreaAndCentroid(current[0]).area) > Math.abs(ringAreaAndCentroid(best[0]).area) ? current : best)
  return [{ type: 'Feature', properties: { name: p.name, name_en: p.name_en, name_ru: p.name_ru, kind: p.featurecla, min_label: Number(p.min_label), source: 'Natural Earth' }, geometry: { type: 'Point', coordinates: anchorForPolygon(polygon) } }]
})
const uniqueFeatures = new Map()
for (const feature of features.sort((a, b) => a.properties.min_label - b.properties.min_label)) {
  if (feature.properties.name_en === 'Northwest Passage') continue
  const key = feature.properties.name_en.trim().toLocaleLowerCase() + '|' + feature.properties.name_ru.trim().toLocaleLowerCase()
  if (!uniqueFeatures.has(key)) uniqueFeatures.set(key, feature)
}
features = [...uniqueFeatures.values()]

features.push({ type: 'Feature', properties: { name: 'Northwest Passage', name_en: 'Northwest Passage', name_ru: '\u0421\u0435\u0432\u0435\u0440\u043e-\u0417\u0430\u043f\u0430\u0434\u043d\u044b\u0439 \u043f\u0440\u043e\u0445\u043e\u0434', kind: 'passage', min_label: 3, source: 'Open map label' }, geometry: { type: 'Point', coordinates: [-96.4, 74.2] } })
await writeFile(new URL('../src/assets/marine-labels.json', import.meta.url), `${JSON.stringify({ type: 'FeatureCollection', features })}\n`)
console.log(`Generated ${features.length} marine labels from Natural Earth plus Northwest Passage.`)