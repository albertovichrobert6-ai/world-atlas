import assert from 'node:assert/strict'
import test from 'node:test'
import { importAtlasBackup, readAtlasBackup } from '../src/atlasBackup'
import { createWorkspaceStorage, readWorkspaceRegistry, WORKSPACES_KEY } from '../src/workspaceModel'

class MemoryStorage implements Storage {
  values = new Map<string,string>()
  failOnRegistry = false
  get length(){return this.values.size}
  clear(){ this.values.clear() }
  getItem(key:string){return this.values.get(key)??null}
  key(index:number){return [...this.values.keys()][index]??null}
  removeItem(key:string){this.values.delete(key)}
  setItem(key:string,value:string){
    if (this.failOnRegistry && key === WORKSPACES_KEY) throw new Error('Quota exhausted')
    this.values.set(key,value)
  }
}

const previous = '{"places":[{"id":"old","name":"Old","lon":1,"lat":2}]}'
const places = '{"places":[{"id":"qa","name":"Canada","lon":-100,"lat":52,"score":8,"note":"Saved"}]}'
const scores = '{"countries":[{"code":"CA"}],"users":{"CA":{"health":9}}}'
const source = {
  type:'world-atlas-full-backup',version:1,active:1,
  workspaces:[
    {name:'First',entries:{'world-atlas-v1':places}},
    {name:'Compare',entries:{'world-atlas-comparison-v1':scores}},
  ],
}

test('a complete backup restores each workspace, its selected tab and its stored ratings into separate keys',async()=>{
  const storage=new MemoryStorage()
  storage.setItem('world-atlas-v1',previous)
  await importAtlasBackup(storage,readAtlasBackup(JSON.stringify(source)))
  const registry=readWorkspaceRegistry(storage)
  assert.equal(registry.items.length,2)
  assert.equal(registry.activeId,registry.items[1].id)
  assert.equal(createWorkspaceStorage(storage,registry.items[0].id).getItem('world-atlas-v1'),places)
  assert.equal(createWorkspaceStorage(storage,registry.activeId).getItem('world-atlas-comparison-v1'),scores)
  assert.equal(storage.getItem('world-atlas-v1'),previous)
})

test('a failed registry write preserves the live atlas and removes the staged keys',async()=>{
  const storage=new MemoryStorage()
  storage.setItem('world-atlas-v1',previous)
  storage.failOnRegistry=true
  await assert.rejects(importAtlasBackup(storage,readAtlasBackup(JSON.stringify(source))),/Quota exhausted/)
  assert.deepEqual([...storage.values],[['world-atlas-v1',previous]])
})

test('unexpected versions and unrelated storage keys are rejected before importing',()=>{
  assert.throws(()=>readAtlasBackup(JSON.stringify({...source,version:2})))
  assert.throws(()=>readAtlasBackup(JSON.stringify({...source,workspaces:[{name:'Invalid',entries:{token:'data'}}]})))
})
