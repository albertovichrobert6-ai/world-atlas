const ratingColors = ['#D78286', '#D7977E', '#D5BB78', '#85CBB3', '#8BDFB1']
type ColorStops = readonly [0, number, number, number, 10]

export function createRatingColorScale(stops: ColorStops) {
  return (value: number | null): string => {
    if (value === null || !Number.isFinite(value)) return '#667684'

    const rating = Math.min(10, Math.max(0, value))
    const upperIndex = stops.findIndex(stop => rating <= stop)
    const upper = stops[upperIndex]
    if (rating === upper) return ratingColors[upperIndex]

    const lower = stops[upperIndex - 1]
    const upperWeight = (rating - lower) / (upper - lower) * 100
    return `color-mix(in srgb, ${ratingColors[upperIndex - 1]}, ${ratingColors[upperIndex]} ${Number(upperWeight.toFixed(2))}%)`
  }
}

export const getRatingColor = createRatingColorScale([0, 3, 5, 7, 10])
