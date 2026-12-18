const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { open_database, ensure_schema, run_query } = require('../lib/db');

test('ensure_schema creates the dashboard tables and columns', async () => {
    const file = path.join(os.tmpdir(), `fgd-schema-${Date.now()}-${Math.random()}.db`);
    const db = open_database(file);

    try {
        await ensure_schema(db);

        const settings_columns = (
            await run_query(db, 'PRAGMA table_info(guild_settings)')
        ).map((column) => column.name);
        assert.ok(settings_columns.includes('channel_id'));
        for (const role_column of ['steam_role', 'epic_role', 'gog_role']) {
            assert.ok(settings_columns.includes(role_column));
        }
        for (const column of ['reminders_on', 'reminder_hours']) {
            assert.ok(settings_columns.includes(column));
        }

        const deal_columns = (
            await run_query(db, 'PRAGMA table_info(sent_deals)')
        ).map((column) => column.name);
        assert.ok(deal_columns.includes('deal_type'));
        for (const column of ['developer', 'publisher', 'genres', 'release_date', 'screenshots']) {
            assert.ok(deal_columns.includes(column));
        }

        const guild_columns = (await run_query(db, 'PRAGMA table_info(guilds)')).map(
            (column) => column.name
        );
        assert.ok(guild_columns.includes('channels'));

        const tables = (
            await run_query(db, "SELECT name FROM sqlite_master WHERE type = 'table'")
        ).map((table) => table.name);
        assert.ok(!tables.includes('scan_requests'));
        assert.ok(tables.includes('changelog_entries'));

        const changelog_columns = (
            await run_query(db, 'PRAGMA table_info(changelog_entries)')
        ).map((column) => column.name);
        for (const column of ['id', 'title', 'version', 'body', 'published', 'updated_at']) {
            assert.ok(changelog_columns.includes(column));
        }
        assert.ok(tables.includes('deal_reminders'));
        assert.ok(tables.includes('scan_history'));
    } finally {
        await new Promise((resolve) => db.close(resolve));
        for (const suffix of ['', '-wal', '-shm']) {
            fs.rmSync(`${file}${suffix}`, { force: true });
        }
    }
});
