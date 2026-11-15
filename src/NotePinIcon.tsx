import type { SVGProps } from 'react'
export function NotePinIcon({size=12,filled=false,...props}:SVGProps<SVGSVGElement>&{size?:number;filled?:boolean}){
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M2.5 21.5 9 15"/>
    <path d="M10.5 8.7c-1.7-.6-4.1-.2-4.9 1-.5.7-.3 1.3.3 1.9l6.5 6.5c.6.6 1.2.8 1.9.3 1.2-.8 1.6-3.2 1-4.9l5.6-3.6c.8-.5 1-1.4.3-2.1l-5-5c-.7-.7-1.6-.5-2.1.3z" fill={filled?'currentColor':'none'}/>
  </svg>
}
