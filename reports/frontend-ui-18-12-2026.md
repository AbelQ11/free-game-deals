# Frontend UI, Topbar & Interactions — 18-12-2026

Feature report covering CSS and browser scripts.

## Stylesheets
- `static/css/variables.css` — color palette, typography variables, radii and container width.
- `static/css/style.css` — global base/reset, `[hidden]` safety rule, buttons, sticky compact topbar (price-tag SVG mark, primary Ending soon/Stats links, minimal language/login/profile controls, responsive mobile layout), hero, Discord preview, sections, accordion, cards/grid, errors/404 centered joke, legal/adblock/cookie modals, changelog popup/archive, game metadata grid, screenshots, responsive rules.
- `static/css/dashboard.css` — dashboard/status cards, preview embed, reminders, history rows, admin changelog editor/list, responsive grids.
- `static/css/stats.css` — stats cards/chart styling.

## Frontend scripts
- `static/js/main.js` — homepage language bootstrap, translations/API config loading, invite URL wiring, ads init, user auth/profile nav, game cards rendering with optimized images/deal labels/dates, homepage preview, language switching, legal modal open/close, accordions.
- `static/js/page-i18n.js` — shared secondary-page language detection/cookie, config fetch, data-i18n application (including store placeholders), auto-injected language dropdown into `.nav-actions`, `fgd:language` event dispatch and `window.FGDI18n` API.
- `static/js/auth-nav.js` — secondary-page user auth/profile display with login fallback; profile links to dashboard.
- `static/js/stats.js` — stats page number animation, store chart tabs/rendering, live stats fetch, user nav profile, legal modals.
- `static/js/dashboard.js` — dashboard auth, server selection, settings forms, status polling, preview/test alerts, history, error reports, admin link.
- `static/js/admin-changelog.js` — admin CRUD interface.
- `static/js/changelog.js` — public changelog popup with localStorage seen token and safe DOM rendering.
- `static/js/ads.js` — consent-gated AdSense loader, cookie banner, non-blocking adblock notice detection and dismissal.
- `static/js/auth-nav.js` / `static/js/page-i18n.js` include versioned cache-busting query strings; styles and scripts are bumped after changes.
