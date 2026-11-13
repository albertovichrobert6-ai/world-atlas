import { writeFile } from 'node:fs/promises'

// Public documentation and catalog checks complement the actual data-source
// refresh. HTTP success here is not recorded as numerical data coverage.
const platforms = [
  ['World Bank', 'https://api.worldbank.org/v2/country?format=json&per_page=400', 'Connected WDI/WGI; original publishers retained.'],
  ['UNdata', 'https://data.un.org/Host.aspx?Content=API', 'Reviewed for discovery; no duplicate weighting of re-published series.'],
  ['UN SDG', 'https://unstats.un.org/SDGAPI/v1/sdg/Series/List', 'Connected official custodian series with demographic and unit filters.'],
  ['IMF', 'https://data.imf.org/en/Resource-Pages/IMF-API', 'WDI macro series retained; WEO projections do not replace observed data.'],
  ['WHO', 'https://ghoapi.azureedge.net/api/Indicator?$top=1', 'Connected GHO life expectancy; WHO health series also available through WDI/UN SDG.'],
  ['UNDP', 'https://hdr.undp.org/data-center/documentation-and-downloads', 'Connected dynamically discovered education CSV.'],
  ['FAOSTAT', 'https://www.fao.org/statistics/databases/en', 'FAO undernourishment is connected through the official UN SDG custodian feed and WDI.'],
  ['UNESCO UIS', 'https://api.uis.unesco.org/api/public/versions/default', 'Connected three exact stock definitions from the current UIS release.'],
  ['ITU', 'https://datahub.itu.int/about/', 'Internet and fixed broadband are connected through official UN SDG/SPC/WDI publications.'],
  ['UNICEF', 'https://data.unicef.org/sdmx-api-documentation/', 'WHO/UNICEF JMP, IGME and JME releases are connected through official international feeds.'],
  ['ILOSTAT', 'https://ilostat.ilo.org/data/bulk/', 'National unemployment through official UN SDG and WDI; modelled unemployment remains contextual.'],
  ['UNCTAD', 'https://unctadstat.unctad.org/EN/FAQ.html', 'Reviewed; trade and FDI do not replace the stock GNI and real per-capita growth definitions.'],
  ['UN DESA Population', 'https://population.un.org/dataportalapi/index.html', 'API access requires a token; historical UNPD observations remain available via WDI.'],
  ['Our World in Data', 'https://docs.owid.io/projects/etl/api/chart-api/', 'Discovery and primary-source checks; no independent extra vote for a mirror.'],
  ['Data Commons', 'https://docs.datacommons.org/api/rest/v2/observation.html', 'Discovery only; provenance and API-key requirements preclude an unrestricted blended feed.'],
  ['Gapminder', 'https://www.gapminder.org/data/documentation/', 'Reviewed; gap-filled educational series are not used as observed national statistics.'],
  ['TheGlobalEconomy', 'https://www.theglobaleconomy.com/data_feed_api.php', 'Subscription feed; public official publications used instead.'],
  ['Trading Economics', 'https://docs.tradingeconomics.com/indicators/snapshot/', 'Subscription/API-key feed; monthly snapshots do not replace annual stock criteria.'],
]
const national = [
  ['Taiwan DGBAS', 'https://nstatdb.dgbas.gov.tw/dgbasAll/webMain.aspx?sys=139&x=2027&id=A$', 'Connected annual labour survey, life expectancy, CPI and derived real per-capita GDP growth.'],
  ['Kosovo ASK', 'https://askdata.rks-gov.net/api/v1/en/ASKdata', 'Connected labour force survey; household internet access is not substituted for individual use.'],
  ['Statistics Greenland', 'https://bank.stat.gl/api/v1/en/Greenland', 'Connected annual life table; registered unemployment ages 18–retirement remains a different definition.'],
  ['Statistics Faroe Islands', 'https://statbank.hagstova.fo/api/v1/en/H2/SDG', 'Connected national SDG observations. Placeholder tables without a time dimension are not treated as data.'],
  ['Statistics Åland', 'https://pxweb.asub.ax/PXWeb/api/v1/en/Statistik', 'Connected annual CPI and exact Åland life expectancy through Eurostat. Water consumption is not a service-access percentage.'],
  ['Guernsey statistics', 'https://www.gov.gg/data', 'National source checked. UK and combined Channel Islands observations are not assigned to Guernsey.'],
  ['Statistics Jersey', 'https://opendata.gov.je/api/3/action/package_show?id=national-accounts', 'Connected real GDP per head growth; pooled three-year life expectancy is contextual. Census unemployment 2021 exceeds the three-year age limit.'],
  ['Statistics Isle of Man', 'https://www.gov.im/about-the-government/departments/cabinet-office/statistics-isle-of-man/', 'Checked. Registered monthly unemployment and GDP in current prices do not replace annual survey unemployment and constant-PPP GNI.'],
  ['Pacific Community / Cook Islands / Niue', 'https://stats-nsi-stable.pacificdata.org/rest/dataflow/SPC/DF_SDG/4.5?references=none', 'Connected SDMX-XML totals for Pacific territories. JSON/CSV server failures are bypassed through the documented XML response format.'],
  ['INSEE Mélodi', 'https://www.insee.fr/fr/information/1302169?question=comment-utiliser-l-api-melodi', 'Reviewed for French overseas areas; matching individual regions are connected via Eurostat life tables. Parent-country observations are not copied.'],
  ['CBS Caribbean Netherlands', 'https://www.cbs.nl/en-gb/our-services/open-data', 'Reviewed; separate-island and combined BQ geographic scopes must be distinguished.'],
  ['Eurostat', 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/demo_r_mlifexp?geo=FI20&sex=T&age=Y_LT1&unit=YR', 'Connected exact annual total-sex life expectancy for AX, GP, MQ, GF, RE and YT.'],
]
const jobs = [...platforms.map(row => ({ row, kind: 'pdf-platform' })), ...national.map(row => ({ row, kind: 'national-regional' }))]
const results: object[] = []
let cursor = 0
await Promise.all(Array.from({ length: 4 }, async () => {
  while (cursor < jobs.length) {
    const { row: [name, url, use], kind } = jobs[cursor++]
    const checkedAt = new Date().toISOString()
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'WorldAtlas/1.0 (official statistics source review)' } })
      const status = response.status
      await response.body?.cancel()
      results.push({ name, kind, url, use, checkedAt, httpStatus: status, finalUrl: response.url })
      console.log(name, status)
    } catch (error) {
      results.push({ name, kind, url, use, checkedAt, error: String(error) })
      console.log(name, 'unavailable')
    }
  }
}))
await writeFile('docs/comparison-source-audit.json', JSON.stringify({ checkedAt: new Date().toISOString(), platformCount: platforms.length, scope: 'Public documentation/catalog availability; numerical coverage is verified separately.', results }, null, 2) + '\n')
