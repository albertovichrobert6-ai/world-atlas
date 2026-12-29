import type { MouseEvent, PointerEvent } from 'react'

type ControlMotion = 'favorite' | 'unfavorite' | 'delete' | 'upload' | 'download' | 'settings'

const running = new WeakMap<Element, Animation>()
const ease = 'cubic-bezier(.23, 1, .32, 1)'

function play(element: Element | null, keyframes: Keyframe[], duration = 280) {
  if (!element) return
  running.get(element)?.cancel()
  running.set(element, element.animate(keyframes, { duration, easing: keyframes.some(frame => frame.easing) ? 'linear' : ease }))
}

export function animateAtlasControl(event: MouseEvent<HTMLButtonElement> | PointerEvent<HTMLButtonElement>, motion: ControlMotion) {
  if (event.detail === 0 && !('pointerType' in event)) return
  const button = event.currentTarget
  if (event.button !== 0 || button.closest('[data-motion="off"]') ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

  if (motion === 'settings') {
    const direction = button.getAttribute('aria-expanded') === 'true' ? -1 : 1
    play(button.querySelector('svg > path'), [
      { transform: 'rotate(0deg)' },
      { transform: `rotate(${direction * 210}deg)`, offset: .78 },
      { transform: `rotate(${direction * 180}deg)` },
    ], 460)
    play(button.querySelector('svg > circle'), [
      { transform: 'scale(1)' },
      { transform: 'scale(1.38)', offset: .47 },
      { transform: 'scale(1)' },
    ], 460)
    return
  }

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
    { transform: 'rotate(0deg) scale(1)', easing: 'ease-in-out' },
    { transform: 'rotate(78deg) scale(.79)', offset: .36, easing: ease },
    { transform: 'rotate(154deg) scale(1.24)', offset: .75 },
    { transform: 'rotate(144deg) scale(1)' },
  ] : [
    { transform: 'scale(1)' },
    { transform: 'rotate(-40deg) scale(.78)', offset: .4 },
    { transform: 'none' },
  ], adding ? 460 : 300)
  const fill = button.querySelector('.country-favorite-fill')
  if (adding) {
    play(fill, [
      { transform: 'scale(.32)', opacity: 0 },
      { transform: 'scale(.48)', opacity: 0, offset: .31 },
      { transform: 'scale(1)', opacity: 1, offset: .76 },
      { transform: 'none', opacity: 1 },
    ], 460)
  } else if (fill) running.get(fill)?.cancel()
}
