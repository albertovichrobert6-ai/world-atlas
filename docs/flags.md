# Flag artwork

World Atlas uses Flagcdn / Flagpedia artwork based on Wikimedia Commons assets. The 250 local SVG files cover the countries and territories in the app, including Kosovo (XK). The manifest records the original dimensions, retrieval date, source URLs and SHA-256 checksums. [Manifest](../public/flags/manifest.json) · [Flagpedia terms and attribution](https://flagpedia.net/download/api)

Run `npm.cmd run sync:flags` to refresh and validate the catalog. The app tries the local SVG, the bundled PNG fallback and then the country's ISO code. Compare uses a uniform rectangular frame and Overview uses circular sprites. Flags with identifying artwork near an edge use a custom crop or retain the entire flag.
