import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import type { Pool } from 'pg'
import { createWorkspaceStorage, readWorkspaceRegistry, removeWorkspace, WORKSPACES_KEY, workspaceSummary, writeWorkspaceBackup } from '../src/workspaceModel.ts'
import { readBackupPlaces } from '../src/countryBackup.ts'
import { readCategorySettings } from '../src/categorySettings.ts'
import { deleteWorkspacePlaces, saveWorkspacePlaces } from '../src/workspaceSync.ts'
import { registerWorkspaces } from '../server/workspaces.ts'

const A='ws-11111111-1111-4111-8111-111111111111',B='ws-22222222-2222-4222-8222-222222222222'
class MemoryStorage implements Storage {
  values=new Map<string,string>()
  get length(){return this.values.size}
  key(index:number){return [...this.values.keys()][index]??null}
  getItem(key:string){return this.values.get(key)??null}
  setItem(key:string,value:string){this.values.set(key,value)}
  removeItem(key:string){this.values.delete(key)}
  clear(){this.values.clear()}
}

test('a country backup preserves empty tags, colors, and category assignments in the destination only', () => {
  const backend = new MemoryStorage()
  const source = createWorkspaceStorage(backend, 'main')
  const target = createWorkspaceStorage(backend, A)
  const other = createWorkspaceStorage(backend, B)
  const original = '{"places":[],"categories":["Original"]}'
  source.setItem('world-atlas-v1', original)
  other.setItem('world-atlas-v1', original)

  const places = readBackupPlaces([{
    id: 'ca', country: 'CA', lon: '-100', lat: '52', score: '8',
    category: 'Shortlist', favorite: true, note: 'Text', noteHtml: '<p>Text</p>',
  }])
  const tags = readCategorySettings({
    category: 'Shortlist',
    categories: ['Empty tag', 'Shortlist', 'Visited'],
    deletedCategories: ['Свои'],
    categoryColors: { 'Empty tag': '#123456', Shortlist: '#abcdef' },
  }, places)
  writeWorkspaceBackup(target, [['world-atlas-v1', JSON.stringify({ ...tags, places })]])
  const imported = JSON.parse(target.getItem('world-atlas-v1')!)
  assert.deepEqual(imported.categories.slice(0, 3), ['Empty tag', 'Shortlist', 'Был'])
  assert.equal(imported.categories.includes('Свои'), false)
  assert.equal(imported.categoryColors['Empty tag'], '#123456')
  assert.equal(imported.places[0].category, 'Shortlist')
  assert.equal(imported.places[0].lon, -100)
  assert.equal(imported.places[0].favorite, true)
  assert.equal(imported.places[0].noteHtml, '<p>Text</p>')
  assert.equal(source.getItem('world-atlas-v1'), original)
  assert.equal(other.getItem('world-atlas-v1'), original)
})

test('a quota error during import restores the original workspace entries', () => {
  const backend = new MemoryStorage()
  const target = createWorkspaceStorage(backend, A)
  target.setItem('world-atlas-v1', 'old data')
  target.setItem('world-atlas-note-pins', 'old pins')
  const setItem = target.setItem
  target.setItem = (key,value) => {
    if (value === 'oversized data') throw new DOMException('Full', 'QuotaExceededError')
    setItem(key,value)
  }
  assert.throws(() => writeWorkspaceBackup(target, [
    ['world-atlas-note-pins', 'new pins'],
    ['world-atlas-map-drawings', 'new drawings'],
    ['world-atlas-v1', 'oversized data'],
  ]), { name: 'QuotaExceededError' })
  assert.equal(target.getItem('world-atlas-note-pins'), 'old pins')
  assert.equal(target.getItem('world-atlas-map-drawings'), null)
  assert.equal(target.getItem('world-atlas-v1'), 'old data')
})

test('existing atlas migrates in place and new workspaces start with isolated storage',()=>{
  const backend=new MemoryStorage(),original=JSON.stringify({places:[{id:'country',name:'',country:'France',category:'Visited',note:'Original note',favorite:true}],language:'en'})
  backend.setItem('world-atlas-v1',original);backend.setItem('world-atlas-comparison-v1','{"users":{"FR":{"health":8}}}')
  const registry=readWorkspaceRegistry(backend)
  assert.equal(registry.activeId,'main');assert.equal(registry.items.length,1)
  assert.equal(backend.getItem('world-atlas-v1'),original,'migration preserves the original bytes')
  const main=createWorkspaceStorage(backend,'main'),a=createWorkspaceStorage(backend,A),b=createWorkspaceStorage(backend,B)
  for(const key of ['world-atlas-v1','world-atlas-comparison-v1','world-atlas-graph-settings','world-atlas-chart-settings','world-atlas-map-layers','world-atlas-record-selection']){
    assert.equal(a.getItem(key),null,'new workspace does not inherit '+key)
    a.setItem(key,'workspace A');b.setItem(key,'workspace B')
    assert.equal(a.getItem(key),'workspace A');assert.equal(b.getItem(key),'workspace B')
  }
  assert.equal(main.getItem('world-atlas-v1'),original)
  assert.deepEqual(workspaceSummary(main),{places:1,favorites:1,notes:1})
})

test('workspace counts tagged countries separately from country notes and favorites',()=>{
  const backend=new MemoryStorage()
  backend.setItem('world-atlas-v1',JSON.stringify({places:[
    {name:'France',country:'France',category:'Visited'},
    {name:'',country:'Germany',category:'',note:'Country note',favorite:true},
    {name:'',country:'Greenland',category:'Considering'},
    {name:'Paris',country:'France',category:'Visited',note:'Legacy city note',favorite:true},
    {name:'',country:'',category:'Visited'},
    null,
  ]}))
  assert.deepEqual(workspaceSummary(backend),{places:2,favorites:1,notes:1})
})

test('deletion switches to a remaining workspace and late editor writes cannot resurrect it',()=>{
  const backend=new MemoryStorage(),registry={...readWorkspaceRegistry(backend),activeId:A,items:[...readWorkspaceRegistry(backend).items,{id:A,name:'Trip',createdAt:''},{id:B,name:'Home',createdAt:''}]}
  backend.setItem(WORKSPACES_KEY,JSON.stringify(registry))
  const a=createWorkspaceStorage(backend,A),b=createWorkspaceStorage(backend,B),main=createWorkspaceStorage(backend,'main')
  a.setItem('world-atlas-v1','A');b.setItem('world-atlas-v1','B');main.setItem('world-atlas-v1','Original')
  const next=removeWorkspace(registry,A);backend.setItem(WORKSPACES_KEY,JSON.stringify(next));a.clear()
  assert.equal(next.activeId,B);assert.equal(readWorkspaceRegistry(backend).items.length,2)
  a.setItem('world-atlas-v1','late audio save');assert.equal(a.getItem('world-atlas-v1'),null)
  assert.equal(b.getItem('world-atlas-v1'),'B');assert.equal(main.getItem('world-atlas-v1'),'Original')
  const withoutMain=removeWorkspace(next,'main');backend.setItem(WORKSPACES_KEY,JSON.stringify(withoutMain));main.clear()
  assert.equal(b.getItem('world-atlas-v1'),'B');assert.equal(backend.getItem(WORKSPACES_KEY),JSON.stringify(withoutMain))
  assert.equal(removeWorkspace(withoutMain,B),withoutMain,'last workspace cannot be deleted')
})

test('HTTP storage separates identical country ids, preserves notes/favorites, and rejects late writes to deleted workspaces',async()=>{
  const rows=new Map<string,{places:unknown[];deleted:boolean}>(),legacyWrites:string[]=[]
  const query=async(sql:string,args:unknown[]=[])=>{
    const id=String(args[0])
    if(sql.startsWith('SELECT'))return {rows:rows.has(id)?[rows.get(id)]:[]}
    if(sql.includes('VALUES($1,$2::jsonb)')){
      if(rows.get(id)?.deleted)return {rows:[]}
      rows.set(id,{places:JSON.parse(String(args[1])),deleted:false});return {rows:[{workspace_id:id}]}
    }
    if(sql.includes("VALUES($1,'[]',true)"))rows.set(id,{places:[],deleted:true})
    if(sql==='DELETE FROM places')legacyWrites.push(sql)
    return {rows:[]}
  }
  const pool={query,connect:async()=>({query,release(){}})} as unknown as Pool
  const app=express();app.use(express.json());registerWorkspaces(app,pool)
  const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve))
  const address=server.address();if(!address||typeof address==='string')throw new Error('No test port')
  const base=`http://127.0.0.1:${address.port}/api/workspaces`
  const place={id:'same-country',name:'',country:'FR',lon:2,lat:46,category:'Visited',favorite:true,note:'A',noteTitle:'Paris',noteHtml:'<p>A</p>',score:8.5}
  const put=(id:string,places:unknown[])=>fetch(`${base}/${id}/places`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({places})})
  try{
    assert.deepEqual(await fetch(`${base}/${A}/places`).then(r=>r.json()),[])
    assert.equal((await put(A,[place])).status,200)
    assert.equal((await put(B,[{...place,note:'B',favorite:false,score:3}])).status,200)
    assert.deepEqual(await fetch(`${base}/${A}/places`).then(r=>r.json()),[place])
    assert.equal((await fetch(`${base}/${B}/places`).then(r=>r.json()))[0].score,3)
    assert.equal((await fetch(`${base}/${A}`,{method:'DELETE'})).status,200)
    assert.equal((await put(A,[place])).status,410)
    assert.equal((await fetch(`${base}/${A}/places`)).status,410)
    assert.equal((await fetch(`${base}/${B}/places`).then(r=>r.json()))[0].note,'B')
    assert.equal(legacyWrites.length,0,'other workspaces never write or delete the original atlas')
    assert.equal((await put('main',[place])).status,400)
    assert.equal((await put('invalid',[place])).status,400)
    assert.equal((await put(B,[{name:'bad'}])).status,400)
  }finally{await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()))}
})

test('save queues preserve workspace identity during rapid switching and deletion waits for in-flight writes',async()=>{
  const original=globalThis.fetch,calls:{url:string;body:string;resolve:(response:Response)=>void}[]=[]
  globalThis.fetch=((url:unknown,init?:RequestInit)=>new Promise<Response>(resolve=>{calls.push({url:String(url),body:String(init?.body??''),resolve})})) as typeof fetch
  const turn=()=>new Promise<void>(resolve=>setImmediate(resolve))
  try{
    const first=saveWorkspacePlaces(A,[{note:'first'}]),latest=saveWorkspacePlaces(A,[{note:'latest'}]),other=saveWorkspacePlaces(B,[{note:'other'}])
    await turn();assert.equal(calls.length,2,'different workspaces may save independently')
    assert.ok(calls[0].url.includes(A));assert.ok(calls[1].url.includes(B))
    calls[1].resolve(new Response('{}'));await other
    calls[0].resolve(new Response('{}'));await first;await turn()
    assert.equal(calls.length,3);assert.ok(calls[2].url.includes(A));assert.equal(JSON.parse(calls[2].body).places[0].note,'latest')
    const removal=deleteWorkspacePlaces(A);await turn();assert.equal(calls.length,3,'delete waits for the last write')
    calls[2].resolve(new Response('{}'));await latest;await turn()
    assert.equal(calls.length,4);assert.ok(calls[3].url.endsWith(A))
    calls[3].resolve(new Response('{}'));await removal
    await saveWorkspacePlaces(A,[{note:'late callback'}]);assert.equal(calls.length,4,'removed workspace rejects late saves')
  }finally{globalThis.fetch=original}
})

test('import keeps an explicitly unmarked country without restoring the default tag', () => {
  const [place] = readBackupPlaces([{
    id: 'ca', country: 'CA', lon: -100, lat: 52, score: 8,
    category: '', favorite: true, note: 'Saved note',
  }])
  const settings = readCategorySettings({ deletedCategories: ['Рассматриваю'] }, [place])
  assert.equal(place.category, '')
  assert.equal(place.favorite, true)
  assert.equal(place.score, 8)
  assert.equal(place.note, 'Saved note')
  assert.equal(settings.categories.includes('Рассматриваю'), false)
})
