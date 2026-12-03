import { languages, type Language } from './language'
import type { Map as AtlasMap } from 'maplibre-gl'
import { countryMapPalette } from './mapBasemap'
import type { MapTheme } from './mapThemes'

export const ANTARCTICA_LABEL = 'atlas-antarctica-label'

export function installAntarcticaLabel(map: AtlasMap, theme: MapTheme, language: Language, visible: boolean) {
  const dark = theme === 'Тёмная'
  const { land } = countryMapPalette(theme)
  for (const { code, locale } of languages) {
    const name = new Intl.DisplayNames(locale, { type: 'region' }).of('AQ')!.toLocaleUpperCase(locale)
    const canvas = document.createElement('canvas')
    canvas.width = 300
    canvas.height = 60
    const context = canvas.getContext('2d')!
    context.scale(2, 2)
    context.font = 'italic 500 13px system-ui'
    context.letterSpacing = '1.5px'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.lineJoin = 'round'
    context.lineWidth = 2.5
    context.strokeStyle = land
    context.fillStyle = dark ? '#dce9ec' : '#33444b'
    context.strokeText(name, 75, 15)
    context.fillText(name, 75, 15)
    map.addImage(`${ANTARCTICA_LABEL}-${code}`, context.getImageData(0, 0, canvas.width, canvas.height), { pixelRatio: 2 })
  }
  map.addSource(ANTARCTICA_LABEL, {
    type: 'geojson', data: { type: 'Point', coordinates: [0, -75] },
  })
  map.addLayer({
    id: ANTARCTICA_LABEL, type: 'symbol', source: ANTARCTICA_LABEL,
    layout: {
      visibility: visible ? 'visible' : 'none',
      'icon-image': `${ANTARCTICA_LABEL}-${language}`,
      'icon-size': ['interpolate', ['linear'], ['zoom'], 0, 0.75, 3, 1, 6, 1.2],
    },
  })
}
