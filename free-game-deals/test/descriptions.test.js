const test = require('node:test');
const assert = require('node:assert/strict');

const {
    steam_app_id,
    gog_product_id,
    is_placeholder_description,
} = require('../lib/descriptions');

test('steam_app_id extracts a numeric app id from links and ids', () => {
    assert.equal(
        steam_app_id({ id: 'steam_1', link: 'https://store.steampowered.com/app/613100/' }),
        '613100'
    );
    assert.equal(steam_app_id({ id: '12345', link: null }), '12345');
    assert.equal(steam_app_id({ id: 'steam_x', link: 'https://store.steampowered.com/' }), null);
});

test('gog_product_id only accepts numeric GOG product ids', () => {
    assert.equal(gog_product_id({ id: 'gog_1207659150' }), '1207659150');
    assert.equal(gog_product_id({ id: 'gog_slug' }), null);
    assert.equal(gog_product_id({ id: 'epic_1' }), null);
});


test('is_placeholder_description detects empty and title-only descriptions', () => {
    assert.equal(is_placeholder_description({ title: 'Skull and Bones' }, ''), true);
    assert.equal(
        is_placeholder_description({ title: 'Skull and Bones' }, 'Skull and Bones'),
        true
    );
    assert.equal(
        is_placeholder_description(
            { title: 'Skull and Bones' },
            'A naval open-world action RPG.'
        ),
        false
    );
});
