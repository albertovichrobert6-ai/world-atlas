import { translator } from './translate'
import { type Language } from './language'

export default function ProjectionToggle({ projection, onChange, language }: {
  projection: string; onChange: (projection: 'globe' | 'mercator') => void; language: Language
}) {
  const flat = projection === 'mercator'
  const text = translator(language)
  return <button type="button" className="projection-toggle" role="switch" aria-checked={flat}
    aria-label={text('Плоская карта', 'Flat map')}
    title={flat ? text('Переключить на глобус', 'Switch to globe') : text('Переключить на плоскую карту', 'Switch to flat map')}
    data-projection={flat ? 'mercator' : 'globe'} onClick={() => onChange(flat ? 'globe' : 'mercator')}>
    <svg viewBox="0 0 78 38" width="78" height="38" aria-hidden="true">
      <path fill="#ded9cc" d="M30 38Q38 32 51 29T78 14V38Z"/>
      <g className="projection-night">
        <path fill="#111216" d="M0 0H78V38H0Z"/>
        <path fill="#fffbed" d="M12 7l.85 3.15L16 11l-3.15.85L12 15l-.85-3.15L8 11l3.15-.85Z M36 15l.7 2.3L39 18l-2.3.7L36 21l-.7-2.3L33 18l2.3-.7Z"/>
        <g fill="#fffbed"><circle cx="29" cy="7" r="1.1"/><circle cx="11" cy="27" r="1"/><circle cx="22" cy="23" r="1.4"/></g>
      </g>
      <g className="projection-orb">
        <circle cx="19" cy="19" r="14" fill="#e95738"/>
        <g className="projection-moon">
          <circle cx="19" cy="19" r="14" fill="#fffdf3"/>
          <g fill="#e2ded6"><circle cx="14" cy="14" r="3.3"/><circle cx="23" cy="21" r="4.3"/><circle cx="15" cy="26" r="1.8"/></g>
        </g>
      </g>
    </svg>
  </button>
}
