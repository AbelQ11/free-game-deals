const test = require('node:test');
const assert = require('node:assert/strict');

const {
    clean_multiline,
    normalize_title,
    normalize_version,
    normalize_body,
} = require('../lib/changelog');
const { is_admin_user } = require('../lib/admin');

test('changelog text sanitizers keep safe bounded content', () => {
    assert.equal(normalize_title('  New   release  '), 'New release');
    assert.equal(normalize_version('  v2.1  '), 'v2.1');
    assert.equal(
        clean_multiline('Line 1\r\n\r\n\r\nLine 2\u0000  \nLine 3   '),
        'Line 1\n\nLine 2\nLine 3'
    );
    assert.equal(normalize_body('  hello  '), 'hello');
    assert.equal(normalize_body(''), '');
});

test('is_admin_user only accepts the configured Discord owner ID', () => {
    const previous = process.env.OWNER_ID;
    try {
        process.env.OWNER_ID = '123456789012345678';
        assert.equal(is_admin_user({ id: '123456789012345678' }), true);
        assert.equal(is_admin_user({ id: '999999999999999999' }), false);
        assert.equal(is_admin_user(null), false);
        process.env.OWNER_ID = '';
        assert.equal(is_admin_user({ id: '123456789012345678' }), false);
    } finally {
        if (previous === undefined) delete process.env.OWNER_ID;
        else process.env.OWNER_ID = previous;
    }
});
