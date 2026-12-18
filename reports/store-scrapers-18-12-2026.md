# Store Scrapers & Descriptions — 18-12-2026

Feature report covering `scrapers/http.js`, `scrapers/steam.js`, `scrapers/epic_games.js`, `scrapers/gog.js` and `lib/descriptions.js`.

## Shared HTTP
- `scrapers/http.js`: `sleep(ms)` delays retries; `fetch_with_retry(url, options, attempts)` uses Axios with a Chrome user agent, 15s default timeout, configurable timeout/attempts, and retries only retryable/5xx/429 failures.

## Steam — `scrapers/steam.js`
- `is_free_price(final_price, discount_percent)` detects 100% discounts/free listings.
- `fetch_steam_details(app_id, options)` calls Steam `appdetails` and returns the full game data object or `null`; shared by descriptions, metadata and backfills.
- `fetch_steam_description(app_id, options)` derives a sanitized short/long description from `fetch_steam_details`.
- `extract_free_to_keep_end(html)` extracts the Unix end timestamp from Steam’s `free_to_keep_ends` field in store-page HTML/escaped JSON.
- `fetch_steam_end_date(app_id)` fetches the Steam store page with cookies and parses the exact free-to-keep expiry.
- `scrape_steam()` scans Steam free/discounted search pages, filters out non-games by title and final `appdetails.type !== 'game'`, enriches each game with description, header image, developer, publisher, genres, release date, screenshots and exact end date; removes non-game results from the candidate map.

## Epic Games — `scrapers/epic_games.js`
- `get_active_promotion(game, now_ms)` finds a currently active promotional offer window.
- `epic_slug_from_link(link)` safely extracts a product slug only from Epic host links.
- `epic_slug_candidates(slug)` builds candidate content slugs (exact, base before `--`, suffix-stripped variants).
- `extract_epic_description(data)` reads the best description from Epic’s product content pages, preferring the home page short description.
- `fetch_epic_description(slug, options)` tries candidate slugs through Epic’s content API with timeout/retry options and safe 404 handling.
- `scrape_epic(options)` reads the free-games promotions API, validates active zero-price offers, builds deals with best-effort developer/publisher fields, and enriches title-only descriptions through the content API.

## GOG — `scrapers/gog.js`
- `build_catalog_url(page)` builds the GOG catalog query for temporary 100% discounts.
- `normalize_product(product)` filters catalog entries to real games with base price above zero, rejects permanently free products and DLC-like titles, and builds a discount deal.
- `normalize_giveaway_product(product, end_date_value)` builds a giveaway deal with exact parsed end date.
- `extract_store_state(html)` parses the embedded `gogcom-store-state` JSON from the GOG homepage.
- `collect_giveaway_sections(state)` locates `GIVEAWAY_SECTION` entries in the homepage SSR state.
- `fetch_gog_homepage_giveaways()` fetches the homepage and section endpoints to obtain current giveaways.
- `fetch_gog_product_details(product_id, options)` fetches description and release date from the GOG product endpoint with sanitization/timeout handling.
- `fetch_gog_description(product_id, options)` wrapper returning just the description.
- `scrape_gog()` scans homepage giveaways first and catalog discounts second, enriches descriptions/release dates, and reports success only when the homepage giveaway source worked.

## Lazy descriptions & maintenance
- `lib/descriptions.js`: `steam_app_id`, `gog_product_id`, `deal_is_epic`, `deal_is_gog` identify store records; `fetch_epic_description` tries content API by slug then cached promotion results; `fetch_description_for_deal` dispatches per store; `is_placeholder_description` detects empty/title-only descriptions; `ensure_deal_description` fetches/persists missing descriptions with in-flight deduplication and timeout; `clear_epic_description_cache` resets the promotion cache.
- `scripts/backfill_descriptions.js` fills missing/title-only descriptions for active and expired deals.
- `scripts/backfill_steam_thumbnails.js` refreshes Steam cover URLs to current `shared.akamai.steamstatic.com` assets.
- `scripts/backfill_game_info.js` fills developer, publisher, genres, release date and screenshots for existing Steam/GOG deals.
