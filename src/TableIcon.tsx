import type { SVGProps } from 'react'

export function TableIcon({size=16,className='',...props}:SVGProps<SVGSVGElement>&{size?:number}) {
  return <svg width={size} height={size} viewBox="0 0 24 20" fill="currentColor" aria-hidden="true" className={`atlas-table-icon ${className}`.trim()} {...props}>
    <path d="M3 1h18a2 2 0 0 1 2 2v4H1V3a2 2 0 0 1 2-2ZM1 8.5h6v4H1ZM8.5 8.5H23v4H8.5ZM1 14h6v5H3a2 2 0 0 1-2-2ZM8.5 14H23v3a2 2 0 0 1-2 2H8.5Z"/>
  </svg>
}
