import type { MouseEvent } from 'react'

type ControlMotion = 'favorite' | 'unfavorite' | 'settings'
export type Action = 'delete' | 'upload' | 'download'

const running = new WeakMap<Element, Animation>()
const ease = 'cubic-bezier(.23, 1, .32, 1)'

function play(element: Element | null, keyframes: Keyframe[], duration = 280) {
  if (!element) return
  running.get(element)?.cancel()
  running.set(element, element.animate(keyframes, { duration, easing: keyframes.some(frame => frame.easing) ? 'linear' : ease }))
}

export function controlMotionEnabled(element: Element) {
  const preference = element.closest<HTMLElement>('[data-control-motion]')?.dataset.controlMotion
  return preference === 'on' ||
    (preference !== 'off' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
}

export function animateAtlasControl(event: MouseEvent<HTMLButtonElement>, motion: ControlMotion) {
  const button = event.currentTarget
  if (event.button !== 0 || !controlMotionEnabled(button)) return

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

  const adding = motion === 'favorite'
  const star = button.querySelector('.atlas-favorite')
  const core = star?.querySelector('.atlas-favorite-core')
  if (!star || !core) return

  // Keep the current angle and size when the user reverses a turn.
  const matrix = new DOMMatrix(getComputedStyle(star).transform)
  const angle = Math.atan2(matrix.b, matrix.a) * 180 / Math.PI
  const residual = angle - Math.round(angle / 72) * 72
  const scale = Math.hypot(matrix.a, matrix.b)
  const direction = adding ? 1 : -1
  const pose = (degrees: number, size: number) => ({
    transform: `rotate(${direction * degrees}deg) scale(${size})`,
  })
  // The outline contracts first. The core overtakes it as the star rebounds.
  play(star, [
    { ...pose(direction * residual, scale), easing: 'cubic-bezier(.32,.44,.68,.86)' },
    { ...pose(80, .76), offset: .278, easing: 'cubic-bezier(.32,.31,.52,.76)' },
    { ...pose(110, .84), offset: .444, easing: 'cubic-bezier(.33,.4,.66,.82)' },
    { ...pose(132, 1.14), offset: .667, easing: 'cubic-bezier(.22,.56,.47,1)' },
    pose(144, 1),
  ], 600)
  const interrupted = running.get(core)?.playState === 'running'
  const style = getComputedStyle(core)
  const start = interrupted ? new DOMMatrix(style.transform).a : adding ? .04 : 1
  const opacity = interrupted ? Number(style.opacity) : adding ? 0 : 1
  play(core, [
    { transform: `scale(${start})`, opacity, easing: 'ease-out' },
    { transform: adding ? 'scale(.12)' : 'scale(1)', opacity: adding ? .1 : 1, offset: .28, easing: 'ease-in' },
    { transform: adding ? 'scale(.48)' : 'scale(.6)', opacity: .9, offset: .46, easing: 'ease-out' },
    { transform: adding ? 'scale(1.02)' : 'scale(.04)', opacity: adding ? 1 : 0, offset: .61 },
    { transform: adding ? 'scale(1)' : 'scale(.04)', opacity: adding ? 1 : 0 },
  ], 600)
}

// A file picker or confirmation can block painting immediately after a click.
// Start on approach, and replay on activation if that preview has finished.
export function bindActionMotion(icon: SVGSVGElement, motion: Action) {
  const button = icon.closest('button, a')
  if (!button) return
  const run = () => {
    if (button.matches(':disabled') || !controlMotionEnabled(button)) return
    if (icon.getAnimations({ subtree: true }).some(animation => animation.playState === 'running')) return
    animateAction(icon, motion)
  }
  button.addEventListener('pointerenter', run)
  button.addEventListener('click', run)
  return () => {
    button.removeEventListener('pointerenter', run)
    button.removeEventListener('click', run)
  }
}

function animateAction(icon: SVGSVGElement, motion: Action) {
  if (motion === 'delete') {
    play(icon.querySelector('.atlas-trash-lid'), [
      { transform: 'rotate(0deg)', easing: 'ease-out' },
      { transform: 'rotate(-41deg)', offset: .24, easing: 'ease-in-out' },
      { transform: 'rotate(-41deg)', offset: .63, easing: 'ease-in-out' },
      { transform: 'rotate(3deg)', offset: .86, easing: 'ease-out' },
      { transform: 'rotate(0deg)' },
    ], 860)
    play(icon.querySelector('.atlas-trash-piece'), [
      { opacity: 0, transform: 'translate(4px, -2px) scale(.5)', offset: .21, easing: 'ease-out' },
      { opacity: 1, transform: 'translate(2px, -1px)', offset: .34, easing: 'ease-in' },
      { opacity: 1, transform: 'translate(-2px, 5px)', offset: .54 },
      { opacity: 0, transform: 'translate(-3px, 8px) scale(.4)', offset: .63 },
    ], 860)
    return
  }

  if (motion === 'upload' || motion === 'download') {
    const direction = motion === 'upload' ? -1 : 1
    play(icon.querySelector('.atlas-transfer-arrow'), [
      { transform: 'translateY(0)', opacity: 1, easing: 'ease-in' },
      { transform: `translateY(${direction * 4}px)`, opacity: 1, offset: .21 },
      { transform: `translateY(${direction * 10}px)`, opacity: 0, offset: .4 },
      { transform: `translateY(${direction * -8}px)`, opacity: 0, offset: .5, easing: 'ease-out' },
      { transform: `translateY(${direction * 1.3}px)`, opacity: 1, offset: .82, easing: 'ease-out' },
      { transform: 'translateY(0)', opacity: 1 },
    ], 680)
    return
  }
}
