import type { MouseEvent, PointerEvent } from 'react'

type ControlMotion = 'favorite' | 'unfavorite' | 'delete' | 'upload' | 'download'

const frames: Record<ControlMotion, Keyframe[]> = {
  favorite: [
    { transform: 'scale(.88) rotate(-12deg)' },
    { transform: 'scale(1.24) rotate(8deg)', offset: .62 },
    { transform: 'none' },
  ],
  unfavorite: [
    { transform: 'scale(1.07)' },
    { transform: 'scale(.88) rotate(-8deg)', offset: .48 },
    { transform: 'none' },
  ],
  delete: [
    { transform: 'none' },
    { transform: 'translateY(-2px) rotate(-12deg)', offset: .52 },
    { transform: 'none' },
  ],
  upload: [
    { transform: 'none' },
    { transform: 'translateY(-3px)', offset: .58 },
    { transform: 'none' },
  ],
  download: [
    { transform: 'none' },
    { transform: 'translateY(3px)', offset: .58 },
    { transform: 'none' },
  ],
}

const running = new WeakMap<Element, Animation>()
const ease = 'cubic-bezier(.23, 1, .32, 1)'

function play(element: Element, keyframes: Keyframe[]) {
  running.get(element)?.cancel()
  running.set(element, element.animate(keyframes, { duration: 280, easing: ease }))
}

export function animateAtlasControl(event: MouseEvent<HTMLButtonElement> | PointerEvent<HTMLButtonElement>, motion: ControlMotion) {
  if (event.detail === 0 && !('pointerType' in event)) return
  if (event.button !== 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const button = event.currentTarget
  const icon = button.querySelector('svg')
  if (icon) play(icon, frames[motion])
  const rays = button.querySelector('.country-favorite-rays')
  if (motion === 'favorite' && rays) {
    play(rays, [
      { opacity: 0, transform: 'scale(.68)' },
      { opacity: .9, transform: 'scale(1)', offset: .36 },
      { opacity: 0, transform: 'scale(1.24)' },
    ])
  } else if (rays) running.get(rays)?.cancel()
}
