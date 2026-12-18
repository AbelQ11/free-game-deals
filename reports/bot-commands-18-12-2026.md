# Bot Slash Commands — 18-12-2026

Feature report covering `bot/command-definitions.js` and `bot/commands.js`.

## Definitions — `build_commands()`
- `list` — View latest free games.
- `ending` — Show free games ending within an optional `within` window (`24`, `48`, `168` hours; default 48).
- `lang` — Admin language selector with all 7 supported languages.
- `role` — Admin global default ping role (`ping_role`).
- `storerole` — Admin per-store ping role with Store, Role and optional `clear`.
- `remind` — Admin ending-soon reminder toggle (`enabled`) and lead hours (`1–168`).
- `store` — Admin enable/disable alerts for one store or all stores.

## Registration and handling — `bot/commands.js`
- `register_commands()` — Replaces application commands via Discord REST using the new definitions; failures are logged without stopping the bot.
- `handle_interaction(interaction)` — Resolves guild language and dispatches chat commands:
  - `/list` — Queries active deals via `ACTIVE_DEALS_SQL` and replies with generated embeds.
  - `/ending` — Computes bounded hours, queries active known-end-date deals ending in that window sorted soonest first (max 10), replies with `generate_ending_embeds` or the localized empty message.
  - `/lang` — Admin-only language persistence in `guild_settings`.
  - `/role` — Admin-only global ping role normalization (`@everyone` stored as `everyone`).
  - `/storerole` — Admin-only per-store role set/clear with validation and translated replies.
  - `/store` — Admin-only store/all-store toggles and replies.
  - `/remind` — Admin-only reminder configuration: ensures settings row, validates hours, updates `reminders_on`/`reminder_hours`, and replies with current status/lead time.
- All handlers wrap database/Discord work in try/catch and reply with localized ephemeral errors on failure.
