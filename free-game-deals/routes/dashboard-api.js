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
const crypto = require('crypto');

const { SUPPORTED_LANGS, ACTIVE_DEALS_WHERE } = require('../lib/config');
const lang_data = require('../lib/lang');

const STORE_ROLE_KEYS = ['steam_role', 'epic_role', 'gog_role'];

const DEFAULT_SETTINGS = {
    language: 'en',
    ping_role: 'everyone',
    steam_on: 1,
    epic_on: 1,
    gog_on: 1,
    channel_id: null,
    steam_role: null,
    epic_role: null,
    gog_role: null,
    reminders_on: 0,
    reminder_hours: 24,
};

function is_valid_role(value, roles) {
    return (
        value === 'everyone' ||
        (/^\d{17,20}$/.test(value) &&
            (roles.length === 0 || roles.some((role) => role.id === value)))
    );
}

function get_csrf_token(req) {
    if (!req.session.csrf_token) {
        req.session.csrf_token = crypto.randomBytes(32).toString('hex');
    }
    return req.session.csrf_token;
}

function require_auth(req, res, next) {
    if (!req.isAuthenticated()) {
        return res.status(401).json({ error: 'Authentication required' });
    }
    next();
}

function manageable_guild_map(req) {
    const guilds = Array.isArray(req.user?.guilds) ? req.user.guilds : [];
    return new Map(guilds.map((guild) => [String(guild.id), guild]));
}

function parse_roles(value) {
    if (!value) return [];
    try {
        const roles = JSON.parse(value);
        if (!Array.isArray(roles)) return [];
        return roles
            .filter((role) => role && role.id)
            .map((role) => ({
                id: String(role.id),
                name: String(role.name || 'Role').slice(0, 100),
            }));
    } catch (_) {
        return [];
    }
}

function parse_channels(value) {
    if (!value) return [];
    try {
        const channels = JSON.parse(value);
        if (!Array.isArray(channels)) return [];
        return channels
            .filter((channel) => channel && channel.id)
            .map((channel) => ({
                id: String(channel.id),
                name: String(channel.name || 'Channel').slice(0, 100),
            }));
    } catch (_) {
        return [];
    }
}

function parse_json(value) {
    if (!value) return null;
    try {
        return JSON.parse(value);
    } catch (_) {
        return null;
    }
}

function normalize_settings(row) {
    return {
        language: SUPPORTED_LANGS.includes(row?.language)
            ? row.language
            : DEFAULT_SETTINGS.language,
        ping_role: row?.ping_role ? String(row.ping_role) : DEFAULT_SETTINGS.ping_role,
        steam_on: row?.steam_on === 0 || row?.steam_on === '0' ? 0 : 1,
        epic_on: row?.epic_on === 0 || row?.epic_on === '0' ? 0 : 1,
        gog_on: row?.gog_on === 0 || row?.gog_on === '0' ? 0 : 1,
        channel_id: row?.channel_id ? String(row.channel_id) : null,
        steam_role: row?.steam_role ? String(row.steam_role) : null,
        epic_role: row?.epic_role ? String(row.epic_role) : null,
        gog_role: row?.gog_role ? String(row.gog_role) : null,
        reminders_on: row?.reminders_on === 1 || row?.reminders_on === '1' ? 1 : 0,
        reminder_hours: Math.max(
            1,
            Math.min(168, Number.parseInt(row?.reminder_hours, 10) || 24)
        ),
    };
}

function get_meta_value(rows, key) {
    const row = rows.find((item) => item.key === key);
    return row ? row.value : null;
}

function register_dashboard_api(app, { db, run_query, run_exec }) {
    app.get('/api/dashboard', require_auth, async (req, res) => {
        res.set('Cache-Control', 'no-store');

        const manageable = manageable_guild_map(req);
        if (manageable.size === 0) {
            return res.status(403).json({
                error: 'No manageable servers. Reconnect with Discord to refresh permissions.',
                reauth: true,
            });
        }

        try {
            const [guild_rows, settings_rows] = await Promise.all([
                run_query(db, 'SELECT guild_id, name, icon, roles, channels FROM guilds'),
                run_query(db, 'SELECT * FROM guild_settings'),
            ]);

            const guild_map = new Map(
                guild_rows.map((row) => [String(row.guild_id), row])
            );
            const settings_map = new Map(
                settings_rows.map((row) => [String(row.guild_id), row])
            );

            const candidate_ids = new Set([
                ...guild_map.keys(),
                ...settings_map.keys(),
            ]);

            const guilds = [];
            for (const [id, user_guild] of manageable) {
                if (!candidate_ids.has(id)) continue;

                const guild_row = guild_map.get(id);
                const settings_row = settings_map.get(id);

                guilds.push({
                    id,
                    name: guild_row?.name || user_guild.name || 'Discord server',
                    icon: guild_row?.icon || user_guild.icon || null,
                    owner: Boolean(user_guild.owner),
                    roles: parse_roles(guild_row?.roles),
                    channels: parse_channels(guild_row?.channels),
                    settings: normalize_settings(settings_row),
                });
            }

            guilds.sort((a, b) => a.name.localeCompare(b.name));
            res.json({
                csrf_token: get_csrf_token(req),
                guilds,
            });
        } catch (error) {
            console.error('Dashboard data error:', error.message);
            res.status(500).json({ error: 'Unable to load dashboard data' });
        }
    });

    app.get('/api/dashboard/status', require_auth, async (req, res) => {
        res.set('Cache-Control', 'no-store');

        try {
            const now = Date.now();
            const [meta_rows, active_games, total_games, history_rows] = await Promise.all([
                run_query(
                    db,
                    `SELECT key, value FROM bot_meta
                     WHERE key IN ('last_scan_time', 'scan_in_progress', 'last_scan_summary')`
                ),
                run_query(
                    db,
                    `SELECT COUNT(*) AS count FROM sent_deals
                     WHERE ${ACTIVE_DEALS_WHERE}`,
                    [Math.floor(now / 1000)]
                ),
                run_query(db, 'SELECT COUNT(*) AS count FROM sent_deals'),
                run_query(
                    db,
                    `SELECT id, started_at, finished_at, duration_ms, new_deals,
                            messages_sent, errors
                     FROM scan_history
                     ORDER BY id DESC
                     LIMIT 10`
                ),
            ]);

            const last_scan_at =
                Number.parseInt(get_meta_value(meta_rows, 'last_scan_time'), 10) || 0;
            const next_scan_at = last_scan_at ? last_scan_at + 30 * 60 * 1000 : null;
            const history = history_rows.map((row) => ({
                id: Number(row.id),
                started_at: Number(row.started_at) || null,
                finished_at: Number(row.finished_at) || null,
                duration_ms: Number(row.duration_ms) || 0,
                new_deals: Number(row.new_deals) || 0,
                messages_sent: Number(row.messages_sent) || 0,
                errors: parse_json(row.errors) || [],
            }));

            res.json({
                scan_in_progress: get_meta_value(meta_rows, 'scan_in_progress') === '1',
                last_scan_at,
                next_scan_at,
                last_scan: parse_json(get_meta_value(meta_rows, 'last_scan_summary')),
                history,
                active_games: Number(active_games[0]?.count) || 0,
                total_games: Number(total_games[0]?.count) || 0,
                updated_at: new Date().toISOString(),
            });
        } catch (error) {
            console.error('Dashboard status error:', error.message);
            res.status(500).json({ error: 'Unable to load the bot status' });
        }
    });

    app.post('/api/dashboard/test-alert', require_auth, async (req, res) => {
        const csrf_token = req.get('x-csrf-token');
        if (!csrf_token || csrf_token !== req.session.csrf_token) {
            return res.status(403).json({ error: 'Invalid CSRF token' });
        }

        const guild_id = String(req.body?.guild_id || '');
        if (!/^\d{17,20}$/.test(guild_id)) {
            return res.status(400).json({ error: 'Invalid server ID' });
        }
        if (!manageable_guild_map(req).has(guild_id)) {
            return res.status(403).json({ error: 'You cannot manage this server' });
        }
        if (!process.env.DISCORD_TOKEN) {
            return res.status(503).json({ error: 'Discord bot token is unavailable' });
        }

        try {
            const guild_row = await new Promise((resolve, reject) => {
                db.get(
                    'SELECT guild_id, channels FROM guilds WHERE guild_id = ?',
                    [guild_id],
                    (error, row) => (error ? reject(error) : resolve(row))
                );
            });
            const settings_row = await new Promise((resolve, reject) => {
                db.get(
                    'SELECT * FROM guild_settings WHERE guild_id = ?',
                    [guild_id],
                    (error, row) => (error ? reject(error) : resolve(row))
                );
            });
            if (!guild_row) {
                return res.status(404).json({ error: 'The bot is not in this server' });
            }

            const settings = normalize_settings(settings_row);
            const channels = parse_channels(guild_row.channels);
            let channel_id =
                req.body?.channel_id === undefined || req.body?.channel_id === null
                    ? settings.channel_id
                    : String(req.body.channel_id || '');
            if (!channel_id) {
                const fallback = channels.find((channel) => channel.name === 'free-games');
                channel_id = fallback ? fallback.id : null;
            }
            if (
                !channel_id ||
                !/^\d{17,20}$/.test(channel_id) ||
                (channels.length > 0 && !channels.some((channel) => channel.id === channel_id))
            ) {
                return res.status(400).json({ error: 'Select a valid alert channel first' });
            }

            const dict = lang_data[settings.language] || lang_data.en;
            const embed = {
                title: `${dict.newGameTitle || 'FREE GAME'} : ${dict.dashboardTestAlertSample || 'Sample Game'}`,
                color: 0xff3da6,
                description: (dict.newGameDesc || 'A new game is currently 100% free on **{store}**!')
                    .replace('{store}', 'Steam'),
                footer: { text: 'Deal ID: test | Free Game Deals' },
                timestamp: new Date().toISOString(),
            };

            const response = await fetch(
                `https://discord.com/api/v10/channels/${encodeURIComponent(channel_id)}/messages`,
                {
                    method: 'POST',
                    headers: {
                        Authorization: `Bot ${process.env.DISCORD_TOKEN}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        embeds: [embed],
                        allowed_mentions: { parse: [] },
                    }),
                    signal: AbortSignal.timeout(8000),
                }
            );
            let data = null;
            try {
                data = await response.json();
            } catch (_) {
                data = null;
            }
            if (!response.ok) {
                return res.status(502).json({
                    error: 'Discord rejected the test alert',
                    detail: data?.message ? String(data.message).slice(0, 200) : undefined,
                });
            }
            res.json({ ok: true, message_id: data?.id || null });
        } catch (error) {
            console.error('Dashboard test alert error:', error.message);
            res.status(502).json({ error: 'Could not send the test alert' });
        }
    });

    app.patch('/api/dashboard/guilds/:id', require_auth, async (req, res) => {
        const csrf_token = req.get('x-csrf-token');
        if (!csrf_token || csrf_token !== req.session.csrf_token) {
            return res.status(403).json({ error: 'Invalid CSRF token' });
        }

        const guild_id = String(req.params.id || '');
        if (!/^\d{17,20}$/.test(guild_id)) {
            return res.status(400).json({ error: 'Invalid server ID' });
        }

        const manageable = manageable_guild_map(req);
        if (!manageable.has(guild_id)) {
            return res.status(403).json({ error: 'You cannot manage this server' });
        }

        try {
            const guild_row = await new Promise((resolve, reject) => {
                db.get(
                    'SELECT guild_id, roles, channels FROM guilds WHERE guild_id = ?',
                    [guild_id],
                    (error, row) => (error ? reject(error) : resolve(row))
                );
            });
            if (!guild_row) {
                return res.status(404).json({ error: 'The bot is not in this server' });
            }

            const current_row = await new Promise((resolve, reject) => {
                db.get(
                    'SELECT * FROM guild_settings WHERE guild_id = ?',
                    [guild_id],
                    (error, row) => (error ? reject(error) : resolve(row))
                );
            });
            const current = normalize_settings(current_row);

            const language = req.body?.language;
            if (language !== undefined) {
                if (!SUPPORTED_LANGS.includes(language)) {
                    return res.status(400).json({ error: 'Unsupported language' });
                }
                current.language = language;
            }

            const ping_role = req.body?.ping_role;
            if (ping_role !== undefined) {
                const value = String(ping_role);
                const roles = parse_roles(guild_row.roles);
                if (!is_valid_role(value, roles)) {
                    return res.status(400).json({ error: 'Invalid role' });
                }
                current.ping_role = value;
            }

            for (const key of STORE_ROLE_KEYS) {
                if (req.body?.[key] === undefined) continue;
                const raw = req.body[key];
                if (raw === null || raw === '') {
                    current[key] = null;
                    continue;
                }
                const value = String(raw);
                const roles = parse_roles(guild_row.roles);
                if (!is_valid_role(value, roles)) {
                    return res.status(400).json({ error: 'Invalid role' });
                }
                current[key] = value;
            }

            const channel_id = req.body?.channel_id;
            if (channel_id !== undefined) {
                const value =
                    channel_id === null || channel_id === ''
                        ? null
                        : String(channel_id);
                if (value !== null) {
                    const channels = parse_channels(guild_row.channels);
                    if (!/^\d{17,20}$/.test(value) || !channels.some((ch) => ch.id === value)) {
                        return res.status(400).json({ error: 'Invalid channel' });
                    }
                }
                current.channel_id = value;
            }

            for (const key of ['steam_on', 'epic_on', 'gog_on', 'reminders_on']) {
                if (req.body?.[key] !== undefined) {
                    const value = req.body[key];
                    if (![true, false, 1, 0, '1', '0'].includes(value)) {
                        return res.status(400).json({ error: `Invalid ${key}` });
                    }
                    current[key] = value === true || value === 1 || value === '1' ? 1 : 0;
                }
            }

            const reminder_hours = req.body?.reminder_hours;
            if (reminder_hours !== undefined) {
                const parsed = Number(reminder_hours);
                if (!Number.isInteger(parsed) || parsed < 1 || parsed > 168) {
                    return res.status(400).json({ error: 'Invalid reminder_hours' });
                }
                current.reminder_hours = parsed;
            }

            await run_exec(
                db,
                `INSERT INTO guild_settings
                    (guild_id, language, ping_role, steam_on, epic_on, gog_on, channel_id,
                     steam_role, epic_role, gog_role, reminders_on, reminder_hours)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT(guild_id) DO UPDATE SET
                    language = excluded.language,
                    ping_role = excluded.ping_role,
                    steam_on = excluded.steam_on,
                    epic_on = excluded.epic_on,
                    gog_on = excluded.gog_on,
                    channel_id = excluded.channel_id,
                    steam_role = excluded.steam_role,
                    epic_role = excluded.epic_role,
                    gog_role = excluded.gog_role,
                    reminders_on = excluded.reminders_on,
                    reminder_hours = excluded.reminder_hours`,
                [
                    guild_id,
                    current.language,
                    current.ping_role,
                    current.steam_on,
                    current.epic_on,
                    current.gog_on,
                    current.channel_id,
                    current.steam_role,
                    current.epic_role,
                    current.gog_role,
                    current.reminders_on,
                    current.reminder_hours,
                ]
            );

            res.json({ ok: true, settings: current });
        } catch (error) {
            console.error('Dashboard update error:', error.message);
            res.status(500).json({ error: 'Unable to update this server' });
        }
    });
}

module.exports = { register_dashboard_api };
