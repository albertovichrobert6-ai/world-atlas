import { useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { createRatingColorScale } from './comparisonRatingColor'
import { languages, type Language } from './language'
import { translate } from './translate'

const maximum = 10
const step = 1
const getRatingColor = createRatingColorScale([0, 2.5, 5, 7.5, 10])
const formatters = Object.fromEntries(languages.map(({ code, locale }) => [
  code, new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }),
]))
const normalize = (rating: number) => Math.round(Math.max(0, Math.min(maximum, rating)) / step) * step

function pointerRating(event: PointerEvent<HTMLDivElement>) {
  const { left, width } = event.currentTarget.getBoundingClientRect()
  // Each tenth of the track contains one bar; zero is reached to its left.
  const bar = Math.floor((event.clientX - left) / width * maximum)
  return normalize(bar + 1)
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
  const [dragging, setDragging] = useState(false)
  const [preview, setPreview] = useState<number | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const typed = typedRating(draft)
  const savedScore = unrated ? null : normalize(value)
  const score = preview ?? typed ?? savedScore
  const formatted = formatters[language].format(score ?? 0)
  const activeBar = preview !== null ? Math.ceil(preview) - 1 : -1

  const commit = (next: number) => {
    if (unrated || next !== value) onCommit(next)
  }

  function clearPreview(slider: HTMLDivElement) {
    const id = pointer.current
    pointer.current = null
    if (id !== null && slider.hasPointerCapture(id)) slider.releasePointerCapture(id)
    setDragging(false)
    setPreview(null)
  }

  function endPointer(event: PointerEvent<HTMLDivElement>, apply: boolean) {
    if (pointer.current !== event.pointerId) return
    clearPreview(event.currentTarget)
    if (apply) commit(pointerRating(event))
  }

  function previewPointer(event: PointerEvent<HTMLDivElement>) {
    if (pointer.current === event.pointerId ||
      (pointer.current === null && event.pointerType === 'mouse' && event.buttons === 0 && draft === null)) {
      setPreview(pointerRating(event))
    }
  }

  return <div className="country-rating" data-unrated={score === null}
    style={{ '--country-rating-color': getRatingColor(score) } as CSSProperties}>
    <div
      className="country-rating-bars"
      data-dragging={dragging}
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
        setDragging(true)
        setPreview(pointerRating(event))
      }}
      onPointerEnter={previewPointer}
      onPointerMove={previewPointer}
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
      {Array.from({ length: maximum }, (_, index) =>
        <span key={index} aria-hidden="true" data-active={index === activeBar || undefined} style={{
          '--bar-height': `${7 + 2 * index}px`,
          '--bar-fill': Math.max(0, Math.min(1, (score ?? 0) - index)),
        } as CSSProperties}/>,
      )}
    </div>
    <input
      className="country-rating-number"
      type="text"
      inputMode="decimal"
      aria-label={translate(language, 'Оценка страны от 0 до 10', 'Country rating from 0 to 10')}
      value={draft ?? formatted}
      onFocus={() => setPreview(null)}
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
    <span className="country-rating-limit">/10</span>
  </div>
}
