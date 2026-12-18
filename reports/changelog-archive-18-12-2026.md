# Public Changelog Archive — 18-12-2026

Feature report for the public `/changelog` page and popup archive links.

## Route and rendering
- `GET /changelog` in `routes/admin.js` validates/clamps `?page`, counts published entries, queries 10 per page ordered by `updated_at DESC, id DESC`, and renders the page with no-cache.
- `render_changelog_page()` in `lib/render.js` escapes entry titles/versions/bodies, formats localized timestamps, builds pagination via `render_pagination` with `aria_label_key`, generates WebSite/CollectionPage/ItemList/Breadcrumb JSON-LD and applies SEO metadata.
- `templates/changelog.html` provides the public layout, topbar, breadcrumbs, entry list, pagination, footer and scripts.

## Popup and discovery
- `static/js/changelog.js` adds a “Changelog” link in the popup footer to `/changelog#entry-<id>`.
- Footers on homepage, stats, collection and deal pages include a Changelog link; sitemap includes `/changelog`.
- CSS in `static/css/style.css` styles archive entries and popup link.
