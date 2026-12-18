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
const cheerio = require('cheerio');
const { fetch_with_retry } = require('./http');
const {
    clean_text,
    clean_description,
    safe_link,
    safe_image,
} = require('../lib/sanitize');

const STEAM_COUNTRY = process.env.STEAM_COUNTRY || 'US';
const STEAM_MAX_PAGES = Math.max(1, Math.min(Number(process.env.STEAM_MAX_PAGES) || 5, 20));
const STEAM_DESCRIPTION_LIMIT = Math.max(
    1,
    Math.min(Number(process.env.STEAM_DESCRIPTION_LIMIT) || 40, 100)
);
const STEAM_DETAILS_URL = 'https://store.steampowered.com/api/appdetails';
const COOKIES = `steamCountry=${STEAM_COUNTRY}|00; birthtime=946684801`;
const STEAM_URL = 'https://store.steampowered.com/search/?maxprice=free&specials=1';
const NON_GAME_TITLE =
    /(demo|prologue|playtest|soundtrack|artbook|art book|season pass|expansion pass|upgrade pack|\bdlc\b|\bpack\b)/i;

function is_free_price(final_price, discount_percent) {
    const price = String(final_price || '').trim().toLowerCase();
    const discount = String(discount_percent || '').trim();
    return discount.includes('100') || price === 'free' || /^(?:[^\d]*)?0[.,]00/.test(price);
}

async function fetch_steam_details(app_id, options = {}) {
    try {
        const response = await fetch_with_retry(
            `${STEAM_DETAILS_URL}?appids=${encodeURIComponent(app_id)}` +
                `&l=english&cc=${encodeURIComponent(STEAM_COUNTRY)}`,
            { timeout: options.timeout || 15000 },
            options.attempts || 3
        );
        const entry = response.data?.[app_id];

        if (!entry || !entry.success || !entry.data) return null;
        return entry.data;
    } catch (error) {
        console.warn(`Steam details fetch failed for ${app_id}: ${error.message}`);
        return null;
    }
}

async function fetch_steam_description(app_id, options = {}) {
    const details = await fetch_steam_details(app_id, options);
    if (!details) return '';
    return clean_description(
        details.short_description || details.detailed_description || ''
    );
}

function extract_free_to_keep_end(html) {
    const match = String(html || '').match(
        /free_to_keep_ends(?:&quot;|\\?")\s*:\s*(\d+)/
    );
    if (!match) return null;
    const timestamp = Number.parseInt(match[1], 10);
    return Number.isFinite(timestamp) && timestamp > 0 ? timestamp : null;
}

async function fetch_steam_end_date(app_id) {
    try {
        const response = await fetch_with_retry(
            `https://store.steampowered.com/app/${encodeURIComponent(app_id)}/` +
                `?l=english&cc=${encodeURIComponent(STEAM_COUNTRY)}`,
            { headers: { Cookie: COOKIES } }
        );
        return extract_free_to_keep_end(response.data);
    } catch (error) {
        console.warn(`Steam end date fetch failed for ${app_id}: ${error.message}`);
        return null;
    }
}

async function scrape_steam() {
    const found = new Map();
    let complete = true;

    for (let page = 1; page <= STEAM_MAX_PAGES; page++) {
        try {
            const response = await fetch_with_retry(`${STEAM_URL}&page=${page}`, {
                headers: { Cookie: COOKIES },
            });
            const $ = cheerio.load(response.data);
            const rows = $('.search_result_row');
            if (rows.length === 0) {
                if (page === 1 && $('#search_resultsRows').length === 0) complete = false;
                break;
            }

            rows.each((_, element) => {
                try {
                    const game = $(element);
                    const app_id = String(game.attr('data-ds-appid') || '')
                        .split(',')[0]
                        .trim();
                    if (!/^\d+$/.test(app_id)) return;

                    const final_price = game.find('.discount_final_price').text();
                    const discount_percent = game.find('.discount_pct').text();
                    if (!is_free_price(final_price, discount_percent)) return;

                    const title = clean_text(game.find('.title').text(), 200);
                    if (!title || NON_GAME_TITLE.test(title)) return;

                    const link = safe_link(`https://store.steampowered.com/app/${app_id}`);
                    const thumb = safe_image(
                        `https://cdn.cloudflare.steamstatic.com/steam/apps/${app_id}/header.jpg`
                    );
                    if (!link) return;

                    found.set(app_id, {
                        id: app_id,
                        title,
                        link,
                        thumb,
                        description: '',
                        store: 'Steam',
                        end_date: null,
                        deal_type: 'discount',
                    });
                } catch (error) {
                    console.error('Steam game parse error:', error.message);
                    complete = false;
                }
            });

            if (rows.length === 0) break;
            await new Promise((resolve) => setTimeout(resolve, 200));
        } catch (error) {
            console.error(`Steam scan error (page ${page}):`, error.message);
            complete = false;
            break;
        }
    }

    // Fetch the store description for each free game once the listing scan is
    // done, from the public appdetails endpoint.
    let enriched = 0;
    for (const deal of found.values()) {
        if (enriched >= STEAM_DESCRIPTION_LIMIT) break;
        const [details, end_date] = await Promise.all([
            fetch_steam_details(deal.id),
            fetch_steam_end_date(deal.id),
        ]);

        // Steam search results can include DLC, soundtracks, etc. Only keep
        // real games; transient details failures keep the listing candidate.
        if (details?.type && details.type !== 'game') {
            found.delete(deal.id);
            continue;
        }

        if (details) {
            const header_image = safe_image(details.header_image);
            if (header_image) deal.thumb = header_image;
            deal.description = clean_description(
                details.short_description || details.detailed_description || ''
            );
            deal.developer = clean_text(
                Array.isArray(details.developers) ? details.developers.join(', ') : '',
                200
            );
            deal.publisher = clean_text(
                Array.isArray(details.publishers) ? details.publishers.join(', ') : '',
                200
            );
            deal.genres = Array.isArray(details.genres)
                ? details.genres
                      .map((genre) => clean_text(genre?.description, 60))
                      .filter(Boolean)
                      .slice(0, 8)
                : [];
            deal.release_date = clean_text(details.release_date?.date || '', 40);
            deal.screenshots = Array.isArray(details.screenshots)
                ? details.screenshots
                      .map((shot) => safe_image(shot?.path_thumbnail || shot?.path_full))
                      .filter(Boolean)
                      .slice(0, 6)
                : [];
        }

        deal.end_date = end_date;
        deal.deal_type = end_date ? 'giveaway' : 'discount';
        enriched += 1;
        await new Promise((resolve) => setTimeout(resolve, 150));
    }

    return {
        store: 'Steam',
        ok: complete,
        found_ids: [...found.keys()],
        new_deals: [...found.values()],
    };
}

module.exports = scrape_steam;
module.exports.fetch_steam_description = fetch_steam_description;
module.exports.fetch_steam_details = fetch_steam_details;
module.exports.fetch_steam_end_date = fetch_steam_end_date;
module.exports.extract_free_to_keep_end = extract_free_to_keep_end;
