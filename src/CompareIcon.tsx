import type { SVGProps } from 'react'

export function CompareIcon({size=16,className='',...props}:SVGProps<SVGSVGElement>&{size?:number}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={`atlas-compare-icon ${className}`.trim()} {...props}>
    <path fillRule="evenodd" d="M3.5 1h10A2.5 2.5 0 0 1 16 3.5v10a2.5 2.5 0 0 1-2.5 2.5h-10A2.5 2.5 0 0 1 1 13.5v-10A2.5 2.5 0 0 1 3.5 1ZM15 7a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z"/>
  </svg>
}
