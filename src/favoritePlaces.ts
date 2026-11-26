import { readPlaceAddedAt } from './placeAddedAt'

export type FavoriteFields = {
  favorite?: boolean
  favoriteAddedAt?: string | null
  scoreExplicit?: boolean | null
}

const LEGACY_DEFAULT_PLACE_RATING = 5

export function favoriteChange(place: FavoriteFields | undefined, favorite: boolean, now: string): FavoriteFields {
  return {
    favorite,
    favoriteAddedAt: favorite ? (place?.favorite ? place.favoriteAddedAt : now) : undefined,
  }
}

export function favoriteDate(place: FavoriteFields) {
  return readPlaceAddedAt(place.favoriteAddedAt)?.getTime() ?? -Infinity
}

export function savedPlaceRating(place: (FavoriteFields & { score: number }) | undefined): number | null {
  if (!place || !Number.isFinite(place.score) || place.score < 0 || place.score > 10) return null
  // Older records did not distinguish the initial five from an entered five.
  return (place.scoreExplicit ?? (place.score !== LEGACY_DEFAULT_PLACE_RATING)) ? place.score : null
}
