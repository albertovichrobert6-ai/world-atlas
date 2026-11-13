Country flags from Flagcdn / Flagpedia, based on Wikimedia Commons assets.
Source and usage information https://flagpedia.net/download/api

The canonical local assets are the 250 SVG files in svg/.
manifest.json records source URLs, retrieval dates, original aspect ratios and SHA-256 hashes.
Run scripts/sync-flags.mjs to download and validate the same catalog again.
The existing 320px PNG files remain as local fallback assets.

The catalog contains ISO 3166-1 countries and territories and XK (Kosovo),
matching the map. It excludes unions, pseudo-locales and retired codes.
FlagImage and flagAssets share SVG → PNG → ISO-code fallback behavior.
Compare uses a uniform 3:2 cover area. Overview crops the proportional image
into its circle. Transparent parts use the same neutral background in both.
SVG roots have explicit proportional dimensions for reliable Canvas cropping.
Circle crops for Qatar and Zambia keep their identifying artwork visible.
