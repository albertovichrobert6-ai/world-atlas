# Country comparison data

The default catalog is version 2: **30 automatically sourced criteria in 7 sections**, replacing the old 20-criterion catalog with only nine connected criteria. The transport is World Bank WDI/WGI (28 named official series) plus directly discovered UNDP HDR time-series CSV (2 schooling components). WHO, UNICEF, UNESCO, ITU, ILO, UNODC, FAO and IMF remain credited as custodians of the WDI series. Reviewing a website does not mean that its API is connected.

See the [18-platform source review](comparison-source-review-2026-11-05.md), current [live verification snapshot](comparison-data-verification.json), and historical [4 November audit](comparison-audit-2026-11-04.md).

## Connected criteria

| Criterion ID | Source series | Custodian | Direction |
| --- | --- | --- | --- |
| crime | VC.IHR.PSRC.P5 | Intentional homicides · UNODC | Lower raw value is preferable |
| work | SL.UEM.TOTL.NE.ZS | Unemployment · ILO national estimate | Lower raw value is preferable |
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
| life_expectancy | SP.DYN.LE00.IN | Life expectancy at birth · UN Population Division | Higher raw value is preferable |
| child_mortality | SH.DYN.MORT | Under-five mortality · UN IGME | Lower raw value is preferable |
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

Scales and bilingual limitations are defined in server/comparisonIndicators.ts. They are fixed application preferences, **not official organizational ratings**. Normalized values retain six decimal places through calculations; the interface rounds only for display. Source values retain full precision and show units and observation year. FAO values at the publication floor are displayed as <2.5%, not an exact prevalence. Inflation and modelled unemployment are informational: their normalized value is null and they do not enter the data total.

## Common comparison basis

Every selected country uses the same eligible criterion IDs. Missing, incompatible-year or context-only rows never become zeros or averages. Source rows remain visible even when excluded from the common total.

For each criterion, the backend prefers the latest shared year no more than three years behind the newest available observation. Otherwise it retains each country's latest observation; a spread over two years is marked non-comparable. All sources reject future observations and those older than eight years.

A section needs at least half its eligible criteria shared by all countries to enter the data total. The data total averages these section means with equal section weights, avoiding extra weight merely because a section contains more criteria. Places are assigned to finite final scores; below 60% of eligible criteria or 75% of eligible sections they are explicitly provisional. The first three places retain gold, silver and bronze medals. Without a data total or personal rating there is no score or place. Ties retain selection order.

Section headers show their shared comparable scores even when coverage is insufficient for inclusion in the final index, with the used/eligible criterion count. If no criteria are shared in a section, the header can show the country's available score, underlined with a tooltip identifying its separate basis. This display does not add excluded values to the final index. Missing observations and absent personal ratings remain empty. The interface explains the calculation in its existing methodology details; it has no separate top coverage banner or refresh button.

Personal ratings and notes remain subjective and browser-local. The final mixes the common data total with the personal mean in the selected proportion, retaining the available side if the other is missing. They are not sent to source providers.

## Refresh and cache

Sources refresh after 24 hours; failed sources retry after 15 minutes. Requests use bounded concurrency, timeouts and transient retries. Valid history snapshots persist atomically to ignored data/comparison-cache.json, optionally overridden by WORLD_ATLAS_COMPARISON_CACHE_FILE. Cached responses are immediate while due refresh runs in the background; a cold start awaits the first load. Invalid, empty or truncated responses never replace good cached values.

Metadata distinguishes the observation year, source publication/update date, last successful retrieval, last attempt, cached/unavailable/loading status and disk-cache problems. checkedAt advances only after a full successful batch. UNDP's current publisher link is rediscovered rather than fixing a report year; both-sex MYS/EYS fields are parsed explicitly and ISO aggregates are excluded.

The browser refreshes on opening, focus, returning to the tab and every five minutes while visible. Successful sources are not redownloaded on each browser poll.

## API

GET /api/compare?countries=DZ,BD,BB,BA,BH,GE accepts up to six unique ISO2 codes and returns CompareScore[]. Each data object contains value (number or null for context), year, comparable, comparisonBasis, bilingual methodology and sources. Every source contains its raw value/year/unit/indicatorId, name/URL, provider, license, loadedAt, sourceUpdatedAt and optional qualifier.

GET /api/meta returns global/per-source refresh status, checkedAt, lastAttemptAt, refreshHours, retryMinutes and unavailableCriteria.

## Saved catalog migration

The existing world-atlas-comparison-v1 storage key is preserved. A catalogVersion controls the one-time stock replacement, with the original state backed up under world-atlas-comparison-v1-before-catalog-v2. Stable unchanged criterion IDs retain ratings and notes. Custom names, sections, criteria and moved built-ins survive. Retired criteria with personal input remain personal-only; an old combined infrastructure score is never copied onto new electricity or internet metrics. Later deletion of a version-2 criterion is honoured on reload. Removing a country still clears its comparison ratings, notes and experience.

## Verification

Run npm run test:comparison and npm run build. The read-only npm run audit:comparison independently downloads all thirty source series, checks every one of 250 catalog codes in six-country batches, compares actual raw values and years (including shared-year selection), detects missing available outputs, verifies provenance, and writes docs/comparison-data-verification.json. It never writes user records.
