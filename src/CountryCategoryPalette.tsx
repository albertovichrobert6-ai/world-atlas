import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import type { CountryTooltipHandlers } from './CountryCardTooltip'

export type CardMotionPreference = 'system' | 'on' | 'off'
export type CategoryMotion = { category: string; jump: boolean }

function checkColor(color: string) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return '#1c2228'
  const [r, g, b] = [1, 3, 5].map(index => {
    const channel = parseInt(color.slice(index, index + 2), 16) / 255
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4
  })
  return .2126 * r + .7152 * g + .0722 * b > .18 ? '#1c2228' : '#fff'
}

function CategorySwatch({ name, color, active, favorite, motion, motionPreference, tooltipHandlers, onClick }: {
  name: string
  color: string
  active: boolean
  favorite: boolean
  motionPreference: CardMotionPreference
  motion: CategoryMotion | null
  tooltipHandlers: CountryTooltipHandlers
  onClick: () => void
}) {
  const symbol = useRef<SVGGElement>(null)
  const check = useRef<SVGPathElement>(null)
  const played = useRef<CategoryMotion | null>(null)

  useLayoutEffect(() => {
    const group = symbol.current
    const tick = check.current
    if (!active || !motion || !group || !tick || played.current === motion) return
    played.current = motion
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (motionPreference === 'off' || (motionPreference === 'system' && preference.matches)) return

    const length = tick.getTotalLength()
    const checkDelay = motion.jump ? 70 : 150
    const animations = [tick.animate([
      { strokeDasharray: String(length), strokeDashoffset: String(length), opacity: 1 },
      { strokeDasharray: String(length), strokeDashoffset: '0', opacity: 1 },
    ], { duration: 290, delay: checkDelay, easing: 'ease-out', fill: 'backwards' })]

    animations.push(group.animate([
      { transform: 'scale(.9)', easing: 'ease-out' },
      { transform: motion.jump ? 'scale(1.24)' : 'scale(1.16)', offset: .42, easing: 'ease-out' },
      { transform: 'scale(1)' },
    ], { duration: 440 }))

    const cancel = () => animations.forEach(animation => animation.cancel())
    if (motionPreference === 'system') preference.addEventListener('change', cancel)
    return () => {
      preference.removeEventListener('change', cancel)
      cancel()
    }
  }, [active, motion, motionPreference])

  return <button type="button" className="country-category-swatch"
    data-favorite={active && favorite} aria-pressed={active} aria-label={name} {...tooltipHandlers}
    style={{ '--swatch-color': color, '--swatch-check': checkColor(color) } as CSSProperties} onClick={onClick}>
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <g ref={symbol} className="country-swatch-symbol">
        <circle className="country-swatch-circle" cx="16" cy="16" r="9.1"/>
        <path className="country-swatch-star" d="M16 5 19.2 12.1 27 13 21.2 18.3 22.8 26 16 22.1 9.2 26 10.8 18.3 5 13 12.8 12.1Z"/>
        <g className="country-swatch-check-group">
          <path ref={check} className="country-swatch-check" d="M11.5 16 14.8 19.2 20.7 12.9"/>
        </g>
      </g>
    </svg>
  </button>
}

export function CountryCategoryPalette({ categories, selected, favorite, label, color, ariaLabel, motion, motionPreference, tooltipHandlers, onSelect }: {
  categories: string[]
  selected: string
  favorite: boolean
  label: (category: string) => string
  color: (category: string) => string
  ariaLabel: string
  motionPreference: CardMotionPreference
  motion: CategoryMotion | null
  tooltipHandlers: (category: string) => CountryTooltipHandlers
  onSelect: (category: string) => void
}) {
  return <div className="country-category-palette" role="group" aria-label={ariaLabel}
    data-dense={categories.length > 5}
    style={{ '--palette-columns': Math.max(1, Math.min(5, categories.length)) } as CSSProperties}>
    {categories.map(category => <CategorySwatch key={category} name={label(category)} color={color(category)}
      active={category === selected} favorite={favorite} motionPreference={motionPreference} motion={motion?.category === category ? motion : null}
      tooltipHandlers={tooltipHandlers(category)}
      onClick={() => onSelect(category === selected ? '' : category)}/>)}
  </div>
}
