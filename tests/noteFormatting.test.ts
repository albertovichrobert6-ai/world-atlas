import test from 'node:test'
import assert from 'node:assert/strict'
import { safeNoteImage, safeNoteLink } from '../src/noteFormatting.ts'

test('note links accept usable web, mail, telephone and anchor targets while rejecting executable and credential URLs',()=>{
  for(const url of ['https://example.com/travel?q=Вена','http://example.com','mailto:travel@example.com','tel:+4312345','#budget'])assert.equal(safeNoteLink(url),true,url)
  for(const url of ['javascript:alert(1)','java\nscript:alert(1)','data:text/html,<script>alert(1)</script>','file:///C:/Users','https://name:password@example.com','//example.com','not a URL'])assert.equal(safeNoteLink(url),false,url)
})

test('embedded note images allow bounded raster data only and cannot introduce HTML or SVG payloads',()=>{
  assert.equal(safeNoteImage('https://example.com/photo.jpg'),true)
  assert.equal(safeNoteImage('data:image/png;base64,aGVsbG8='),true)
  for(const url of ['data:image/svg+xml;base64,PHN2Zz4=','data:text/html;base64,PGgxPg==','javascript:alert(1)','file:///C:/photo.png','https://name:password@example.com/photo.jpg'])assert.equal(safeNoteImage(url),false)
  assert.equal(safeNoteImage('data:image/png;base64,'+'A'.repeat(1_300_000)),false)
})
