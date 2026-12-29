import { translator } from './translate'
import { type Language } from './language'
import { Globe2, Map } from 'lucide-react'

export default function ProjectionToggle({ projection, onChange, language }: {
  projection: string; onChange: (projection: 'globe' | 'mercator') => void; language: Language
}) {
  const flat = projection === 'mercator'
  const text = translator(language)
  return <button type="button" className="projection-toggle" role="switch" aria-checked={flat}
    aria-label={text('Плоская карта', 'Flat map')}
    title={flat ? text('Переключить на глобус', 'Switch to globe') : text('Переключить на плоскую карту', 'Switch to flat map')}
    data-projection={flat ? 'mercator' : 'globe'} onClick={() => onChange(flat ? 'globe' : 'mercator')}>
    <span className="projection-toggle-scene" aria-hidden="true"><span className="projection-daylight"/><Globe2 className="projection-toggle-globe" size={19}/><Map className="projection-toggle-map" size={19}/></span>
    <span className="projection-toggle-thumb" aria-hidden="true">
      <Globe2 className="projection-thumb-globe" size={18}/>
      <Map className="projection-thumb-map" size={18}/>
    </span>
  </button>
}
