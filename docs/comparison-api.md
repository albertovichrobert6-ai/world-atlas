# Country comparison data

The comparison API now uses the World Bank Indicators API. The server fetches official country codes and the indicators below at startup, refreshes its in-memory cache every 24 hours, and returns only the selected countries. The browser refreshes when the comparison opens, on return to the tab, and once per day. If a source is temporarily unavailable, the browser keeps the last successful response.

## Available indicators

| Criterion | Source data | Score conversion |
| --- | --- | --- |
| Crime | Intentional homicides per 100,000 people (UNODC) | 0–50, inverted to 10–0 |
| Work / business | ILO modelled unemployment and GDP growth | Average of unemployment (0–30, inverted) and GDP growth (−10–10) |
| Income per person | GNI per capita, PPP | Log scale, 1,000–150,000 international dollars |
| Education | Lower secondary completion rate | 0–100 to 0–10 |
| Environment | PM2.5 exposure | 0–50, inverted to 10–0 |
| Infrastructure | Electricity access and internet use | Average of both percentages on a 0–10 scale |
| Prospects | GDP per capita growth | −10–10 to 0–10 |

These conversions are transparent comparison scales, not official World Bank ratings. Source values, publication years, and links are shown with each score. Some source series are not available for every country or are published less frequently; those gaps stay empty. Safety, rule of law, tolerance, social protection, healthcare coverage, happiness, diaspora, language, culture, and leisure do not receive invented values.

## API

`GET /api/compare?countries=BR,US,CA,KZ` returns normalized 0–10 scores and the underlying source names, URLs, raw values, and years. `GET /api/meta` reports refresh time, configured sources, and criteria without comparable data.

Personal ratings and their notes remain in browser-local storage and are never sent to the public scores endpoint.
