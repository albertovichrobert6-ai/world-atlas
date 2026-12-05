import { useEffect, useId, useRef } from 'react'
import type { CountryLanguageDetail, LanguageStatus } from './countryFacts'
import type { Language } from './language'
import { translator } from './translate'

const languageStatusLabels: Record<LanguageStatus, [string, string]> = {
  official: ['Официальный язык', 'Official language'],
  working: ['Рабочий язык', 'Working language'],
  main: ['Основной язык', 'Main language'],
  regional: ['Региональный официальный язык', 'Regional official language'],
}

export function CountryLanguagesFact({ items, language }: { items: CountryLanguageDetail[]; language: Language }) {
  const text = translator(language)
  const panelId = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const first = items[0]
  const remaining = items.length - 1

  useEffect(() => {
    const scroll = trigger.current?.closest('.country-sheet-scroll')
    const close = () => {
      if (panel.current?.matches(':popover-open')) panel.current.hidePopover()
    }
    scroll?.addEventListener('scroll', close, { passive: true })
    window.addEventListener('resize', close)
    return () => {
      scroll?.removeEventListener('scroll', close)
      window.removeEventListener('resize', close)
    }
  }, [])

  if (!first) return null

  const label = text('Языки', 'Languages')
  return <div className="country-languages-fact" onKeyDown={event => {
    if (event.key !== 'Escape' || !panel.current?.matches(':popover-open')) return
    event.preventDefault()
    event.stopPropagation()
    panel.current.hidePopover()
    trigger.current?.focus({ preventScroll: true })
  }}>
    <dt>{label}</dt>
    <dd>
      <button type="button" ref={trigger} popoverTarget={panelId}
        aria-label={text('Показать список языков: {0}', 'Show language list: {0}', first.name)}>
        <span className="country-language-preview">{first.name}</span>
        {remaining > 0 && <span className="country-language-more">+{remaining}</span>}
      </button>
      <div className="country-languages-popover" id={panelId} ref={panel} popover="auto"
        tabIndex={-1} role="group" aria-label={label}
        onBeforeToggle={event => {
          const anchor = trigger.current?.getBoundingClientRect()
          if (event.newState !== 'open' || !anchor) return
          const viewport = document.documentElement
          const width = Math.min(280, viewport.clientWidth - 16)
          const below = viewport.clientHeight - anchor.bottom - 13
          const above = anchor.top - 13
          const openBelow = below >= Math.min(160, above)
          const style = event.currentTarget.style
          style.width = `${width}px`
          style.left = `${Math.max(8, Math.min(anchor.left, viewport.clientWidth - width - 8))}px`
          style.top = openBelow ? `${anchor.bottom + 5}px` : 'auto'
          style.bottom = openBelow ? 'auto' : `${viewport.clientHeight - anchor.top + 5}px`
          style.maxHeight = `${Math.min(260, openBelow ? below : above)}px`
        }}
        onToggle={event => {
          if (event.newState === 'open') event.currentTarget.focus({ preventScroll: true })
        }}>
        <ul>{items.map(item => <li key={item.code}>
          <b>{item.name}</b>
          <small>{text(...languageStatusLabels[item.status])}</small>
        </li>)}</ul>
      </div>
    </dd>
  </div>
}
