# World Atlas

## Start on Windows

1. If you downloaded a ZIP, right-click it and select **Extract All**.
2. Install [Node.js 24 LTS](https://nodejs.org/en/download/) with npm if you do not already have it.
3. In the extracted folder, right-click **Start World Atlas.bat** and select **Properties**. On the **General** tab, if **Unblock** appears under **Security**, check it and click **Apply**, then **OK**.
4. Double-click **Start World Atlas.bat**. The first launch may take a few minutes while it installs dependencies. Keep the command window open while using the atlas.

## Project folders

| Folder | Contents |
| --- | --- |
| [country-data](country-data/) | Country and territory codes, map boundaries, and flag aliases. |
| [src](src/) | Browser interface, including the map, notes, charts, and workspaces. |
| [server](server/) | Local API for country profiles and comparison statistics. |
| [public](public/) | Files served directly to the browser, including country flags. |
| [scripts](scripts/) | Startup and data maintenance scripts. |
| [desktop](desktop/) | Electron packaging and Windows desktop integration. |
| [tests](tests/) | Automated checks. |
| [docs](docs/) | Technical reference and data audits. |

The browser profile stores your places, notes, and settings. The local `data/` folder holds server caches and any optional PostgreSQL data. The `node_modules/`, `dist/`, and `release/` folders contain installed dependencies, web builds, and Windows packages.

Flags are from Flagpedia / Flagcdn and based on Wikimedia Commons assets. The flag manifest records source URLs and checksums. [Flagpedia source and usage information](https://flagpedia.net/download/api).
