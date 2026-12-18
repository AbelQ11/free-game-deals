# `/ending` Discord Command — 18-12-2026

Feature report for the `/ending` slash command added during this update.

## Command definition
- `build_commands()` in `bot/command-definitions.js` adds `ending` with optional `within` choices `24` hours, `48` hours and `168` hours (default 48).

## Handler
- `handle_interaction()` in `bot/commands.js` validates/clamps the window to 1–168 hours, queries active deals with a known `end_date` ending in the window ordered by soonest expiry (max 10), and replies with localized summary + embeds or an empty-window message.
- Error handling catches query/Discord failures and replies ephemerally with `commandError`.

## Embeds and translations
- `build_ending_embed(game, locale)` in `bot/embeds.js` builds a store-colored embed with title, “Still 100% free” Discord timestamp description, sanitized summary, deal link, optimized image, footer and timestamp.
- `generate_ending_embeds(rows, locale)` maps database rows to those embeds.
- New translation keys: `endingCommandSummary`, `endingCommandEmpty`, `endingEmbedDesc`, `endingReminderTitle` across all 7 languages.
