import { useCallback } from 'react'
import { bindActionMotion, type Action } from './atlasControlMotion'

// Both layers share the same centre and outline throughout the two-point turn.
const star = 'M12 1.5 15.1 7.72 21.99 8.76 16.99 13.62 18.17 20.49 12 17.25 5.83 20.49 7.01 13.62 2.01 8.76 8.9 7.72Z'

export function FavoriteIcon({ size = 23 }: { size?: number }) {
  return <svg className="atlas-favorite" width={size} height={size} viewBox="0 0 24 24"
    strokeWidth="1.85" strokeLinejoin="round" aria-hidden="true">
    <path d={star} fill="none" stroke="currentColor"/>
    <path d={star} className="atlas-favorite-core" fill="#e75336" stroke="#e75336"/>
  </svg>
}

export function AtlasActionIcon({ action, size = 16 }: { action: Action; size?: number }) {
  const ref = useCallback((icon: SVGSVGElement | null) => {
    if (icon) return bindActionMotion(icon, action)
  }, [action])
  return <svg ref={ref} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`atlas-action-icon atlas-action-${action}`}>
    {action === 'delete' ? <>
      <path d="M5 10l1 10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-10M10 12v5m4-5v5"/>
      <path className="atlas-trash-lid" d="M3 7h18M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
      <circle className="atlas-trash-piece" cx="16" cy="3" r="2" fill="currentColor" stroke="none"/>
    </> : action === 'upload' ? <>
      <path d="M6.5 17a4.5 4.5 0 0 1 0-9 5.7 5.7 0 0 1 10.9 1.4 3.8 3.8 0 1 1 .3 7.6"/>
      <path className="atlas-transfer-arrow" d="M12 21V10m-4 4 4-4 4 4"/>
    </> : <>
      <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>
      <path className="atlas-transfer-arrow" d="M12 3v12m-4-4 4 4 4-4"/>
    </>}
  </svg>
}
