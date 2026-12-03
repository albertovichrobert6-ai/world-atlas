import type { SVGProps } from 'react'

export function CompareIcon({size=16,className='',...props}:SVGProps<SVGSVGElement>&{size?:number}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true" className={`atlas-compare-icon ${className}`.trim()} {...props}>
    <path d="M1.25 7.4H5.1 M8.15 5.1V9.7 M8.15 7.4H22.75
      M1.25 16.6H12.9 M15.85 14.3V18.9 M15.85 16.6H22.75"/>
  </svg>
}
