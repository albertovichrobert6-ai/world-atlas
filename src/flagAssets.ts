import { normalizeCountryCode } from './countryCatalog'

export function flagAssetUrls(code: string) {
  const normalized = normalizeCountryCode(code).toLowerCase()
  const base = import.meta.env?.BASE_URL ?? '/'
  return normalized ? [`${base}flags/svg/${normalized}.svg`, `${base}flags/${normalized}.png`] : []
}

// Keep edge emblems in frame and preserve flags with details across their full width.
const hoistFlags = new Set('AE BH BS BY CU EH GW JO KP KW KZ LI LR MH MN MZ MY OM PH PS SB SD SI SK SS ST TL TO UM US UZ WS ZW'.split(' '))
const wholeFlags = new Set('AI AS AU BM CC CH CK CX FJ FK GD GS GU HM IO KY LK ME MS NP NZ PN SH TC TV VA VG'.split(' '))
const circleAnchors: Record<string, number | undefined> = { QA: 0.2, ZM: 0.85 }

export function flagThumbnailLayout(code: string) {
  const normalized = normalizeCountryCode(code)
  if (wholeFlags.has(normalized)) return 'whole'
  if (hoistFlags.has(normalized)) return 'hoist'
  if (normalized === 'QA') return 'serrated'
}

/** Shared SVG → PNG fallback for canvas users. Both assets are local. */
export function loadFlagImage(code: string, onChange: () => void) {
  const urls = flagAssetUrls(code)
  const image = new Image()
  let index = 0
  image.onload = onChange
  image.onerror = () => {
    index++
    if (index < urls.length) image.src = urls[index]
    else onChange()
  }
  if (urls.length) image.src = urls[0]
  return image
}

/** Crop from the original aspect ratio instead of squeezing it into a square. */
export function flagCoverCrop(width: number, height: number, targetRatio = 1) {
  const cropWidth = Math.min(width, height * targetRatio)
  const cropHeight = Math.min(height, width / targetRatio)
  return { x: (width - cropWidth) / 2, y: (height - cropHeight) / 2, width: cropWidth, height: cropHeight }
}

/** Retain the identifying motif when a flag is cropped into a circle. */
export function flagCircleCrop(code: string, width: number, height: number) {
  const crop = flagCoverCrop(width, height)
  const position = circleAnchors[code.toUpperCase()] ?? (flagThumbnailLayout(code) === 'hoist' ? 0 : 0.5)
  return { ...crop, x: (width - crop.width) * position }
}

/** Fit the artwork inside a circle by matching its diagonal to the diameter. */
export function flagCircleFit(width: number, height: number, diameter: number) {
  const scale = diameter / Math.hypot(width, height)
  const fittedWidth = width * scale
  const fittedHeight = height * scale
  return { x: (diameter - fittedWidth) / 2, y: (diameter - fittedHeight) / 2, width: fittedWidth, height: fittedHeight }
}
