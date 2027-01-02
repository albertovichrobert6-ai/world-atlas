# World Atlas development history

The earliest preserved commit is dated **October 21, 2026**. The December 3 application checkpoint contains **92 commits** reachable from `desktop/electron`, including the former `main` history. The former `main` tip contains **82 commits**. Git counts include merges and documentation. [Application checkpoint](https://github.com/albertovichrobert6-ai/world-atlas/commit/ef28eab75f167673ef5d4e7ecd358b873b7c54d7) · [Former main snapshot](https://github.com/albertovichrobert6-ai/world-atlas/tree/archive/main-2026-12-03)

## Measured Codex activity through January 2, 2027

| Period covered | Active time | Tokens |
| --- | ---: | ---: |
| Published audit through December 3, 2026 | 31 h 12 min | 1,351,097,438 |
| December 4, 2026–January 2, 2027 | 24 h 19 min | 898,617,903 |
| **Recorded total** | **55 h 31 min** | **2,249,715,341** |

| Model in the latest period | Usage events | Input | Cached input | Output | Reasoning | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `gpt-6.2-sol` | 2,430 | 641,258,271 | 633,207,644 | 1,021,222 | 327,527 | 642,279,493 |
| `gpt-6.3-astra` | 1,544 | 254,743,211 | 250,467,103 | 395,693 | 30,874 | 255,138,904 |
| `gpt-6-luna` | 6 | 1,199,013 | 997,248 | 493 | 0 | 1,199,506 |
| **Latest period** | **3,980** | **897,200,495** | **884,671,995** | **1,417,408** | **358,401** | **898,617,903** |

The latest audit uses local Codex usage metadata for the World Atlas checkout, from December 4 at 14:26 UTC through January 2 at 14:45 UTC. Each distinct counter increase matched the recorded per-request usage. Model names come from the recorded turn metadata. Activity time is the union of intervals of up to 15 minutes between verified events within a session. Cached input is part of input, and reasoning is part of output. The totals cover available records and exclude manual work. The dollar estimates below cover only the earlier audit.

## Published audit through December 3, 2026

| Recorded period | Active time | Tokens | Estimated API equivalent |
| --- | ---: | ---: | ---: |
| November 4–21, 2026 | 19 h 48 min | 924,771,545 | $245.01 |
| November 25–December 3, 2026 | 11 h 24 min | 426,325,893 | $105.99 |
| **Recorded total** | **31 h 12 min** | **1,351,097,438** | **$351.00** |

The earlier totals come from the previous project report. The later totals come from local session metadata scoped to the World Atlas checkout. The later audit counted 1,701 distinct usage events and checked each increment against its recorded per-request usage. Activity time is the sum of intervals of up to 15 minutes between usage events, rounded to minutes. It measures recorded Codex activity as a lower bound. Manual work, unavailable sessions and the publishing turn are outside these totals.

| Model | Input | Cached input | Output | Reasoning | Total | API equivalent |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `gpt-6.2-sol` | 777,535,819 | 767,470,080 | 1,541,294 | 554,060 | 779,077,113 | $175.50 |
| `gpt-6.1-sol` | 345,613,374 | 338,555,008 | 1,286,244 | 571,626 | 346,899,618 | $89.93 |
| `gpt-6.1-terra` | 154,409,180 | 151,439,232 | 140,612 | 22,127 | 154,549,792 | $17.84 |
| `gpt-6-astra` | 25,560,153 | 23,577,344 | 40,538 | 5,183 | 25,600,691 | $45.43 |
| `gpt-6-sol` | 7,578,422 | 7,296,768 | 19,886 | 7,881 | 7,598,308 | $2.22 |
| `gpt-6-luna` | 8,670,857 | 8,147,200 | 18,644 | 5,194 | 8,689,501 | $0.10 |
| `gpt-6.2-astra` | 28,599,687 | 27,910,272 | 82,728 | 22,225 | 28,682,415 | $19.99 |
| **Total** | **1,347,967,492** | **1,324,395,904** | **3,129,946** | **1,188,296** | **1,351,097,438** | **$351.00** |

Cached input is included in input. Reasoning is included in output. The November 25–December 3 estimate uses Standard model rates checked on December 3, with published long-context pricing applied per request. There were 680 GPT-6.2 Sol requests above 272,000 input tokens. The earlier estimate retains the published historical calculation. Per-model dollar figures are rounded. The table estimates an API equivalent. Actual subscription and invoice amounts are unavailable. Tool fees are outside the model-token estimate. [OpenAI API pricing](https://developers.openai.com/api/docs/pricing) · [GPT-6.2 Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol) · [GPT-6.2 Astra](https://developers.openai.com/api/docs/models/gpt-6.2-astra) · [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna)

## Estimated cost to build the December 3 scope

| Work | Estimated hours |
| --- | ---: |
| Map, globe, search, detailed borders and country size tools | 110–190 |
| Compare statistics, source adapters, scoring and reproducible data audits | 150–250 |
| Overview motion, graph layout and Charts visualizations | 95–165 |
| Notes, Workspaces and storage | 115–200 |
| Interface localization, Windows packaging, documentation and testing | 95–175 |
| **Total** | **565–980** |

At **$25–$49 per hour**, the estimate is **$14,125–$48,020 USD**. Adding the recorded API equivalent as a separate line item brings the benchmark to approximately **$14,476–$48,371 USD**. The benchmark estimates a comparable commissioned build as of December 3, 2026. Ongoing hosting and maintenance are separate. [Clutch software development pricing guide](https://clutch.co/developers/pricing)
