import assert from 'node:assert/strict'
import test from 'node:test'
import { compactCountryFactOrder } from '../src/countryFactLayout.ts'

function visibleRows(widths: number[], available: number, gap: number) {
  const rows: number[][] = []
  let occupied = 0
  for (const index of compactCountryFactOrder(widths, available, gap)) {
    if (!rows.length || occupied + gap + widths[index] > available) {
      rows.push([index])
      occupied = widths[index]
    } else {
      rows[rows.length - 1].push(index)
      occupied += gap + widths[index]
    }
  }
  return rows
}

test('packs short facts together when filling rows in order would leave one by itself', () => {
  const widths = [104, 154, 146, 118, 106]
  const rows = visibleRows(widths, 368, 5)
  assert.equal(rows.length, 2)
  assert.deepEqual(rows.flat().sort(), [0, 1, 2, 3, 4])
})

test('keeps the original order when it reaches the minimum row count', () => {
  assert.deepEqual(compactCountryFactOrder([104, 154, 146], 368, 5), [0, 1, 2])
  assert.deepEqual(visibleRows([120, 260, 90, 110], 260, 5), [[0, 2], [1], [3]])
  assert.deepEqual(compactCountryFactOrder([], 260, 5), [])
})
