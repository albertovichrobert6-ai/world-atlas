import { useLayoutEffect, useRef, useState, type ButtonHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import type { CardMotionPreference } from './CountryCategoryPalette'

export type CountryTooltipHandlers = Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'onMouseEnter' | 'onMouseLeave' | 'onFocus' | 'onBlur'>

type TooltipTarget = { button: HTMLButtonElement; category: string | null }

export function useCountryCardTooltip() {
  const [hovered, setHovered] = useState<TooltipTarget | null>(null)
  const [focused, setFocused] = useState<TooltipTarget | null>(null)

  function handlers(category: string | null): CountryTooltipHandlers {
    return {
      onMouseEnter: event => setHovered({ button: event.currentTarget, category }),
      onMouseLeave: () => setHovered(null),
      onFocus: event => {
        if (event.currentTarget.matches(':focus-visible')) setFocused({ button: event.currentTarget, category })
      },
      onBlur: () => setFocused(null),
    }
  }

  function hide() {
    setHovered(null)
    setFocused(null)
  }

  return { target: hovered ?? focused, handlers, hide }
}

export function CountryCardTooltip({ anchor, label, motionPreference }: {
  anchor: HTMLButtonElement | null
  label: string
  motionPreference: CardMotionPreference
}) {
  const node = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ left: 0, top: 0, below: false })
  // Retain the previous label while the tooltip fades out.
  const [shownLabel, setShownLabel] = useState('')

  useLayoutEffect(() => {
    const tooltip = node.current
    if (!anchor?.isConnected || !tooltip || !label) return
    setShownLabel(label)
    const update = () => {
      const { left, top, bottom, width } = anchor.getBoundingClientRect()
      const half = tooltip.offsetWidth / 2
      const below = top < tooltip.offsetHeight + 12
      setPosition({
        left: Math.max(half + 5, Math.min(left + width / 2, window.innerWidth - half - 5)),
        top: below ? bottom + 7 : top - 7,
        below,
      })
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [anchor, label])

  return createPortal(
    <div ref={node} className="country-card-tooltip" aria-hidden="true"
      data-visible={Boolean(anchor && label)} data-below={position.below} data-motion={motionPreference}
      style={{ left: position.left, top: position.top }}>
      {label || shownLabel}
    </div>,
    document.body,
  )
}
