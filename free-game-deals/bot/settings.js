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
const { client, db } = require('./context');
const { run_query, run_exec } = require('../lib/db');

async function get_meta_timestamp(key) {
    const rows = await run_query(
        db,
        'SELECT value FROM bot_meta WHERE key = ?',
        [key]
    );
    return rows.length > 0 ? Number.parseInt(rows[0].value, 10) || 0 : 0;
}

async function set_meta_timestamp(key, timestamp) {
    await run_exec(
        db,
        'INSERT OR REPLACE INTO bot_meta (key, value) VALUES (?, ?)',
        [key, String(timestamp)]
    );
}

function get_last_scan_time() {
    return get_meta_timestamp('last_scan_time');
}

function set_last_scan_time(timestamp) {
    return set_meta_timestamp('last_scan_time', timestamp);
}

function get_scan_had_errors() {
    return get_meta_timestamp('scan_had_errors').then((value) => value === 1);
}

function set_scan_had_errors(value) {
    return set_meta_timestamp('scan_had_errors', value ? 1 : 0);
}

function get_last_failure_alert_time() {
    return get_meta_timestamp('last_failure_alert_time');
}

function set_last_failure_alert_time(timestamp) {
    return set_meta_timestamp('last_failure_alert_time', timestamp);
}

async function get_scan_in_progress() {
    const rows = await run_query(
        db,
        "SELECT value FROM bot_meta WHERE key = 'scan_in_progress'"
    );
    return rows.length > 0 && rows[0].value === '1';
}

async function set_scan_in_progress(value) {
    await run_exec(
        db,
        "INSERT OR REPLACE INTO bot_meta (key, value) VALUES ('scan_in_progress', ?)",
        [value ? '1' : '0']
    );
}

async function set_last_scan_summary(summary) {
    await run_exec(
        db,
        "INSERT OR REPLACE INTO bot_meta (key, value) VALUES ('last_scan_summary', ?)",
        [JSON.stringify(summary)]
    );
}

async function get_last_scan_summary() {
    const rows = await run_query(
        db,
        "SELECT value FROM bot_meta WHERE key = 'last_scan_summary'"
    );
    if (rows.length === 0) return null;
    try {
        return JSON.parse(rows[0].value);
    } catch (_) {
        return null;
    }
}

async function record_scan_history(summary) {
    await run_exec(
        db,
        `INSERT INTO scan_history
            (started_at, finished_at, duration_ms, new_deals, messages_sent, errors)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
            summary.started_at || null,
            summary.finished_at || null,
            summary.duration_ms || 0,
            summary.new_deals || 0,
            summary.messages_sent || 0,
            JSON.stringify(Array.isArray(summary.errors) ? summary.errors : []),
        ]
    );
    await run_exec(
        db,
        `DELETE FROM scan_history
         WHERE id NOT IN (SELECT id FROM scan_history ORDER BY id DESC LIMIT 100)`
    );
}

async function update_guild_count() {
    await run_exec(
        db,
        "INSERT OR REPLACE INTO bot_meta (key, value) VALUES ('guild_count', ?)",
        [String(client.guilds.cache.size)]
    );
}

module.exports = {
    get_last_scan_time,
    set_last_scan_time,
    get_scan_had_errors,
    set_scan_had_errors,
    get_last_failure_alert_time,
    set_last_failure_alert_time,
    get_scan_in_progress,
    set_scan_in_progress,
    set_last_scan_summary,
    get_last_scan_summary,
    record_scan_history,
    update_guild_count,
};
