import { promisify } from 'node:util'
import { gunzip } from 'node:zlib'

const decompress = promisify(gunzip)
const maximumBytes = 128 * 1024 * 1024

export async function fetchSourceCsv(url: string, fetcher: typeof fetch) {
  const response = await fetcher(url, { signal: AbortSignal.timeout(90_000), headers: {
    'User-Agent': 'WorldAtlas/1.0 (public country statistics)',
  } })
  const host = new URL(url).hostname
  if (!response.ok || response.status === 206) throw new Error(`${host}: HTTP ${response.status}`)
  const body = Buffer.from(await response.arrayBuffer())
  if (!body.length || body.length > maximumBytes) throw new Error(`${host}: invalid CSV download size`)
  const data = body[0] === 0x1f && body[1] === 0x8b ? await decompress(body, { maxOutputLength: maximumBytes }) : body
  return { text: data.toString('utf8'), updatedAt: response.headers.get('last-modified') || undefined }
}

export function* csvRows(text: string, source: string): Generator<string[], void> {
  let row: string[] = [], field = '', quoted = false
  for (let index = text.charCodeAt(0) === 0xfeff ? 1 : 0; index < text.length; index++) {
    const character = text[index]
    if (character === '"') {
      if (quoted && text[index + 1] === '"') { field += '"'; index++ }
      else if (quoted) quoted = false
      else if (field.length === 0) quoted = true
      else throw new Error(`${source}: malformed quoted CSV field`)
    } else if (quoted) field += character
    else if (character === ',') { row.push(field); field = '' }
    else if (character === '\n') {
      row.push(field)
      if (row.some(value => value.trim() !== '')) yield row
      row = []
      field = ''
    } else if (character !== '\r') field += character
  }
  if (quoted) throw new Error(`${source}: unterminated CSV field`)
  row.push(field)
  if (row.some(value => value.trim() !== '')) yield row
}

export function* csvRecords<const Column extends string>(text: string, columns: readonly Column[], source: string): Generator<Record<Column, string>> {
  const rows = csvRows(text, source)
  const header = rows.next().value?.map(field => field.trim())
  if (!header || columns.some(column => header.indexOf(column) < 0 || header.indexOf(column) !== header.lastIndexOf(column))) {
    throw new Error(`${source}: unexpected CSV columns`)
  }
  const fields = columns.map(column => [column, header.indexOf(column)] as const)
  for (const row of rows) {
    if (row.length !== header.length) throw new Error(`${source}: CSV row does not match its schema`)
    yield Object.fromEntries(fields.map(([column, index]) => [column, row[index].trim()])) as Record<Column, string>
  }
}
