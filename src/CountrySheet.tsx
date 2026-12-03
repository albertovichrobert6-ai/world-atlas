import { translate, translator } from './translate'
import { type Language, localeFor } from './language'
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { ChevronDown, ExternalLink, X } from 'lucide-react'
import { CompareIcon } from './CompareIcon'
import { CountryCategoryPalette, type CategoryMotion, type CardMotionPreference } from './CountryCategoryPalette'
import { CountryCardTooltip, useCountryCardTooltip } from './CountryCardTooltip'
import { CountryRating } from './CountryRating'
import { savedPlaceRating } from './favoritePlaces'
import { FlagImage } from './FlagImage'
import type { CountryProfile } from './countryProfile'
import { countryArea, countryAreaLabel, formatCountryArea } from './countryArea'
import { compactCountryFactOrder } from './countryFactLayout'
import { cachedCountryProfile, fetchCountryFacts, restoreCountryProfile, refreshCountryProfile } from './countryProfileCache'
import { useCountrySheetLayout } from './useCountrySheetLayout'
import './country-sheet.css'

export type CountryMark = {
  category: string
  score: number
  scoreExplicit?: boolean | null
  note: string
  noteHtml?: string
  noteTitle?: string
  favorite?: boolean
}

export const emptyCountryMark: CountryMark = { category: '', score: 0, scoreExplicit: false, note: '', favorite: false }

function hasCountryDetails(profile: CountryProfile | null) {
  return Boolean(profile && (profile.summary || profile.population ||
    profile.capitals.length || profile.languages.length || profile.currencies.length))
}

type Props = {
  code: string
  name: string
  language: Language
  saved?: CountryMark
  motionPreference: CardMotionPreference
  categories: string[]
  categoryLabel: (value: string) => string
  getCategoryColor: (value: string) => string
  sheetRef: RefObject<HTMLElement | null>
  onClose: () => void
  onCommit: (patch: Partial<CountryMark>) => boolean
  inComparison: boolean
  onToggleComparison: () => void
}

export default function CountrySheet({
  code, name, language, saved, motionPreference, categories, categoryLabel, getCategoryColor, sheetRef, onClose, onCommit, inComparison, onToggleComparison,
}: Props) {
  const layout = useCountrySheetLayout(sheetRef)
  const tooltip = useCountryCardTooltip()
  const { mode } = layout
  const modeMenuId = useId()
  const modeTrigger = useRef<HTMLButtonElement>(null)
  const modeMenu = useRef<HTMLDivElement>(null)
  const text = translator(language)
  const locale = localeFor(language)
  const mark = saved ?? emptyCountryMark
  const rating = savedPlaceRating(saved)
  const area = countryArea(code)
  const [profile, setProfile] = useState<CountryProfile | null>(() => cachedCountryProfile(code, language))
  const [loading, setLoading] = useState(true)
  const hasDetails = hasCountryDetails(profile)
  const [retry, setRetry] = useState(0)
  const [sourceOpen, setSourceOpen] = useState(false)
  const [summaryOpen, setSummaryOpen] = useState(false)
  const [summaryClipped, setSummaryClipped] = useState(false)
  const summaryNode = useRef<HTMLParagraphElement>(null)
  const factsNode = useRef<HTMLDListElement>(null)
  const [motion, setMotion] = useState<CategoryMotion | null>(null)
  const [saveError, setSaveError] = useState(false)

  function reportSave(success: boolean) {
    setSaveError(!success)
    return success
  }

  useLayoutEffect(() => {
    const paragraph = summaryNode.current
    if (!paragraph || summaryOpen) return
    const measure = () => setSummaryClipped(paragraph.scrollHeight > paragraph.clientHeight + 1)
    const observer = new ResizeObserver(measure)
    observer.observe(paragraph)
    measure()
    return () => observer.disconnect()
  }, [mode, profile?.summary, summaryOpen])

  useEffect(() => {
    if (!code || mode === 'mini') return
    let active = true, received = false
    const cached = cachedCountryProfile(code, language)
    setProfile(cached)
    setLoading(true)
    void restoreCountryProfile(code, language).then(value => {
      if (active && !received && hasCountryDetails(value)) setProfile(value)
    }).catch(() => {})
    if (!hasCountryDetails(cached) && !retry) {
      void fetchCountryFacts(code, language).then(value => {
        if (active && !received) setProfile(current => hasCountryDetails(current) ? current : value)
      }).catch(() => {})
    }
    void refreshCountryProfile(code, language, Boolean(retry)).then(value => {
      received = true
      if (active) setProfile(value)
    }).catch(() => {}).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [code, language, mode === 'mini', retry])

  useLayoutEffect(() => {
    const list = factsNode.current
    if (!list) return
    const items = Array.from(list.querySelectorAll<HTMLElement>(':scope > div'))

    const arrange = () => {
      const width = list.getBoundingClientRect().width
      if (!width) return
      const gap = parseFloat(getComputedStyle(list).columnGap)
      const widths = items.map(item => item.getBoundingClientRect().width)
      compactCountryFactOrder(widths, width, gap).forEach((itemIndex, index) => {
        const item = items[itemIndex]
        const order = String(index)
        if (item.style.order !== order) item.style.order = order
      })
    }

    const observer = new ResizeObserver(arrange)
    observer.observe(list)
    items.forEach(item => observer.observe(item))
    arrange()
    return () => observer.disconnect()
  }, [profile, mode, loading, language])

  const number = (value: number) => value.toLocaleString(locale, { maximumFractionDigits: 1 })
  const compactNumber = (value: number) => value.toLocaleString(locale, { notation: 'compact', maximumFractionDigits: 1 })
  const comparisonLabel = inComparison ? text('Убрать из сравнения', 'Remove from comparison') : text('Добавить в сравнение', 'Add to comparison')
  const favoriteLabel = mark.favorite ? text('Убрать из избранного', 'Remove from favorites') : text('Добавить в избранное', 'Add to favorites')
  const tipCategory = tooltip.target?.category
  const tipLabel = tipCategory && categories.includes(tipCategory) ? categoryLabel(tipCategory) : ''
  const resizeLabel = text('Изменить размер карточки', 'Resize country card')
  const modeLabel = text('Вид карточки', 'Card view')
  const modes = [
    { id: 'mini', label: text('Мини', 'Mini') },
    { id: 'compact', label: text('Компактная', 'Compact') },
    { id: 'full', label: text('Полная', 'Full') },
  ] as const
  const closeModeMenu = () => {
    if (modeMenu.current?.matches(':popover-open')) modeMenu.current.hidePopover()
  }

  useEffect(() => {
    const closeOnResize = () => {
      if (modeMenu.current?.matches(':popover-open')) modeMenu.current.hidePopover()
    }
    window.addEventListener('resize', closeOnResize)
    return () => window.removeEventListener('resize', closeOnResize)
  }, [])

  const handlers = {
    onPointerMove: layout.move,
    onPointerUp: (event: React.PointerEvent<HTMLElement>) => reportSave(layout.stop(event, true)),
    onPointerCancel: (event: React.PointerEvent<HTMLElement>) => layout.stop(event, false),
    onLostPointerCapture: (event: React.PointerEvent<HTMLElement>) => layout.stop(event, false),
  }

  return <aside ref={sheetRef} className="country-sheet" data-mode={mode} data-motion={motionPreference} style={layout.style}
    aria-label={text('Карточка страны', 'Country details')}
    onKeyDown={event => {
      const modeMenuOpen = modeMenu.current?.matches(':popover-open')
      if (event.key !== 'Escape' || (!tipLabel && !modeMenuOpen)) return
      event.preventDefault()
      event.stopPropagation()
      tooltip.hide()
      if (modeMenuOpen) {
        closeModeMenu()
        modeTrigger.current?.focus({ preventScroll: true })
      }
    }}>
    <div className="country-sheet-scroll" onScroll={() => { tooltip.hide(); closeModeMenu() }}>
      <header className="country-sheet-head" {...handlers} onPointerDown={event => {
        if (!(event.target as Element).closest('button')) tooltip.hide()
        layout.start('move', event)
      }}>
        {code && <FlagImage code={code} alt="" width={30} hideTooltip/>}
        <h2 title={name}>{name}</h2>
        <button ref={modeTrigger} type="button" className="country-head-action country-mode-trigger"
          aria-label={modeLabel} title={modeLabel} popoverTarget={modeMenuId}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
            <path d="M2 9h9v2.6H7.8V20H5.2v-8.4H2zM9 3h13v2.8h-5.1V20h-2.8V5.8H9z"/>
          </svg>
        </button>
        <div ref={modeMenu} id={modeMenuId} popover="auto" className="country-mode-menu"
          role="group" aria-label={modeLabel} onPointerDown={event => event.stopPropagation()}
          onBeforeToggle={event => {
            if (event.newState !== 'open' || !modeTrigger.current) return
            const box = modeTrigger.current.getBoundingClientRect()
            const width = Math.min(216, window.innerWidth - 16)
            const menu = event.currentTarget
            menu.style.width = width + 'px'
            menu.style.left = Math.max(8, Math.min(box.left, window.innerWidth - width - 8)) + 'px'
            menu.style.top = Math.min(box.bottom + 5, window.innerHeight - 50) + 'px'
          }} onToggle={event => {
            if (event.newState === 'open') event.currentTarget.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({ preventScroll: true })
          }}>
          {modes.map(option => <button key={option.id} type="button" aria-pressed={mode === option.id} onClick={() => {
            reportSave(layout.changeMode(option.id))
            closeModeMenu()
            modeTrigger.current?.focus({ preventScroll: true })
          }}>{option.label}</button>)}
        </div>
        {code && <button type="button" className="country-head-action country-compare" aria-pressed={inComparison}
          aria-label={comparisonLabel} title={comparisonLabel} onClick={onToggleComparison}>
          <CompareIcon size={19}/>
        </button>}
        <button type="button" className="country-head-action country-favorite" aria-pressed={Boolean(mark.favorite)}
          aria-label={favoriteLabel} onClick={() => {
            if (reportSave(onCommit({ favorite: !mark.favorite }))) setMotion({ category: mark.category, jump: false })
          }}>
          <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true">
            <path d="M12 2.5 15 8.6 22 9.6 17 14.5 18.2 21.5 12 18.2 5.8 21.5 7 14.5 2 9.6 9 8.6Z"/>
          </svg>
        </button>
        <button type="button" className="country-head-action" onClick={onClose} aria-label={text('Закрыть карточку страны', 'Close country details')}>
          <X size={21} strokeWidth={1.7}/>
        </button>
      </header>

      <div className="country-rating-row">
        <CountryRating value={rating ?? 0} unrated={rating === null} language={language} onCommit={score => reportSave(onCommit({ score }))}/>
        {categories.length > 0 && <CountryCategoryPalette categories={categories} selected={mark.category} favorite={Boolean(mark.favorite)}
          label={categoryLabel} color={getCategoryColor} ariaLabel={text('Категория отметки', 'Mark category')}
          motion={motion} motionPreference={motionPreference} tooltipHandlers={tooltip.handlers} onSelect={category => {
            if (reportSave(onCommit({ category }))) setMotion({ category, jump: true })
          }}/>}
      </div>

      {mode !== 'mini' && <>
        <label className="country-note-widget">
          <span className="sr-only">{text('Заметка о стране', 'Country note')}</span>
          <textarea rows={1} value={mark.note} maxLength={5000}
            placeholder={text('Что для вас важно в этой стране?', 'What matters to you about this country?')}
            onChange={event => reportSave(onCommit({ note: event.target.value }))}/>
        </label>
        {code && <section className="country-sheet-about" aria-label={text('О стране', 'About the country')} aria-busy={loading && !hasDetails}>
            <dl ref={factsNode} className="country-facts">
              <div data-country-area={code} title={formatCountryArea(area, language)}>
                <dt>{countryAreaLabel(area, language)}</dt><dd>{formatCountryArea(area, language, true)}</dd>
              </div>
              {!!profile?.languages?.length && <div title={profile.languages.join(', ')}>
                <dt>{text('Языки', 'Languages')}</dt><dd>{profile.languages.join(', ')}</dd>
              </div>}
              {!!profile?.currencies?.length && <div title={profile.currencies.join(', ')}>
                <dt>{text('Валюта', 'Currency')}</dt><dd>{profile.currencies.join(', ')}</dd>
              </div>}
              {mode === 'full' && !!profile?.capitals?.length && <div title={profile.capitals.join(', ')}>
                <dt>{text('Столица', 'Capital')}</dt><dd>{profile.capitals.join(', ')}</dd>
              </div>}
              {mode === 'full' && profile?.population && <div title={number(profile.population.value) + ' · ' + profile.population.year}>
                <dt>{text('Население', 'Population')}</dt><dd>{compactNumber(profile.population.value)}</dd>
              </div>}
            </dl>
            {loading && !hasDetails && <div className="country-profile-loading" role="status">{text('Загружаю справку…', 'Loading country facts…')}</div>}
            {!loading && (!profile || profile.partial) && <small className="country-facts-unavailable">
              {hasDetails
                ? text('Не удалось обновить часть источников.', 'Some sources could not be refreshed.')
                : text('Не удалось загрузить справку о стране.', 'Country information could not be loaded.')}
              <button type="button" onClick={() => setRetry(value => value + 1)}>{text('Повторить', 'Retry')}</button>
            </small>}
        {mode==='full'&&profile?.summary&&<div className={'country-summary'+(summaryOpen?' is-expanded':'')}>
          <p ref={summaryNode} lang={profile.article?.language}>{profile.summary}</p>
          {(summaryOpen||summaryClipped)&&<button type="button" aria-expanded={summaryOpen} onClick={()=>setSummaryOpen(open=>!open)}>
            {summaryOpen?text('Свернуть текст','Less'):text('Ещё','More')}
          </button>}
        </div>}
        {mode === 'full' && (area || profile?.article || profile?.entityUrl || profile?.population) && <div className="country-source-controls">
            <button
              type="button"
              className="country-source-toggle"
              aria-expanded={sourceOpen}
              onClick={() => setSourceOpen(open => !open)}
            >{text('Источники', 'Sources')}<ChevronDown size={10}/></button>
        </div>}
        {mode === 'full' && sourceOpen && <div className="country-sources">
            {area && <a href={area.source} target="_blank" rel="noreferrer">{countryAreaLabel(area, language)}<ExternalLink size={10}/></a>}
            {profile?.article && <>
              <a href={profile.article.url} target="_blank" rel="noreferrer">{translate(language, "Wikipedia ·", "Wikipedia ·")}{profile.article.title}<ExternalLink size={10}/></a>
              <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0 · {text('сокращённый текст', 'abridged text')}</a>
            </>}
            {profile?.entityUrl && <a href={profile.entityUrl} target="_blank" rel="noreferrer">Wikidata · CC0<ExternalLink size={10}/></a>}
            {profile?.population && <a href={profile.population.url} target="_blank" rel="noreferrer">{translate(language, "World Bank ·", "World Bank ·")}{profile.population.year}<ExternalLink size={10}/></a>}
        </div>}
      </section>}
      </>}
    </div>

    {saveError && <div className="country-sheet-save-error" role="alert">{text('Не удалось сохранить изменения.', 'Changes could not be saved.')}</div>}
    <button type="button" className="country-sheet-resize" aria-label={resizeLabel} title={resizeLabel} {...handlers}
      onPointerDown={event => {
        tooltip.hide()
        layout.start('resize', event)
      }} onKeyDown={event => reportSave(layout.resizeWithKeys(event))}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path d="M2 22 22 2M10 22 22 10M18 22 22 18"/>
      </svg>
    </button>
    <CountryCardTooltip anchor={tooltip.target?.button ?? null} label={tipLabel} motionPreference={motionPreference}/>
  </aside>
}
