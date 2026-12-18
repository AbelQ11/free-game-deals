# Database & Data Model — 18-12-2026

Feature report for `free-game-deals/lib/db.js` and the persistent data used by the bot and website.

## Connection helpers
- `open_database(db_path)` — Opens SQLite with WAL mode, `busyTimeout=5000`, `synchronous=NORMAL` and foreign keys enabled so the bot and website can share the file safely.
- `run_query(db, query, params)` — Promise wrapper around `db.all`; used for lists, counts and history queries.
- `run_get(db, query, params)` — Promise wrapper around `db.get`; used for single-record lookups such as a deal, guild setting, changelog entry or status row.
- `run_exec(db, query, params)` — Promise wrapper around `db.run`; returns `{ lastID, changes }` for inserts/updates/deletes and migrations.

## Schema and migrations — `ensure_schema(db)`
- `sent_deals` — Stores tracked deals: `id`, `title`, `thumb`, `link`, `description`, `date`, `end_date`, `store`, `deal_type`, and new metadata columns `developer`, `publisher`, `genres` (JSON array), `release_date`, `screenshots` (JSON array), plus `notified`.
- `guild_settings` — Per-server configuration: language, global ping role, store toggles, alert channel, per-store roles, and ending-reminder settings `reminders_on` (default 0) and `reminder_hours` (default 24).
- `guilds` — Cached server name/icon/owner plus JSON `roles` and `channels` snapshots for the dashboard.
- `bot_meta` — Key/value health and scan state: last scan time, last scan summary, scan in progress, scan error state and failure-alert throttle timestamp.
- `deal_messages` — Tracks which Discord message IDs announced which deals for cleanup.
- `changelog_entries` — Admin-published updates: title, optional version, body, published flag and timestamps.
- `deal_reminders` — One row per `(deal_id, guild_id)` so ending-soon reminders are sent only once per server/deal.
- `scan_history` — Recent scan summaries (started/finished timestamps, duration, new deals, messages sent, errors JSON).
- Legacy migrations add missing columns safely, drop the removed manual-scan `scan_requests` table, normalize legacy stores and empty end dates, and create indexes for dates, stores, notifications, deal messages, guild sync, changelog publishing, reminders and scan history.
