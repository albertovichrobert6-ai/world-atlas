import { translator } from './translate'
import { type Language } from './language'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronRight, MapPinned, Search, X } from 'lucide-react'
import { lookupCountry } from './countryCatalog'
import WorkspaceSwitcher from './WorkspaceSwitcher'
import './map-toolbar.css'

type SearchResult = { geometry: { coordinates: number[] }; properties: Record<string, any> }

function RecentIcon({ size }: { size: number }) {
  return <svg className="map-search-clock" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10" fill="currentColor"/>
    <circle cx="12" cy="12" r="7.5" fill="var(--panel2)"/>
    <path className="map-search-clock-minute" d="M12 6.6V12" stroke="var(--green)" strokeWidth="1.65" strokeLinecap="round"/>
    <path className="map-search-clock-hour" d="M12 12l3.7 2.9" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round"/>
  </svg>
}

export default function MapSearch({ query, onQueryChange, results, searching, failed, activeResult, onActiveResult, onChoose, language, recentCountries, onChooseRecent, onRemoveRecent }: {
  query: string; onQueryChange: (value: string) => void; results: SearchResult[]; searching: boolean; failed: boolean
  activeResult: number; onActiveResult: (value: number) => void; onChoose: (result: SearchResult) => void; language: Language
  recentCountries: string[]; onChooseRecent: (code: string) => void; onRemoveRecent: (code: string) => void
}) {
  const [panel, setPanel] = useState<'closed' | 'auto' | 'history'>('closed')
  const open = panel !== 'closed'
  const container = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const historyButton = useRef<HTMLButtonElement>(null)
  const historyPanel = useRef<HTMLElement>(null)
  const text = translator(language)
  const dismiss = useCallback(() => {
    setPanel('closed')
    onActiveResult(-1)
  }, [onActiveResult])

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.key !== '/' || (event.target as HTMLElement)?.closest('input,textarea,select,[contenteditable="true"]')) return
      event.preventDefault()
      setPanel('auto')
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

  const queryLength = query.trim().length
  const showHistory = panel === 'history' || (panel === 'auto' && !queryLength && recentCountries.length > 0)
  const showResults = panel === 'auto' && queryLength > 1
  const leaveSearch = () => { dismiss(); input.current?.blur() }
  const finishSearch = () => { onQueryChange(''); leaveSearch() }
  const choose = (result: SearchResult) => { onChoose(result); finishSearch() }
  const toggleHistory = () => {
    if (showHistory && !queryLength) dismiss()
    else {
      setPanel(showHistory ? 'auto' : 'history')
      onActiveResult(-1)
    }
  }
  return <div ref={container} className="searchbox map-search"
    onBlur={event => { if (open && !event.currentTarget.contains(event.relatedTarget)) dismiss() }}
    onKeyDown={event => {
      if (open && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); leaveSearch() }
    }}>
    <button className="map-search-action" type="button" onClick={() => input.current?.focus()} aria-label={text('Открыть поиск', 'Open search')}><Search size={20} aria-hidden="true"/></button>
    <input ref={input} id="map-search-input" className="search-input" value={query}
      aria-label={text('Поиск страны, города или места', 'Search countries, cities or places')}
      placeholder={text('Страна, город или место…', 'Country, city, or place…')}
      role="combobox" aria-autocomplete="list" aria-expanded={showResults} aria-controls={showResults ? 'map-search-results' : undefined}
      aria-activedescendant={showResults && activeResult >= 0 && activeResult < results.length ? `map-search-result-${activeResult}` : undefined}
      onFocus={() => setPanel('auto')}
      onClick={() => setPanel('auto')}
      onChange={event => { onQueryChange(event.target.value); onActiveResult(-1); setPanel('auto') }}
      onKeyDown={event => {
        if (event.key === 'ArrowDown' && showHistory && recentCountries.length) {
          event.preventDefault(); historyPanel.current?.querySelector('button')?.focus()
        } else if (showResults && results.length) {
          if (event.key === 'ArrowDown') { event.preventDefault(); onActiveResult(Math.min(results.length - 1, activeResult + 1)) }
          else if (event.key === 'ArrowUp') { event.preventDefault(); onActiveResult(Math.max(0, activeResult - 1)) }
          else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault(); choose(results[Math.min(results.length - 1, Math.max(0, activeResult))])
          }
        }
      }}/>
    <div className="map-search-tools">
      {open && query && <button className="map-search-action map-search-clear" type="button" onClick={() => { onQueryChange(''); onActiveResult(-1); setPanel('auto'); input.current?.focus() }} aria-label={text('Очистить поиск', 'Clear search')} title={text('Очистить поиск', 'Clear search')}><X size={17} aria-hidden="true"/></button>}
      <button ref={historyButton} className="map-search-action map-search-history-toggle" type="button" onClick={toggleHistory}
        aria-expanded={showHistory} aria-controls={showHistory ? 'map-search-history' : undefined}
        aria-label={text('История поиска', 'Search history')} title={text('История поиска', 'Search history')}><RecentIcon size={18}/></button>
      <WorkspaceSwitcher language={language} onActivate={dismiss}/>
    </div>
    {showHistory && <section ref={historyPanel} id="map-search-history" className="search-results map-search-history" aria-labelledby="map-search-history-title">
      <h2 id="map-search-history-title">{text('Недавние страны', 'Recent countries')}</h2>
      {recentCountries.length ? <ul>{recentCountries.map(code => {
        const name = lookupCountry(code)?.[language] ?? code
        const removeLabel = text("Убрать из истории: {0}", "Remove from history: {0}", name)
        return <li key={code}>
          <button type="button" className="map-search-history-country" title={name} onClick={() => { onChooseRecent(code); finishSearch() }}>
            <RecentIcon size={17}/><span>{name}</span>
          </button>
          <button type="button" className="map-search-history-remove" aria-label={removeLabel} title={removeLabel}
            onClick={() => { historyButton.current?.focus(); onRemoveRecent(code) }}><X size={15} aria-hidden="true"/></button>
        </li>
      })}</ul> : <div className="search-state">{text('Недавно выбранных стран пока нет', 'No recent countries yet')}</div>}
    </section>}
    {showResults && <div id="map-search-results" className="search-results" role="listbox" aria-label={text('Результаты поиска', 'Search results')}>
      {searching && !results.length ? <div className="search-state" role="status">{text('Ищу места…', 'Searching places…')}</div> : results.length ? results.map((result, index) => <button
        type="button" role="option" aria-selected={activeResult === index} id={`map-search-result-${index}`} className={activeResult === index ? 'active' : ''}
        key={`${result.properties.osm_id || ''}-${index}`} onMouseEnter={() => onActiveResult(index)} onClick={() => choose(result)}>
        <MapPinned size={16}/><span><b>{result.properties.name || result.properties.city || result.properties.state}</b><small>{[result.properties.city, result.properties.state, result.properties.country].filter(Boolean).join(' · ')}</small></span><ChevronRight size={15}/>
      </button>) : <div className="search-state" role="status">{failed ? text('Сервис поиска временно недоступен', 'Search service is temporarily unavailable') : text('Ничего не найдено', 'No places found')}</div>}
    </div>}
  </div>
}
