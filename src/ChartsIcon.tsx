import type { SVGProps } from 'react'

export function ChartsIcon({size=16,className='',...props}:SVGProps<SVGSVGElement>&{size?:number}) {
  return <svg width={size} height={size} viewBox="0 0 28 28" fill="currentColor" aria-hidden="true" className={`atlas-charts-icon ${className}`.trim()} {...props}>
    <rect x="2" y="17" width="4" height="10" rx="2"/>
    <rect x="9" y="13" width="4" height="14" rx="2"/>
    <rect x="16" y="17" width="4" height="10" rx="2"/>
    <rect x="23" y="7" width="4" height="20" rx="2"/>
    <path d="M4 12 11 7 18 12 25 2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    <circle cx="4" cy="12" r="2"/><circle cx="11" cy="7" r="2"/><circle cx="18" cy="12" r="2"/><circle cx="25" cy="2" r="2"/>
  </svg>
}
