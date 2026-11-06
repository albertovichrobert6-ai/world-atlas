import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronRight, MapPinned, Search, X } from 'lucide-react'
import WorkspaceSwitcher from './WorkspaceSwitcher'
import './map-toolbar.css'

type SearchResult = { geometry: { coordinates: number[] }; properties: Record<string, any> }

export default function MapSearch({ query, onQueryChange, results, searching, failed, activeResult, onActiveResult, onChoose, language }: {
  query: string; onQueryChange: (value: string) => void; results: SearchResult[]; searching: boolean; failed: boolean
  activeResult: number; onActiveResult: (value: number) => void; onChoose: (result: SearchResult) => void; language: 'ru' | 'en'
}) {
  const [open, setOpen] = useState(false)
  const container = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const text = (ru: string, en: string) => language === 'ru' ? ru : en
  const dismiss = useCallback(() => {
    setOpen(false)
    onActiveResult(-1)
  }, [onActiveResult])
  const choose = (result: SearchResult) => { onChoose(result); onQueryChange(''); dismiss(); input.current?.blur() }

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.key !== '/' || (event.target as HTMLElement)?.closest('input,textarea,select,[contenteditable="true"]')) return
      event.preventDefault()
      setOpen(true)
      input.current?.focus()
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!container.current?.contains(event.target as Node)) dismiss() }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open, dismiss])

  const showResults = open && query.trim().length > 1
  return <div ref={container} className="searchbox map-search"
    onBlur={event => { if (open && !event.currentTarget.contains(event.relatedTarget)) dismiss() }}
    onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); input.current?.blur() }
    }}>
    <Search className="map-search-icon" size={16} aria-hidden="true"/>
      <input ref={input} id="map-search-input" className="search-input" value={query}
        aria-label={text('Поиск страны, города или места', 'Search countries, cities or places')}
        placeholder={text('Страна, город или место…', 'Country, city, or place…')}
        role="combobox" aria-autocomplete="list" aria-expanded={showResults} aria-controls={showResults ? 'map-search-results' : undefined}
        aria-activedescendant={showResults && activeResult >= 0 && activeResult < results.length ? `map-search-result-${activeResult}` : undefined}
        onFocus={() => setOpen(true)}
        onChange={event => { onQueryChange(event.target.value); onActiveResult(-1); setOpen(true) }}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' && results.length) { event.preventDefault(); onActiveResult(Math.min(results.length - 1, activeResult + 1)) }
          else if (event.key === 'ArrowUp' && results.length) { event.preventDefault(); onActiveResult(Math.max(0, activeResult - 1)) }
          else if (event.key === 'Enter' && results.length) { event.preventDefault(); choose(results[Math.min(results.length - 1, Math.max(0, activeResult))]) }
        }}/>
      {query && <button className="map-search-clear" type="button" onClick={() => { onQueryChange(''); onActiveResult(-1); input.current?.focus() }} aria-label={text('Очистить поиск', 'Clear search')} title={text('Очистить поиск', 'Clear search')}><X size={14}/></button>}
      <WorkspaceSwitcher language={language} onOpen={dismiss}/>
    {showResults && <div id="map-search-results" className="search-results" role="listbox" aria-label={text('Результаты поиска', 'Search results')}>
      {searching && !results.length ? <div className="search-state" role="status">{text('Ищу места…', 'Searching places…')}</div> : results.length ? results.map((result, index) => <button
        type="button" role="option" aria-selected={activeResult === index} id={`map-search-result-${index}`} className={activeResult === index ? 'active' : ''}
        key={`${result.properties.osm_id || ''}-${index}`} onMouseEnter={() => onActiveResult(index)} onClick={() => choose(result)}>
        <MapPinned size={16}/><span><b>{result.properties.name || result.properties.city || result.properties.state}</b><small>{[result.properties.city, result.properties.state, result.properties.country].filter(Boolean).join(' · ')}</small></span><ChevronRight size={15}/>
      </button>) : <div className="search-state" role="status">{failed ? text('Сервис поиска временно недоступен', 'Search service is temporarily unavailable') : text('Ничего не найдено', 'No places found')}</div>}
    </div>}
  </div>
}
