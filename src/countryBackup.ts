import type { Place } from './App'
import { normalizePlaceCategory } from './categorySettings'
import { inlineLegacyNoteTitle } from './countryNotes'
import { readPlaceAddedAt } from './placeAddedAt'

function backupNumber(value: unknown) {
  return typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN
}

export function readBackupPlaces(value: unknown): Place[] {
  if (!Array.isArray(value)) throw new Error('Invalid country list')
  const ids = new Set<string>()
  const existingIds = new Set(value.map(place => place?.id))
  return value.map((place, index) => {
    const name = typeof place?.name === 'string' ? place.name : ''
    const country = typeof place?.country === 'string' ? place.country : ''
    const lon = backupNumber(place?.lon), lat = backupNumber(place?.lat)
    if ((!name.trim() && !country.trim()) || !Number.isFinite(lon) || !Number.isFinite(lat)) throw new Error('Invalid country')
    let id = typeof place.id === 'string' && place.id.trim() ? place.id : ''
    if (!id) {
      id = `backup-place-${index}`
      while (existingIds.has(id)) id += '-'
    }
    if (ids.has(id)) throw new Error('Duplicate place ID')
    ids.add(id)
    const score = backupNumber(place.score)
    const normalized = inlineLegacyNoteTitle({
      ...place, id, name, country, lon, lat,
      score: Number.isFinite(score) ? score : 5,
      category: normalizePlaceCategory(place.category),
      favorite: place.favorite === true,
      favoriteAddedAt: place.favorite === true ? readPlaceAddedAt(place.favoriteAddedAt)?.toISOString() : undefined,
      scoreExplicit: Number.isFinite(score) && typeof place.scoreExplicit === 'boolean' ? place.scoreExplicit : undefined,
      note: typeof place.note === 'string' ? place.note : '',
      noteHtml: typeof place.noteHtml === 'string' ? place.noteHtml : '',
    })
    return { ...normalized, noteHtml: normalized.noteHtml ?? '', noteTitle: '' }
  })
}
