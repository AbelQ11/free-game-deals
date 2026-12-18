# Ending-Soon Reminders & `/remind` — 18-12-2026

Feature report for automatic server ending-soon reminders, `/remind`, settings and storage.

## Command and settings
- `build_commands()` adds `/remind` with optional `enabled` and `hours` (1–168) options.
- `handle_interaction()` `/remind` handler is admin-only, ensures a `guild_settings` row, validates hours, updates `reminders_on`/`reminder_hours`, and replies with localized current status/lead time.
- `lib/db.js` adds `reminders_on INTEGER DEFAULT 0`, `reminder_hours INTEGER DEFAULT 24`, and the `deal_reminders(deal_id, guild_id, sent_at)` table with index.
- Dashboard API `normalize_settings` and `PATCH /api/dashboard/guilds/:id` validate/persist reminder settings.

## Sending logic — `bot/scan.js`
- `find_alert_channel(guild, conf)` resolves configured channel or `#free-games`.
- `channel_can_send(channel, guild)` checks ViewChannel/SendMessages/EmbedLinks.
- `resolve_ping(guild, conf, store, can_ping)` resolves store/global role mention text and allowed-mentions safely.
- `send_ending_reminders(new_game_ids, errors)` loads active deals with known future end dates, servers with `reminders_on=1`, existing `deal_reminders`, respects store toggles, skips newly discovered deals and already reminded deals, groups by store, sends `build_ending_embed` messages with history button, inserts `deal_reminders` rows after success, and returns sent message count.
- `scan_loop()` calls `send_ending_reminders` on every scan after new-deal distribution; reminder messages count toward `messages_sent` and errors are reported in the scan summary/alerts.

## Cleanup and translations
- `auto_delete_expired()` in `bot/cleanup.js` deletes expired `deal_reminders` rows.
- Translation keys: `remindUpdated`, `remindHoursInvalid`, `remindError`, `endingReminderTitle`, `endingEmbedDesc` across all languages.
