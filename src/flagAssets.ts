import { normalizeCountryCode } from './countryCatalog'

export function flagAssetUrls(code: string) {
  const normalized = normalizeCountryCode(code).toLowerCase()
  return normalized ? [`/flags/svg/${normalized}.svg`, `/flags/${normalized}.png`] : []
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

/** Retain the identifying motif when a very wide flag is cropped into a circle. */
export function flagCircleCrop(code: string, width: number, height: number) {
  const crop = flagCoverCrop(width, height)
  const positions: Record<string, number> = { QA: 0.2, ZM: 0.85 }
  const position = positions[code.toUpperCase()] ?? 0.5
  return { ...crop, x: (width - crop.width) * position }
}
