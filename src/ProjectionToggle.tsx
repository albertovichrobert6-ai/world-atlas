import { useLayoutEffect, useRef } from 'react'
import { translator } from './translate'
import { type Language } from './language'

export default function ProjectionToggle({ projection, onChange, onSettled, language }: {
  onSettled: (projection: "globe" | "mercator") => void
  projection: string; onChange: (projection: 'globe' | 'mercator') => void; language: Language
}) {
  const flat = projection === 'mercator'
  const text = translator(language)
  const button = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const next = flat ? 'mercator' : 'globe'
    // First-time shader compilation can stall the entire SVG transition.
    // Wait for the actual scene, including the staggered stars, without a timer.
    const animations = button.current?.querySelector('.day-night-scene')?.getAnimations({ subtree: true }) ?? []
    if (!animations.length) {
      onSettled(next)
      return
    }
    let cancelled = false
    Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
      if (!cancelled) onSettled(next)
    })
    return () => { cancelled = true }
  }, [flat, onSettled])

  return <button ref={button} type="button" className="projection-toggle" role="switch" aria-checked={flat}
    aria-label={text('Плоская карта', 'Flat map')}
    title={flat ? text('Переключить на глобус', 'Switch to globe') : text('Переключить на плоскую карту', 'Switch to flat map')}
    data-projection={flat ? 'mercator' : 'globe'} onClick={() => onChange(flat ? 'globe' : 'mercator')}>
    <DayNightScene showProjectionIcons/>
  </button>
}

// The expanding sky travels with the disc. Stars stay fixed to the track.
export function DayNightScene({ showProjectionIcons = false }: { showProjectionIcons?: boolean }) {
  return <svg className="day-night-scene" viewBox="0 0 78 36" preserveAspectRatio="none" aria-hidden="true">
    <path fill="#f3f0e5" d="M0 0h78v36H0z"/>
    <path fill="#d9d6cd" d="M32 36Q39 30 48 28T78 13V36Z"/>
    <g className="sky-disc">
      <circle className="sky-shadow" cx="17" cy="18" r="68" fill="#100f0d"/>
      <circle cx="17" cy="18" r="13.4" fill="#e75336"/>
      <g className="sky-moon">
        <circle cx="17" cy="18" r="13.4" fill="#fffdf4"/>
        {!showProjectionIcons && <g fill="#e2dfd7">
          <circle cx="12" cy="13" r="3.3"/>
          <circle cx="21" cy="20" r="4.3"/>
          <circle cx="13" cy="25" r="1.8"/>
        </g>}
      </g>
    </g>
    {!showProjectionIcons && <g className="sky-stars" fill="#fffdf4">
      <path d="M12 6q.4 3.6 4 4-3.6.4-4 4-.4-3.6-4-4 3.6-.4 4-4Z"/>
      <path d="M36 15q.3 2.7 3 3-2.7.3-3 3-.3-2.7-3-3 2.7-.3 3-3Z"/>
      <circle cx="29" cy="7" r="1.1"/><circle cx="11" cy="27" r="1"/><circle cx="22" cy="23" r="1.4"/>
    </g>}
    {showProjectionIcons && <g fill="none" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
      <g className="projection-globe-icon">
        <circle cx="17" cy="18" r="8"/>
        <ellipse cx="17" cy="18" rx="3.6" ry="8"/>
        <path d="M9 18h16"/>
      </g>
      <path className="projection-flat-icon" d="m52 13 6-3 6 3 6-3v13l-6 3-6-3-6 3Zm6-3v13m6-10v13"/>
    </g>}
  </svg>
}
