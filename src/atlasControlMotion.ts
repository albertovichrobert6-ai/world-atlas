import type { MouseEvent, PointerEvent } from 'react'

type ControlMotion = 'favorite' | 'unfavorite' | 'delete' | 'upload' | 'download'

const running = new WeakMap<Element, Animation>()
const ease = 'cubic-bezier(.23, 1, .32, 1)'

function play(element: Element | null, keyframes: Keyframe[], duration = 280) {
  if (!element) return
  running.get(element)?.cancel()
  running.set(element, element.animate(keyframes, { duration, easing: ease }))
}

export function animateAtlasControl(event: MouseEvent<HTMLButtonElement> | PointerEvent<HTMLButtonElement>, motion: ControlMotion) {
  if (event.detail === 0 && !('pointerType' in event)) return
  const button = event.currentTarget
  if (event.button !== 0 || button.closest('[data-motion="off"]') ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

  if (motion === 'delete') {
    play(button.querySelector('.atlas-trash-lid'), [
      { transform: 'rotate(-23deg) translateY(-1px)' },
      { transform: 'rotate(-29deg) translateY(-2px)', offset: .35 },
      { transform: 'none' },
    ], 300)
    play(button.querySelector('.atlas-trash-piece'), [
      { opacity: 0, transform: 'translate(4px, -2px)' },
      { opacity: 1, transform: 'translate(0, 0)', offset: .24 },
      { opacity: 1, transform: 'translate(-3px, 9px)', offset: .62 },
      { opacity: 0, transform: 'translate(-4px, 12px)' },
    ], 300)
    return
  }

  if (motion === 'upload' || motion === 'download') {
    const direction = motion === 'upload' ? -1 : 1
    play(button.querySelector('.atlas-transfer-arrow'), [
      { transform: 'none', opacity: 1 },
      { transform: `translateY(${direction * 3}px)`, opacity: 0, offset: .5 },
      { transform: `translateY(${direction * -2}px)`, opacity: 0, offset: .52 },
      { transform: 'none', opacity: 1 },
    ], 350)
    return
  }

  const adding = motion === 'favorite'
  play(button.querySelector('svg'), adding ? [
    { transform: 'none' },
    { transform: 'rotate(-65deg) scale(.86)', offset: .24 },
    { transform: 'rotate(11deg) scale(1.19)', offset: .65 },
    { transform: 'none' },
  ] : [
    { transform: 'scale(1.04)' },
    { transform: 'rotate(-25deg) scale(.86)', offset: .44 },
    { transform: 'none' },
  ])
  const fill = button.querySelector('.country-favorite-fill')
  if (adding) {
    play(fill, [
      { transform: 'scale(.32)', opacity: 0 },
      { transform: 'scale(1)', opacity: 1, offset: .7 },
      { transform: 'none', opacity: 1 },
    ])
  } else if (fill) running.get(fill)?.cancel()
}
