# Bot Runtime, Alerts & Ending Reminders — 18-12-2026

Feature report covering `free_game_deals_bot.js`, `bot/context.js`, `bot/guilds.js`, `bot/settings.js`, `bot/owner.js`, `bot/scan-alerts.js`, `bot/activity.js`, `bot/roles.js`, `bot/embeds.js`, `bot/scan.js` and `bot/cleanup.js`.

## Entry point
- `free_game_deals_bot.js` — Creates the Discord client, initializes the schema, resets scan state, registers slash commands, updates guild count, resolves owner notifications, syncs guilds, starts the immediate + 30-minute scan interval, starts activity rotation, and runs hourly expired-message cleanup. `shutdown(signal)` stops rotation and closes the client/database.
- `bot/context.js` — Shared `client`, SQLite `db`, `CLIENT_ID`, `BASE_URL`, `SCAN_INTERVAL`, `MAX_EMBEDS_PER_MESSAGE` and exit-on-missing-token check.

## Guilds and settings
- `bot/guilds.js`: `guild_roles` and `guild_channels` snapshot IDs/names; `sync_guild` upserts a server; `ensure_default_settings` creates missing settings; `remove_guild` deletes a removed server; `sync_all_guilds` refreshes all cached guilds; `register_guild_events` listens for join/update/delete events.
- `bot/settings.js`: timestamp helpers `get_meta_timestamp`/`set_meta_timestamp`; `get_last_scan_time`/`set_last_scan_time`; failure-state helpers `get_scan_had_errors`/`set_scan_had_errors` and `get_last_failure_alert_time`/`set_last_failure_alert_time`; scan-state helpers `get_scan_in_progress`/`set_scan_in_progress`, `set_last_scan_summary`/`get_last_scan_summary`; `record_scan_history(summary)` inserts/prunes `scan_history` to the latest 100 scans; `update_guild_count` stores cached server count.

## Notifications and roles
- `bot/owner.js`: `resolve_owner_id` resolves `OWNER_ID` or the Discord application owner; `send_dm` and `send_log` send to owner/log channel with timeout-safe error handling; `notify_owner` sends both; `summary_fields` normalizes scan data; `build_scan_failure_embed` and `build_scan_recovery_embed` build localized owner embeds.
- `bot/scan-alerts.js`: `handle_scan_alerts(summary)` sends failure alerts on new failures, throttles repeats to once every 6 hours, and sends recovery alerts after a failure streak ends.
- `bot/roles.js`: `get_store_option` maps commands to store columns; `role_column_for_store` resolves the per-store role column; `resolve_role_for_store` falls back to the global role when no store-specific role is set.
- `bot/activity.js`: `count_free_games` counts active stored deals; `activities_for` builds rotating status texts; `apply_next_activity` sets the Discord activity; `refresh_and_apply` refreshes the count and rotates; `start_activity_rotation`/`stop_activity_rotation` manage the interval timer.

## Embeds
- `bot/embeds.js`: `t` localizes a key using full locales or language codes; `truncate` and `chunk` bound Discord payload sizes; `build_embed` builds new-deal embeds with sanitized descriptions, fallback deal-type label, end timestamp, store color, link and thumbnail; `build_ending_embed` builds “Ending soon” embeds with Discord timestamps; `generate_embeds` and `generate_ending_embeds` adapt database rows for those builders.

## Scanning and reminders
- `bot/scan.js`:
  - `get_free_games` runs all store scrapers, deduplicates candidates, checks active duplicate IDs, marks ended deals only for successful store scans, and reports failed stores.
  - `mark_ended_deals` sets end dates for disappeared deals per store.
  - `save_sent_deals` persists new/updated deals including descriptions, deal type and rich metadata columns with safe array serialization and `COALESCE` preserving existing metadata.
  - `find_alert_channel` resolves the configured channel or `#free-games`; `channel_can_send` checks ViewChannel/SendMessages/EmbedLinks; `resolve_ping` resolves store/global roles and mention permission handling.
  - `send_ending_reminders(new_game_ids, errors)` finds active deals within each server’s reminder lead time, skips newly detected deals and already reminded rows, groups by store, respects store toggles, sends embeds, records `deal_reminders`, and returns message count.
  - `scan_loop` runs the entire scan: timestamps, scan-state flags, new-deal distribution to guilds, ending reminders, scan summary, scan-history recording, owner alerts, and final state cleanup.
  - `is_scan_running` reports whether a scan promise is active.
- `bot/cleanup.js`: `auto_delete_expired` removes expired deal embeds/messages, cleans `deal_messages`, removes related `deal_reminders`, and keeps deal history rows for the website.
