import assert from 'node:assert/strict'
import test from 'node:test'
import { appearancePresets, contrast, isDarkPalette, readAppearance, resolvePalette } from '../src/appearance'

test('a saved custom palette round-trips and retains its separate interface colors', () => {
  const custom = { ...appearancePresets.ocean, panel: '#302524', accent: '#FFA56F' }
  const palette = resolvePalette(readAppearance(JSON.parse(JSON.stringify({ selected: 'custom', custom }))))
  assert.ok(palette)
  assert.equal(palette.panel, '#302524')
  assert.equal(palette.accent, '#ffa56f')
})

test('invalid saved colors and unknown or inherited preset names fall back safely', () => {
  assert.equal(readAppearance({ selected: 'toString' }), undefined)
  assert.equal(readAppearance({ selected: 'custom', custom: { ...appearancePresets.dark, text: 'var(--bg)' } }), undefined)
  assert.deepEqual(resolvePalette(readAppearance({ selected: 'light', custom: [] })), appearancePresets.light)
})

test('interface presets retain readable text and identify their light or dark mode', () => {
  for (const [name, palette] of Object.entries(appearancePresets)) {
    assert.ok(contrast(palette.text, palette.panel) >= 4.5, name)
  }
  assert.equal(isDarkPalette(appearancePresets.ocean), true)
  assert.equal(isDarkPalette(appearancePresets.sand), false)
})
