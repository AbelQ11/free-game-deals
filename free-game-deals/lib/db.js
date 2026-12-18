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
const sqlite3 = require('sqlite3').verbose();

/**
 * Open a SQLite database with settings that are safe for two processes
 * (the bot and the website) using the same file at the same time.
 */
function open_database(db_path) {
    const db = new sqlite3.Database(db_path, (err) => {
        if (err) console.error('Database connection error:', err.message);
    });

    db.configure('busyTimeout', 5000);
    db.run('PRAGMA journal_mode = WAL');
    db.run('PRAGMA synchronous = NORMAL');
    db.run('PRAGMA foreign_keys = ON');

    return db;
}

function run_query(db, query, params = []) {
    return new Promise((resolve, reject) => {
        db.all(query, params, (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

function run_get(db, query, params = []) {
    return new Promise((resolve, reject) => {
        db.get(query, params, (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

function run_exec(db, query, params = []) {
    return new Promise((resolve, reject) => {
        db.run(query, params, function (err) {
            if (err) reject(err);
            else resolve({ lastID: this.lastID, changes: this.changes });
        });
    });
}

async function ensure_schema(db) {
    await run_exec(db, `
        CREATE TABLE IF NOT EXISTS sent_deals (
            id TEXT PRIMARY KEY,
            title TEXT,
            thumb TEXT,
            link TEXT,
            description TEXT,
            date TEXT,
            end_date TEXT,
            store TEXT,
            deal_type TEXT,
            developer TEXT,
            publisher TEXT,
            genres TEXT,
            release_date TEXT,
            screenshots TEXT,
            notified INTEGER DEFAULT 0
        )
    `);

    await run_exec(db, `
        CREATE TABLE IF NOT EXISTS guild_settings (
            guild_id TEXT PRIMARY KEY,
            language TEXT DEFAULT 'en',
            ping_role TEXT DEFAULT 'everyone',
            steam_on INTEGER DEFAULT 1,
            epic_on INTEGER DEFAULT 1,
            gog_on INTEGER DEFAULT 1,
            channel_id TEXT,
            steam_role TEXT,
            epic_role TEXT,
            gog_role TEXT,
            reminders_on INTEGER DEFAULT 0,
            reminder_hours INTEGER DEFAULT 24
        )
    `);

    await run_exec(db, `
        CREATE TABLE IF NOT EXISTS guilds (
            guild_id TEXT PRIMARY KEY,
            name TEXT,
            icon TEXT,
            owner_id TEXT,
            roles TEXT,
            channels TEXT,
            updated_at TEXT
        )
    `);

    await run_exec(db, `
        CREATE TABLE IF NOT EXISTS bot_meta (
            key TEXT PRIMARY KEY,
            value TEXT
        )
    `);

    await run_exec(db, `
        CREATE TABLE IF NOT EXISTS deal_messages (
            deal_id TEXT,
            channel_id TEXT,
            message_id TEXT,
            PRIMARY KEY(deal_id, channel_id, message_id)
        )
    `);

    await run_exec(db, `
        CREATE TABLE IF NOT EXISTS changelog_entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            version TEXT,
            body TEXT NOT NULL,
            published INTEGER DEFAULT 1,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
    `);

    await run_exec(db, `
        CREATE TABLE IF NOT EXISTS deal_reminders (
            deal_id TEXT NOT NULL,
            guild_id TEXT NOT NULL,
            sent_at TEXT NOT NULL,
            PRIMARY KEY(deal_id, guild_id)
        )
    `);

    await run_exec(db, `
        CREATE TABLE IF NOT EXISTS scan_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            started_at INTEGER,
            finished_at INTEGER,
            duration_ms INTEGER,
            new_deals INTEGER DEFAULT 0,
            messages_sent INTEGER DEFAULT 0,
            errors TEXT
        )
    `);

    // Migrate databases created by older versions of the bot.
    const columns = await run_query(db, 'PRAGMA table_info(sent_deals)');
    const names = new Set(columns.map((column) => column.name));

    if (!names.has('description')) {
        await run_exec(db, 'ALTER TABLE sent_deals ADD COLUMN description TEXT');
    }
    if (!names.has('store')) {
        try {
            await run_exec(db, 'ALTER TABLE sent_deals ADD COLUMN store TEXT');
        } catch (error) {
            if (!/duplicate column name/i.test(error.message)) throw error;
        }
    }
    if (!names.has('notified')) {
        try {
            await run_exec(db, 'ALTER TABLE sent_deals ADD COLUMN notified INTEGER DEFAULT 0');
            // Every row that existed before this migration was already announced.
            await run_exec(db, 'UPDATE sent_deals SET notified = 1');
        } catch (error) {
            if (!/duplicate column name/i.test(error.message)) throw error;
        }
    }

    if (!names.has('deal_type')) {
        try {
            await run_exec(db, 'ALTER TABLE sent_deals ADD COLUMN deal_type TEXT');
        } catch (error) {
            if (!/duplicate column name/i.test(error.message)) throw error;
        }
    }

    for (const column of ['developer', 'publisher', 'genres', 'release_date', 'screenshots']) {
        if (!names.has(column)) {
            try {
                await run_exec(db, `ALTER TABLE sent_deals ADD COLUMN ${column} TEXT`);
            } catch (error) {
                if (!/duplicate column name/i.test(error.message)) throw error;
            }
        }
    }

    const guild_settings_columns = await run_query(db, 'PRAGMA table_info(guild_settings)');
    const guild_settings_names = new Set(
        guild_settings_columns.map((column) => column.name)
    );
    if (!guild_settings_names.has('channel_id')) {
        await run_exec(db, 'ALTER TABLE guild_settings ADD COLUMN channel_id TEXT');
    }
    for (const role_column of ['steam_role', 'epic_role', 'gog_role']) {
        if (!guild_settings_names.has(role_column)) {
            await run_exec(
                db,
                `ALTER TABLE guild_settings ADD COLUMN ${role_column} TEXT`
            );
        }
    }

    if (!guild_settings_names.has('reminders_on')) {
        await run_exec(
            db,
            'ALTER TABLE guild_settings ADD COLUMN reminders_on INTEGER DEFAULT 0'
        );
    }
    if (!guild_settings_names.has('reminder_hours')) {
        await run_exec(
            db,
            'ALTER TABLE guild_settings ADD COLUMN reminder_hours INTEGER DEFAULT 24'
        );
    }

    // Manual scans were removed: drop the old request queue and its timestamp.
    await run_exec(db, 'DROP TABLE IF EXISTS scan_requests');
    await run_exec(db, "DELETE FROM bot_meta WHERE key = 'last_manual_scan_time'");

    const guild_columns = await run_query(db, 'PRAGMA table_info(guilds)');
    const guild_names = new Set(guild_columns.map((column) => column.name));
    if (!guild_names.has('channels')) {
        await run_exec(db, 'ALTER TABLE guilds ADD COLUMN channels TEXT');
    }

    await run_exec(db, `
        UPDATE sent_deals
        SET store = CASE
            WHEN substr(id, 1, 5) = 'epic_' THEN 'Epic Games'
            WHEN substr(id, 1, 4) = 'gog_' THEN 'GOG'
            ELSE 'Steam'
        END
        WHERE store IS NULL
    `);

    // Deals that already existed before this migration were already announced.
    await run_exec(db, 'UPDATE sent_deals SET notified = 1 WHERE notified IS NULL');

    // Normalize legacy empty/"null" end dates so active/expired checks are consistent.
    await run_exec(
        db,
        "UPDATE sent_deals SET end_date = NULL WHERE end_date = '' OR end_date = 'null'"
    );

    await run_exec(db, 'CREATE INDEX IF NOT EXISTS idx_sent_deals_date ON sent_deals(date DESC)');
    await run_exec(db, 'CREATE INDEX IF NOT EXISTS idx_sent_deals_store ON sent_deals(store)');
    await run_exec(db, 'CREATE INDEX IF NOT EXISTS idx_sent_deals_notified ON sent_deals(notified)');
    await run_exec(db, 'CREATE INDEX IF NOT EXISTS idx_deal_messages_deal ON deal_messages(deal_id)');
    await run_exec(db, 'CREATE INDEX IF NOT EXISTS idx_guilds_updated ON guilds(updated_at)');
    await run_exec(
        db,
        'CREATE INDEX IF NOT EXISTS idx_changelog_published ON changelog_entries(published, updated_at DESC)'
    );
    await run_exec(
        db,
        'CREATE INDEX IF NOT EXISTS idx_deal_reminders_guild ON deal_reminders(guild_id)'
    );
    await run_exec(
        db,
        'CREATE INDEX IF NOT EXISTS idx_scan_history_finished ON scan_history(finished_at DESC)'
    );
}

module.exports = {
    open_database,
    ensure_schema,
    run_query,
    run_get,
    run_exec,
};
