import { execFileSync } from 'node:child_process'
import { mkdtemp, rename, rm, rmdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { gzipSync } from 'node:zlib'
import { GeoJSONVT } from '@maplibre/geojson-vt'
import { fromGeojsonVt } from '@maplibre/vt-pbf'

const levels = [
  { first: 0, last: 2, tolerance: 1 },
  // Keep subpixel microstate geometry when switching from the overview.
  { first: 3, last: 5, tolerance: 0.1 },
  { first: 6, last: 9, tolerance: 1 },
]
const extent = 8192
const attribution = 'Natural Earth; Terrae ADM0 2026.10 / © OpenStreetMap contributors (ODbL 1.0)'

export async function writeCountryTiles(worlds, destination) {
  const directory = await mkdtemp(join(dirname(destination), '.atlas-country-tiles-'))
  const mbtiles = join(directory, 'countries.mbtiles')
  const archive = join(directory, 'countries.pmtiles')
  try {
    const database = new DatabaseSync(mbtiles)
    try {
      database.exec(`
        PRAGMA journal_mode = OFF;
        PRAGMA synchronous = OFF;
        CREATE TABLE metadata (name TEXT NOT NULL PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE tiles (zoom_level INTEGER, tile_column INTEGER, tile_row INTEGER, tile_data BLOB,
          PRIMARY KEY (zoom_level, tile_column, tile_row)) WITHOUT ROWID;
      `)
      const insertMetadata = database.prepare('INSERT INTO metadata VALUES (?, ?)')
      const fields = {
        id: 'String', iso_a2: 'String', name_en: 'String', name_ru: 'String', disputed: 'Boolean',
        coastalCover: 'Boolean', hasCoastalCover: 'Boolean', minZoom: 'Number', maxZoom: 'Number',
      }
      const metadata = {
        name: 'World Atlas country boundaries',
        description: 'Country land, coastal coverage, shared borders and optional island targets',
        attribution, format: 'pbf', type: 'overlay', version: '1',
        bounds: '-180,-85.051129,180,85.051129', minzoom: '0', maxzoom: String(levels.at(-1).last),
        json: JSON.stringify({ vector_layers: [{ id: 'countries', fields }] }),
      }
      for (const [name, value] of Object.entries(metadata)) insertMetadata.run(name, value)

      const insertTile = database.prepare('INSERT INTO tiles VALUES (?, ?, ?, ?)')
      for (const [index, { first, last, tolerance }] of levels.entries()) {
        const world = await worlds[index]()
        for (const feature of world.features) {
          if (feature.geometry.type !== 'Point') {
            delete feature.properties.name_en
            delete feature.properties.name_ru
          }
        }
        const tiles = new GeoJSONVT(world, { extent, buffer: 256, tolerance, maxZoom: last })
        database.exec('BEGIN')
        for (let z = first; z <= last; z++) {
          const side = 2 ** z
          let count = 0
          for (let x = 0; x < side; x++) for (let y = 0; y < side; y++) {
            const tile = tiles.getTile(z, x, y)
            if (!tile?.features.length) continue
            const bytes = fromGeojsonVt({ countries: tile }, { extent, version: 2 })
            insertTile.run(z, x, side - 1 - y, gzipSync(bytes, { level: 6 }))
            count++
          }
          console.log(`Country tiles z${z}: ${count}`)
        }
        database.exec('COMMIT')
      }
    } finally { database.close() }
    execFileSync(process.env.ATLAS_PMTILES_BIN || 'pmtiles', ['convert', mbtiles, archive, '--quiet'], { stdio: 'inherit' })
    await rename(archive, destination)
  } finally {
    await Promise.all([rm(mbtiles, { force: true }), rm(archive, { force: true })])
    await rmdir(directory)
  }
}
