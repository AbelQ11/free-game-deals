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

/**
 * Refresh Steam cover URLs from the current Steam appdetails asset host.
 * Newer Steam apps use hashed shared.akamai.steamstatic.com URLs instead of
 * the legacy /steam/apps/<id>/header.jpg path, which can return 404.
 */
const path = require('path');
require('dotenv').config();

const { open_database, ensure_schema, run_query, run_exec } = require('../lib/db');
const { safe_image } = require('../lib/sanitize');
const { fetch_steam_details } = require('../scrapers/steam');

const DB_NAME = process.env.DB_PATH
    ? path.resolve(process.env.DB_PATH)
    : path.join(__dirname, '..', 'deals_memory.db');

function steam_app_id(row) {
    const match = String(row.link || '').match(/\/app\/(\d+)/);
    if (match) return match[1];

    const id = String(row.id || '');
    return /^\d+$/.test(id) ? id : null;
}

async function main() {
    const db = open_database(DB_NAME);
    await ensure_schema(db);

    const rows = await run_query(
        db,
        `SELECT id, title, link, thumb
         FROM sent_deals
         WHERE store = 'Steam' OR id GLOB '[0-9]*'
         ORDER BY date DESC`
    );

    if (rows.length === 0) {
        console.log('No Steam deal found.');
        db.close();
        return;
    }

    let updated = 0;
    for (const row of rows) {
        const app_id = steam_app_id(row);
        if (!app_id) continue;

        const details = await fetch_steam_details(app_id);
        if (!details) continue;

        const header_image = safe_image(details.header_image);
        if (header_image && header_image !== row.thumb) {
            await run_exec(db, 'UPDATE sent_deals SET thumb = ? WHERE id = ?', [
                header_image,
                row.id,
            ]);
            updated += 1;
            console.log(`Updated thumbnail for ${row.id} (${row.title}).`);
        }

        await new Promise((resolve) => setTimeout(resolve, 150));
    }

    console.log(`Done: ${updated}/${rows.length} Steam thumbnail(s) updated.`);
    db.close();
}

main().catch((error) => {
    console.error('Steam thumbnail backfill failed:', error);
    process.exitCode = 1;
});
