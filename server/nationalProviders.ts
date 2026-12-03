import { pxWebProvider, type PxDefinition } from './pxWebProvider.ts'

const fo = 'https://statbank.hagstova.fo/api/v1/en/H2'
const gl = 'https://bank.stat.gl/api/v1/en/Greenland'
const ax = 'https://pxweb.asub.ax/PXWeb/api/v1/en/Statistik'
const definitions: PxDefinition[] = [
  { id: 'hagstova:unemployment', name: 'Unemployment, labour force survey · Statistics Faroe Islands', countryCode: 'FO', criterionId: 'work',
    url: `${fo}/SDG/SDG08/SDG_8_5_2.px`, selections: { measure: 'SL_TLF_UEM', sex: 'TOTAL', age: 'TOTAL', unit: 'PCT' }, unit: '%',
    license: 'https://hagstova.fo/en/about-us/terms-use', definitionNote: 'Annual labour force survey, both sexes, ages 15–74. National unemployment definition; upper age limit differs from ILO 15+ series.' },
  { id: 'hagstova:gdp-per-capita-growth', name: 'Real GDP per capita growth · Statistics Faroe Islands', countryCode: 'FO', criterionId: 'prospects',
    url: `${fo}/SDG/SDG08/SDG_8_1_1.px`, selections: { measure: 'NY_GDP_PCAP', unit: 'PCT' }, unit: '%', license: 'https://hagstova.fo/en/about-us/terms-use' },
  { id: 'hagstova:under-five-mortality', name: 'Under-five mortality · Statistics Faroe Islands', countryCode: 'FO', criterionId: 'child_mortality',
    url: `${fo}/SDG/SDG03/SDG_3_2_1.px`, selections: { measure: 'MORT_YLT5', unit: 'NO' }, unit: 'per 1,000 live births',
    unitLabel: 'per 1,000 live births', license: 'https://hagstova.fo/en/about-us/terms-use' },
  { id: 'hagstova:homicide', name: 'Intentional homicide · Faroe Islands police / Statistics Faroe Islands', countryCode: 'FO', criterionId: 'crime',
    url: `${fo}/SDG/SDG16/SDG_16_1_1.px`, selections: { measure: 'CRIM', unit: 'VC_IHR_PSRC' }, unit: 'per 100,000', license: 'https://hagstova.fo/en/about-us/terms-use' },
  { id: 'hagstova:maternal-mortality', name: 'Maternal mortality · Statistics Faroe Islands', countryCode: 'FO', criterionId: 'maternal_mortality',
    url: `${fo}/SDG/SDG03/SDG_3_1_1.px`, selections: { measure: 'SH_STA_MORT', unit: 'PER_100000_LB' }, unit: 'per 100,000 live births', license: 'https://hagstova.fo/en/about-us/terms-use' },
  { id: 'statgl:life-expectancy', name: 'Life expectancy at birth, both sexes · Statistics Greenland', countryCode: 'GL', criterionId: 'life_expectancy',
    url: `${gl}/BE/BE10/BE20/BEXLTALL.px`, selections: { calcbase: 'A', nop: 'q1', pob: 'T', sex: 'T', age: '0', measure: 'ex' }, unit: 'years',
    license: 'https://stat.gl/dialog/main.asp?lang=en&sc=AL', definitionNote: 'Annual life table, Lexis squares, age zero, all residents and both sexes. Single-year estimates for a small population fluctuate.' },
  { id: 'asub:inflation', name: 'Annual mean consumer price inflation · Statistics and Research Åland', countryCode: 'AX', criterionId: 'inflation',
    url: `${ax}/KO/KO007b.px`, selections: { månad: 'Tot', variabel: 'procent' }, unit: '%', license: 'https://www.asub.ax/en/statistics',
    definitionNote: 'Annual mean change in CPI. Contextual economic indicator; excluded from the index.' },
  { id: 'ask:unemployment', name: 'Unemployment, labour force survey · Kosovo Agency of Statistics', countryCode: 'XK', criterionId: 'work',
    url: 'https://askdata.rks-gov.net/api/v1/en/ASKdata/Labour%20market/Anketa%20e%20Fuqis%C3%AB%20Pun%C3%ABtore/Annual%20labour%20market/tab19.px',
    selections: { Variabla: '1', 'Grup mosha': '5', Gjinia: '2' }, unit: '%', license: 'https://ask.rks-gov.net/',
    definitionNote: 'Annual labour force survey, both sexes, ages 15–64. National unemployment estimate; upper age limit differs from ILO 15+ series.' },
]

export const nationalProviders = definitions.map(pxWebProvider)
