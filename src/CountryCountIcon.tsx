import type { SVGProps } from 'react'
export function CountryCountIcon({size=16,...props}:SVGProps<SVGSVGElement>&{size?:number}){
  return <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" {...props}>
    <circle cx="45" cy="56" r="39" fill="none" stroke="currentColor" strokeWidth="6"/>
    <path fill="currentColor" d="M9 42C14 25 28 17 43 17c2 4 8 5 9 9 1 3-5 4-4 7 1 2 3 3 2 5-1 3-3 6-5 5-3-2-5-6-9-4-5 2-4 7 0 8 3 1 5-2 7 0 2 3 1 7 5 9 5 3 10 5 11 11 1 4-5 5-8 8-3 3-4 9-7 10-3 0-3-3-3-5 1-4-1-6-1-9 0-3 3-5 1-7-2-2-6-3-5-6 1-3 4-4 3-7-1-3-6-3-9-6-4-4-6-9-6-13zM58 43c-4 4-6 8-3 11 2 3 5 2 7 5 2 2 1 5 4 6 3 1 6 1 6 4 0 3-4 3-3 6 0 3 3 3 2 5 7-6 12-14 13-23-4 2-7 0-9-3-3-4-7-6-9-9-3-4-5-5-8-2z"/>
    <path d="M70 2C56 2 48 12 48 24c0 13 14 26 22 38 8-12 22-25 22-38C92 12 84 2 70 2z" fill="var(--panel,#13181f)" stroke="var(--panel,#13181f)" strokeWidth="5" strokeLinejoin="round"/>
    <path d="M70 2C56 2 48 12 48 24c0 13 14 26 22 38 8-12 22-25 22-38C92 12 84 2 70 2z" fill="currentColor"/>
    <circle cx="70" cy="23" r="8" fill="var(--panel,#13181f)"/>
  </svg>
}
