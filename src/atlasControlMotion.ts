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
  const button = event.currentTarget
  if (event.button !== 0 || button.closest('[data-motion="off"]') ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

  if (motion === 'settings') {
    const direction = button.getAttribute('aria-expanded') === 'true' ? -1 : 1
    // Angular samples from the Settings turn. The last 10 degrees settle slowly.
    const gear = button.querySelector('svg > path')
    if (gear) {
      const current = new DOMMatrix(getComputedStyle(gear).transform)
      const angle = Math.atan2(current.b, current.a) * 180 / Math.PI
      const start = angle - Math.round(angle / 45) * 45
      const samples = [0, 2, 9, 19, 30, 43, 53, 63, 73, 82, 89, 94, 97, 99, 100, 101, 101, 100, 99, 98, 96, 95, 94, 92, 91, 90]
      play(gear, samples.map((degrees, i) => ({
        transform: `rotate(${direction * degrees + start * (1 - i / (samples.length - 1))}deg)`,
        easing: 'linear',
      })), 833)
    }
    return
  }

  if (motion === 'delete') {
    play(button.querySelector('.atlas-trash-lid'), [
      { transform: 'rotate(-12deg)', easing: 'ease-out' },
      { transform: 'rotate(-41deg)', offset: .3, easing: 'ease-in-out' },
      { transform: 'rotate(-38deg)', offset: .47, easing: 'ease-in-out' },
      { transform: 'none' },
    ], 530)
    play(button.querySelector('.atlas-trash-piece'), [
      { opacity: 0, transform: 'translate(5px, -5px)', easing: 'ease-out' },
      { opacity: 1, transform: 'translate(3px, -2px)', offset: .3, easing: 'ease-in' },
      { opacity: 1, transform: 'translate(-3px, 9px)', offset: .62 },
      { opacity: 0, transform: 'translate(-4px, 12px)' },
    ], 530)
    return
  }

  if (motion === 'upload' || motion === 'download') {
    const direction = motion === 'upload' ? -1 : 1
    play(button.querySelector('.atlas-transfer-arrow'), [
      { transform: 'none', opacity: 1, easing: 'ease-in' },
      { transform: `translateY(${direction * 9}px)`, opacity: 0, offset: .5 },
      { transform: `translateY(${direction * -6}px)`, opacity: 0, offset: .52, easing: ease },
      { transform: 'none', opacity: 1 },
    ], 520)
    return
  }

  const adding = motion === 'favorite'
  // One 30 fps sample per step. The star contracts before the fill grows.
  const angles = [0, 20, 37, 53, 67, 80, 91, 101, 110, 117, 123, 128, 132, 136, 139, 141, 142, 143, 144]
  const sizes = [1, .97, .89, .8, .76, .76, .77, .79, .84, .91, 1, 1.09, 1.14, 1.13, 1.09, 1.05, 1.02, 1.01, 1]
  play(button.querySelector('svg'), angles.map((angle, i) => ({
    transform: `rotate(${adding ? angle : -angle}deg) scale(${sizes[i]})`,
    easing: 'linear',
  })), 600)
  const fill = button.querySelector('.country-favorite-fill')
  if (!fill) return
  const frames = [
    { transform: 'scale(.01)', opacity: 0, offset: 0, easing: 'linear' },
    { transform: 'scale(.01)', opacity: 0, offset: .29 },
    { transform: 'scale(.34)', opacity: 1, offset: .4 },
    { transform: 'scale(1)', opacity: 1, offset: .61 },
    { transform: 'scale(1)', opacity: 1, offset: 1 },
  ]
  play(fill, adding ? frames : frames.reverse().map(frame => ({ ...frame, offset: 1 - frame.offset })), 600)
}
