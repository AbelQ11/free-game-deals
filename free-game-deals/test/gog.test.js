const test = require('node:test');
const assert = require('node:assert/strict');

const {
    normalize_product,
    normalize_giveaway_product,
    extract_store_state,
    collect_giveaway_sections,
    build_catalog_url,
} = require('../scrapers/gog.js');

function product(overrides = {}) {
    return {
        id: 1207659150,
        title: 'A New Beginning: Final Cut',
        slug: 'a_new_beginning',
        productType: 'game',
        storeLink: 'https://www.gog.com/en/game/a_new_beginning',
        coverHorizontal: 'https://images.gog-statics.com/test.png',
        price: {
            finalMoney: { amount: '0.00', currency: 'USD' },
            baseMoney: { amount: '9.99', currency: 'USD' },
            discount: '-100%',
        },
        ...overrides,
    };
}

test('GOG catalog URL requests temporary 100% discounts', () => {
    const url = build_catalog_url(2);

    assert.match(url, /[?&]price=between:0,0(&|$)/);
    assert.match(url, /[?&]discounted=eq:true(&|$)/);
    assert.match(url, /[?&]productType=in:game,pack(&|$)/);
    assert.match(url, /[?&]page=2(&|$)/);
});

test('normalize_product accepts a temporary 100% off game', () => {
    const deal = normalize_product(product());

    assert.ok(deal);
    assert.equal(deal.id, 'gog_1207659150');
    assert.equal(deal.store, 'GOG');
    assert.equal(deal.link, 'https://www.gog.com/en/game/a_new_beginning');
});

test('normalize_product rejects permanently free products', () => {
    const deal = normalize_product(
        product({
            price: {
                finalMoney: { amount: '0.00', currency: 'USD' },
                baseMoney: { amount: '0.00', currency: 'USD' },
                discount: null,
            },
        })
    );

    assert.equal(deal, null);
});

test('normalize_product rejects non-game products', () => {
    assert.equal(normalize_product(product({ productType: 'dlc' })), null);
});

test('extract_store_state reads GOG homepage state JSON', () => {
    const state = { hello: 'world' };
    const html = `<html><script id="gogcom-store-state" type="application/json">${JSON.stringify(
        state
    )}</script></html>`;
    assert.deepEqual(extract_store_state(html), state);
    assert.equal(extract_store_state('<html></html>'), null);
});

test('collect_giveaway_sections finds the homepage giveaway section', () => {
    const query = 'countryCode=US&locale=en-US&currencyCode=USD';
    const section_id = '5fc1d634-cb15-4288-a390-3d4da7d981b6';
    const state = {
        [`sections.gog/v1/pages/2f?${query}`]: {
            status: 200,
            body: {
                sections: [
                    { sectionId: 'other', sectionType: 'PRODUCTS_SECTION' },
                    { sectionId: section_id, sectionType: 'GIVEAWAY_SECTION' },
                ],
            },
        },
        [`sections.gog/v1/pages/2f/sections/${section_id}?${query}`]: {
            status: 200,
            body: {
                properties: {
                    endDate: '2026-11-30T16:00:59.000+02:00',
                    product: {
                        id: '1979865595',
                        title: 'Dead Age 2',
                        slug: 'dead_age_2',
                        productType: 'game',
                        coverHorizontal:
                            'https://images.gog-statics.com/test.png',
                    },
                },
            },
        },
    };

    const sections = collect_giveaway_sections(state);
    assert.equal(sections.length, 1);
    assert.equal(sections[0].section_id, section_id);
    assert.equal(sections[0].properties.product.title, 'Dead Age 2');
    assert.equal(sections[0].properties.endDate, '2026-11-30T16:00:59.000+02:00');
});

test('normalize_giveaway_product builds a deal with the GOG end date', () => {
    const deal = normalize_giveaway_product(
        {
            id: '1979865595',
            title: 'Dead Age 2',
            slug: 'dead_age_2',
            productType: 'game',
            coverHorizontal: 'https://images.gog-statics.com/test.png',
        },
        '2026-11-30T16:00:59.000+02:00'
    );

    assert.ok(deal);
    assert.equal(deal.id, 'gog_1979865595');
    assert.equal(deal.title, 'Dead Age 2');
    assert.equal(deal.store, 'GOG');
    assert.equal(deal.link, 'https://www.gog.com/en/game/dead_age_2');
    assert.equal(
        deal.end_date,
        Math.floor(Date.parse('2026-11-30T16:00:59.000+02:00') / 1000)
    );
});
