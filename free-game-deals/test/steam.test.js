const test = require('node:test');
const assert = require('node:assert/strict');

const { extract_free_to_keep_end } = require('../scrapers/steam');

test('extract_free_to_keep_end reads the Steam page timestamp', () => {
    assert.equal(
        extract_free_to_keep_end('<script>{"free_to_keep_ends":1798221600}</script>'),
        1798221600
    );
    assert.equal(
        extract_free_to_keep_end('&quot;free_to_keep_ends&quot;:1797498000'),
        1797498000
    );
    assert.equal(
        extract_free_to_keep_end('\\"free_to_keep_ends\\":1797498000'),
        1797498000
    );
});

test('extract_free_to_keep_end ignores null and missing values', () => {
    assert.equal(extract_free_to_keep_end('&quot;free_to_keep_ends&quot;:null'), null);
    assert.equal(extract_free_to_keep_end('{"free_to_keep_ends":null}'), null);
    assert.equal(extract_free_to_keep_end('<html></html>'), null);
    assert.equal(extract_free_to_keep_end(''), null);
});
