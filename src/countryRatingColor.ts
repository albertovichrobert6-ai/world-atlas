// One color per whole point. Fractional scores blend between adjacent colors.
const gradient = [
  ['#ef687c', '#b52d49'],
  ['#f26b64', '#b73533'],
  ['#f57c52', '#b63e20'],
  ['#f89548', '#aa4d12'],
  ['#efad43', '#956006'],
  ['#d6bd4e', '#796507'],
  ['#a8c85b', '#607420'],
  ['#7bd071', '#387931'],
  ['#56d38f', '#187747'],
  ['#4ed5b5', '#087967'],
  ['#57d6dc', '#087681'],
] as const

export function countryRatingColors(score: number): readonly [dark: string, light: string] {
  const clamped = Math.max(0, Math.min(10, Number.isFinite(score) ? score : 0))
  const lower = Math.floor(clamped)
  const from = gradient[lower]
  if (lower === clamped) return from
  const to = gradient[lower + 1]
  const weight = ((clamped - lower) * 100).toFixed(2)
  return [
    `color-mix(in oklab, ${from[0]}, ${to[0]} ${weight}%)`,
    `color-mix(in oklab, ${from[1]}, ${to[1]} ${weight}%)`,
  ]
}
