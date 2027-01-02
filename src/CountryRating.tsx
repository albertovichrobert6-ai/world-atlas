import { controlMotionEnabled } from './atlasControlMotion'
import { countryRatingColors } from './countryRatingColor'
import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { languages, type Language } from './language'
import { translate } from './translate'

const maximum = 10
const starCount = 6
const starOutline = 'M12 2.5 15 8.6 22 9.6 17 14.5 18.2 21.5 12 18.2 5.8 21.5 7 14.5 2 9.6 9 8.6Z'
const step = 1
const formatters = Object.fromEntries(languages.map(({ code, locale }) => [
  code, new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
]))
const normalize = (rating: number) => Math.round(Math.max(0, Math.min(maximum, rating)) * 10) / 10

function pointerRating(event: PointerEvent<HTMLDivElement>) {
  const { left, width } = event.currentTarget.getBoundingClientRect()
  // Distribute the ten selectable points across the full width of the stars.
  const position = Math.floor((event.clientX - left) / width * maximum)
  return normalize(position + 1)
}

function typedRating(draft: string | null) {
  const text = draft?.trim()
  if (!text || !/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text)) return null
  const rating = Number(text.replace(',', '.'))
  return Number.isFinite(rating) ? normalize(rating) : null
}

export function CountryRating({ value, unrated, language, onCommit }: {
  value: number
  unrated: boolean
  language: Language
  onCommit: (score: number) => void
}) {
  const pointer = useRef<number | null>(null)
  const pressX = useRef(0)
  const [preview, setPreview] = useState<number | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const typed = typedRating(draft)
  const savedScore = unrated ? null : normalize(value)
  const score = preview ?? savedScore
  const formatted = formatters[language].format(score ?? 0)
  const rating = useRef<HTMLDivElement>(null)
  const counter = useRef<HTMLSpanElement>(null)
  const target = score ?? 0
  const visual = useRef(target)

  useLayoutEffect(() => {
    const container = rating.current!
    const label = counter.current!
    const from = visual.current
    const instant = !controlMotionEnabled(container)
    const duration = preview !== null ? 90 : 1000
    const start = performance.now()
    let frame = 0
    function draw(now: number) {
      const t = instant || from === target ? 1 : Math.min(1, Math.max(0, (now - start) / duration))
      // Ease through the tenths and the star colours on the same timeline.
      const progress = t ** 3 * (10 - 15 * t + 6 * t ** 2)
      visual.current = from + (target - from) * progress
      const text = formatters[language].format(visual.current)
      if (text !== label.textContent) label.textContent = text
      container.style.setProperty('--country-rating-visual', String(visual.current))
      const [dark, light] = countryRatingColors(visual.current)
      container.style.setProperty('--country-rating-dark-color', dark)
      container.style.setProperty('--country-rating-light-color', light)
      if (t < 1) frame = requestAnimationFrame(draw)
    }
    draw(start)
    return () => cancelAnimationFrame(frame)
  }, [target, language, preview])

  const commit = (next: number) => {
    if (unrated || next !== value) onCommit(next)
  }

  function clearPreview(slider: HTMLDivElement) {
    const id = pointer.current
    pointer.current = null
    if (id !== null && slider.hasPointerCapture(id)) slider.releasePointerCapture(id)
    setPreview(null)
  }

  function endPointer(event: PointerEvent<HTMLDivElement>, apply: boolean) {
    if (pointer.current !== event.pointerId) return
    clearPreview(event.currentTarget)
    if (!apply) return
    const next = pointerRating(event)
    commit(next)
  }

  return <div ref={rating} className="country-rating" data-unrated={score === null}>
    <div
      className="country-rating-stars"
      data-dragging={preview !== null}
      role="slider"
      tabIndex={0}
      aria-label={translate(language, 'Личная оценка страны', 'Personal country rating')}
      aria-valuemin={0}
      aria-valuemax={maximum}
      aria-valuenow={score ?? 0}
      aria-valuetext={score === null ? translate(language, 'Нет оценки', 'Not rated')
        : translate(language, '{0} из 10', '{0} out of 10', formatted)}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0 || pointer.current !== null) return
        event.preventDefault()
        event.stopPropagation()
        event.currentTarget.focus({ preventScroll: true })
        event.currentTarget.setPointerCapture(event.pointerId)
        pointer.current = event.pointerId
        pressX.current = event.clientX
      }}
      onPointerMove={event => {
        if (pointer.current !== event.pointerId || !event.buttons) return
        // Tiny movements during a click must not skip the full rating animation.
        if (preview === null && Math.abs(event.clientX - pressX.current) < 4) return
        setPreview(pointerRating(event))
      }}
      onPointerLeave={() => { if (pointer.current === null) setPreview(null) }}
      onPointerUp={event => endPointer(event, true)}
      onPointerCancel={event => endPointer(event, false)}
      onLostPointerCapture={event => endPointer(event, false)}
      onBlur={event => clearPreview(event.currentTarget)}
      onKeyDown={event => {
        const current = savedScore ?? 0
        let next: number
        switch (event.key) {
          case 'ArrowRight':
          case 'ArrowUp': next = current + step; break
          case 'ArrowLeft':
          case 'ArrowDown': next = current - step; break
          case 'PageUp': next = current + 1; break
          case 'PageDown': next = current - 1; break
          case 'Home': next = 0; break
          case 'End': next = maximum; break
          case 'Escape':
            if (preview === null && pointer.current === null) return
            event.preventDefault()
            event.stopPropagation()
            clearPreview(event.currentTarget)
            return
          default: return
        }
        event.preventDefault()
        event.stopPropagation()
        clearPreview(event.currentTarget)
        commit(normalize(next))
      }}
    >
      {Array.from({ length: starCount }, (_, index) =>
        <span key={index} aria-hidden="true"
          style={{ '--country-star-index': index } as CSSProperties}>
          <svg viewBox="0 0 24 24" className="country-star-outline"><path d={starOutline}/></svg>
          <svg viewBox="0 0 24 24" className="country-star-fill"><path d={starOutline}/></svg>
        </span>,
      )}
    </div>
    <span className="country-rating-value">
    <input
      className="country-rating-number"
      type="text"
      inputMode="decimal"
      aria-label={translate(language, 'Оценка страны от 0 до 10', 'Country rating from 0 to 10')}
      value={draft ?? formatted}
      onFocus={event => { setPreview(null); event.currentTarget.select() }}
      onChange={event => setDraft(event.currentTarget.value)}
      onBlur={() => {
        if (typed !== null) commit(typed)
        setDraft(null)
      }}
      onKeyDown={event => {
        if (event.key === 'Enter') event.currentTarget.blur()
        if (event.key === 'Escape' && draft !== null) {
          event.preventDefault()
          event.stopPropagation()
          setDraft(null)
        }
      }}
    />
    <span ref={counter} className="country-rating-counter" aria-hidden="true"/>
    </span>
  </div>
}
