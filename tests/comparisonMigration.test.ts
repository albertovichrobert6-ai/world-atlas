import test from 'node:test'
import assert from 'node:assert/strict'
import { migrateComparisonCatalog } from '../src/comparisonMigration.ts'
import { COMPARISON_CATALOG_VERSION, type CriterionGroup } from '../src/comparisonModel.ts'

const item=(id:string,groupId:string,label:string,labelEn:string)=>({id,groupId,label,labelEn,source:'Old source',sourceEn:'Old source'})
const oldGroups:CriterionGroup[]=[
  {id:'safety_law',title:'Безопасность и право',titleEn:'Safety and law',criteria:[item('crime','safety_law','Криминал','Crime'),item('law','safety_law','Верховенство права','Rule of law')]},
  {id:'money_work',title:'Деньги и работа',titleEn:'Money and work',criteria:[item('salary','money_work','Доход на душу населения','Income per person'),item('work','money_work','Безработица','Unemployment')]},
  {id:'health_env',title:'Здоровье и среда',titleEn:'Health and environment',criteria:[item('infrastructure','health_env','Электричество и интернет','Electricity and internet')]},
  {id:'people_leisure',title:'Люди и досуг',titleEn:'People and leisure',criteria:[item('circle','people_leisure','Круг общения','Social circle')]},
]

test('the old stock catalog is replaced once with thirty connected criteria and no renamed-meaning score transfers',()=>{
  const result=migrateComparisonCatalog({groups:oldGroups,users:{AT:{infrastructure:{value:8,note:'My old combined rating',updatedAt:'now'},crime:{value:3,updatedAt:'now'}}}})
  assert.equal(result.catalogVersion,COMPARISON_CATALOG_VERSION)
  assert.equal(result.groups.flatMap(group=>group.criteria).filter(criterion=>!criterion.personalOnly).length,30)
  const retained=result.groups.find(group=>group.id==='health')!.criteria.find(criterion=>criterion.id==='infrastructure')!
  assert.equal(retained.personalOnly,true)
  assert.equal(result.users.AT.infrastructure.note,'My old combined rating')
  assert.equal(result.users.AT.electricity,undefined)
  assert.equal(result.groups.find(group=>group.id==='institutions')!.criteria.find(criterion=>criterion.id==='crime')!.label,'Умышленные убийства')
  assert.ok(!result.groups.some(group=>group.id==='people_leisure'))
  assert.deepEqual(migrateComparisonCatalog(result),result)
})

test('custom names, sections, criteria and explicitly moved built-ins survive the upgrade',()=>{
  const groups=structuredClone(oldGroups)
  groups[0].title='Мои институты'
  groups[0].criteria[1].label='Мой закон'
  const crime=groups[0].criteria.shift()!
  groups[1].criteria.push({...crime,groupId:'money_work'})
  groups.push({id:'group_custom',title:'Мой раздел',titleEn:'My section',criteria:[item('criterion_custom','group_custom','Мой критерий','My criterion')]})
  const result=migrateComparisonCatalog({groups,users:{AT:{criterion_custom:{value:7,note:'Preserve',updatedAt:'now'}}},openGroups:{money_work:true}})
  assert.equal(result.groups.find(group=>group.id==='institutions')!.title,'Мои институты')
  assert.equal(result.groups.find(group=>group.id==='institutions')!.criteria.find(criterion=>criterion.id==='law')!.label,'Мой закон')
  assert.equal(result.groups.flatMap(group=>group.criteria).filter(criterion=>criterion.id==='crime').length,1)
  assert.ok(result.groups.find(group=>group.id==='economy')!.criteria.some(criterion=>criterion.id==='crime'))
  assert.equal(result.groups.find(group=>group.id==='group_custom')!.criteria[0].id,'criterion_custom')
  assert.equal(result.users.AT.criterion_custom.note,'Preserve')
  assert.equal(result.openGroups?.economy,true)
})

test('subsequent reloads honour criteria deleted after migration rather than restoring them',()=>{
  const result=migrateComparisonCatalog({groups:oldGroups,users:{}})
  result.groups=result.groups.filter(group=>group.id!=='digital')
  const next=migrateComparisonCatalog(result)
  assert.ok(!next.groups.some(group=>group.id==='digital'))
  assert.equal(next.catalogVersion,COMPARISON_CATALOG_VERSION)
})
