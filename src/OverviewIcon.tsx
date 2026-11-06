import type { SVGProps } from 'react'

export function OverviewIcon({size=16,...props}:SVGProps<SVGSVGElement>&{size?:number}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
    <g fill="none" stroke="currentColor" strokeWidth="3.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 5.6C10.1 6.2 9.4 3.5 12.5 3.5"/>
      <path d="M18.5 6C15.9 5.8 16.5 9.1 13 9.1"/>
      <path d="M3 11C6.1 10.9 9 11.8 8.7 14.2S6.7 17.8 9 21M4.2 17.5C4.4 20.1 6.6 21 9 21"/>
      <path d="M21 11C18.9 11.2 16 12.4 16 15.1S19 15.8 19 18M16 15.1C15.8 17.7 13.3 18 14.6 21"/>
    </g>
    <circle cx="7" cy="5.6" r="2.65"/><circle cx="12.5" cy="3.5" r="2.65"/>
    <circle cx="18.5" cy="6" r="2.65"/><circle cx="13" cy="9.1" r="2.65"/>
    <circle cx="3" cy="11" r="2.65"/><circle cx="8.7" cy="14.2" r="2.65"/>
    <circle cx="4.2" cy="17.5" r="2.65"/><circle cx="9" cy="21" r="2.65"/>
    <circle cx="21" cy="11" r="2.65"/><circle cx="16" cy="15.1" r="2.65"/>
    <circle cx="19" cy="18" r="2.65"/><circle cx="14.6" cy="21" r="2.65"/>
  </svg>
}
