# Security, Rate Limiting & Legal — 18-12-2026

Feature report covering configuration, security middleware, rate limits, privacy policy and terms.

## Configuration & sessions
- `lib/config.js`: loads env, enforces `SESSION_SECRET` minimum length/entropy, validates `CALLBACK_URL`/`BASE_URL` HTTPS in production, reads AdSense config and exports supported languages + active-deal SQL fragment.
- `lib/session-store.js`: SQLite session persistence with TTL, cleanup and safe upsert/destroy.
- `website.js`: `TRUST_PROXY` normalization, Helmet CSP (scripts/styles/fonts/images/connections/frames), `X-Robots-Tag` for API/auth, body limits (16kb), secure HttpOnly SameSite cookies, CSRF and auth protection on mutating dashboard/admin routes.

## Rate limiting
- Public `/api/*` limiter: **1000 requests / 15 min per IP**, standard draft-8 `RateLimit` headers, OPTIONS skipped, JSON 429 message.
- `auth_limiter`: **30 requests / 15 min** on `/auth/discord`.
- `sitemap_limiter`: **180 requests / 15 min** for `/sitemap.xml` and `/feed.xml`.
- Verified locally: API requests 1–1000 succeed, #1001 returns 429, other IP unaffected; auth requests 1–30 allowed, #31 returns 429. Live header confirms `1000-in-15min`.

## Admin/changelog security
- Owner-only checks (`OWNER_ID`), CSRF tokens for POST/PATCH/DELETE, strict ID/boolean validation, length-normalized input, escaped HTML/JSON output, `noindex`/robots disallow for admin pages.

## Privacy Policy & Terms (all 7 languages)
- Updated `privacyBody` explains bot storage (server/channel IDs, settings, cached roles/channels), Discord OAuth data, localStorage/sessionStorage keys (`lang`, consent, adblock notice, changelog seen), anonymous Umami stats, IP/rate-limit logs, owner admin/changelog storage and AdSense consent.
- Updated `tosBody` covers bot/website/dashboard/changelog popups, availability disclaimer, affiliation, acceptable use/rate-limit abuse, admin-published announcements, modification rights and GPLv3 licensing.
- Legal modals load these translations through `/api/config`.
