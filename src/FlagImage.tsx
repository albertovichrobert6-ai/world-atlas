import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react'
import { flagAssetUrls, flagThumbnailLayout } from './flagAssets'
import './flags.css'

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'onError' | 'width' | 'height'> & { code: string; width?: number; hideTooltip?: boolean }

function FlagAsset({ code, className = '', alt = '', hideTooltip = false, ...props }: Props) {
  const [attempt, setAttempt] = useState(0)
  const imageRef = useRef<HTMLImageElement>(null)
  const retry = () => setAttempt(current => current === attempt ? current + 1 : current)
  useEffect(() => {
    // An immediately failed cached request can finish before React attaches
    // its error listener. The attempt guard prevents two handlers skipping PNG.
    const image = imageRef.current
    if (image?.complete && !image.naturalWidth) retry()
  }, [attempt])
  const urls = flagAssetUrls(code)
  if (!urls[attempt]) return <span className={`flag-thumbnail flag-asset-fallback ${className}`} style={{ width: props.width, ...props.style }} title={hideTooltip ? undefined : code} role="img" aria-label={alt || code}>{code}</span>
  return <img {...props} ref={imageRef} className={`flag-thumbnail flag-image ${className}`} data-flag-layout={flagThumbnailLayout(code)} src={urls[attempt]} alt={alt} onError={retry}/>
}

export function FlagImage(props: Props) {
  return <FlagAsset key={props.code} {...props}/>
}
