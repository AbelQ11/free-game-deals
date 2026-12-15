const test = require('node:test');
const assert = require('node:assert/strict');

const {
    epic_slug_from_link,
    epic_slug_candidates,
    extract_epic_description,
} = require('../scrapers/epic_games');

test('epic_slug_from_link only accepts Epic store product links', () => {
    assert.equal(
        epic_slug_from_link('https://store.epicgames.com/p/skull-and-bones--deluxe-edition'),
        'skull-and-bones--deluxe-edition'
    );
    assert.equal(epic_slug_from_link('https://evil.example/p/test'), null);
    assert.equal(epic_slug_from_link('not-a-url'), null);
});

test('epic_slug_candidates tries edition and random-suffix fallbacks', () => {
    assert.deepEqual(epic_slug_candidates('skull-and-bones--deluxe-edition'), [
        'skull-and-bones--deluxe-edition',
        'skull-and-bones',
    ]);
    assert.ok(epic_slug_candidates('sorry-were-closed-724c86').includes('sorry-were-closed'));
});

test('extract_epic_description prefers the home page short description', () => {
    const description = extract_epic_description({
        pages: [
            {
                title: 'deluxe',
                data: { about: { shortDescription: 'Deluxe only' } },
            },
            {
                title: 'home',
                data: {
                    about: {
                        shortDescription: '<b>Real game</b> description',
                        description: 'Long description',
                    },
                },
            },
        ],
    });

    assert.equal(description, 'Real game description');
    assert.equal(extract_epic_description({ pages: [] }), '');
});
