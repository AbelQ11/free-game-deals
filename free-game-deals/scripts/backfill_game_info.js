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
 * Fill richer game metadata (developer, publisher, genres, release date,
 * screenshots) for existing Steam and GOG deals. Safe to run multiple times.
 */
const path = require('path');
require('dotenv').config();

const { open_database, ensure_schema, run_query, run_exec } = require('../lib/db');
const { clean_text, safe_image } = require('../lib/sanitize');
const { fetch_steam_details } = require('../scrapers/steam');
const { fetch_gog_product_details } = require('../scrapers/gog');

const DB_NAME = process.env.DB_PATH
    ? path.resolve(process.env.DB_PATH)
    : path.join(__dirname, '..', 'deals_memory.db');

function steam_app_id(row) {
    const match = String(row.link || '').match(/\/app\/(\d+)/);
    if (match) return match[1];
    const id = String(row.id || '');
    return /^\d+$/.test(id) ? id : null;
}

function gog_product_id(row) {
    const match = String(row.id || '').match(/^gog_(\d+)$/);
    return match ? match[1] : null;
}

async function main() {
    const db = open_database(DB_NAME);
    await ensure_schema(db);

    const rows = await run_query(
        db,
        `SELECT id, title, link, store, developer, publisher, genres, release_date, screenshots
         FROM sent_deals
         WHERE store = 'Steam'
            OR store = 'GOG'
            OR id GLOB '[0-9]*'
            OR id LIKE 'gog_%'
         ORDER BY date DESC`
    );

    if (rows.length === 0) {
        console.log('No Steam or GOG deal found.');
        db.close();
        return;
    }

    let updated = 0;
    for (const row of rows) {
        const updates = {};
        const is_gog = /gog/i.test(row.store || '') || /^gog_/i.test(row.id);
        if (is_gog) {
            const product_id = gog_product_id(row);
            if (product_id) {
                const details = await fetch_gog_product_details(product_id);
                if (details.release_date) updates.release_date = details.release_date;
            }
        } else {
            const app_id = steam_app_id(row);
            if (app_id) {
                const details = await fetch_steam_details(app_id);
                if (details) {
                    const developer = clean_text(
                        Array.isArray(details.developers)
                            ? details.developers.join(', ')
                            : '',
                        200
                    );
                    const publisher = clean_text(
                        Array.isArray(details.publishers)
                            ? details.publishers.join(', ')
                            : '',
                        200
                    );
                    const genres = Array.isArray(details.genres)
                        ? details.genres
                              .map((genre) => clean_text(genre?.description, 60))
                              .filter(Boolean)
                              .slice(0, 8)
                        : [];
                    const release_date = clean_text(details.release_date?.date || '', 40);
                    const screenshots = Array.isArray(details.screenshots)
                        ? details.screenshots
                              .map((shot) =>
                                  safe_image(shot?.path_thumbnail || shot?.path_full)
                              )
                              .filter(Boolean)
                              .slice(0, 6)
                        : [];
                    if (developer) updates.developer = developer;
                    if (publisher) updates.publisher = publisher;
                    if (genres.length) updates.genres = JSON.stringify(genres);
                    if (release_date) updates.release_date = release_date;
                    if (screenshots.length) updates.screenshots = JSON.stringify(screenshots);
                }
            }
        }

        const columns = Object.keys(updates).filter((column) => updates[column]);
        if (columns.length === 0) continue;

        await run_exec(
            db,
            `UPDATE sent_deals
             SET ${columns.map((column) => `${column} = ?`).join(', ')}
             WHERE id = ?`,
            [...columns.map((column) => updates[column]), row.id]
        );
        updated += 1;
        console.log(`Updated metadata for ${row.id} (${row.title}).`);
        await new Promise((resolve) => setTimeout(resolve, 150));
    }

    console.log(`Done: ${updated}/${rows.length} deal(s) updated.`);
    db.close();
}

main().catch((error) => {
    console.error('Game info backfill failed:', error);
    process.exitCode = 1;
});
