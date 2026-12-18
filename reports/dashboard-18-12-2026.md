# Discord Auth, Dashboard & QoL — 18-12-2026

Feature report covering `routes/auth.js`, `routes/dashboard.js`, `routes/dashboard-api.js`, `static/dashboard.html`, `static/js/dashboard.js`, `static/css/dashboard.css` and `lib/session-store.js`.

## Authentication and sessions
- `routes/auth.js`: `can_manage_guild(permissions)` checks Administrator/Manage Server; `manageable_guilds(profile)` filters Discord guilds to manageable ones; `register_auth_routes` configures Passport Discord OAuth (identify + guilds, state CSRF), callback redirect, and POST-only logout with cookie clearing.
- `lib/session-store.js`: `SQLiteSessionStore` implements `get`, `set`, `destroy`, `touch` and hourly `_cleanup` against SQLite; `_expires` computes TTLs; avoids in-memory session loss across restarts.

## API — `routes/dashboard-api.js`
- `is_valid_role`, `get_csrf_token`, `require_auth`, `manageable_guild_map`, `parse_roles`, `parse_channels`, `parse_json`, `normalize_settings`, `get_meta_value` support validation, session CSRF and settings normalization (including per-store roles, reminders and reminder hours).
- `GET /api/dashboard` returns manageable servers with roles, channels and normalized settings.
- `GET /api/dashboard/status` returns scan state, last scan, estimated `next_scan_at`, last 10 `history` entries, active/total counts and update timestamp.
- `POST /api/dashboard/test-alert` validates CSRF, guild manageability and channel, then sends a sample localized embed via Discord REST using the bot token; handles missing token, invalid channel and Discord/network errors.
- `PATCH /api/dashboard/guilds/:id` validates language, ping/store roles, channel, store toggles, reminders toggle and 1–168h lead time, then upserts all settings.

## Dashboard UI
- `static/dashboard.html` — Status card (last scan, next scan, active games, errors, new deals, messages, duration), error report/details, recent-scan history, server list, settings form with language, global/store roles, channel, alert preview/test buttons, store toggles, ending reminder controls, save button and admin-changelog link.
- `static/js/dashboard.js`: `tr`, `current_locale`, `format_number`, `format_date`, `format_duration`, `avatar_url`, `guild_icon_url`, `show_login_prompt`, `show_content`, `build_nav`, `render_languages`, `render_roles`, `render_store_roles`, `render_channels`, `render_guild_list`, `select_guild`, `set_status`, `set_scan_state`, `set_alert_status`, `render_alert_preview`, `send_test_alert`, `render_history`, `update_status_display`, `schedule_status_poll`, `load_status`, `build_scan_report`, `download_errors`, `load_dashboard`, `save_settings`, and `init`.
- `static/css/dashboard.css` — Responsive status grid, preview embed, reminder controls, history rows, admin changelog styles, equal-width setup panels and hidden-element compatibility.
- `routes/dashboard.js`: `register_dashboard_routes` renders `/dashboard` with SEO/noindex metadata and redirects `/dashboard.html`.
