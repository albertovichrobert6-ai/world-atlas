import type { Feature, FeatureCollection, Geometry, MultiPolygon, Point, Polygon } from 'geojson'
import type { GeoJSONSource } from 'maplibre-gl'

type CountryMapProperties = {
  id: string
  iso_a2?: string
  name_en?: string
  name_ru?: string
  disputed?: boolean
  minZoom?: number
  maxZoom?: number
}

type CountryPolygon = Feature<Polygon | MultiPolygon, CountryMapProperties & {
  iso_a2: string
  name_en: string
  name_ru: string
}>

type CountryAnchor = Feature<Point, CountryMapProperties & { iso_a2: string }>
export type CountryBoundaries = FeatureCollection<Geometry, CountryMapProperties>

let boundaries: Promise<CountryBoundaries> | undefined
let index: { polygons: Map<string, CountryPolygon>; anchors: Map<string, CountryAnchor> } | undefined
let detail: CountryBoundaries | undefined
const detailUrl = new URL('../country-data/country-boundaries-detail.geojson', import.meta.url).href

export function loadCountryBoundaries() {
  return boundaries ??= import('../country-data/country-boundaries.json')
    .then(({ default: world }) => world as CountryBoundaries)
    .catch(error => {
      boundaries = undefined
      throw error
    })
}

export async function loadCountryMapIndex() {
  const world = await loadCountryBoundaries()
  if (index) return index
  const polygons = new Map<string, CountryPolygon>()
  const anchors = new Map<string, CountryAnchor>()
  for (const feature of world.features) {
    const { id, iso_a2: code } = feature.properties
    if (!code) continue
    if (feature.geometry.type === 'Polygon' || feature.geometry.type === 'MultiPolygon') {
      polygons.set(code, feature as CountryPolygon)
    }
    if (feature.geometry.type === 'Point' && id === `anchor:${code}`) {
      anchors.set(code, feature as CountryAnchor)
    }
  }
  return index = { polygons, anchors }
}

export async function showDetailedCountryBoundaries(source: GeoJSONSource) {
  if (detail) {
    await source.setData(detail)
    return
  }
  // MapLibre loads and indexes the large asset in its worker.
  await source.setData(detailUrl)
  detail = await source.getData() as CountryBoundaries
}
