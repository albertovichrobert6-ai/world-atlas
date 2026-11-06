import { COMPARISON_CATALOG_VERSION, CRITERION_GROUPS, refreshBuiltinCriterion, type Criterion, type CriterionGroup, type UserScore } from './comparisonModel'

type Users=Record<string,Record<string,UserScore|number|null>>
type CatalogState={groups:CriterionGroup[];users:Users;catalogVersion?:number;openGroups?:Record<string,boolean>}
const oldGroups:Record<string,{next:string;ru:string;en:string}>= {
  safety_law:{next:'institutions',ru:'Безопасность и право',en:'Safety and law'},
  money_work:{next:'economy',ru:'Деньги и работа',en:'Money and work'},
  health_env:{next:'health',ru:'Здоровье и среда',en:'Health and environment'},
  people_leisure:{next:'legacy_personal',ru:'Люди и досуг',en:'People and leisure'},
}
const oldCriterionGroups:Record<string,string>=Object.fromEntries([
  ['safety_law',['safety','crime','law','tolerance']],['money_work',['cost','work','salary','social','prospects']],
  ['health_env',['medicine','education','ecology','infrastructure','happiness']],['people_leisure',['diaspora','circle','language','culture','entertainment','sport']],
].flatMap(([group,ids])=>(ids as string[]).map(id=>[id,group as string])))
const oldNames:Record<string,string[][]>= {
  safety:[['Безопасность','Safety']],crime:[['Умышленные убийства','Intentional homicides'],['Криминал','Crime'],['Намеренные убийства','Intentional homicides']],
  law:[['Верховенство права','Rule of law'],['Правовая система','Legal system']],tolerance:[['Толерантность','Tolerance']],
  cost:[['Стоимость жизни','Cost of living'],['Прожиточный минимум','Cost of living']],work:[['Безработица','Unemployment'],['Работа / бизнес','Work / business']],
  salary:[['Доход на душу населения','Income per person'],['Средняя зарплата','Average salary']],social:[['Социальная защита','Social protection']],
  prospects:[['Рост ВВП на душу','GDP per capita growth'],['Перспективы','Prospects']],medicine:[['Охват медицинских услуг','Health service coverage'],['Медицина','Healthcare']],
  education:[['Завершение основной школы','Lower secondary completion'],['Образование','Education']],ecology:[['Чистота воздуха','Air quality'],['Экология','Environment']],
  infrastructure:[['Электричество и интернет','Electricity and internet'],['Инфраструктура','Infrastructure']],
  happiness:[['Удовлетворённость жизнью','Life evaluation'],['Уровень жизни / счастья','Quality of life / happiness']],
  diaspora:[['Диаспора','Diaspora']],circle:[['Круг общения','Social circle']],language:[['Языковой комфорт','Language comfort'],['Язык','Language']],
  culture:[['Культурная среда','Cultural life'],['Культура','Culture']],entertainment:[['Развлечения','Entertainment']],sport:[['Спорт','Sports']],
}

/** One-time stock replacement. Old meaningful personal input never acquires a new statistical meaning. */
export function migrateComparisonCatalog<T extends CatalogState>(state:T):T&{catalogVersion:number} {
  if(state.catalogVersion===COMPARISON_CATALOG_VERSION)return {...state,groups:state.groups.map(group=>({...group,criteria:group.criteria.map(refreshBuiltinCriterion)})),catalogVersion:COMPARISON_CATALOG_VERSION}
  const groups=structuredClone(CRITERION_GROUPS), current=new Map(groups.flatMap(group=>group.criteria.map(criterion=>[criterion.id,criterion] as const)))
  const extras:CriterionGroup[]=[]
  const ensure=(id:string,old?:CriterionGroup)=>{
    let found=groups.find(group=>group.id===id)||extras.find(group=>group.id===id)
    if(!found){found={id,title:old?.title||'Прежние личные критерии',titleEn:old?.titleEn||'Previous personal criteria',criteria:[]};extras.push(found)}
    return found
  }
  for(const old of state.groups){
    const replacement=oldGroups[old.id]
    if(!replacement)ensure(old.id,old)
    else if(replacement.next!=='legacy_personal'){
      const next=ensure(replacement.next)
      if(old.title!==replacement.ru)next.title=old.title
      if(old.titleEn!==replacement.en)next.titleEn=old.titleEn
    }
    for(const previous of old.criteria){
      const builtin=current.get(previous.id), defaultNames=oldNames[previous.id]
      const ruChanged=defaultNames?!defaultNames.some(([ru])=>ru===previous.label):true
      const enChanged=defaultNames?!defaultNames.some(([,en])=>en===previous.labelEn):true
      const moved=Boolean(oldCriterionGroups[previous.id]&&oldCriterionGroups[previous.id]!==old.id)
      const rated=Object.values(state.users).some(ratings=>ratings[previous.id]!=null)
      if(builtin){
        if(ruChanged)builtin.label=previous.label
        if(enChanged)builtin.labelEn=previous.labelEn
        if(moved){
          const target=ensure(replacement?.next||old.id,old)
          for(const group of groups)group.criteria=group.criteria.filter(criterion=>criterion.id!==previous.id)
          builtin.groupId=target.id;target.criteria.push(builtin)
        }
      }else if(!defaultNames||ruChanged||enChanged||moved||rated){
        const target=ensure(replacement?.next||old.id,replacement?.next==='legacy_personal'?undefined:old)
        const retired=Boolean(defaultNames)
        const criterion:Criterion=retired?{...previous,groupId:target.id,personalOnly:true,indexEligible:false,source:'Прежний критерий · ваша оценка',sourceEn:'Previous criterion · your rating'}:{...previous,groupId:target.id}
        if(!target.criteria.some(item=>item.id===criterion.id))target.criteria.push(criterion)
      }
    }
  }
  const openGroups={...state.openGroups}
  for(const [old,{next}] of Object.entries(oldGroups))if(state.openGroups?.[old]!==undefined)openGroups[next]=state.openGroups[old]
  return {...state,groups:[...groups,...extras],openGroups,catalogVersion:COMPARISON_CATALOG_VERSION}
}
