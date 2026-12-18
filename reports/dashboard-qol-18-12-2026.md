# Dashboard Quality-of-Life Improvements — 18-12-2026

Feature report for alert preview, test alerts, next scan time, recent scan history and reminder controls.

## Backend
- `bot/settings.js` — `record_scan_history(summary)` inserts each scan summary into `scan_history` and prunes old entries; called from `scan_loop()`.
- `lib/db.js` — adds `scan_history` table/index and reminder columns.
- `routes/dashboard-api.js`:
  - `GET /api/dashboard/status` now returns `next_scan_at` (last scan + 30 min) and `history` (latest 10 scans with parsed errors).
  - `PATCH /api/dashboard/guilds/:id` validates/persists `reminders_on` and `reminder_hours`.
  - `POST /api/dashboard/test-alert` checks CSRF/guild/channel, builds a localized sample embed and sends it via Discord REST with timeout/error handling.

## Frontend
- `static/dashboard.html` — next-scan text in status header, recent-scans details section, alert Preview/Send test alert buttons, preview panel/status, reminder toggle + lead-time selector.
- `static/js/dashboard.js` — `render_alert_preview`, `send_test_alert`, `render_history`, `set_alert_status`, updated `update_status_display`, `select_guild`, `save_settings`, init listeners and language refresh.
- `static/css/dashboard.css` — styling for status times, preview embed, reminder controls and history rows.
- New translation keys across all 7 languages for next scan, reminders, preview/test alerts and scan history.
