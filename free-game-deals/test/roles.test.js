const test = require('node:test');
const assert = require('node:assert/strict');

const {
    get_store_option,
    resolve_role_for_store,
} = require('../bot/roles');

test('get_store_option maps stores to their role and toggle columns', () => {
    assert.equal(get_store_option('steam').column, 'steam_role');
    assert.equal(get_store_option('steam').enabled_column, 'steam_on');
    assert.equal(get_store_option('epic').column, 'epic_role');
    assert.equal(get_store_option('gog').column, 'gog_role');
    assert.equal(get_store_option('unknown'), null);
});

test('resolve_role_for_store prefers the store role and falls back to the default', () => {
    assert.equal(
        resolve_role_for_store(
            { ping_role: '111', steam_role: '222', epic_role: null },
            'Steam'
        ),
        '222'
    );
    assert.equal(
        resolve_role_for_store({ ping_role: '111', steam_role: null }, 'Steam'),
        '111'
    );
    assert.equal(resolve_role_for_store({}, 'Epic Games'), 'everyone');
});
