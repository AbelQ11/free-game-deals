# Changelog Admin, Popup & Public Archive — 18-12-2026

Feature report for the owner-only changelog editor, public popup and public archive.

## Helpers
- `lib/admin.js`: `owner_id()` reads and validates `OWNER_ID`; `is_admin_user(user)` checks a Discord user against the configured owner.
- `lib/changelog.js`: `clean_multiline` normalizes line endings, removes control characters, trims lines, collapses excess blank lines and enforces length; `normalize_title`, `normalize_version`, `normalize_body` provide bounded sanitized input for entries.

## Routes — `routes/admin.js`
- `get_csrf_token(req)` creates/returns a session CSRF token; `require_admin` enforces authenticated owner access; `require_csrf` validates the `X-CSRF-Token` header; `parse_id`, `parse_published`, `serialize_entry` validate/normalize IDs, booleans and JSON responses.
- `register_admin_routes(app, ...)` registers:
  - `GET /api/changelog` — newest published entry only, cached publicly for 30s with stale-while-revalidate; feeds the website popup.
  - `GET /changelog` — paginated public archive of published entries (10 per page) with localized metadata, structured data and canonical/hreflang URLs.
  - `GET /admin/changelog` and `/admin/changelog.html` — noindex admin interface and canonical redirect.
  - `GET /api/admin/changelog` — owner-only list of all entries plus CSRF token.
  - `POST /api/admin/changelog` — create entry with validation, published flag and timestamps.
  - `PATCH /api/admin/changelog/:id` — partial update of title/version/body/published, updating `updated_at`.
  - `DELETE /api/admin/changelog/:id` — owner-only deletion.

## Admin UI
- `static/admin-changelog.html` — noindex admin page with login/denied prompts, entry form, published checkbox, saved-entry list, cancel edit and dashboard link.
- `static/js/admin-changelog.js` — `tr`, `locale`, `set_status`, login/denied/content toggles, `reset_form`, `render_entries`, `begin_edit`, `parse_json`, `load_entries`, `save_entry`, `delete_entry`, `init`, and language-change re-render.
- `static/dashboard.html` + `static/js/dashboard.js` — owner-only Dashboard “Manage changelog” link shown from `/api/user` `is_admin`.

## Public popup and archive
- `static/js/changelog.js` — fetches `/api/changelog`, compares `id:updated_at` with `localStorage` key `fgd_changelog_seen`, builds a safe DOM popup with title/version/body, links to `/changelog#entry-ID`, supports close/dismiss/Escape, and marks the entry seen only on dismissal.
- `templates/changelog.html` + `render_changelog_page` in `lib/render.js` — renders entries with escaped text, version/date badges, pagination, canonical/hreflang, CollectionPage/ItemList/Breadcrumb JSON-LD and public footer links.
- Changelog links were added to footers and the sitemap; admin pages are excluded via `noindex` and `/admin/` robots disallow.
