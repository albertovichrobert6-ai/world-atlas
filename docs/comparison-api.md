# Country comparison data

The standard comparison contains 30 criteria in seven sections, with 28 criteria in the index. The service reads 28 World Bank series, two UNDP schooling series and 45 supplementary provider entries from international, regional and territorial publishers.

The audits include source releases, a per-country matrix, changes to shared coverage and desktop browser checks. [Baseline verification](compare-verification/report.md) · [Coverage expansion](compare-verification/expansion.md) · [Supplementary sources](compare-verification/expansion-sources.md)

## Connected criteria

| Criterion ID | Source series | Custodian | Direction |
| --- | --- | --- | --- |
| crime | VC.IHR.PSRC.P5, UNODC hom-victim | Intentional homicides · UNODC | Lower raw value is preferable |
| work | SL.UEM.TOTL.NE.ZS, UNE_DEAP_SEX_AGE_RT_A | Unemployment · ILO national estimate and national labour force surveys | Lower raw value is preferable |
| salary | NY.GNP.PCAP.PP.KD | GNI per capita, constant PPP · World Bank | Higher raw value is preferable |
| education | SE.SEC.CMPT.LO.ZS | Lower secondary completion rate · UNESCO UIS | Higher raw value is preferable |
| ecology | EN.ATM.PM25.MC.M3 | PM2.5 exposure · IHME / World Bank | Lower raw value is preferable |
| prospects | NY.GDP.PCAP.KD.ZG | GDP per capita growth · World Bank | Higher raw value is preferable |
| law | GOV_WGI_RL_SC | Rule of law · World Bank WGI | Higher raw value is preferable |
| medicine | SH_UHC_SCI | UHC service coverage · WHO | Higher raw value is preferable |
| stability | GOV_WGI_PV_SC | Political stability and absence of violence · World Bank WGI | Higher raw value is preferable |
| corruption | GOV_WGI_CC_SC | Control of corruption · World Bank WGI | Higher raw value is preferable |
| government | GOV_WGI_GE_SC | Government effectiveness · World Bank WGI | Higher raw value is preferable |
| inflation | FP.CPI.TOTL.ZG | Consumer price inflation · IMF / World Bank | Context only; no index score |
| unemployment_modelled | SL.UEM.TOTL.ZS | Unemployment · ILO modelled estimate | Context only; no index score |
| life_expectancy | SP.DYN.LE00.IN, UN-WPP-2024:LEx | Life expectancy at birth · UN Population Division | Higher raw value is preferable |
| child_mortality | SH.DYN.MORT, UN-WPP-2024:Q5 | Under-five mortality · UN IGME and UN Population Division | Lower raw value is preferable |
| maternal_mortality | SH.STA.MMRT | Maternal mortality · WHO / UNICEF / UNFPA / World Bank modelled estimate | Lower raw value is preferable |
| immunization | SH.IMM.IDPT | DPT immunization, ages 12–23 months · WHO / UNICEF | Higher raw value is preferable |
| health_costs | SH.XPD.OOPC.CH.ZS | Out-of-pocket share of health spending · WHO | Lower raw value is preferable |
| primary_completion | SE.PRM.CMPT.ZS | Primary completion rate · UNESCO UIS | Higher raw value is preferable |
| children_out_school | SE.PRM.UNER.ZS | Primary-school-age children out of school · UNESCO UIS | Lower raw value is preferable |
| mean_schooling | UNDP_MYS | Mean years of schooling, adults aged 25+ · UNDP HDR | Higher raw value is preferable |
| expected_schooling | UNDP_EYS | Expected years of schooling · UNDP HDR | Higher raw value is preferable |
| internet | IT.NET.USER.ZS | Individuals using the Internet · ITU | Higher raw value is preferable |
| broadband | IT.NET.BBND.P2 | Fixed broadband subscriptions · ITU | Higher raw value is preferable |
| electricity | EG.ELC.ACCS.ZS | Access to electricity · World Bank | Higher raw value is preferable |
| water | SH.H2O.BASW.ZS | At least basic drinking-water services · WHO / UNICEF JMP | Higher raw value is preferable |
| sanitation | SH.STA.BASS.ZS | At least basic sanitation services · WHO / UNICEF JMP | Higher raw value is preferable |
| cooking | EG.CFT.ACCS.ZS | Access to clean cooking fuels and technologies · WHO | Higher raw value is preferable |
| undernourishment | SN.ITK.DEFC.ZS | Prevalence of undernourishment · FAO | Lower raw value is preferable |
| child_nutrition | SH.STA.STNT.ME.ZS | Child stunting · UNICEF / WHO / World Bank JME modelled estimate | Lower raw value is preferable |

The app normalizes eligible statistics to a scale of 0–10 and retains six decimal places for each criterion. Sources expose their raw values, units and years. UN undernourishment observations preserve the published qualifier. WDI encodes the reporting floor as 2.5 and the interface displays ≤2.5%. Inflation and modelled unemployment are reference indicators.

## Common comparison basis

Every selected country uses the same eligible criterion IDs. Missing, incompatible-year or context-only rows never become zeros or averages. Source rows remain visible even when excluded from the common total.

For each criterion, Compare prefers a year shared by the participants with sufficient coverage, within three years of their newest observation. Otherwise it compares their latest eligible values when the years differ by at most two. The freshness window is three, five or eight years depending on the section. Older publications remain visible with their year.

At least half of a section’s eligible criteria must be shared. The data total averages eligible section means with equal weights. Official statistical ranks require 60% of eligible criteria and 75% of sections. Any numeric total has a place. After the official participants, Compare ranks countries with limited shared data, followed by countries with limited individual data. Equal unrounded totals within each group share a competition rank (1, 1, 3). A country marked **Limited data** with a provisional total also shows its position among all numeric totals if the two positions differ.

Section headers show their shared comparable scores even when coverage is insufficient for inclusion in the final index, with the used/eligible criterion count. If no criteria are shared in a section, the header can show the country's available score, underlined with a tooltip identifying its separate basis. This display does not add excluded values to the final index. Missing observations and absent personal ratings remain empty. The interface explains the calculation in its existing methodology details; it has no separate top coverage banner or refresh button.

The **Limited data** label applies when a country has current statistical values for 1–14 of the standard 28 criteria. For a shorter catalog, the threshold of 15 scales with the number of eligible criteria and rounds up. When two or more countries qualify for a shared comparison and their common basis falls short of the ranking requirements, **Final** shows one preliminary comparison message in Data and Equal modes. The **In score** count opens the statistical coverage details for that country.

Personal ratings and notes stay in the workspace. Data uses the statistical total, You uses the personal mean, and Equal requires both and averages them.

## Refresh and cache

Sources refresh after 24 hours; failed sources retry after 15 minutes. Requests use bounded concurrency, timeouts and transient retries. Valid history snapshots persist atomically to ignored data/comparison-cache.json, optionally overridden by WORLD_ATLAS_COMPARISON_CACHE_FILE. Cached responses are immediate while due refresh runs in the background; a cold start awaits the first load. Invalid, empty or truncated responses never replace good cached values.

Metadata distinguishes the observation year, source publication/update date, last successful retrieval, last attempt, cached/unavailable/loading status and disk-cache problems. checkedAt advances only after a full successful batch. UNDP's current publisher link is rediscovered rather than fixing a report year; both-sex MYS/EYS fields are parsed explicitly and ISO aggregates are excluded.

The WPP, UNODC and ILOSTAT fallbacks fill eligible years when primary series lack a compatible observation for that year. The 2024 WPP release contributes estimates through 2023. ABS census unemployment figures are available as historical context for three Australian territories.

The browser refreshes on opening, focus, returning to the tab and every five minutes while visible. Successful sources are not redownloaded on each browser poll.

## API

GET /api/compare?countries=DZ,BD,BB,BA,BH,GE accepts up to six unique ISO2 codes and returns CompareScore[]. Each data object contains value (number or null for context), year, comparable, comparisonBasis, bilingual methodology and sources. Every source contains its raw value/year/unit/indicatorId, name/URL, provider, license, loadedAt, sourceUpdatedAt and optional qualifier.

GET /api/meta returns global/per-source refresh status, checkedAt, lastAttemptAt, refreshHours, retryMinutes and unavailableCriteria.

## Saved catalog migration

The existing world-atlas-comparison-v1 storage key is preserved. A catalogVersion controls the one-time stock replacement, with the original state backed up under world-atlas-comparison-v1-before-catalog-v2. Stable unchanged criterion IDs retain ratings and notes. Custom names, sections, criteria and moved built-ins survive. Retired criteria with personal input remain personal-only; an old combined infrastructure score is never copied onto new electricity or internet metrics. Later deletion of a version-2 criterion is honoured on reload. Removing a country still clears its comparison ratings, notes and experience.

## Verification

The per-country verification reads publisher files independently and compares them with the actual snapshots. The coverage expansion report gives the commands, cutoff date, exclusion reasons and before/after results. The older npm run audit:comparison command reads the saved application cache. [Latest report](compare-verification/expansion.md)
