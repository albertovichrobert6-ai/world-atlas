# World Atlas for Windows

The [source ZIP](https://github.com/albertovichrobert6-ai/world-atlas/archive/refs/heads/desktop/electron.zip) is also available for running from source. Install Node.js 24 LTS and run `Start World Atlas.bat`. The launcher installs npm dependencies on the first run. [Source setup](../README.md#getting-started)

The Windows builds include Electron and the local API. **WorldAtlas.exe** runs directly. **WorldAtlas-Setup.exe** installs for the current Windows user and creates shortcuts. Published Windows packages are listed in [GitHub Releases](https://github.com/albertovichrobert6-ai/world-atlas/releases).

## Downloads

Both Windows x64 packages are public. GitHub lists the current file sizes and SHA-256 checksums on the release page. Windows SmartScreen may show a warning for unsigned packages. [Installer](https://github.com/albertovichrobert6-ai/world-atlas/releases/latest/download/WorldAtlas-Setup.exe) · [Portable build](https://github.com/albertovichrobert6-ai/world-atlas/releases/latest/download/WorldAtlas.exe) · [Latest release](https://github.com/albertovichrobert6-ai/world-atlas/releases/latest)

## Data and migration

Both packages use **%APPDATA%\WorldAtlas** by default. Local Storage and IndexedDB are associated with the stable `world-atlas://app/` application address. Updating the app, moving the portable executable, and changing the embedded API port preserve the profile. The installer retains the profile by default when uninstalling.

- For a full browser-to-Electron transfer, open the source app in the browser profile and at the address where your atlas is saved. Export a full atlas backup from **Workspaces**, then import it in the Windows app. It includes workspaces, notes and audio, comparisons and settings. The import prepares the replacement data before switching to it and asks for confirmation.
- Earlier exports for country data and settings are also supported through their corresponding import controls. Use the full atlas backup to migrate comparison ratings and multiple workspaces.
- Before opening its window, Electron keeps up to three copies of Local Storage and IndexedDB in **%APPDATA%\WorldAtlas\Backups**. For a manual restore, close the app, rename the current storage directories for safekeeping, and copy them back from the chosen backup. Use the **World Atlas** menu to open the user data folder.

## Architecture

| Component | Source mode | Windows package |
| --- | --- | --- |
| React, MapLibre, notes and charts | Vite serves the frontend | The package serves the built frontend through the internal protocol |
| Express | A local Node.js process serves the API | The bundled API listens on a loopback port and uses a per-run token. The frontend accesses it through the internal app protocol. |
| Personal data | Browser storage, with optional PostgreSQL for explicit single-user sync | The Windows user profile |
| Maps and statistics | Bundled country boundaries, flags and a fallback basemap. Detailed tiles, geocoding, some country facts and source refreshes use the network. | The same sources, with local caches under the Windows profile |

The Electron renderer uses context isolation and sandboxing. The shell opens external HTTPS links in the system browser and stops the embedded API on exit.

The portable source launcher creates a token for the local frontend proxy when single-user PostgreSQL sync is enabled. For a manually started development frontend and API, set `ATLAS_SINGLE_USER_SYNC=1`, `DATABASE_URL` and the same random 64-character hexadecimal `ATLAS_SYNC_TOKEN` in both processes. Open the frontend on its loopback address so its local proxy can authorize private API requests.

## Build and release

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

Packages are written to `release/`. Use `npm.cmd run desktop` to launch Electron from source. If Electron's binary is missing, install it with `npx install-electron`. The browser entry points are `npm.cmd start` and `npm.cmd run dev`.

GitHub Actions checks both Windows packages on pushes to `desktop/electron`. Use **Run workflow** to keep the portable EXE as a test artifact for one day.

A tag such as `desktop-v0.1.0` builds and verifies both Windows packages. The same job attaches the portable EXE, installer and SHA-256 checksums directly to the release. The secrets `WINDOWS_CSC_LINK` and `WINDOWS_CSC_KEY_PASSWORD` supply the publisher certificate. The workflow verifies both signatures before publishing a signed release. An unsigned build is saved as a draft release. [Windows workflow](../.github/workflows/desktop-windows.yml)
