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
const { run_exec } = require('./db');
const { clean_description } = require('./sanitize');
const scrape_epic = require('../scrapers/epic_games');
const { fetch_steam_description } = require('../scrapers/steam');
const { fetch_gog_description } = require('../scrapers/gog');

const LAZY_FETCH_TIMEOUT_MS = 4000;
const EPIC_CACHE_TTL_MS = 10 * 60 * 1000;

const inflight = new Map();
let epic_cache = { expires: 0, map: new Map() };

function steam_app_id(row) {
    const match = String(row?.link || '').match(/\/app\/(\d+)/);
    if (match) return match[1];

    const id = String(row?.id || '');
    return /^\d+$/.test(id) ? id : null;
}

function gog_product_id(row) {
    const match = String(row?.id || '').match(/^gog_(\d+)$/);
    return match ? match[1] : null;
}

function deal_is_epic(row) {
    return (
        /^epic_/i.test(String(row?.id || '')) ||
        /epic games/i.test(String(row?.store || ''))
    );
}

function deal_is_gog(row) {
    return (
        /^gog_/i.test(String(row?.id || '')) ||
        /gog/i.test(String(row?.store || ''))
    );
}

async function fetch_epic_description(row) {
    const now = Date.now();
    if (epic_cache.expires <= now) {
        const result = await scrape_epic({
            timeout: LAZY_FETCH_TIMEOUT_MS,
            attempts: 1,
        });
        const map = new Map();
        for (const game of result.new_deals || []) {
            map.set(String(game.id), clean_description(game.description || ''));
        }
        epic_cache = { expires: now + EPIC_CACHE_TTL_MS, map };
    }
    return epic_cache.map.get(String(row.id)) || '';
}

async function fetch_description_for_deal(row) {
    if (!row) return '';

    if (deal_is_epic(row)) return fetch_epic_description(row);

    if (deal_is_gog(row)) {
        const product_id = gog_product_id(row);
        return product_id
            ? fetch_gog_description(product_id, {
                  timeout: LAZY_FETCH_TIMEOUT_MS,
                  attempts: 1,
              })
            : '';
    }

    const app_id = steam_app_id(row);
    return app_id
        ? fetch_steam_description(app_id, {
              timeout: LAZY_FETCH_TIMEOUT_MS,
              attempts: 1,
          })
        : '';
}

async function ensure_deal_description(db, row) {
    if (!row) return '';

    const existing = clean_description(row.description);
    if (existing) return existing;

    const key = String(row.id || '');
    if (!key) return '';

    if (inflight.has(key)) return inflight.get(key);

    const promise = (async () => {
        try {
            const description = clean_description(await fetch_description_for_deal(row));
            if (description) {
                await run_exec(
                    db,
                    `UPDATE sent_deals
                     SET description = ?
                     WHERE id = ?
                       AND (description IS NULL OR description = '')`,
                    [description, key]
                );
            }
            return description;
        } catch (error) {
            console.warn(`Could not fetch description for ${key}:`, error.message);
            return '';
        } finally {
            inflight.delete(key);
        }
    })();

    inflight.set(key, promise);
    return promise;
}

function clear_epic_description_cache() {
    epic_cache = { expires: 0, map: new Map() };
}

module.exports = {
    ensure_deal_description,
    fetch_description_for_deal,
    steam_app_id,
    gog_product_id,
    clear_epic_description_cache,
};
