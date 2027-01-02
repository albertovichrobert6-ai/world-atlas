const prefix = '#atlas-backup='
const maxEncodedLength = 32_768
const maxBackupBytes = 8 * 1024 * 1024

export function atlasLinkPayload(url: URL) {
  return url.hash.startsWith(prefix) ? url.hash.slice(prefix.length) : null
}

export async function createAtlasLink(text: string, address: URL) {
  const blob = new Blob([text])
  if (blob.size > maxBackupBytes) throw new Error('Backup too large for a link')
  const compressed = blob.stream().pipeThrough(new CompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(compressed).arrayBuffer())
  if (Math.ceil(bytes.length / 3) * 4 > maxEncodedLength) throw new Error('Link too long')
  const payload = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const url = new URL(address)
  url.hash = prefix + payload
  return url.href
}

export async function decodeAtlasLink(payload: string) {
  if (payload.length > maxEncodedLength || !/^[\w-]+$/.test(payload)) throw new Error('Invalid atlas link')
  const bytes = Uint8Array.from(atob(payload.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0))
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let length = 0
  let text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return text + decoder.decode()
      length += value.byteLength
      if (length > maxBackupBytes) throw new Error('Backup too large')
      text += decoder.decode(value, { stream: true })
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}
