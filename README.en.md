# World Atlas

[Русский](README.md) · **English**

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

## Screenshots

These screenshots show the map with a country card and workspaces, the saved-place graph, personal ratings, the country comparison view, and the notes editor. Select any screenshot to open it at full resolution.

| Country comparison | Personal ratings |
| --- | --- |
| [![Six countries with published indicators and final scores](docs/screenshots/comparison.png)](docs/screenshots/comparison.png) | [![Personal country ratings in a horizontal bar chart](docs/screenshots/charts.png)](docs/screenshots/charts.png) |

| Notes editor | Overview graph |
| --- | --- |
| [![Country notes list and rich-text editor toolbar](docs/screenshots/notes.png)](docs/screenshots/notes.png) | [![Saved countries and territories grouped in the Overview graph](docs/screenshots/overview.png)](docs/screenshots/overview.png) |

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

## Development history

Work on World Atlas began about a month before this update. The earliest surviving commit is dated **October 21, 2026**. The `main` branch on GitHub had **61 commits** before the commit that added this update.

The surviving logs for **November 4–17, 2026** show approximately **14 hours and 35 minutes of Codex activity on the project**. The estimate uses event timestamps within completed or stopped tasks. Overlapping intervals count once, and gaps longer than 15 minutes are excluded. Total development time since October, including manual work and work in deleted chats, is unknown. The contractor budget below uses a separate estimate of the work required.

## Models and tokens

OpenAI Codex was used to develop World Atlas. The surviving logs for **November 4–17, 2026** confirm **at least 603,311,514 tokens** across six models. The count covers main project sessions and individual agent tasks with available records. Some chats were deleted, so total usage over the life of the project may be higher. The API cost in the table applies to the confirmed usage.

| Codex model | Input | Of which cached | Output | Of which reasoning | Total tokens | Estimated API cost, USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `gpt-6.1-sol` | 345,613,374 | 338,555,008 | 1,286,244 | 571,626 | 346,899,618 | 89.93 |
| `gpt-6.1-terra` | 154,409,180 | 151,439,232 | 140,612 | 22,127 | 154,549,792 | 17.84 |
| `gpt-6.2-sol` | 72,992,286 | 71,980,288 | 137,975 | 47,873 | 73,130,261 | 18.20 |
| `gpt-6-astra` | 19,497,563 | 17,943,552 | 34,804 | 4,947 | 19,532,367 | 35.22 |
| `gpt-6-sol` | 7,578,422 | 7,296,768 | 19,886 | 7,881 | 7,598,308 | 2.22 |
| `gpt-6-luna` | 1,596,661 | 1,460,096 | 4,507 | 2,502 | 1,601,168 | 0.03 |
| **Logged total** | **601,687,486** | **588,674,944** | **1,624,028** | **656,956** | **603,311,514** | **163.44** |

Total tokens are input plus output. Input includes cached tokens, and output includes reasoning tokens. The count uses changes in cumulative counters verified against individual responses and the model recorded for each turn. Duplicate snapshots and counts carried over when a session resumed were counted once.

The recorded calls would cost **$163.44** at OpenAI's Standard API rates. The estimate applies each model's rates for uncached input, cached input, and output, with long-context pricing for calls above 272,000 input tokens. Actual Codex charges are unknown. The estimate covers token usage and excludes subscriptions, paid tool calls, and taxes. [OpenAI API pricing](https://developers.openai.com/api/docs/pricing) · [GPT-6 Sol rates](https://developers.openai.com/api/docs/models/gpt-6-sol)

Whisper Small handles local dictation inside the app. The table covers models used during development.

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

Paying separately for the same model calls would bring the combined estimate to **about $12,700–$44,300**. The estimate covers development of the current feature set. Hosting and ongoing maintenance are separate costs.

## Getting started

On Windows, install Git, Node.js 24, and npm, then run these commands in PowerShell.

```powershell
git clone https://github.com/albertovichrobert6-ai/world-atlas.git
cd world-atlas
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/`. The API runs on port `4174`. If PostgreSQL is unavailable, the atlas can use browser storage. To connect PostgreSQL, set `DATABASE_URL` before starting the app. Map tiles and external data refreshes require a network connection.

If you already have a Windows setup with local tools in `.tools`, launch [Start World Atlas.bat](Start%20World%20Atlas.bat). It starts the servers, opens the browser, and sets up local dictation as needed. You can install dictation separately on Windows x64 with `npm run setup:speech`.

Build with `npm run build`. Checks are available through `npm run test:map`, `npm run test:graph`, `npm run test:comparison`, `npm run test:charts`, `npm run test:notes`, and `npm run test:workspaces`.
