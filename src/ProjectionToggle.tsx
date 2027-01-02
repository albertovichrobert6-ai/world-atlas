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
    <path className="sky-track" fill="#f3f0e5" d="M0 0h78v36H0z"/>
    <path className="sky-ridge" fill="#d9d6cd" d="M32 36Q39 30 48 28T78 13V36Z"/>
    <g className="sky-disc">
      <circle className="sky-shadow" cx="17" cy="18" r="68" fill="#100f0d"/>
      <circle className="sky-sun" cx="17" cy="18" r="13.4" fill="#e75336"/>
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
      <svg x="8" y="9" width="18" height="18" viewBox="72 75 308 308"
        className="projection-globe-icon" stroke="none">
        <path d="M296 98C262 81 225 78 196 85 128 100 79 156 74 219c-7 67 34 127 101 156-57-32-91-82-89-141 1-39 17-75 47-105-1 16 1 32 6 42 5 9 6 16 2 23 5 4 4 12 9 18 5 7 11 8 18 11l4 15 7 7c-2 8 1 15 5 21 5 8 4 15 15 20-6 17-12 36-12 54-1 11 3 19 10 24 6-4 0-13 9-18 15-3 15-17 26-23 8-3 17 0 22-11 5-11 10-13 20-18 8-5 0-13-3-21l-6-2c-2-7-4-12-11-12v-14l-13-8v-9l-13-6c-6-3-12 0-17-1-8-4-15-1-20 5-7 8-15 0-10-8 5-9 3-13-6-10-8 5-12-2-9-11 4-16 18-25 31-20 9 3 11 9 11 17 1 8 7 7 7-2 0-13 9-16 21-20 4-14 17-23 31-21 7-7 23-10 28-17 3-6-7-9-14-12-6-4-11-12-8-17 4-6 8 1 13 3l10 3c-1-5-2-9 0-13Z"/>
        <path d="M342 141c25 26 38 60 37 94-1 41-17 77-43 100-3 3-6-1-3-5l11-19c-3-7 4-15 8-21-3-11 2-23 8-32l-1-18c-12 1-20-2-22-12-6-4-6-14-9-20-5-7-1-16 0-22-4-6 0-11 3-15-4-9 0-17 7-17l6-9Z"/>
      </svg>
      <path className="projection-flat-icon" d="m52 13 6-3 6 3 6-3v13l-6 3-6-3-6 3Zm6-3v13m6-10v13"/>
    </g>}
  </svg>
}
