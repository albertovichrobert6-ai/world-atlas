import { useId } from 'react'

export function CountrySizeIcon() {
  const overlap = useId()
  const globe = <>
    <ellipse cx="10.5" cy="8" rx="9.5" ry="6.5" strokeWidth=".78" />
    <ellipse cx="10.5" cy="8" rx="6.2" ry="6.5" />
    <ellipse cx="10.5" cy="8" rx="3.25" ry="6.5" />
    <path d="M10.5 1.5v13M1 8h19M2.25 4.8h16.5M2.25 11.2h16.5" />
  </>

  return <svg width="22" height="16" viewBox="0 0 31 16" fill="none" stroke="currentColor" strokeWidth=".57" strokeLinecap="round" aria-hidden="true">
    <defs>
      <mask id={overlap} maskUnits="userSpaceOnUse" x="0" y="0" width="31" height="16" stroke="none">
        <rect width="31" height="16" fill="white" />
        <ellipse cx="10.5" cy="8" rx="9.5" ry="6.5" fill="black" />
      </mask>
    </defs>
    <g mask={`url(#${overlap})`}><g transform="translate(10 0)">{globe}</g></g>
    {globe}
  </svg>
}
