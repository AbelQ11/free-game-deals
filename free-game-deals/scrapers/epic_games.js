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
const { fetch_with_retry } = require('./http');
const {
    clean_text,
    clean_description,
    safe_link,
    safe_image,
} = require('../lib/sanitize');

const EPIC_URL =
    'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions' +
    '?locale=en-US&country=US&allowCountries=US';
const EPIC_CONTENT_URL =
    'https://store-content-ipv4.ak.epicgames.com/api/en-US/content/products';
const EPIC_DESCRIPTION_LIMIT = Math.max(
    1,
    Math.min(Number(process.env.EPIC_DESCRIPTION_LIMIT) || 40, 100)
);

function get_active_promotion(game, now_ms) {
    const groups = game?.promotions?.promotionalOffers || [];
    for (const group of groups) {
        for (const offer of group?.promotionalOffers || []) {
            const start = Date.parse(offer.startDate);
            const end = Date.parse(offer.endDate);
            if (Number.isFinite(start) && Number.isFinite(end) && start <= now_ms && now_ms < end) {
                return offer;
            }
        }
    }
    return null;
}

function epic_slug_from_link(link) {
    try {
        const parsed = new URL(String(link || ''));
        const host = parsed.hostname.toLowerCase();
        if (host !== 'epicgames.com' && !host.endsWith('.epicgames.com')) return null;
        const match = parsed.pathname.match(/\/p\/([a-z0-9-]+)/i);
        return match ? match[1].toLowerCase() : null;
    } catch (_) {
        return null;
    }
}

function epic_slug_candidates(slug) {
    const clean = String(slug || '')
        .trim()
        .toLowerCase();
    if (!clean) return [];

    const candidates = [];
    const add = (value) => {
        if (/^[a-z0-9-]+$/.test(value) && !candidates.includes(value)) {
            candidates.push(value);
        }
    };

    add(clean);
    const without_edition = clean.split('--')[0];
    add(without_edition);
    add(clean.replace(/-[0-9a-f]{6}$/, ''));
    add(without_edition.replace(/-[0-9a-f]{6}$/, ''));
    return candidates;
}

function extract_epic_description(data) {
    const pages = Array.isArray(data?.pages) ? data.pages : [];
    const home =
        pages.find((page) => String(page?.title || '').toLowerCase() === 'home') || pages[0];
    const ordered = home ? [home, ...pages.filter((page) => page !== home)] : pages;

    for (const page of ordered) {
        const about = page?.data?.about;
        for (const candidate of [about?.shortDescription, about?.description]) {
            const description = clean_description(candidate);
            if (description) return description;
        }
    }

    return '';
}

async function fetch_epic_description(slug, options = {}) {
    for (const candidate of epic_slug_candidates(slug)) {
        try {
            const response = await fetch_with_retry(
                `${EPIC_CONTENT_URL}/${encodeURIComponent(candidate)}`,
                { timeout: options.timeout || 15000 },
                options.attempts || 3
            );
            const description = extract_epic_description(response.data);
            if (description) return description;
        } catch (error) {
            const status = error?.response?.status;
            if (status && status !== 404) {
                console.warn(
                    `Epic description fetch failed for ${candidate}: ${error.message}`
                );
            }
        }
    }
    return '';
}

async function scrape_epic(options = {}) {
    const found = new Map();
    let complete = true;

    try {
        const response = await fetch_with_retry(
            EPIC_URL,
            { timeout: options.timeout || 15000 },
            options.attempts || 3
        );
        const elements = response.data?.data?.Catalog?.searchStore?.elements;

        if (!Array.isArray(elements)) {
            throw new Error('Unexpected Epic API response');
        }

        const now_ms = Date.now();

        for (const game of elements) {
            try {
                const price = game?.price?.totalPrice;
                if (!price || Number(price.discountPrice) !== 0) continue;

                const promotion = get_active_promotion(game, now_ms);
                if (!promotion) continue;

                const game_id = `epic_${game.id}`;
                if (!game.id || found.has(game_id)) continue;

                const slug =
                    game.catalogNs?.mappings?.[0]?.pageSlug ||
                    game.productSlug ||
                    game.urlSlug;
                if (!slug) continue;

                const title = clean_text(game.title, 200);
                if (!title) continue;

                const link = safe_link(`https://store.epicgames.com/p/${slug}`);
                if (!link) continue;

                const images = Array.isArray(game.keyImages) ? game.keyImages : [];
                const preferred_images = images.filter(
                    (item) => item.type === 'OfferImageWide' || item.type === 'Thumbnail'
                );
                const thumb =
                    preferred_images.map((item) => safe_image(item.url)).find(Boolean) ||
                    images.map((item) => safe_image(item.url)).find(Boolean) ||
                    null;

                const end_date = Math.floor(Date.parse(promotion.endDate) / 1000);
                if (!Number.isFinite(end_date)) continue;

                found.set(game_id, {
                    id: game_id,
                    title,
                    link,
                    thumb,
                    description: clean_description(
                        game.description || game.shortDescription || ''
                    ),
                    developer: clean_text(
                        game.developerDisplayName || game.developer || '',
                        200
                    ),
                    publisher: clean_text(
                        game.publisherDisplayName || game.publisher || '',
                        200
                    ),
                    store: 'Epic Games',
                    end_date,
                    deal_type: 'giveaway',
                });
            } catch (error) {
                console.error('Epic game parse error:', error.message);
                complete = false;
            }
        }

        // Some promotional entries only expose the title as description. Use
        // Epic's public store content document to get the real short summary.
        let enriched = 0;
        for (const deal of found.values()) {
            if (enriched >= EPIC_DESCRIPTION_LIMIT) break;
            const current = clean_description(deal.description);
            if (current && current.toLowerCase() !== deal.title.toLowerCase()) continue;

            const slug = epic_slug_from_link(deal.link);
            if (!slug) continue;

            const description = await fetch_epic_description(slug, {
                timeout: options.timeout || 15000,
                attempts: options.attempts || 3,
            });
            if (description) deal.description = description;
            enriched += 1;
            await new Promise((resolve) => setTimeout(resolve, 150));
        }

        return {
            store: 'Epic Games',
            ok: complete,
            found_ids: [...found.keys()],
            new_deals: [...found.values()],
        };
    } catch (error) {
        console.error('Epic scan error:', error.message);
        return { store: 'Epic Games', ok: false, found_ids: [], new_deals: [] };
    }
}

module.exports = scrape_epic;
module.exports.epic_slug_from_link = epic_slug_from_link;
module.exports.epic_slug_candidates = epic_slug_candidates;
module.exports.extract_epic_description = extract_epic_description;
module.exports.fetch_epic_description = fetch_epic_description;
