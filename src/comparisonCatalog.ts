import type { Criterion, CriterionGroup } from './comparisonModel'

export const COMPARISON_CATALOG_VERSION = 2
const criterion = (id:string,label:string,labelEn:string,source:string,sourceEn:string,indexEligible=true):Omit<Criterion,'groupId'> => ({id,label,labelEn,source,sourceEn,indexEligible,personalOnly:false})
const group = (id:string,title:string,titleEn:string,criteria:Array<Omit<Criterion,'groupId'>>):CriterionGroup => ({id,title,titleEn,criteria:criteria.map(item=>({...item,groupId:id}))})

export const COMPARISON_CATALOG:CriterionGroup[] = [
  group('institutions','Безопасность и институты','Safety and institutions',[
    criterion('crime','Умышленные убийства','Intentional homicides','УНП ООН · на 100 тыс. жителей','UNODC · per 100,000 people'),
    criterion('law','Верховенство права','Rule of law','WGI · оценка 0–100','WGI · estimated score 0–100'),
    criterion('stability','Политическая стабильность','Political stability','WGI · отсутствие насилия · 0–100','WGI · absence of violence · 0–100'),
    criterion('corruption','Сдерживание коррупции','Control of corruption','WGI · оценка 0–100','WGI · estimated score 0–100'),
    criterion('government','Эффективность государства','Government effectiveness','WGI · оценка 0–100','WGI · estimated score 0–100'),
  ]),
  group('economy','Доходы и экономика','Income and economy',[
    criterion('salary','Доход на душу населения','Income per person','ВНД по ППС · межд. $ 2021 · не зарплата','GNI PPP · 2021 international $ · not a wage'),
    criterion('prospects','Реальный рост ВВП на душу','Real GDP per capita growth','Всемирный банк · % за год · не прогноз','World Bank · annual % · not a forecast'),
    criterion('work','Безработица: национальные данные','Unemployment: national data','МОТ · % рабочей силы · определения различаются','ILO · % of labour force · definitions differ'),
    criterion('inflation','Потребительская инфляция','Consumer price inflation','МВФ / WDI · % за год · справочно','IMF / WDI · annual % · context only',false),
    criterion('unemployment_modelled','Безработица: модельная оценка','Unemployment: modelled estimate','МОТ · % · справочно, без ранжирования','ILO · % · context, excluded from rankings',false),
  ]),
  group('health','Здоровье и медицинская помощь','Health and healthcare',[
    criterion('life_expectancy','Продолжительность жизни','Life expectancy','ООН / Всемирный банк · лет при рождении','UN / World Bank · years at birth'),
    criterion('child_mortality','Смертность детей до 5 лет','Under-five mortality','UN IGME · на 1 000 живорождений','UN IGME · per 1,000 live births'),
    criterion('maternal_mortality','Материнская смертность','Maternal mortality','ВОЗ и партнёры · оценка на 100 тыс. живорождений','WHO and partners · estimate per 100,000 live births'),
    criterion('medicine','Охват медицинских услуг','Health service coverage','ВОЗ · индекс UHC · 0–100','WHO · UHC service coverage index · 0–100'),
    criterion('immunization','Вакцинация детей: АКДС','Childhood DPT vaccination','ВОЗ / ЮНИСЕФ · % детей 12–23 месяцев','WHO / UNICEF · % of children aged 12–23 months'),
    criterion('health_costs','Прямые расходы на лечение','Out-of-pocket health spending','ВОЗ · % текущих расходов на здоровье','WHO · % of current health expenditure'),
  ]),
  group('education_access','Образование и доступ к обучению','Education and learning access',[
    criterion('primary_completion','Завершение начальной школы','Primary completion','ЮНЕСКО UIS · валовой показатель, %','UNESCO UIS · gross completion ratio, %'),
    criterion('education','Завершение основной школы','Lower secondary completion','ЮНЕСКО UIS · валовой показатель, %','UNESCO UIS · gross completion ratio, %'),
    criterion('children_out_school','Дети вне начальной школы','Children out of primary school','ЮНЕСКО UIS · % детей школьного возраста','UNESCO UIS · % of primary-school-age children'),
    criterion('mean_schooling','Средние годы обучения взрослых','Mean years of schooling','ПРООН · взрослые 25+ · лет','UNDP · adults aged 25+ · years'),
    criterion('expected_schooling','Ожидаемые годы обучения','Expected years of schooling','ПРООН · при поступлении в школу · лет','UNDP · at school entrance age · years'),
  ]),
  group('digital','Интернет и связь','Internet and connectivity',[
    criterion('internet','Использование интернета','Internet use','МСЭ · % населения','ITU · % of population'),
    criterion('broadband','Фиксированный широкополосный доступ','Fixed broadband access','МСЭ · подключений на 100 жителей · не скорость','ITU · subscriptions per 100 people · not speed'),
  ]),
  group('basic_services','Вода, энергия и бытовые условия','Water, energy and basic services',[
    criterion('electricity','Доступ к электричеству','Electricity access','Всемирный банк · % населения','World Bank · % of population'),
    criterion('water','Базовое питьевое водоснабжение','Basic drinking water','ВОЗ / ЮНИСЕФ JMP · % населения','WHO / UNICEF JMP · % of population'),
    criterion('sanitation','Базовые санитарные условия','Basic sanitation','ВОЗ / ЮНИСЕФ JMP · % населения','WHO / UNICEF JMP · % of population'),
    criterion('cooking','Чистое топливо для приготовления пищи','Clean cooking access','ВОЗ · % населения','WHO · % of population'),
  ]),
  group('environment_food','Воздух и питание','Air and nutrition',[
    criterion('ecology','Загрязнение воздуха PM2.5','PM2.5 air pollution','IHME / Всемирный банк · мкг/м³','IHME / World Bank · µg/m³'),
    criterion('undernourishment','Распространённость недоедания','Prevalence of undernourishment','ФАО · % населения · порог публикации 2,5%','FAO · % of population · reporting floor 2.5%'),
    criterion('child_nutrition','Задержка роста у детей','Child stunting','ЮНИСЕФ / ВОЗ / ВБ · модельная оценка, % детей до 5 лет','UNICEF / WHO / WB · modelled estimate, % under five'),
  ]),
]
