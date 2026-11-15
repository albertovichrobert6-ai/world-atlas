import { useId, type SVGProps } from 'react'

/** Globe silhouette inspired by the supplied reference, with transparent land areas. */
export function GlobeGridIcon({size=15,...props}:SVGProps<SVGSVGElement>&{size?:number}) {
  const mask=useId()
  return <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" {...props}>
    <defs><mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
      <circle cx="50" cy="50" r="47" fill="white"/>
      <path fill="black" d="M22 14c5 2 10 2 14 2 4 0 5 3 6 7 1 4 2 5 5 8 2 2 0 5-2 5-3 1-5-3-8-3-3 0-5 3-5 7 1 5 0 8-4 10-5 3-5 7-1 10 4 3 8 5 12 6 4 1 8-2 12-1 4 1 4 4 3 8l-3 13c-1 4-4 8-3 12h-8c0-5-2-10-5-13-4-4-3-7-5-10-3-5-6-8-11-10-5-2-5-6-6-11-1-4-3-8-7-11C8 31 14 20 22 14zM63 7c-4 2-6 4-5 6 1 2 3 3 3 7 1 4 0 9 4 11 4 3 5 0 6-3 2-7 5-7 9-7 3 0 5 1 7 1C80 14 72 9 63 7zM70 42c-5 0-8 4-8 7 0 3 4 5 5 8 1 3-2 7-2 10 0 4 3 6 6 9 4 4 7 8 7 11 10-7 17-20 18-31 0-5-2-9-5-10-3-1-5 1-8 1-4 0-5-4-13-5z"/>
    </mask></defs>
    <circle cx="50" cy="50" r="47" fill="currentColor" mask={`url(#${mask})`}/>
  </svg>
}
