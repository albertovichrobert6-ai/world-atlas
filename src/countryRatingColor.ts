// Half-point stops keep the warm, green and cool sections distinguishable.
// Each pair is tuned for dark and light card backgrounds respectively.
const gradient = [
  ['#ff7baf', '#a72258'],
  ['#ff789d', '#a9244d'],
  ['#ff7d8c', '#ad2845'],
  ['#ff8277', '#ae2d37'],
  ['#ff8b67', '#ad3827'],
  ['#ff975e', '#a7431a'],
  ['#ffa65b', '#9c4c0a'],
  ['#ffb65c', '#8e5502'],
  ['#ffc761', '#805a00'],
  ['#f9d65e', '#716100'],
  ['#e1df62', '#636700'],
  ['#c5e463', '#536c00'],
  ['#a4e86d', '#427103'],
  ['#85e87a', '#2c741d'],
  ['#61e38c', '#187436'],
  ['#48e0aa', '#077453'],
  ['#48dfc6', '#007369'],
  ['#52d9e8', '#006e80'],
  ['#65caff', '#12659d'],
  ['#93b7ff', '#4256a8'],
  ['#c9a6ff', '#6844a7'],
] as const

export function countryRatingColors(score: number): readonly [dark: string, light: string] {
  const position = Math.max(0, Math.min(10, Number.isFinite(score) ? score : 0)) * (gradient.length - 1) / 10
  const lower = Math.floor(position)
  const from = gradient[lower]
  if (lower === position) return from
  const to = gradient[lower + 1]
  const weight = ((position - lower) * 100).toFixed(2)
  return [
    `color-mix(in oklab, ${from[0]}, ${to[0]} ${weight}%)`,
    `color-mix(in oklab, ${from[1]}, ${to[1]} ${weight}%)`,
  ]
}
