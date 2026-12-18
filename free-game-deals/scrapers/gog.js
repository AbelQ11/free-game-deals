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

const GOG_CATALOG_URL = 'https://catalog.gog.com/v1/catalog';
const GOG_DESCRIPTION_URL = 'https://api.gog.com/products';
const GOG_HOMEPAGE_URL = 'https://www.gog.com/en/';
const GOG_SECTIONS_URL = 'https://sections.gog.com/v1/pages';
const GOG_PAGE_SIZE = 50;
const GOG_MAX_PAGES = Math.max(1, Math.min(Number(process.env.GOG_MAX_PAGES) || 20, 40));
const GOG_DESCRIPTION_LIMIT = Math.max(
    1,
    Math.min(Number(process.env.GOG_DESCRIPTION_LIMIT) || 40, 100)
);

function build_catalog_url(page) {
    // `discounted=eq:true` is what GOG itself uses for its "free discounted"
    // page. Catalog discounts are a secondary source: actual giveaways are
    // exposed separately as a GIVEAWAY_SECTION on the homepage.
    return (
        `${GOG_CATALOG_URL}?limit=${GOG_PAGE_SIZE}&page=${page}` +
        '&countryCode=US&currencyCode=USD&locale=en-US' +
        '&price=between:0,0&discounted=eq:true' +
        '&productType=in:game,pack' +
        '&order=desc:trending'
    );
}

const NON_GAME_TITLE =
    /(demo|prologue|playtest|soundtrack|artbook|art book|season pass|expansion pass|upgrade pack)/i;

/**
 * A free GOG catalog entry is only interesting when it is a real game whose
 * regular price is above zero. The API returns hundreds of permanently free
 * demos/DLC with `baseMoney.amount = 0`, so filtering on "final price is 0"
 * alone would spam the channel.
 */
function normalize_product(product) {
    if (!product) return null;

    const type = String(product.productType || '').toLowerCase();
    if (!['game', 'pack'].includes(type)) return null;

    const final_amount = Number(product.price?.finalMoney?.amount);
    const base_amount = Number(product.price?.baseMoney?.amount);
    if (!Number.isFinite(final_amount) || final_amount !== 0) return null;

    const discount = String(product.price?.discount || '');
    const looks_like_giveaway = /^-?100/.test(discount);

    if (!(base_amount > 0) && !looks_like_giveaway) return null;

    const title = clean_text(product.title, 200);
    if (!title || NON_GAME_TITLE.test(title)) return null;

    const slug = clean_text(product.slug, 200);
    if (!slug) return null;

    const link =
        safe_link(product.storeLink) ||
        safe_link(`https://www.gog.com/en/game/${slug}`);
    if (!link) return null;

    const thumb =
        safe_image(product.coverHorizontal) ||
        safe_image(product.coverVertical) ||
        safe_image(product.logo);

    return {
        id: `gog_${product.id || slug}`,
        title,
        link,
        thumb,
        description: '',
        store: 'GOG',
        end_date: null,
        deal_type: 'discount',
    };
}

/**
 * Giveaways are not part of the catalog discount filter: during a giveaway the
 * product can still be displayed with its normal discounted price. GOG exposes
 * the current giveaway through a GIVEAWAY_SECTION in the homepage SSR state,
 * with the product and the exact end date.
 */
function normalize_giveaway_product(product, end_date_value) {
    if (!product) return null;

    const type = String(product.productType || '').toLowerCase();
    if (!['game', 'pack'].includes(type)) return null;

    const title = clean_text(product.title, 200);
    if (!title || NON_GAME_TITLE.test(title)) return null;

    const slug = clean_text(product.slug, 200);
    if (!slug) return null;

    const link = safe_link(`https://www.gog.com/en/game/${slug}`);
    if (!link) return null;

    const thumb =
        safe_image(product.coverHorizontal) ||
        safe_image(product.coverVertical) ||
        safe_image(product.logo);

    const end_timestamp = Date.parse(end_date_value);
    const end_date = Number.isFinite(end_timestamp)
        ? Math.floor(end_timestamp / 1000)
        : null;

    return {
        id: `gog_${product.id || slug}`,
        title,
        link,
        thumb,
        description: '',
        store: 'GOG',
        end_date,
        deal_type: 'giveaway',
    };
}

function extract_store_state(html) {
    const match = String(html || '').match(
        /<script id="gogcom-store-state" type="application\/json">([\s\S]*?)<\/script>/
    );
    if (!match) return null;
    return JSON.parse(match[1]);
}

function collect_giveaway_sections(state) {
    const result = [];

    for (const [key, value] of Object.entries(state || {})) {
        if (!key.startsWith('sections.gog/v1/pages/') || key.includes('/sections/')) {
            continue;
        }

        const page = value?.body;
        const sections = Array.isArray(page?.sections) ? page.sections : [];
        const page_path = key.replace('sections.gog/v1/pages/', '');
        const [page_id, ...query_parts] = page_path.split('?');
        const query =
            query_parts.join('?') ||
            'countryCode=US&locale=en-US&currencyCode=USD';

        for (const section of sections) {
            if (section?.sectionType !== 'GIVEAWAY_SECTION' || !section.sectionId) {
                continue;
            }

            const state_key =
                `sections.gog/v1/pages/${page_id}/sections/${section.sectionId}` +
                `?${query}`;
            const properties = state[state_key]?.body?.properties || null;

            result.push({
                page_id,
                query,
                section_id: section.sectionId,
                properties,
            });
        }
    }

    return result;
}

async function fetch_gog_homepage_giveaways() {
    const response = await fetch_with_retry(GOG_HOMEPAGE_URL, {
        timeout: 30000,
        headers: {
            Accept: 'text/html,application/xhtml+xml',
        },
    });

    const state = extract_store_state(response.data);
    if (!state) throw new Error('GOG homepage store state not found');

    const sections = collect_giveaway_sections(state);
    const deals = [];

    for (const section of sections) {
        let properties = section.properties;

        if (!properties) {
            const url =
                `${GOG_SECTIONS_URL}/${encodeURIComponent(section.page_id)}` +
                `/sections/${encodeURIComponent(section.section_id)}` +
                `?${section.query}`;
            const section_response = await fetch_with_retry(url);
            properties =
                section_response.data?.properties ||
                section_response.data?.body?.properties ||
                null;
        }

        const deal = normalize_giveaway_product(
            properties?.product,
            properties?.endDate
        );
        if (deal) deals.push(deal);
    }

    return deals;
}

async function fetch_gog_product_details(product_id, options = {}) {
    if (!product_id) return { description: '', release_date: '' };

    try {
        const url =
            `${GOG_DESCRIPTION_URL}/${encodeURIComponent(product_id)}` +
            '?expand=description';
        const response = await fetch_with_retry(
            url,
            { timeout: options.timeout || 15000 },
            options.attempts || 3
        );
        const description = response.data?.description;
        const text =
            typeof description === 'string'
                ? description
                : description?.lead ||
                  description?.full ||
                  response.data?.short_description ||
                  '';

        return {
            description: clean_description(text),
            release_date: clean_text(response.data?.release_date || '', 40),
        };
    } catch (error) {
        console.warn(`GOG details fetch failed for ${product_id}: ${error.message}`);
        return { description: '', release_date: '' };
    }
}

async function fetch_gog_description(product_id, options = {}) {
    const details = await fetch_gog_product_details(product_id, options);
    return details.description;
}

async function scrape_gog() {
    const found = new Map();
    const source_ids = new Map();
    let complete = true;
    let homepage_ok = false;

    // Primary source: the public giveaway section on the GOG homepage. This is
    // the only source that reliably identifies free-to-keep giveaways.
    try {
        const giveaways = await fetch_gog_homepage_giveaways();
        homepage_ok = true;

        for (const deal of giveaways) {
            if (found.has(deal.id)) continue;
            found.set(deal.id, deal);
            source_ids.set(deal.id, deal.id.replace(/^gog_/, ''));
        }
    } catch (error) {
        console.error('GOG giveaway scan error:', error.message);
        complete = false;
    }

    // Secondary source: catalog 100% discounts (not giveaways).
    try {
        for (let page = 1; page <= GOG_MAX_PAGES; page++) {
            const url = build_catalog_url(page);

            const response = await fetch_with_retry(url);
            const products = response.data?.products;

            if (!Array.isArray(products)) {
                throw new Error('Unexpected GOG API response');
            }
            if (products.length === 0) break;

            for (const product of products) {
                try {
                    const deal = normalize_product(product);
                    if (deal && !found.has(deal.id)) {
                        found.set(deal.id, deal);
                        source_ids.set(deal.id, product.id);
                    }
                } catch (error) {
                    console.error('GOG product parse error:', error.message);
                    complete = false;
                }
            }

            const total_pages = Number(response.data?.pages) || page;
            if (page >= total_pages) break;
            await new Promise((resolve) => setTimeout(resolve, 200));
        }
    } catch (error) {
        console.error('GOG catalog scan error:', error.message);
        complete = false;
    }

    // Descriptions are only available through the product endpoint, so
    // enrich the free games after the scans (bounded on purpose).
    let enriched = 0;
    for (const [deal_id, deal] of found) {
        if (enriched >= GOG_DESCRIPTION_LIMIT) break;
        const details = await fetch_gog_product_details(source_ids.get(deal_id));
        deal.description = details.description;
        if (details.release_date) deal.release_date = details.release_date;
        enriched += 1;
        await new Promise((resolve) => setTimeout(resolve, 150));
    }

    return {
        store: 'GOG',
        // If the homepage giveaway source failed, do not let mark_ended_deals
        // expire an active giveaway just because it was not found.
        ok: homepage_ok && complete,
        found_ids: [...found.keys()],
        new_deals: [...found.values()],
    };
}

module.exports = scrape_gog;
module.exports.normalize_product = normalize_product;
module.exports.normalize_giveaway_product = normalize_giveaway_product;
module.exports.extract_store_state = extract_store_state;
module.exports.collect_giveaway_sections = collect_giveaway_sections;
module.exports.fetch_gog_description = fetch_gog_description;
module.exports.fetch_gog_product_details = fetch_gog_product_details;
module.exports.build_catalog_url = build_catalog_url;
