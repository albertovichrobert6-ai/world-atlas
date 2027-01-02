import type { CSSProperties } from 'react'

export const colorFields = ['background', 'panel', 'surface', 'text', 'accent', 'border'] as const
export type ColorField = typeof colorFields[number]
export type Palette = Record<ColorField, string>

export const appearancePresets = {
  dark: { background: '#11151b', panel: '#13181f', surface: '#1b222a', text: '#edf1f3', accent: '#65d9ac', border: '#3a444e' },
  light: { background: '#e9eef0', panel: '#fafcfb', surface: '#f0f4f3', text: '#213039', accent: '#127052', border: '#afbfbd' },
  ocean: { background: '#101b26', panel: '#182938', surface: '#223849', text: '#edf6fc', accent: '#82cfff', border: '#466075' },
  sand: { background: '#e6ded2', panel: '#fcf5e8', surface: '#f0e5d4', text: '#35291f', accent: '#87502c', border: '#bcaa94' },
} satisfies Record<string, Palette>

export type AppearancePreset = keyof typeof appearancePresets
export type Appearance = { selected: AppearancePreset | 'custom'; custom?: Palette }

export function readAppearance(value: unknown): Appearance | undefined {
  if (!value || typeof value !== 'object') return undefined
  const { selected, custom } = value as { selected?: unknown; custom?: unknown }
  const palette = custom && typeof custom === 'object' &&
    colorFields.every(key => typeof (custom as Palette)[key] === 'string' && /^#[\da-f]{6}$/i.test((custom as Palette)[key]))
    ? Object.fromEntries(colorFields.map(key => [key, (custom as Palette)[key].toLowerCase()])) as Palette
    : undefined
  if (selected === 'custom') return palette ? { selected, custom: palette } : undefined
  if (typeof selected !== 'string' || !Object.prototype.hasOwnProperty.call(appearancePresets, selected)) return undefined
  return { selected: selected as AppearancePreset, custom: palette }
}

export function resolvePalette(appearance?: Appearance): Palette | undefined {
  if (!appearance) return undefined
  return appearance.selected === 'custom' ? appearance.custom : appearancePresets[appearance.selected]
}

function luminance(hex: string) {
  const channels = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4)
  return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2]
}

export function contrast(first: string, second: string) {
  const a = luminance(first), b = luminance(second)
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
}

export function isDarkPalette(palette: Palette) {
  return contrast('#ffffff', palette.panel) >= contrast('#000000', palette.panel)
}

function readableAccent(palette: Palette) {
  const againstControls = (color: string) => Math.min(contrast(color, palette.panel), contrast(color, palette.surface))
  if (againstControls(palette.accent) >= 4.5) return palette.accent
  if (againstControls(palette.text) >= 4.5) return palette.text
  return againstControls('#ffffff') > againstControls('#000000') ? '#ffffff' : '#000000'
}

export function paletteVariables(palette?: Palette): CSSProperties {
  if (!palette) return {}
  const controlAccent = readableAccent(palette)
  return {
    '--bg': palette.background,
    '--panel': palette.panel,
    '--panel2': palette.surface,
    '--line': palette.border,
    '--text': palette.text,
    '--subtle': 'color-mix(in srgb, var(--text) 88%, var(--panel))',
    '--muted': 'color-mix(in srgb, var(--text) 73%, var(--panel))',
    '--green': palette.accent,
    '--theme-readable-accent': controlAccent,
    '--theme-on-readable-accent': contrast('#000000', controlAccent) >= contrast('#ffffff', controlAccent) ? '#000000' : '#ffffff',
    '--theme-on-accent': contrast('#000000', palette.accent) >= contrast('#ffffff', palette.accent) ? '#000000' : '#ffffff',
  } as CSSProperties
}
