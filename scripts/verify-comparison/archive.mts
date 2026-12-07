import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gzipSync, gunzipSync } from 'node:zlib'

export const sha256 = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')

type Receipt = {
  method: string
  url: string
  body: string
  headers: Record<string, string>
  sha256: string
  fetchedAt: string
  status?: number
}

export async function publisherArchive(directory: string, replay: boolean) {
  await mkdir(directory, { recursive: true })
  const WallDate = Date
  const receipts = new Map<string, Receipt>()
  const requests = new Map<string, Promise<{ data: Buffer; receipt: Receipt }>>()
  const recordedFetch: typeof fetch = async (input, init) => {
    const url = String(input)
    const method = init?.method || 'GET'
    const body = String(init?.body || '')
    const id = sha256(JSON.stringify([method, url, body]))
    async function record() {
      const metaFile = join(directory, id + '.json')
      const file = join(directory, id + '.gz')
      try {
        const receipt: Receipt = JSON.parse(await readFile(metaFile, 'utf8'))
        const data = gunzipSync(await readFile(file))
        if (receipt.url !== url || receipt.method !== method || receipt.body !== body || sha256(data) !== receipt.sha256) {
          throw new Error('Release checksum or request mismatch for ' + url)
        }
        return { data, receipt }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
      if (replay) throw new Error('Request absent from the archived release: ' + url)
      const response = await fetch(input, init)
      if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
      const data = Buffer.from(await response.arrayBuffer())
      const receipt: Receipt = { method, url, body, status: response.status, headers: Object.fromEntries(response.headers),
        sha256: sha256(data), fetchedAt: new WallDate().toISOString() }
      await writeFile(file, gzipSync(data, { level: 1 }))
      await writeFile(metaFile, JSON.stringify(receipt))
      return { data, receipt }
    }
    const pending = requests.get(id) ?? record()
    requests.set(id, pending)
    try {
      const { data, receipt } = await pending
      receipts.set(id, receipt)
      return new Response(new Uint8Array(data), { status: receipt.status || 200, headers: receipt.headers })
    } finally { if (requests.get(id) === pending) requests.delete(id) }
  }
  return { fetch: recordedFetch, receipts }
}
