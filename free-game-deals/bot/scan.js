/*
 * Free Game Deals Bot
 * Copyright (C) 2026 Daith_42 & Kiliotsu
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */
const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    PermissionsBitField,
} = require('discord.js');

const { client, db, BASE_URL, MAX_EMBEDS_PER_MESSAGE } = require('./context');
const { run_query, run_exec } = require('../lib/db');
const { clean_description } = require('../lib/sanitize');
const { t, chunk, build_embed, build_ending_embed } = require('./embeds');
const { resolve_role_for_store } = require('./roles');
const { handle_scan_alerts } = require('./scan-alerts');
const {
    set_last_scan_time,
    set_scan_in_progress,
    set_last_scan_summary,
    record_scan_history,
    update_guild_count,
} = require('./settings');
const scrape_steam = require('../scrapers/steam.js');
const scrape_epic = require('../scrapers/epic_games.js');
const scrape_gog = require('../scrapers/gog.js');

async function get_free_games() {
    const scan_results = await Promise.allSettled([
        scrape_steam(),
        scrape_epic(),
        scrape_gog(),
    ]);

    const results = scan_results.map((result) => {
        if (result.status === 'fulfilled' && result.value) return result.value;
        if (result.status === 'rejected') console.error('Scraper rejected:', result.reason);
        return { store: null, ok: false, found_ids: [], new_deals: [] };
    });

    // Deduplicate candidates across stores.
    const candidates = new Map();
    for (const result of results) {
        for (const deal of result.new_deals || []) {
            if (deal && deal.id && !candidates.has(deal.id)) candidates.set(deal.id, deal);
        }
    }

    // A deal is "already announced" only while it is active. Deals whose
    // end_date is in the past may be announced again if they return.
    const candidate_ids = [...candidates.keys()];
    const active_ids = new Set();

    if (candidate_ids.length > 0) {
        const placeholders = candidate_ids.map(() => '?').join(',');
        const now = Math.floor(Date.now() / 1000);
        const rows = await run_query(
            db,
            `SELECT id FROM sent_deals
             WHERE notified = 1
               AND id IN (${placeholders})
               AND (end_date IS NULL OR CAST(end_date AS INTEGER) > ?)`,
            [...candidate_ids, now]
        );
        for (const row of rows) active_ids.add(row.id);
    }

    const new_deals = [...candidates.values()].filter((deal) => !active_ids.has(deal.id));

    // Only mark deals as ended when that store's scan actually succeeded.
    // Otherwise a temporary network failure would end every deal.
    await mark_ended_deals(results);

    const failed_stores = results
        .filter((result) => result.ok === false && result.store)
        .map((result) => result.store);

    return { new_deals, failed_stores };
}

async function mark_ended_deals(results) {
    const now = Math.floor(Date.now() / 1000);

    for (const result of results) {
        if (!result.ok || !result.store) continue;

        const found_ids = Array.isArray(result.found_ids) ? result.found_ids : [];

        if (found_ids.length === 0) {
            await run_exec(
                db,
                `UPDATE sent_deals
                 SET end_date = ?
                 WHERE store = ?
                   AND notified = 1
                   AND (end_date IS NULL OR CAST(end_date AS INTEGER) > ?)`,
                [now, result.store, now]
            );
            continue;
        }

        const placeholders = found_ids.map(() => '?').join(',');
        await run_exec(
            db,
            `UPDATE sent_deals
             SET end_date = ?
             WHERE store = ?
               AND notified = 1
               AND id NOT IN (${placeholders})
               AND (end_date IS NULL OR CAST(end_date AS INTEGER) > ?)`,
            [now, result.store, ...found_ids, now]
        );
    }
}

async function save_sent_deals(games) {
    for (const game of games) {
        const date_now = new Date().toISOString().replace('T', ' ').substring(0, 16);
        await run_exec(
            db,
            `INSERT INTO sent_deals
                (id, title, thumb, link, description, date, end_date, store, deal_type,
                 developer, publisher, genres, release_date, screenshots, notified)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
             ON CONFLICT(id) DO UPDATE SET
                 title = excluded.title,
                 thumb = excluded.thumb,
                 link = excluded.link,
                 description = excluded.description,
                 date = excluded.date,
                 end_date = excluded.end_date,
                 store = excluded.store,
                 deal_type = excluded.deal_type,
                 developer = COALESCE(excluded.developer, sent_deals.developer),
                 publisher = COALESCE(excluded.publisher, sent_deals.publisher),
                 genres = COALESCE(excluded.genres, sent_deals.genres),
                 release_date = COALESCE(excluded.release_date, sent_deals.release_date),
                 screenshots = COALESCE(excluded.screenshots, sent_deals.screenshots),
                 notified = 1`,
            [
                game.id,
                game.title,
                game.thumb || null,
                game.link,
                clean_description(game.description) || null,
                date_now,
                game.end_date == null ? null : String(game.end_date),
                game.store,
                game.deal_type || null,
                game.developer || null,
                game.publisher || null,
                Array.isArray(game.genres)
                    ? JSON.stringify(game.genres.slice(0, 12))
                    : game.genres || null,
                game.release_date || null,
                Array.isArray(game.screenshots)
                    ? JSON.stringify(game.screenshots.slice(0, 6))
                    : game.screenshots || null,
            ]
        );
    }
}

function find_alert_channel(guild, conf) {
    let channel = conf.channel_id
        ? guild.channels.cache.get(String(conf.channel_id))
        : null;
    if (!channel || !channel.isTextBased() || !channel.isSendable()) {
        channel = guild.channels.cache.find((item) => item.name === 'free-games');
    }
    return channel && channel.isTextBased() && channel.isSendable() ? channel : null;
}

function channel_can_send(channel, guild) {
    const me = guild.members.me;
    if (!me) return null;
    const permissions = channel.permissionsFor(me);
    const required = [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.EmbedLinks,
    ];
    if (!permissions?.has(required)) return null;
    return permissions;
}

function resolve_ping(guild, conf, store, can_ping) {
    let ping_role = resolve_role_for_store(conf, store);
    if (ping_role === guild.id) ping_role = 'everyone';
    if (ping_role !== 'everyone' && !guild.roles.cache.has(ping_role)) {
        let fallback_role = String(conf.ping_role || 'everyone');
        if (fallback_role === guild.id) fallback_role = 'everyone';
        ping_role =
            fallback_role === 'everyone' || guild.roles.cache.has(fallback_role)
                ? fallback_role
                : null;
    }
    if (!can_ping || !ping_role) return { ping_text: '', allowed_mentions: { parse: [] } };
    return ping_role === 'everyone'
        ? { ping_text: '@everyone', allowed_mentions: { parse: ['everyone'] } }
        : { ping_text: `<@&${ping_role}>`, allowed_mentions: { parse: [], roles: [ping_role] } };
}

async function send_ending_reminders(new_game_ids, errors) {
    if (!client.user) return 0;

    const now = Math.floor(Date.now() / 1000);
    const active_rows = await run_query(
        db,
        `SELECT * FROM sent_deals
         WHERE notified = 1
           AND end_date IS NOT NULL
           AND end_date != ''
           AND end_date != 'null'
           AND CAST(end_date AS INTEGER) > ?
           AND CAST(end_date AS INTEGER) <= ?
         ORDER BY CAST(end_date AS INTEGER) ASC`,
        [now, now + 7 * 24 * 60 * 60]
    );
    if (active_rows.length === 0) return 0;

    const enabled_settings = await run_query(
        db,
        'SELECT * FROM guild_settings WHERE reminders_on = 1'
    );
    if (enabled_settings.length === 0) return 0;
    const conf_map = new Map(
        enabled_settings.map((row) => [String(row.guild_id), row])
    );

    let messages_sent = 0;
    for (const guild of client.guilds.cache.values()) {
        try {
            const conf = conf_map.get(guild.id);
            if (!conf) continue;

            const channel = find_alert_channel(guild, conf);
            if (!channel) continue;
            const permissions = channel_can_send(channel, guild);
            if (!permissions) continue;

            const server_lang = conf.language || guild.preferredLocale || 'en';
            const can_ping = permissions.has(PermissionsBitField.Flags.MentionEveryone);
            const history_btn = new ButtonBuilder()
                .setLabel(t('historyBtn', server_lang))
                .setURL(BASE_URL)
                .setStyle(ButtonStyle.Link);
            const action_row = new ActionRowBuilder().addComponents(history_btn);

            const reminded_rows = await run_query(
                db,
                'SELECT deal_id FROM deal_reminders WHERE guild_id = ?',
                [guild.id]
            );
            const reminded_ids = new Set(reminded_rows.map((row) => String(row.deal_id)));
            const lead_seconds = Math.max(1, Number(conf.reminder_hours) || 24) * 3600;

            const due_games = active_rows.filter((game) => {
                if (new_game_ids.has(game.id) || reminded_ids.has(game.id)) return false;
                if (game.store === 'Steam' && conf.steam_on === 0) return false;
                if (game.store === 'Epic Games' && conf.epic_on === 0) return false;
                if (game.store === 'GOG' && conf.gog_on === 0) return false;
                const end_ts = Number(game.end_date);
                return Number.isFinite(end_ts) && end_ts <= now + lead_seconds;
            });
            if (due_games.length === 0) continue;

            const store_groups = new Map();
            for (const game of due_games) {
                const store = game.store || 'Unknown';
                if (!store_groups.has(store)) store_groups.set(store, []);
                store_groups.get(store).push(game);
            }

            for (const [store, store_games] of store_groups) {
                const { ping_text, allowed_mentions } = resolve_ping(
                    guild,
                    conf,
                    store,
                    can_ping
                );
                let is_first_chunk = true;

                for (const group of chunk(store_games, MAX_EMBEDS_PER_MESSAGE)) {
                    try {
                        const sent_msg = await channel.send({
                            content: is_first_chunk && ping_text ? ping_text : undefined,
                            embeds: group.map((game) =>
                                build_ending_embed(
                                    {
                                        ...game,
                                        store: game.store || store,
                                    },
                                    server_lang
                                )
                            ),
                            components: [action_row],
                            allowedMentions: is_first_chunk
                                ? allowed_mentions
                                : { parse: [] },
                        });
                        is_first_chunk = false;
                        messages_sent += 1;

                        for (const game of group) {
                            await run_exec(
                                db,
                                `INSERT OR IGNORE INTO deal_reminders (deal_id, guild_id, sent_at)
                                 VALUES (?, ?, ?)`,
                                [game.id, guild.id, new Date().toISOString()]
                            );
                        }
                    } catch (error) {
                        console.error(
                            `Ending reminder send error (Guild: ${guild.id})`,
                            error
                        );
                        errors.push(error.message);
                    }
                }
            }
        } catch (error) {
            console.error(`Ending reminders error (Guild: ${guild.id})`, error);
            errors.push(error.message);
        }
    }

    return messages_sent;
}

let scan_promise = null;

function scan_loop() {
    if (scan_promise) return scan_promise;
    scan_promise = (async () => {
        const started_at = Date.now();
        const errors = [];
        let new_deals = 0;
        let messages_sent = 0;
        let new_game_ids = new Set();

        try {
            await set_last_scan_time(Date.now());
            await set_scan_in_progress(true);
            await update_guild_count();

            const scan_result = await get_free_games();
            const new_games = scan_result.new_deals;
            new_deals = new_games.length;
            new_game_ids = new Set(new_games.map((game) => game.id));
            errors.push(
                ...scan_result.failed_stores.map((store) => `${store} scan failed`)
            );

            if (new_games.length > 0) {
                const guild_settings = await run_query(db, 'SELECT * FROM guild_settings');
                const conf_map = new Map(
                    guild_settings.map((row) => [String(row.guild_id), row])
                );
                const sent_ids = new Set();

                for (const guild of client.guilds.cache.values()) {
                    try {
                        const conf = conf_map.get(guild.id) || {
                            language: 'en',
                            ping_role: 'everyone',
                            steam_on: 1,
                            epic_on: 1,
                            gog_on: 1,
                            channel_id: null,
                        };

                        const valid_games = new_games.filter((game) => {
                            if (game.store === 'Steam' && conf.steam_on === 0) return false;
                            if (game.store === 'Epic Games' && conf.epic_on === 0) return false;
                            if (game.store === 'GOG' && conf.gog_on === 0) return false;
                            return true;
                        });

                        if (valid_games.length === 0) continue;

                        let channel = conf.channel_id
                            ? guild.channels.cache.get(String(conf.channel_id))
                            : null;
                        if (!channel || !channel.isTextBased() || !channel.isSendable()) {
                            channel = guild.channels.cache.find(
                                (item) => item.name === 'free-games'
                            );
                        }
                        if (!channel || !channel.isTextBased() || !channel.isSendable()) continue;

                        const me = guild.members.me;
                        if (!me) continue;

                        const permissions = channel.permissionsFor(me);
                        const required = [
                            PermissionsBitField.Flags.ViewChannel,
                            PermissionsBitField.Flags.SendMessages,
                            PermissionsBitField.Flags.EmbedLinks,
                        ];
                        if (!permissions?.has(required)) {
                            console.warn(
                                `Missing channel permissions in guild ${guild.id}`
                            );
                            continue;
                        }

                        const server_lang = conf.language || guild.preferredLocale || 'en';
                        // Discord has a single MentionEveryone permission that
                        // covers @everyone, @here and role mentions.
                        const can_ping = permissions.has(
                            PermissionsBitField.Flags.MentionEveryone
                        );

                        if (!can_ping) {
                            console.warn(
                                `Missing mention permission in guild ${guild.id}`
                            );
                        }

                        const history_btn = new ButtonBuilder()
                            .setLabel(t('historyBtn', server_lang))
                            .setURL(BASE_URL)
                            .setStyle(ButtonStyle.Link);
                        const action_row = new ActionRowBuilder().addComponents(history_btn);

                        // Group games by store so each store role is only pinged
                        // for messages containing deals from that store.
                        const store_groups = new Map();
                        for (const game of valid_games) {
                            const store = game.store || 'Unknown';
                            if (!store_groups.has(store)) store_groups.set(store, []);
                            store_groups.get(store).push(game);
                        }

                        for (const [store, store_games] of store_groups) {
                            let ping_role = resolve_role_for_store(conf, store);
                            // Legacy settings may store the @everyone role ID.
                            if (ping_role === guild.id) ping_role = 'everyone';

                            if (
                                ping_role !== 'everyone' &&
                                !guild.roles.cache.has(ping_role)
                            ) {
                                console.warn(
                                    `Missing ${store} ping role ${ping_role} in guild ${guild.id}; using default role.`
                                );
                                let fallback_role = String(conf.ping_role || 'everyone');
                                if (fallback_role === guild.id) fallback_role = 'everyone';
                                ping_role =
                                    fallback_role === 'everyone' ||
                                    guild.roles.cache.has(fallback_role)
                                        ? fallback_role
                                        : null;
                            }

                            const ping_text =
                                can_ping && ping_role
                                    ? ping_role === 'everyone'
                                        ? '@everyone'
                                        : `<@&${ping_role}>`
                                    : '';
                            const allowed_mentions =
                                can_ping && ping_role
                                    ? ping_role === 'everyone'
                                        ? { parse: ['everyone'] }
                                        : { parse: [], roles: [ping_role] }
                                    : { parse: [] };

                            let is_first_chunk = true;

                            for (const group of chunk(
                                store_games,
                                MAX_EMBEDS_PER_MESSAGE
                            )) {
                                try {
                                    const embeds = group.map((game) =>
                                        build_embed(game, server_lang)
                                    );
                                    const sent_msg = await channel.send({
                                        content:
                                            is_first_chunk && ping_text
                                                ? ping_text
                                                : undefined,
                                        embeds,
                                        components: [action_row],
                                        allowedMentions: is_first_chunk
                                            ? allowed_mentions
                                            : { parse: [] },
                                    });
                                    is_first_chunk = false;
                                    messages_sent += 1;

                                    for (const game of group) {
                                        await run_exec(
                                            db,
                                            `INSERT OR IGNORE INTO deal_messages (deal_id, channel_id, message_id)
                                             VALUES (?, ?, ?)`,
                                            [game.id, channel.id, sent_msg.id]
                                        );
                                        sent_ids.add(game.id);
                                    }
                                } catch (error) {
                                    console.error(
                                        `Send Alert Error (Guild: ${guild.id})`,
                                        error
                                    );
                                    errors.push(error.message);
                                }
                            }
                        }
                    } catch (error) {
                        console.error(`Send Alert Error (Guild: ${guild.id})`, error);
                        errors.push(error.message);
                    }
                }

                const sent_games = new_games.filter((game) => sent_ids.has(game.id));
                if (sent_games.length > 0) await save_sent_deals(sent_games);
            }

            try {
                messages_sent += await send_ending_reminders(new_game_ids, errors);
            } catch (error) {
                console.error('Ending reminders error:', error);
                errors.push(error.message);
            }
        } catch (error) {
            console.error('Scan error:', error);
            errors.push(error.message);
        }

        const summary = {
            duration_ms: Date.now() - started_at,
            started_at,
            finished_at: Date.now(),
            new_deals,
            messages_sent,
            errors,
        };

        try {
            await set_last_scan_summary(summary);
        } catch (error) {
            console.warn('Could not store the last scan summary:', error.message);
        }

        try {
            await record_scan_history(summary);
        } catch (error) {
            console.warn('Could not store scan history:', error.message);
        }

        await handle_scan_alerts(summary);

        return summary;
    })().finally(async () => {
        try {
            await set_scan_in_progress(false);
        } catch (error) {
            console.warn('Could not reset the scan state:', error.message);
        }
        scan_promise = null;
    });

    return scan_promise;
}

function is_scan_running() {
    return scan_promise !== null;
}

module.exports = {
    get_free_games,
    mark_ended_deals,
    save_sent_deals,
    send_ending_reminders,
    scan_loop,
    is_scan_running,
};
