# World Atlas development history

The earliest preserved commit is dated **October 21, 2026**. The December 3 application checkpoint contains **92 commits** reachable from `desktop/electron`, including the former `main` history. The former `main` tip contains **82 commits**. Git counts include merges and documentation. [Application checkpoint](https://github.com/albertovichrobert6-ai/world-atlas/commit/ef28eab75f167673ef5d4e7ecd358b873b7c54d7) · [Former main snapshot](https://github.com/albertovichrobert6-ai/world-atlas/tree/archive/main-2026-12-03)

## Measured Codex activity through January 2, 2027

| Model | Recorded active time | Input tokens | Cached input tokens | Output tokens | Reasoning tokens | Total tokens | Estimated API equivalent |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `gpt-6.2-sol` | ≥ 26 h 18 min | 1,472,384,431 | 1,453,963,795 | 2,627,522 | 893,336 | 1,475,011,953 | $324.96 |
| `gpt-6.1-sol` | — | 345,613,374 | 338,555,008 | 1,286,244 | 571,626 | 346,899,618 | $89.93 |
| `gpt-6.3-astra` | 9 h 18 min | 254,743,211 | 250,467,103 | 395,693 | 30,874 | 255,138,904 | $150.22 |
| `gpt-6.1-terra` | — | 154,409,180 | 151,439,232 | 140,612 | 22,127 | 154,549,792 | $17.84 |
| `gpt-6.2-astra` | ≥ 1 h 6 min | 28,599,687 | 27,910,272 | 82,728 | 22,225 | 28,682,415 | $19.99 |
| `gpt-6-astra` | — | 25,560,153 | 23,577,344 | 40,538 | 5,183 | 25,600,691 | $45.43 |
| `gpt-6-luna` | ≥ 15 min | 9,869,870 | 9,144,448 | 19,137 | 5,194 | 9,889,007 | $0.13 |
| `gpt-6-sol` | — | 7,578,422 | 7,296,768 | 19,886 | 7,881 | 7,598,308 | $2.22 |
| **Recorded total** | **56 h 45 min** | **2,298,758,328** | **2,262,353,970** | **4,612,360** | **1,558,446** | **2,303,370,688** | **$650.71** |

The table combines the November 4–21 project report with 5,884 verified usage events from the World Atlas Codex logs between November 25, 2026 and January 2, 2027 at 15:07 UTC. Each event matched the corresponding increase in the session counters. Cached input is included in input. Reasoning is included in output.

Active time adds intervals of up to 15 minutes between usage events, attributed to the model that reported usage at the end of each interval. Figures are rounded to the nearest minute. The total includes 19 h 48 min from the November 4–21 report, which records activity time in aggregate. The ≥ symbol identifies partial model time and a dash indicates that model-level timing is unavailable.

The API equivalent retains the published estimate for earlier usage and applies Standard rates to newly audited requests. Short- and long-context pricing are applied per request at the 272,000-input-token threshold. The total uses the recorded earlier aggregate and rounds once after adding the new estimates. The estimate covers model tokens. Tool fees and subscription charges are outside its scope. [OpenAI API pricing](https://developers.openai.com/api/docs/pricing)

## Estimated cost to build the December 3 scope

The December 3, 2026 benchmark estimated **565–980 hours** for a comparable commissioned build. At **$25–$49 per hour**, that comes to **$14,125–$48,020 USD** in labor, with hosting and maintenance accounted for separately. [Clutch software development pricing guide](https://clutch.co/developers/pricing)
