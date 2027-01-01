import { normalizeCountryCode } from './countryCatalog'
import { flagCircleCrop, flagCircleFit, flagThumbnailLayout, loadFlagImage } from './flagAssets'

type FlagArtwork = {
  image?: HTMLImageElement
  loading?: Promise<void>
  plain?: HTMLCanvasElement
  shaded?: HTMLCanvasElement
}

// The catalogue bounds this cache to one entry and two sprites per country.
// Reopening the overview can reuse the decoded flag and its existing artwork.
const flags = new Map<string, FlagArtwork>()

function flagArtwork(code: string) {
  let flag = flags.get(code)
  if (!flag) {
    flag = {}
    flags.set(code, flag)
  }
  return flag
}

export function hasConstellationFlag(code: string) {
  return Boolean(flags.get(code)?.image)
}

export function prepareConstellationFlag(code: string) {
  if (!normalizeCountryCode(code)) return Promise.resolve()
  const flag = flagArtwork(code)
  if (flag.image) return Promise.resolve()
  return flag.loading ??= new Promise<void>(resolve => {
    const image = loadFlagImage(code, () => {
      if (image.naturalWidth > 0) {
        flag.image = image
        // Placeholder sprites no longer need to occupy this entry.
        flag.plain = flag.shaded = undefined
      }
      flag.loading = undefined
      resolve()
    })
  })
}

export function constellationFlagSprite(code: string, decorated: boolean, diameter: number) {
  const flag = flagArtwork(code)
  const variant = decorated ? 'shaded' : 'plain'
  const cached = flag[variant]
  // Filter the source once per zoom band. Keep one size per variant, with
  // hysteresis so small zoom changes don't rebuild every flag at the boundary.
  if (cached && (cached.width >= diameter || cached.width === 128) &&
      (cached.width <= diameter * 3 || cached.width === 16)) return cached
  const size = Math.min(128, Math.max(16, 2 ** Math.ceil(Math.log2(diameter * 1.4))))
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = size
  const paint = sprite.getContext('2d')!
  paint.scale(size / 128, size / 128)
  paint.imageSmoothingQuality = 'high'
  paint.beginPath(); paint.arc(64, 64, 64, 0, Math.PI * 2); paint.clip()
  paint.fillStyle = '#25323a'; paint.fillRect(0, 0, 128, 128)
  const image = flag.image
  if (image && flagThumbnailLayout(code) === 'whole') {
    const fit = flagCircleFit(image.naturalWidth, image.naturalHeight, 128)
    paint.drawImage(image, fit.x, fit.y, fit.width, fit.height)
  } else if (image) {
    const crop = flagCircleCrop(code, image.naturalWidth, image.naturalHeight)
    paint.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, 128, 128)
  } else {
    paint.fillStyle = '#edf1f3'; paint.font = '48px system-ui'
    paint.textAlign = 'center'; paint.textBaseline = 'middle'
    paint.fillText(code, 64, 64)
  }
  if (decorated) {
    const shine = paint.createRadialGradient(42, 38, 0, 64, 64, 93)
    shine.addColorStop(0, 'rgba(255,255,255,.28)')
    shine.addColorStop(.65, 'rgba(255,255,255,0)')
    shine.addColorStop(1, 'rgba(0,0,0,.38)')
    paint.fillStyle = shine; paint.fillRect(0, 0, 128, 128)
  }
  flag[variant] = sprite
  return sprite
}

type Caption = { lines: string[]; width: number; font: number; lineHeight: number; texture?: HTMLCanvasElement; ratio?: number }
const captionCache = new Map<string, Caption>()
const maxCachedCaptions = 512

export function measureConstellationCaption(context: CanvasRenderingContext2D, text: string, font: number, maxWidth: number): Caption {
  const key = `${font}:${maxWidth}:${text}`
  const cached = captionCache.get(key)
  if (cached) {
    captionCache.delete(key)
    captionCache.set(key, cached)
    return cached
  }
  context.font = `${font}px system-ui, sans-serif`
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    if (line && context.measureText(`${line} ${word}`).width > maxWidth) {
      lines.push(line)
      line = word
    } else line = line ? `${line} ${word}` : word
  }
  if (line) lines.push(line)
  if (lines.length > 2) lines.splice(1, lines.length - 1, lines.slice(1).join(' '))
  for (let i = 0; i < lines.length; i++) {
    let value = lines[i]
    if (context.measureText(value).width <= maxWidth) continue
    while (value.length && context.measureText(value + '\u2026').width > maxWidth) value = value.slice(0, -1)
    lines[i] = value + '\u2026'
  }
  const caption = { lines, width: Math.max(0, ...lines.map(value => context.measureText(value).width)), font, lineHeight: font * 1.25 }
  if (captionCache.size >= maxCachedCaptions) captionCache.delete(captionCache.keys().next().value!)
  captionCache.set(key, caption)
  return caption
}

export function constellationCaptionTexture(label: Caption, ratio: number) {
  if (label.texture && label.ratio === ratio) return label.texture
  const texture = document.createElement('canvas')
  texture.width = Math.ceil((label.width + 4) * ratio)
  texture.height = Math.ceil((label.lines.length * label.lineHeight + 4) * ratio)
  const paint = texture.getContext('2d')!
  paint.scale(ratio, ratio)
  paint.font = `${label.font}px system-ui, sans-serif`
  paint.textAlign = 'center'
  paint.textBaseline = 'top'
  paint.lineWidth = 3
  paint.strokeStyle = '#10151be6'
  paint.fillStyle = '#edf1f3'
  const x = (label.width + 4) / 2
  label.lines.forEach((line, index) => {
    const y = 2 + index * label.lineHeight
    paint.strokeText(line, x, y)
    paint.fillText(line, x, y)
  })
  label.texture = texture
  label.ratio = ratio
  return texture
}
