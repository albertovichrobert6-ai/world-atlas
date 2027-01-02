# World Atlas

[![World Atlas map with the United States country card, rating stars, and tagged countries](docs/screenshots/map.png)](docs/screenshots/map.png)

**A personal atlas for exploring countries, comparing published statistics, and keeping research notes.** Run it as a Windows desktop app or in a desktop browser from source.

**English** · [Русский](docs/languages/ru.md) · [Français](docs/languages/fr.md) · [Español](docs/languages/es.md) · [Português](docs/languages/pt.md) · [Deutsch](docs/languages/de.md)

[Getting started](#getting-started) · [Features](#features) · [Screenshots](#screenshots) · [Data and storage](#data-and-storage) · [Development history](#development-history)

## Getting started

### Open the browser edition

[Open World Atlas in your browser](https://albertovichrobert6-ai.github.io/world-atlas/). The hosted edition supports country tags, personal ratings, favorites, notes, workspaces, and backup links. It uses bundled country facts and local data. Run from source for server features such as geographic place search and published statistics in Compare.

### Windows app

Download the latest Windows x64 build without a GitHub account. The installer creates Start menu and desktop shortcuts. The portable build runs directly. [Installer](https://github.com/albertovichrobert6-ai/world-atlas/releases/latest/download/WorldAtlas-Setup.exe) · [Portable](https://github.com/albertovichrobert6-ai/world-atlas/releases/latest/download/WorldAtlas.exe) · [Release notes and checksums](https://github.com/albertovichrobert6-ai/world-atlas/releases/latest) · [Windows guide](docs/windows-desktop.md)

### Run from source in a desktop browser

1. Download the [desktop/electron source ZIP](https://github.com/albertovichrobert6-ai/world-atlas/archive/refs/heads/desktop/electron.zip) and choose **Extract All**. The download is about **73 MiB** and the extracted source is about **92 MiB**.
2. Install [Node.js 24 LTS](https://nodejs.org/en/download/) with npm.
3. If Windows has blocked the downloaded **Start World Atlas.bat**, right-click it, open **Properties**, select **Unblock** on the **General** tab if it appears, then select **Apply** and **OK**.
4. Double-click **Start World Atlas.bat**. Keep the launcher window open while you use the atlas.

If your Windows policy prevents running batch files, open a terminal in the folder containing `package.json` and run `npm.cmd ci` followed by `npm.cmd start`. The standard source launcher serves the [atlas in your browser](http://127.0.0.1:39173/). The bundled Node launcher uses port 5173 for its existing browser profile.

## Features

| View | What you can do |
| --- | --- |
| **Map and globe** | Search countries, cities and places, revisit recently selected countries, and tag countries and territories. Map pins fade in and out, and transition between a pin and a star when favorites change. Open country cards with sourced facts, notes, a personal rating and an independent Compare switch. Measure distances, draw on the map or stack country outlines to compare sizes. |
| **Overview** | Explore connections between tagged countries and territories. Drag nodes and open country notes. The settings menu has separate switches for the startup animation and for bubble motion while idle. |
| **Charts** | View personal ratings as charts, sort and filter saved countries, and browse the addition and removal timeline by date. The world count tracks the 193 UN member states and two observer states. |
| **Compare** | Compare up to six countries across 30 criteria in seven sections. Inspect the published value, unit, year and coverage. Switch between Data, Equal and You. Compare displays preliminary positions when coverage is limited and keeps distinct scores readable. |
| **Tags, Table and Favorites** | Use color-coded categories, browse a table of saved countries, and filter or sort favorites. Favorites and Compare have separate controls. |
| **Notes** | Open up to four country notes side by side, resize and rearrange panes, and edit with a shared toolbar. Switch individual notes between formatted text and a drawing canvas. Play audio recordings saved in notes or restored from a backup. |
| **Workspaces** | Keep independent collections for relocation, travel or study. Export a full atlas backup with workspaces, country notes, audio, comparisons and settings. |

## Screenshots

### Country comparison

Published statistics, personal ratings, and the final rankings for six countries.

[![Compare shows Ireland, Australia, the United States, Canada, Japan and New Zealand](docs/screenshots/comparison-current.png)](docs/screenshots/comparison-current.png)

### Atlas overview

The Overview graph groups saved countries and territories by tag and shows favorites and the average rating.

[![Overview graph with tagged countries and territories](docs/screenshots/overview.png)](docs/screenshots/overview.png)

### Ratings ring

The ring chart shows the average rating alongside individual country ratings, with colors for each tag.

[![Ring chart with the average rating in the center and country ratings alongside it](docs/screenshots/charts-ring.png)](docs/screenshots/charts-ring.png)

### More screenshots

| Addition timeline | Ratings by country |
| --- | --- |
| [![Daily additions and removals with running totals](docs/screenshots/charts-addition-timeline.png)](docs/screenshots/charts-addition-timeline.png) | [![Line chart of personal ratings with three- and seven-country moving averages](docs/screenshots/charts.png)](docs/screenshots/charts.png) |

| 3D ratings chart | Notes editor |
| --- | --- |
| [![3D chart of personal ratings with a list of countries](docs/screenshots/charts-3d.png)](docs/screenshots/charts-3d.png) | [![Country notes editor with formatting tools](docs/screenshots/notes-current.png)](docs/screenshots/notes-current.png) |

[Earlier screenshots and their original versions](docs/screenshots/gallery.md)

## Data and storage

For relocation planning, keep a shortlist in one workspace, compare published statistics with their sources and years, then record personal priorities alongside the data. For geography study, explore countries on the globe and keep country-specific notes and drawings in a separate workspace.

- **Country data.** The catalog contains 250 countries and territories, with bundled facts, flags and boundaries. The country facts were reviewed on December 4, 2026. [Country facts audit](docs/country-facts-audit.md)
- **Comparison data.** The December 5, 2026 snapshot covers 7,500 country–criterion cells. It contains 6,182 published values, of which 5,373 qualify for individual scores. The 30 criteria include 28 used in scoring and two for reference. [Comparison audit](docs/compare-verification/expansion.md) · [Methodology and API](docs/comparison-api.md)
- **Local profiles.** Source mode uses the current browser profile. Windows packages use `%APPDATA%\WorldAtlas` and keep up to three copies of Local Storage and IndexedDB under `Backups`. Use the export and import controls in Workspaces to move a full atlas between profiles. [Windows guide](docs/windows-desktop.md)
- **Moving a browser atlas by link.** In **Workspaces**, choose **Link with atlas backup** and then **Copy link**. Open it at the same accessible app address in another browser and confirm the restore. The link captures the current atlas, including private notes. Anyone who receives it can read the copy. For large atlases or a move to a different app address, use a backup file.
- **Network.** Country outlines, flags, the fallback basemap and saved personal content are available locally. Detailed map tiles, geocoding, some country facts and refreshes of external statistics require internet access. Previously fetched statistics remain subject to availability and age limits.

### Project layout

| Path | Contents |
| --- | --- |
| `src/` | React interface, MapLibre map, D3 visualizations, and Tiptap notes editor |
| `server/` | Node.js and Express API, comparison sources and country facts |
| `desktop/` | Electron shell, packaging and Windows checks |
| `public/` and `country-data/` | Artwork, flags, country catalog and bundled map data |
| `scripts/` and `tests/` | Launch tools, data audits and automated tests |
| `docs/` | Windows guide, screenshots, source audits and performance notes |

Browser storage and the Electron profile are the default storage modes. PostgreSQL sync is available for explicitly configured single-user web mode. [Windows guide](docs/windows-desktop.md) · [Map interaction review](docs/map-interaction-review.md) · [Performance notes](docs/performance-2026-11-26.md)

## Development history

The earliest preserved commit is dated **October 21, 2026**. Available project logs through **January 2, 2027** record approximately **55 hours 31 minutes** of Codex activity and **2,249,715,341 tokens**, including cached input. The latest audit adds **898,617,903 tokens** with a breakdown by model and token type. These are development figures. World Atlas runs without an OpenAI API key or a model download. [Usage breakdown and methodology](docs/development-history.md)

The December 3 benchmark estimated **565–980 hours** of commissioned development, or **$14,125–$48,020 USD**. [Effort estimate](docs/development-history.md#estimated-cost-to-build-the-december-3-scope)

## Build and test

On Windows x64 with Node.js 24:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build:desktop
npm.cmd run dist:portable
node desktop/smoke.mjs release/WorldAtlas.exe
npm.cmd run dist:installer
.\desktop\verify-installer.ps1
```

Build outputs go to `dist/` and `release/`. The Windows GitHub Actions workflow builds from `desktop/electron`. Release tags start with `desktop-v`. [Build and signing guide](docs/windows-desktop.md)

Flags are supplied by Flagpedia / Flagcdn and based on Wikimedia Commons artwork. [Flag artwork and attribution](docs/flags.md)

## License and contributions

The original World Atlas code is available under the [MIT License](LICENSE).
Third-party dependencies, map data, imagery, flags, and statistics are subject
to their respective upstream terms. See [flag attribution](docs/flags.md),
[map and data notes](#data-and-storage), and
[comparison sources](docs/comparison-api.md).

Report reproducible problems or suggest features in [GitHub Issues](https://github.com/albertovichrobert6-ai/world-atlas/issues). For code changes, run `npm test` and `npm run build` before opening a pull request.
