import test from 'node:test'
import assert from 'node:assert/strict'
import { hasPlaceNote, inlineLegacyNoteTitle, noteExcerpt } from '../src/countryNotes.ts'

test('legacy note titles become ordinary editable text without losing formatted body',()=>{
  const old={note:'Body text',noteHtml:'<p><em>Body text</em></p>',noteTitle:'Trip <ideas>'}
  const next=inlineLegacyNoteTitle(old)
  assert.deepEqual(next,{note:'Trip <ideas>\n\nBody text',noteHtml:'<p>Trip &lt;ideas&gt;</p><p><em>Body text</em></p>',noteTitle:undefined})
  assert.equal(old.noteTitle,'Trip <ideas>')
  assert.equal(hasPlaceNote(next),true)
  assert.equal(noteExcerpt(next.note),'Trip <ideas> Body text')
  assert.deepEqual(inlineLegacyNoteTitle(next),next)
})

test('title-only notes survive migration and an existing first line is not repeated',()=>{
  assert.equal(inlineLegacyNoteTitle({note:'',noteTitle:'Only title'}).note,'Only title')
  assert.equal(inlineLegacyNoteTitle({note:'Only title\n\nBody',noteTitle:'Only title'}).note,'Only title\n\nBody')
  assert.equal(inlineLegacyNoteTitle({note:'Plain note'}).note,'Plain note')
})
