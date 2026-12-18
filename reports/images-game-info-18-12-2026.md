# Images, Descriptions & Game Metadata — 18-12-2026

Feature report covering image optimization, descriptions, covers and richer game details.

## Image & sanitization helpers — `lib/sanitize.js`
- `clean_description` strips scripts/styles/tags and limits text; `clean_text` normalizes whitespace/control chars; `host_is_allowed`, `safe_url`, `safe_link`, `safe_image` enforce HTTPS and store host allowlists.
- `optimized_image_url(value, width, height)` validates the image then adds Epic CDN resizing parameters (`resize=1&w=…&h=…&quality=medium`), reducing multi-MB Epic images to tens of KB; Steam/GOG URLs pass through unchanged.
- `infer_store` determines store from URL; `store_color` maps store colors for Discord embeds.

## Usage of optimized images
- API `/api/games` returns 640×360 thumbnails; homepage/grid cards use 640×360; deal pages use 800×450 visible image and 1200×630 OG/social/JSON-LD image. Steam covers use the `header_image` from appdetails; GOG/Epic URLs remain allowlisted.

## Descriptions and metadata
- Lazy description resolution in `lib/descriptions.js` (see scraper report).
- Steam `fetch_steam_details` supplies developer, publisher, genres, release date and screenshots alongside description/end date; GOG details fetch release date; Epic promotions expose best-effort developer/publisher fields.
- `save_sent_deals` persists metadata with JSON serialization and `COALESCE` to preserve old values.
- Deal pages render a localized “Game details” grid and screenshot gallery; JSON-LD adds author/developer, publisher, genres, screenshots and release date.
- Maintenance scripts: `backfill_descriptions.js`, `backfill_steam_thumbnails.js`, `backfill_game_info.js` (package scripts `backfill:descriptions`, `backfill:steam-thumbnails`, `backfill:game-info`).

## Reports/SEO effects
- Smaller images improve Core Web Vitals/LCP and reduce bandwidth; image URLs are safe/allowlisted; screenshots use lazy loading and 16:9 sizing; rich metadata improves product search snippets.
