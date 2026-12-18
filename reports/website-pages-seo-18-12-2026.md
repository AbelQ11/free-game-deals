# Website Pages, Rendering & SEO — 18-12-2026

Feature report covering `website.js`, `routes/pages.js`, `routes/api.js`, `routes/dashboard.js`, `lib/render.js` and HTML templates.

## Server entry — `website.js`
- Configures Helmet CSP/security headers, compression, request-size limits, rate limiters, `/api/` and `/auth/` noindex, HTTPS-aware sessions, Passport, all route modules, static file caching, JSON/plain-text API/auth 404s and the custom localized HTML 404 handler.
- `start()` opens schema, listens and logs startup; `shutdown(signal)` closes HTTP/database cleanly.

## Page routes — `routes/pages.js`
- `send_not_found(req, res)` fetches cached localized Chuck Norris joke and renders the 404 page with `noindex` headers.
- `register_page_routes`: sitemap generation (`sitemap_alternates`, `sitemap_entry`, `/sitemap.xml`), `/robots.txt`, `/ads.txt`, `/feed.xml` RSS, `/site.webmanifest`, homepage (active deals + ending-soon section), `/stats`, store landing pages (`Steam`, `Epic Games`, `GOG`), `/free-games-this-week`, `/free-games/ending-soon`, `/archive` (paginated expired deals), `/deal/:id` (expired/active status, lazy description fetch, related deals) and `/index.html`/`/stats.html` redirects.

## Public API — `routes/api.js`
- `empty_store_counts`, `store_key` support stats; `GET /api/user` reports login + `is_admin`; `GET /api/config` returns invite URL, translations and AdSense config; `GET /api/games` returns active deals with optimized thumbnails/descriptions/deal_type; `GET /api/stats` aggregates guild/server counts, total/active deals and per-store totals.

## Rendering — `lib/render.js`
- Escaping/formatting: `escape_xml`, `escape_html`, `serialize_json_ld` (escapes `<`, `>`, `&`, line separators), `store_badge_html`, `parse_deal_date`, `locale_for`, `format_date_text`, `format_unix_text`, `clamp_text`, `translate`.
- Deal helpers: `deal_type_fallback_key`, `deal_type_fallback_label`, `deal_is_active`, `parse_text_list`, `store_landing_path`, `render_related_cards`, `render_deal_page` (SEO/OG/Twitter/canonical/hreflang/JSON-LD, breadcrumbs with store level, optimized images, game metadata/screenshots, expired banner), `render_game_cards` (optimized 640×360 cards, badges, lazy loading, archive styling), `render_ending_soon_section`.
- Collections/pagination/changelog: `render_pagination`, `render_store_links`, `render_store_faq`, `render_collection_json_ld`, `render_collection_page`, `render_changelog_page`, `render_not_found_page`.
- Localization/i18n: `fill_i18n`, `get_request_lang` (query, cookie, Accept-Language), `og_locale`, `og_locale_alternates`, `lang_url`, `hreflang_html`, `set_lang_headers` (Content-Language/Vary/cookie).
- Metadata/templates: `apply_page_meta`, `load_template`, `get_index_template`, `get_index_html`, `get_stats_html`, `get_dashboard_html`, `get_admin_changelog_html`, `get_deal_template`, `get_collection_template`, `get_not_found_template`.

## Templates and static pages
- `static/index.html` — server-rendered homepage with ending-soon section, topbar, commands, store links, ads, legal modals, cookie banner, ads/main/changelog scripts.
- `templates/deal.html` — product page with metadata/screenshot placeholders, breadcrumbs, status banner, rating-safe JSON-LD.
- `templates/collection.html` — store/ending-soon/archive collection pages with archive banner, grid class, pagination and FAQ.
- `templates/changelog.html` — public changelog archive.
- `templates/404.html` — personalized centered 404 with Chuck Norris joke and helpful links.
- `static/stats.html`, `static/dashboard.html`, `static/admin-changelog.html` — stats, dashboard and admin UI shells.

## Sitemap / feeds / discoverability
- Sitemap includes homepage, store pages, this-week, ending-soon, archive, changelog, stats and up to 500 deal pages with language alternates and deal images; RSS includes active deals; `robots.txt` blocks API/auth/admin/dashboard and points to sitemap.
