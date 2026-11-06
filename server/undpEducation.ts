import type { IndicatorSeries, Observation } from './comparisonIndicators.ts'

export const UNDP_DOCUMENTATION_URL = 'https://hdr.undp.org/data-center/documentation-and-downloads'
const COUNTRY_METADATA_URL = 'https://api.worldbank.org/v2/country?format=json&per_page=400'
const csvFile = /(?:HDR\d{2,4}_)?Composite_indices_complete_time_series\.csv$/i

function officialCsvUrl(value: string): URL | null {
  try {
    const url = new URL(value.replace(/&amp;/g, '&'), UNDP_DOCUMENTATION_URL)
    return url.protocol === 'https:' && url.hostname === 'hdr.undp.org' && !url.port && !url.username && !url.password &&
      /^\/(?:sites\/default\/files|system\/files)\//.test(url.pathname) && csvFile.test(url.pathname) ? url : null
  } catch { return null }
}

/** Discover each release from the publisher rather than silently retaining a fixed report URL. */
export function discoverUndpEducationUrl(html: string): string {
  const urls = [...html.matchAll(/\bhref\s*=\s*["']([^"']+)["']/gi)]
    .map(match => officialCsvUrl(match[1])).filter((url): url is URL => url !== null)
  const releaseYear = (url: URL) => Number(url.pathname.match(/\/(\d{4})_HDR\//i)?.[1] || url.pathname.match(/HDR(\d{4})_/i)?.[1] || `20${url.pathname.match(/HDR(\d{2})_/i)?.[1] || '00'}`)
  urls.sort((a,b) => releaseYear(b) - releaseYear(a))
  if (!urls.length) throw new Error('UNDP: current official education CSV link was not found')
  return urls[0].href
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], field = '', quoted = false
  const finishRow = () => { row.push(field); if (row.some(value => value.trim() !== '')) rows.push(row); row=[];field='' }
  for (let index=0;index<text.length;index++) {
    const character = text[index]
    if (character === '"') {
      if (quoted && text[index+1] === '"') { field+='"';index++ }
      else if (quoted) quoted=false
      else if (field.length===0) quoted=true
      else throw new Error('UNDP: malformed quoted CSV field')
    } else if (quoted) field+=character
    else if (character===',') { row.push(field);field='' }
    else if (character==='\n') finishRow()
    else if (character!=='\r') field+=character
  }
  if (quoted) throw new Error('UNDP: unterminated CSV field')
  if (field!==''||row.length) finishRow()
  return rows
}

/** Only total/both-sex MYS/EYS columns qualify; sex-specific rows and aggregates never fill gaps. */
export function parseUndpEducationCsv(text: string, iso3To2: Map<string,string>, validCodes: Set<string>, currentYear: number, loadedAt = new Date().toISOString(), sourceUpdatedAt?: string): Map<string,IndicatorSeries> {
  const rows=parseCsv(text.replace(/^\uFEFF/,'')), header=rows.shift()?.map(value=>value.trim())
  if (!header || !header.includes('iso3')) throw new Error('UNDP: education CSV lacks ISO3 country column')
  const isoIndex=header.indexOf('iso3')
  const columns=header.flatMap((name,index)=>{
    const match=name.match(/^(mys|eys)_(\d{4})$/)
    const year=Number(match?.[2])
    return match&&year<=currentYear&&year>=currentYear-8 ? [{index,year,key:match[1]==='mys'?'meanSchooling':'expectedSchooling'}] : []
  })
  if (!['meanSchooling','expectedSchooling'].every(key=>columns.some(column=>column.key===key))) throw new Error('UNDP: no recent both-sex education columns')
  const result=new Map<string,IndicatorSeries>(['meanSchooling','expectedSchooling'].map(key=>[key,{values:new Map<string,Observation>(),history:new Map<string,Observation[]>(),loadedAt,sourceUpdatedAt}]))
  const seen=new Set<string>()
  for (const row of rows) {
    if (row.length!==header.length) throw new Error('UNDP: education CSV row does not match its schema')
    const code=iso3To2.get(row[isoIndex].trim().toUpperCase())
    if (!code||!validCodes.has(code)) continue
    if (seen.has(code)) throw new Error(`UNDP: duplicate country ${code}`)
    seen.add(code)
    for (const {index,year,key} of columns) {
      const raw=row[index].trim(), value=Number(raw)
      if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw)||!Number.isFinite(value)||value<0||value>40) continue
      const series=result.get(key)!
      const observations=series.history!.get(code)||[]
      observations.push({value,year});series.history!.set(code,observations)
    }
  }
  for (const series of result.values()) {
    for (const [code,observations] of series.history!) { observations.sort((a,b)=>b.year-a.year);series.values.set(code,observations[0]) }
    if (!series.values.size) throw new Error('UNDP: no valid recent education observations')
  }
  return result
}

async function readSource(url: string, fetchImpl: typeof fetch, maxBytes: number): Promise<{text:string;lastModified?:string}> {
  const response=await fetchImpl(url,{signal:AbortSignal.timeout(45_000),redirect:'error',headers:{'User-Agent':'WorldAtlas/1.0 (country comparison data)',Accept:'text/html,text/csv,application/json'}})
  if (!response.ok) throw new Error(`UNDP source HTTP ${response.status}`)
  if (Number(response.headers.get('content-length'))>maxBytes) { await response.body?.cancel();throw new Error('UNDP source exceeds size limit') }
  if (!response.body) throw new Error('UNDP source is empty')
  const reader=response.body.getReader(), chunks:Uint8Array[]=[]
  let size=0
  try {
    for (;;) {
      const chunk=await reader.read()
      if (chunk.done) break
      size+=chunk.value.byteLength
      if (size>maxBytes) { await reader.cancel();throw new Error('UNDP source exceeds size limit') }
      chunks.push(chunk.value)
    }
  } finally { reader.releaseLock() }
  const bytes=new Uint8Array(size)
  let offset=0
  for (const chunk of chunks) { bytes.set(chunk,offset);offset+=chunk.byteLength }
  const date=response.headers.get('last-modified')
  let text:string
  try { text=new TextDecoder('utf-8',{fatal:true}).decode(bytes) }
  catch (error) {
    // HDR25 is an Excel/Windows-1252 CSV (e.g. Côte d'Ivoire), without a charset header.
    // Permit that encoding only for the allowlisted publisher CSV, never JSON/HTML responses.
    if (!officialCsvUrl(url)) throw error
    text=new TextDecoder('windows-1252').decode(bytes)
  }
  return {text,lastModified:date&&Number.isFinite(Date.parse(date))?new Date(date).toISOString():undefined}
}

export async function fetchUndpEducation(fetchImpl: typeof fetch, validCodes: Set<string>, currentYear: number): Promise<Map<string,IndicatorSeries>> {
  const [documentation,countries]=await Promise.all([
    readSource(UNDP_DOCUMENTATION_URL,fetchImpl,2_000_000),readSource(COUNTRY_METADATA_URL,fetchImpl,1_000_000),
  ])
  const url=discoverUndpEducationUrl(documentation.text)
  const payload=JSON.parse(countries.text) as [{pages?:number},Array<{id?:string;iso2Code?:string;region?:{id?:string}}>]
  if (!Array.isArray(payload)||!payload[0]||!Array.isArray(payload[1])||(payload[0].pages||1)>1) throw new Error('UNDP: incomplete country-code metadata')
  const iso3To2=new Map<string,string>()
  for (const country of payload[1]) {
    const iso3=country.id?.toUpperCase(), iso2=country.iso2Code?.toUpperCase()
    if (iso3&&/^[A-Z]{3}$/.test(iso3)&&iso2&&validCodes.has(iso2)&&country.region?.id&&country.region.id!=='NA') iso3To2.set(iso3,iso2)
  }
  if (!iso3To2.size) throw new Error('UNDP: no valid country-code metadata')
  const csv=await readSource(url,fetchImpl,8_000_000)
  return parseUndpEducationCsv(csv.text,iso3To2,validCodes,currentYear,new Date().toISOString(),csv.lastModified)
}
