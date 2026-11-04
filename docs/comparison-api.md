# Country comparison data

The server uses the World Bank Indicators API with official source series from UNODC, ILO, UNESCO UIS, IHME, ITU, WHO and WGI. See the [4 November 2026 audit](comparison-audit-2026-11-04.md) and [verification snapshot](comparison-data-verification.json).

## Connected indicators

| Criterion ID | Series | Conversion to app score |
| --- | --- | --- |
| crime | VC.IHR.PSRC.P5 · intentional homicides /100,000 | `10 × (1 − x/50)` |
| work | SL.UEM.TOTL.NE.ZS · national unemployment % | `10 × (1 − x/30)` |
| salary | NY.GNP.PCAP.PP.KD · GNI per capita, constant 2021 international dollars | Log scale: 1,000–150,000 → 0–10 |
| education | SE.SEC.CMPT.LO.ZS · gross lower secondary completion % | `x/10`, capped at 10 |
| ecology | EN.ATM.PM25.MC.M3 · population-weighted annual PM2.5 µg/m³ | `10 × (1 − x/50)` |
| infrastructure | EG.ELC.ACCS.ZS + IT.NET.USER.ZS | Both required; mean percentages /10 |
| prospects | NY.GDP.PCAP.KD.ZG · real annual GDP per capita growth % | `(x+10)/2` |
| law | GOV_WGI_RL_SC · absolute rule-of-law governance score | `x/10` |
| medicine | SH_UHC_SCI · WHO essential health service coverage | `x/10` |

Scores are app-defined comparison scales, **not official World Bank or WHO ratings**. All are clamped to 0–10 and rounded to one decimal. Higher means more favourable. The crime and air-quality thresholds are app choices, not safety standards. National unemployment definitions vary. GNI is not salary, education completion is not learning quality, GDP growth is not a forecast, infrastructure measures only electricity and internet, and UHC service coverage does not measure financial protection.

## Refresh and missing data

Data refresh at startup and every 24 hours. Each series must have a complete, valid response and at least one valid observation before replacing its cache. Failed, empty or truncated responses retain previous data. `checkedAt` advances only when every source refresh succeeds. Metadata separately reports each source's load time, upstream update date and `ready`, `cached`, `unavailable` or `loading` status.

Only catalogued countries and territories are accepted into source series. The server selects the latest finite, plausible observation within the preceding eight years, excludes future years and aggregates, and preserves the individual year for every component. Composite infrastructure scores require both components; their years can differ.

Eleven criteria have no connected automatic score: safety, tolerance, cost of living, social protection, life evaluation, diaspora, social circle, language comfort, cultural life, entertainment and sports. The last five are personal-only criteria. Missing observations never become zero or fabricated demo values.

## API

`GET /api/compare?countries=AT,US,BR,FR,KZ,CA` accepts up to six unique two-letter codes and returns `CompareScore[]`. The UI and endpoint share `MAX_COMPARISON_COUNTRIES`. Each score includes the normalized `value`, oldest component `year`, bilingual `methodology`, and `sources` with raw `value`, `year`, `unit`, `indicatorId`, name and URL.

`GET /api/meta` returns `checkedAt`, `lastAttemptAt`, overall `status`, source-level status, `unavailableCriteria`, refresh interval and `scoreType: "app-normalized"`.

The browser refreshes on open, return to focus and daily. Personal ratings update their summary and weighted total during direct diamond dragging, use a 0.1 step, and persist in browser-local storage. Notes and ratings are never sent to the public scores endpoint.

Data and user totals separately average their available criteria. The final score combines those averages by the selected weights, using the available side if the other is missing. Scores with different coverage or years have limitations; ranks only order the selected countries, with selection order breaking exact ties.

## Verification

`npm.cmd run test:comparison` checks transforms, input filtering, complete composite components, source outages and label migration. `npm.cmd run test:countries` checks the country catalog and local flags.

With the API running, `npm.cmd run audit:comparison` independently downloads fresh source values, checks all 250 catalog codes in batches of five against the local endpoint, validates source years and component completeness, checks for missing available criteria and writes `docs/comparison-data-verification.json`. It does not modify the database or personal ratings.

## Managing the comparison

The country heading with flags starts at the top and stays visible while the table scrolls. Insights and controls appear at the very bottom. Clicking anywhere in a section heading expands or collapses it; Enter and Space also work. Criterion names are edited directly by clicking their text; Enter or leaving the field saves, Escape cancels, and blank names keep the previous value. Section names are edited in Manage.

The **Manage** action below the table opens a searchable list of all sections, criteria and selected countries. It provides creation, bilingual renaming, deletion, ordering, moving criteria between sections, expand/collapse controls, country ordering and experience status. Destructive section/criterion removal asks for confirmation. Renaming, ordering and moving preserve stable IDs, source links, ratings and notes; deleting a criterion removes its associated personal ratings.

Removing a country clears its personal ratings, notes and experience, including when a category selection replaces the current list. Retained countries keep their settings. Any newly added country starts unrated with `experience: "never"`, whether added through the picker, Manage, a category or a map favourite. Official source data remains independent of personal ratings.
