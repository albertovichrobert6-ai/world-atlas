import { translate } from './translate'
import { type Language } from './language'
import { useId, useRef, useState, type PointerEvent } from 'react'

const star = 'M12 2 15.1 8.5 22 9.5 17 14.5 18.2 21.5 12 18 5.8 21.5 7 14.5 2 9.5 8.9 8.5Z'
const clamp = (score: number) => Math.max(0, Math.min(10, score))

function pointerScore(event: PointerEvent<HTMLDivElement>) {
  const { currentTarget, clientX } = event
  const bounds = currentTarget.getBoundingClientRect()
  if (clientX < bounds.left) return 0
  const stars = Array.from(currentTarget.children)
  for (const [index, star] of stars.entries()) {
    const rect = star.getBoundingClientRect()
    const next = stars[index + 1]?.getBoundingClientRect().left ?? rect.right
    if (clientX < next) return index * 2 + (clientX < rect.left + rect.width / 2 ? 1 : 2)
  }
  return 10
}

export function CountryRating({ value, unrated, language, onCommit }: {
  value: number
  unrated: boolean
  language: Language
  onCommit: (score: number) => void
}) {
  const id = useId()
  const pointer = useRef<number | null>(null)
  const [preview, setPreview] = useState<number | null>(null)
  const [input, setInput] = useState<string | null>(null)
  const numeric = input !== null && input.trim() !== '' ? Number(input) : NaN
  const score = preview ?? (Number.isFinite(numeric) ? clamp(Math.round(numeric)) : value)
  const commit = (next: number) => {
    if (unrated || next !== value) onCommit(next)
  }
  const endPointer = (event: PointerEvent<HTMLDivElement>, apply: boolean) => {
    if (pointer.current !== event.pointerId) return
    pointer.current = null
    setPreview(null)
    if (apply) commit(pointerScore(event))
  }

  return <div className="country-rating">
    <div
      className="country-rating-stars"
      role="slider"
      tabIndex={0}
      aria-label={translate(language, "Оценка звёздами", "Star rating")}
      aria-valuemin={0}
      aria-valuemax={10}
      aria-valuenow={score}
      aria-valuetext={translate(language, '{0} из 10', '{0} out of 10', score)}
      onPointerDown={event => {
        if (event.button !== 0 || pointer.current !== null) return
        event.preventDefault()
        event.stopPropagation()
        event.currentTarget.focus({ preventScroll: true })
        pointer.current = event.pointerId
        event.currentTarget.setPointerCapture(event.pointerId)
        setPreview(pointerScore(event))
      }}
      onPointerMove={event => {
        if (pointer.current === event.pointerId) setPreview(pointerScore(event))
      }}
      onPointerUp={event => endPointer(event, true)}
      onPointerCancel={event => endPointer(event, false)}
      onLostPointerCapture={event => endPointer(event, false)}
      onKeyDown={event => {
        let next: number
        switch (event.key) {
          case 'ArrowRight':
          case 'ArrowUp': next = Math.floor(value) + 1; break
          case 'ArrowLeft':
          case 'ArrowDown': next = Math.ceil(value) - 1; break
          case 'Home': next = 0; break
          case 'End': next = 10; break
          default: return
        }
        event.preventDefault()
        event.stopPropagation()
        commit(clamp(next))
      }}
    >
      {Array.from({ length: 5 }, (_, index) => {
        const clip = id + '-star-' + index
        const fill = Math.min(1, Math.max(0, score / 2 - index))
        return <span key={index} aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <defs><clipPath id={clip}><rect width={24 * fill} height="24"/></clipPath></defs>
            <path className="country-rating-fill" d={star} clipPath={'url(#' + clip + ')'}/>
            <path className="country-rating-outline" d={star}/>
          </svg>
        </span>
      })}
    </div>
    <input
      className="country-rating-number"
      type="number"
      min="0"
      max="10"
      step="1"
      aria-label={translate(language, "Оценка страны от 0 до 10", "Country rating from 0 to 10")}
      value={input ?? String(score)}
      onChange={event => setInput(event.target.value)}
      onBlur={() => {
        if (Number.isFinite(numeric)) commit(clamp(Math.round(numeric)))
        setInput(null)
      }}
      onKeyDown={event => {
        if (event.key === 'Enter') event.currentTarget.blur()
      }}
    />
    <span className="country-rating-limit">/10</span>
  </div>
}
