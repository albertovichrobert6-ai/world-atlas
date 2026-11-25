import type { SVGProps } from 'react'
import atlasLogo from './assets/atlas-logo.json'

// Traced from the supplied two-tone reference, preserving the coastlines and anatomy.
export function AtlasIcon({size=32,className='',...props}:SVGProps<SVGSVGElement>&{size?:number}) {
  return <svg width={Math.round(size * .66)} height={size} viewBox={atlasLogo.viewBox} fill="currentColor" aria-hidden="true" className={`atlas-brand-icon ${className}`.trim()} {...props}>
    <path d={atlasLogo.silhouette} fillRule="evenodd" opacity=".2"/>
    <path d={atlasLogo.details} fillRule="evenodd"/>
  </svg>
}
