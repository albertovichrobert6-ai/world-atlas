import assert from 'node:assert/strict'
import test from 'node:test'
import { atlasLinkPayload, createAtlasLink, decodeAtlasLink } from '../src/atlasLink'

test('atlas backup links keep the app address and round-trip Unicode data in the fragment', async () => {
  const address = new URL('https://example.com/atlas/?lang=ru')
  assert.equal(atlasLinkPayload(address), null)
  const backup = JSON.stringify({ places: [{ country: 'Япония', note: '京都 · 🇯🇵' }] })
  const link = new URL(await createAtlasLink(backup, address))
  assert.equal(link.origin, address.origin)
  assert.equal(link.pathname, address.pathname)
  assert.equal(link.search, address.search)
  const payload = atlasLinkPayload(link)
  assert.ok(payload)
  assert.match(payload, /^[\w-]+$/)
  assert.equal(await decodeAtlasLink(payload), backup)
})

test('atlas backup links reject invalid and oversized input', async () => {
  await assert.rejects(decodeAtlasLink('invalid$'))
  await assert.rejects(decodeAtlasLink('a'.repeat(32_769)))
  const tooLarge = 'a'.repeat(8 * 1024 * 1024 + 1)
  await assert.rejects(createAtlasLink(tooLarge, new URL('https://example.com')))
})
