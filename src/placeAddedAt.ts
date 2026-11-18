export type PlaceAddition = { addedAt?: string | null; addedAtEstimated?: boolean }

export function readPlaceAddedAt(value: unknown): Date | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date : null
}

export function mergePlaceAdditionDates<T extends PlaceAddition & {id:string}>(local: T[], remote: T[]): T[] {
  const byId = new Map(remote.filter(place => readPlaceAddedAt(place.addedAt)).map(place => [place.id, place]))
  let changed = false
  const merged = local.map(place => {
    const saved = byId.get(place.id)
    if (!saved || readPlaceAddedAt(place.addedAt) && (!place.addedAtEstimated || saved.addedAtEstimated)) return place
    changed = true
    return {...place, addedAt:saved.addedAt, addedAtEstimated:!!saved.addedAtEstimated}
  })
  return changed ? merged : local
}
