import assert from 'node:assert/strict'
import test from 'node:test'
import { createRatingColorScale, getRatingColor } from '../src/comparisonRatingColor.ts'

test('the rating palette distinguishes zero from an unrated cell', () => {
  assert.equal(getRatingColor(null), '#667684')
  assert.equal(getRatingColor(NaN), '#667684')
  assert.deepEqual([0, 3, 5, 7, 10].map(getRatingColor), [
    '#D78286', '#D7977E', '#D5BB78', '#85CBB3', '#8BDFB1',
  ])
})

test('ratings between anchors use a proportional mix of adjacent colors', () => {
  assert.deepEqual([1.5, 4, 6, 8.5].map(getRatingColor), [
    'color-mix(in srgb, #D78286, #D7977E 50%)',
    'color-mix(in srgb, #D7977E, #D5BB78 50%)',
    'color-mix(in srgb, #D5BB78, #85CBB3 50%)',
    'color-mix(in srgb, #85CBB3, #8BDFB1 50%)',
  ])
  assert.equal(getRatingColor(4.2), 'color-mix(in srgb, #D7977E, #D5BB78 60%)')
  assert.equal(getRatingColor(-1), getRatingColor(0))
  assert.equal(getRatingColor(11), getRatingColor(10))
})

test('the country card uses the shared palette at quarter-scale anchors', () => {
  const countryColor = createRatingColorScale([0, 2.5, 5, 7.5, 10])
  assert.equal(countryColor(2.5), getRatingColor(3))
  assert.equal(countryColor(7.5), getRatingColor(7))
  assert.equal(countryColor(8.75), 'color-mix(in srgb, #85CBB3, #8BDFB1 50%)')
})
