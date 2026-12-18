# Local Dev, Tests & CI — 18-12-2026

Feature report covering local tooling, verification and continuous integration.

## Local development — `scripts/dev.js`
- `has_flag`, `get_option`, `print_help` parse CLI flags (`--port`, `--db`, `--seed`, `--reset`, `--no-watch`, `--help`).
- `load_env_file`, `is_placeholder`, `make_env` merge `.env`/process env, reject production DB, generate placeholder OAuth/session config and localhost base URL.
- `date_now`, `sample_deals`, `seed_dev_database`, `prepare_database`, `main` create/seede `deals_memory.dev.db` with sample Steam/Epic/GOG active and expired deals, then spawn/watch `website.js` via Node.

## Test suite (`test/*.test.js`)
- `auth.test.js` — permission/manageable guild helpers.
- `db.test.js` — schema tables/columns (`sent_deals`, `guild_settings`, `changelog_entries`, reminders/history) and absence of removed `scan_requests`.
- `gog.test.js` — GOG catalog URL/normalization/giveaway state parsing.
- `roles.test.js` — per-store role mapping/fallback.
- `steam.test.js` — Steam end-date parser.
- `descriptions.test.js` — Steam/GOG ID extraction, placeholder descriptions.
- `epic.test.js` — Epic slug candidates/link validation/description extraction.
- `changelog.test.js` — changelog sanitizers and admin owner check.
- `render.test.js` — rendering helpers, deal type labels, ending-soon/archive/changelog/pagination/404 output, deal descriptions/security, metadata/screenshot rendering, branded titles, resized images/breadcrumbs.
- Run with `npm test` (Node built-in test runner + isolated env vars).

## CI and maintenance commands
- `.github/workflows/ci.yml` runs `npm ci`, `npm test` and JS syntax checks on every push/PR.
- `package.json` scripts: `start`, `start:web`, `start:bot`, `dev`, `backfill:descriptions`, `backfill:steam-thumbnails`, `backfill:game-info`, `test`.
