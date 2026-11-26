import assert from 'node:assert/strict'
import test from 'node:test'
import { readBackupPlaces } from '../src/countryBackup.ts'
import { favoriteChange, favoriteDate, savedPlaceRating } from '../src/favoritePlaces.ts'

const first = '2026-11-25T11:00:00.000Z'
const second = '2026-11-26T14:00:00.000Z'

test('favorite dates track only the transition into Favorites', () => {
  const original = { id: 'ca', name: '', country: 'Canada', lon: -100, lat: 55, note: 'Keep this note', category: 'Был', score: 9 }
  const favorite = { ...original, ...favoriteChange(undefined, true, first) }
  assert.equal(favoriteDate(favorite), Date.parse(first))
  assert.equal(favoriteChange(favorite, true, second).favoriteAddedAt, first)
  const removed = { ...favorite, ...favoriteChange(favorite, false, second) }
  const { favorite: removedFavorite, favoriteAddedAt, ...retained } = removed
  assert.equal(removedFavorite, false)
  assert.equal(favoriteAddedAt, undefined)
  assert.deepEqual(retained, original)
  assert.equal(favoriteChange(removed, true, second).favoriteAddedAt, second)
})

test('old Favorites keep unknown dates and only show a five when it was explicitly recorded', () => {
  assert.equal(favoriteDate({ favorite: true }), -Infinity)
  assert.equal(favoriteChange({ favorite: true }, true, first).favoriteAddedAt, undefined)
  assert.equal(savedPlaceRating({ score: 5 }), null)
  assert.equal(savedPlaceRating({ score: 5, scoreExplicit: true }), 5)
  assert.equal(savedPlaceRating({ score: 0 }), 0)
  assert.equal(savedPlaceRating({ score: 7.5 }), 7.5)
  assert.equal(savedPlaceRating({ score: 11 }), null)
})

test('country backups round trip favorite dates and explicit ratings', () => {
  const place = { id: 'ca', name: '', country: 'Canada', lon: -100, lat: 55, note: 'Canada', category: '', favorite: true, favoriteAddedAt: first, score: 5, scoreExplicit: true }
  const [restored] = readBackupPlaces(JSON.parse(JSON.stringify([place])))
  assert.equal(restored.favoriteAddedAt, first)
  assert.equal(savedPlaceRating(restored), 5)
  assert.equal(restored.note, place.note)
  const [legacy] = readBackupPlaces([{ ...place, favoriteAddedAt: undefined, scoreExplicit: undefined }])
  assert.equal(favoriteDate(legacy), -Infinity)
  assert.equal(savedPlaceRating(legacy), null)
})
