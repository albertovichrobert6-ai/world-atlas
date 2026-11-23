# World Atlas

**Windows edition.** Published builds will be available as `WorldAtlas.exe` and `WorldAtlas-Setup.exe` on [GitHub Releases](https://github.com/albertovichrobert6-ai/world-atlas/releases). Both include the runtime. [Windows build and data migration guide (Russian)](docs/windows-desktop.md)

[Русский](README.md) · **English** · [Français](README.fr.md) · [Español](README.es.md) · [Português](README.pt.md) · [Deutsch](README.de.md)

**A personal atlas for exploring countries, comparing living conditions, and keeping notes.** World Atlas runs in a desktop browser and has English and Russian interfaces.

[Features](#features) · [Screenshots](#screenshots) · [How it works](#how-it-works) · [Development history](#development-history) · [Models and tokens](#models-and-tokens) · [Development cost](#what-it-would-cost-to-build) · [Getting started](#getting-started)

[![World map with the United States country card and the workspaces panel](docs/screenshots/map.png)](docs/screenshots/map.png)

## Why build an atlas?

World Atlas brings saved places, country statistics, and the notes behind your decisions into one window. If you are considering a move, you can shortlist countries, compare employment, healthcare, and education indicators, and record your own ratings and reasons. Separate workspaces let you keep travel, study, and other research organized independently.

## Features

| View | What you can do |
| --- | --- |
| **Map and globe** | Search for a country, city, or place. Save it to a category and open its card to see country facts, set a personal rating, and write a note. Use the ruler and draw on the map. |
| **Overview** | Explore a graph of saved countries and territories. Drag nodes and open a country's note from its icon. |
| **Charts** | Explore personal ratings in six chart types. Sort and filter saved countries. |
| **Compare** | Compare up to six countries using published data and your own criteria. Inspect raw values, units, years, and data coverage for each indicator. |
| **Notes** | Keep formatted notes with images, tables, drawings, and audio attachments. Dictation runs locally after you install the speech model. |
| **Tags, Table, and Favorites** | Organize places by color-coded category, browse them in a table, and open your favorites. |
| **Workspaces** | Keep independent sets of saved places, notes, and country comparisons. |

The country data JSON backup carries saved places, favorites, notes, audio, and every tag with its color and order. The settings backup carries preferences and tags while keeping saved countries. Both imports apply to the selected workspace.

## Screenshots

Select an image to open it at full resolution.

| Country comparison | Ratings ring |
| --- | --- |
| [![Country comparison](docs/screenshots/comparison-current.png)](docs/screenshots/comparison-current.png) | [![Ratings ring](docs/screenshots/charts-ring.png)](docs/screenshots/charts-ring.png) |

| Notes editor | Addition timeline |
| --- | --- |
| [![Notes editor](docs/screenshots/notes-current.png)](docs/screenshots/notes-current.png) | [![Addition timeline](docs/screenshots/charts-addition-timeline.png)](docs/screenshots/charts-addition-timeline.png) |

| Overview graph | Ratings by country |
| --- | --- |
| [![Overview graph](docs/screenshots/overview.png)](docs/screenshots/overview.png) | [![Ratings by country](docs/screenshots/charts.png)](docs/screenshots/charts.png) |

## How it works

| Area | Tools |
| --- | --- |
| Interface and build | React, TypeScript, Vite |
| Map and visualization | MapLibre GL JS, OpenFreeMap, D3, Recharts, Canvas |
| Notes editor | Tiptap and ProseMirror, Markdown, DOMPurify for HTML sanitization |
| Server and storage | Node.js, Express, PostgreSQL, browser storage |
| Speech recognition | whisper.cpp and the multilingual Whisper Small model, `ggml-small-q5_1.bin` |

### Engineering challenges

- **Comparing data fairly.** Countries publish data on different schedules, and some series are missing. The default comparison has 30 criteria in seven sections. The Atlos score uses indicators shared by the countries being compared and gives equal weight to each section. Context-only indicators are displayed alongside the scored ones and carry no weight in the index. The data comes from World Bank WDI/WGI and UNDP HDR. [Methodology and API](docs/comparison-api.md) · [Source review](docs/comparison-source-review-2026-11-05.md)
- **Keeping the Overview graph responsive.** The graph needs to respond to dragging while users work with the map or resize the panel. A spatial grid reduces collision checks, label caching reduces repeated work, and interpolation smooths motion between simulation ticks. [Performance measurements and test scenarios](docs/performance-2026-11-14.md)
- **Coordinating the map and the lower panel.** Resizing the lower panel recalculates the visible map area. Panning and zooming use separate gesture rules because mice and trackpads report input differently. [Map interaction review](docs/map-interaction-review.md)
- **Keeping workspace data isolated.** Each workspace has its own storage keys and save queues. This keeps a pending save or dictation result associated with the correct workspace when the user switches. Existing data remains available in the main workspace.

### Features in the local development version

- **Country size comparison.** Stack and move country outlines, copy and paste them with `Ctrl+C` and `Ctrl+V`, and undo the last action with `Ctrl+Z`. As an outline moves, the tool recalculates its geometry for the map projection.
- **Country counts.** Overview counts saved entries for countries and territories. Charts counts how many of the 195 states have been saved at least once. That set includes 193 UN member states and two observer states. Multiple entries for the same state count once in Charts.
- **Overview node motion.** The updated graph uses the available panel space, and connected nodes respond to the direction of dragging. The Overview screenshot shows this version.

Recent updates include a date filter in the addition timeline, a redesigned ratings ring, and a compact notes sidebar with flags. Compare has separate data and personal rankings, a 50/50 mode, and controls to reset and restore ratings. When the main basemap fails, the app can switch to a backup provider and then to bundled country outlines.

## Development history

The earliest surviving commit is dated **October 21, 2026**. On **November 22, 2026**, `main` had **73 commits** before this documentation update.

Logs for **November 4–21** record approximately **19 hours and 48 minutes of Codex activity**. The new period adds about 5 hours and 13 minutes to the previous 14 hours and 35 minutes. Overlapping intervals count once and gaps longer than 15 minutes are excluded. Manual work and time in unavailable chats were not measured.

## Models and tokens

Surviving logs for **November 4–21, 2026** confirm **at least 924,771,545 tokens** across seven models, including 321,460,031 added on November 18–21. Input includes cached tokens and output includes reasoning tokens. The new period uses changes in cumulative counters with duplicate snapshots excluded.

| Model | Input | Cached | Output | Reasoning | Total | API estimate, USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `gpt-6.2-sol` | 381,986,992 | 376,881,792 | 685,976 | 169,821 | 382,672,968 | 88.64 |
| `gpt-6.1-sol` | 345,613,374 | 338,555,008 | 1,286,244 | 571,626 | 346,899,618 | 89.93 |
| `gpt-6.1-terra` | 154,409,180 | 151,439,232 | 140,612 | 22,127 | 154,549,792 | 17.84 |
| `gpt-6-astra` | 25,560,153 | 23,577,344 | 40,538 | 5,183 | 25,600,691 | 45.43 |
| `gpt-6-sol` | 7,578,422 | 7,296,768 | 19,886 | 7,881 | 7,598,308 | 2.22 |
| `gpt-6-luna` | 7,028,788 | 6,619,648 | 10,173 | 3,504 | 7,038,961 | 0.07 |
| `gpt-6.2-astra` | 410,246 | 320,384 | 961 | 94 | 411,207 | 0.89 |
| **Logged total** | **922,587,155** | **904,690,176** | **2,184,390** | **780,236** | **924,771,545** | **245.01** |

The estimated API equivalent is **$245.01**, combining the previous $163.44 estimate and $81.57 for November 18–21. The new estimate applies Standard rates for uncached input, cached input, and output, with model-specific pricing for long contexts. Actual Codex charges and subscription costs are unknown. Whisper Small runs locally for dictation and is outside the table. [OpenAI API pricing](https://developers.openai.com/api/docs/pricing) · [GPT-6.2 Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol)

## What it would cost to build

**$12,500–$44,100** is an estimate for hiring a contractor to build a comparable desktop web app from scratch. It assumes **500–900 hours** for design, implementation, and testing at **$25–$49 per hour**, based on Clutch's survey of software development rates. The hours below are estimates based on the World Atlas feature set. [Clutch pricing guide](https://clutch.co/developers/pricing)

| Work | Estimated hours |
| --- | ---: |
| Flat map, globe, search, map controls, and country size comparison | 100–180 |
| Statistics ingestion and validation, scoring methodology, and comparison interface | 120–220 |
| Overview graph, simulation and performance, and Charts visualizations | 85–150 |
| Notes editor and dictation, workspaces, and data storage | 115–200 |
| Interface design, build setup, testing, and fixes | 80–150 |
| **Total** | **500–900** |

Paying separately for the same model calls would bring the combined estimate to **about $12,750–$44,350**. The estimate covers development of the current feature set. Hosting and ongoing maintenance are separate costs.

## Getting started

If Windows allows `Start World Atlas.bat` to run, double-click it after installing Node.js. It installs dependencies on first launch and opens the atlas in your browser. If Smart App Control blocks the downloaded file, use the commands below.

1. Download the [GitHub ZIP](https://github.com/albertovichrobert6-ai/world-atlas/archive/refs/heads/main.zip) and use Extract All, or clone the repository.
2. Install [Node.js 24 LTS](https://nodejs.org/en/download/) using the official Windows installer (.msi) with npm.
3. Open the folder containing `package.json`, type `cmd` in File Explorer’s address bar, and press Enter.

```bat
npm.cmd ci
npm.cmd start
```

Open [the atlas in your browser](http://127.0.0.1:39173/) and keep the terminal open. For later launches, run `npm.cmd start`. The extracted folder also contains [Start Here.html](Start%20Here.html) with setup instructions.

The downloaded app opens separately from the development server on port 5173. Its API uses port 39174. Places, notes, and settings stay in the current browser profile by default. A fresh profile starts with an empty atlas. Use backup export and import to move your data. The legacy PostgreSQL sync is for a single user and requires both `ATLAS_SINGLE_USER_SYNC=1` and `DATABASE_URL`. Use `npm.cmd run dev` for that mode. Detailed maps and external data refreshes need an internet connection. Install optional local dictation on Windows x64 with `npm.cmd run setup:speech`.

Build with `npm.cmd run build`.

Checks are available through `npm run test:map`, `npm run test:graph`, `npm run test:comparison`, `npm run test:charts`, `npm run test:notes`, and `npm run test:workspaces`.
