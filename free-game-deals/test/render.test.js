const test = require('node:test');
const assert = require('node:assert/strict');

const {
    deal_is_active,
    clamp_text,
    escape_html,
    escape_xml,
    deal_type_fallback_key,
    deal_type_fallback_label,
    render_deal_page,
    render_ending_soon_section,
    render_collection_page,
    render_pagination,
    render_changelog_page,
    render_not_found_page,
} = require('../lib/render');

test('deal_is_active handles missing, future and past end dates', () => {
    assert.equal(deal_is_active({ end_date: null }), true);
    assert.equal(deal_is_active({ end_date: 'null' }), true);
    assert.equal(
        deal_is_active({ end_date: String(Math.floor(Date.now() / 1000) + 3600) }),
        true
    );
    assert.equal(
        deal_is_active({ end_date: String(Math.floor(Date.now() / 1000) - 3600) }),
        false
    );
});

test('clamp_text shortens with an ellipsis', () => {
    assert.equal(clamp_text('abcdef', 5), 'abcd…');
    assert.equal(clamp_text('abc', 5), 'abc');
});

test('escape_html escapes dangerous characters', () => {
    assert.equal(escape_html('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
});

test('escape_xml escapes apostrophes for feeds', () => {
    assert.equal(escape_xml("Tom & Jerry's <game>"), 'Tom &amp; Jerry&apos;s &lt;game&gt;');
});


test('deal type fallback labels only appear for non-standard deal types', () => {
    assert.equal(deal_type_fallback_key({ deal_type: 'giveaway' }), '');
    assert.equal(deal_type_fallback_key({ deal_type: null }), '');
    assert.equal(deal_type_fallback_key({ deal_type: 'discount' }), 'dealTypeDiscount');
    assert.equal(
        deal_type_fallback_key({ deal_type: 'free_weekend' }),
        'dealTypeFreeWeekend'
    );
    assert.equal(deal_type_fallback_label({ deal_type: 'giveaway' }, 'en'), '');
    assert.equal(deal_type_fallback_label({ deal_type: 'discount' }, 'en'), '100% off');
});

test('render_ending_soon_section renders cards and the full page link', () => {
    const now = Math.floor(Date.now() / 1000);
    const html = render_ending_soon_section(
        [
            {
                id: 'steam_1',
                title: 'Soon Game',
                link: 'https://store.steampowered.com/app/1',
                store: 'Steam',
                date: '2026-12-15 10:00',
                end_date: String(now + 3600),
                deal_type: 'giveaway',
            },
        ],
        'en'
    );

    assert.match(html, /Ending soon/);
    assert.match(html, /Soon Game/);
    assert.match(html, /free-games\/ending-soon/);
});

test('render_collection_page marks archive cards as past deals', () => {
    const now = Math.floor(Date.now() / 1000);
    const html = render_collection_page({
        lang: 'en',
        path: '/archive',
        title_key: 'archivePageTitle',
        description_key: 'archiveMetaDescription',
        heading_key: 'archiveLandingTitle',
        intro_key: 'archiveIntro',
        rows: [
            {
                id: 'steam_old',
                title: 'Old Game',
                link: 'https://store.steampowered.com/app/2',
                store: 'Steam',
                date: '2026-12-01 10:00',
                end_date: String(now - 3600),
                deal_type: 'giveaway',
            },
        ],
        archive: true,
        pagination: { page: 1, total_pages: 1, path_base: '/archive' },
    });

    assert.match(html, /PAST DEALS/);
    assert.match(html, /Past deal/);
    assert.match(html, /card--archive/);
    assert.match(html, /Old Game/);
});

test('render_pagination links to previous and next pages', () => {
    const html = render_pagination({
        page: 2,
        total_pages: 3,
        path_base: '/archive',
        lang: 'en',
    });

    assert.match(html, /rel="prev" href="[^"]*\/archive"/);
    assert.match(html, /page=3/);
    assert.match(html, /Page 2 of 3/);
    assert.equal(render_pagination({ page: 1, total_pages: 1, path_base: '/archive' }), '');
});

test('render_not_found_page escapes the joke and uses the requested language', () => {
    const html = render_not_found_page('fr', 'Chuck <test> & co');

    assert.match(html, /<html lang="fr"/);
    assert.match(html, /Chuck &lt;test&gt; &amp; co/);
    assert.match(html, /noindex, follow/);
});


test('render_deal_page renders the sanitized game description and keeps JSON-LD safe', () => {
    const now = Math.floor(Date.now() / 1000);
    const html = render_deal_page(
        {
            id: 'steam_42',
            title: 'Test Game',
            thumb: null,
            link: 'https://store.steampowered.com/app/42',
            description:
                '<script>alert(1)</script><img src=x onerror="alert(2)"><b>Save the &lt;world&gt; &amp; friends</b>',
            date: '2026-12-15 10:00',
            end_date: String(now + 3600),
            store: 'Steam',
            deal_type: 'giveaway',
        },
        [],
        'en'
    );

    assert.match(html, /data-game-description="true"/);
    assert.match(html, /Save the &lt;world&gt; &amp; friends/);
    assert.doesNotMatch(html, /alert\([12]\)/);
    assert.match(
        html,
        /"description":"Save the \\u003cworld\\u003e \\u0026 friends"/
    );
});


test('render_collection_page adds the brand to landing page titles', () => {
    const html = render_collection_page({
        lang: 'en',
        path: '/free-games/steam',
        title_key: 'steamLandingTitle',
        description_key: 'steamLandingDescription',
        heading_key: 'steamLandingTitle',
        intro_key: 'steamLandingIntro',
        rows: [],
    });
    assert.match(html, /<title>Free Steam games right now — Free Game Deals<\/title>/);
    assert.match(html, /"@type":"WebSite"/);
});

test('render_deal_page uses resized images and store breadcrumbs', () => {
    const now = Math.floor(Date.now() / 1000);
    const html = render_deal_page(
        {
            id: 'epic_1',
            title: 'Epic Game',
            thumb: 'https://cdn1.epicgames.com/offer/test/hero.png',
            link: 'https://store.epicgames.com/p/test',
            description: 'A real game description.',
            date: '2026-12-15 10:00',
            end_date: String(now + 3600),
            store: 'Epic Games',
            deal_type: 'giveaway',
        },
        [],
        'en'
    );
    assert.match(html, /cdn1\.epicgames\.com\/offer\/test\/hero\.png\?resize=1&amp;w=800&amp;h=450&amp;quality=medium/);
    assert.match(html, /cdn1\.epicgames\.com\/offer\/test\/hero\.png\?resize=1&amp;w=1200&amp;h=630&amp;quality=medium/);
    assert.match(html, /\/free-games\/epic-games/);
});


test('render_changelog_page renders published entries and pagination', () => {
    const html = render_changelog_page({
        lang: 'en',
        entries: [
            {
                id: 7,
                title: 'New feature',
                version: 'v2.3',
                body: 'Line one\nLine two',
                updated_at: '2026-12-18T12:00:00.000Z',
            },
        ],
        page: 1,
        total_pages: 2,
    });
    assert.match(html, /id="entry-7"/);
    assert.match(html, /New feature/);
    assert.match(html, /v2\.3/);
    assert.match(html, /Line one\nLine two/);
    assert.match(html, /changelog\?page=2/);
});

test('render_deal_page renders metadata and screenshots', () => {
    const now = Math.floor(Date.now() / 1000);
    const html = render_deal_page(
        {
            id: 'steam_9',
            title: 'Meta Game',
            thumb: null,
            link: 'https://store.steampowered.com/app/9',
            description: 'Description',
            date: '2026-12-15 10:00',
            end_date: String(now + 3600),
            store: 'Steam',
            deal_type: 'giveaway',
            developer: 'Dev Studio',
            publisher: 'Pub Studio',
            release_date: '18 Feb, 2022',
            genres: JSON.stringify(['Action', 'RPG']),
            screenshots: JSON.stringify([
                'https://shared.akamai.steamstatic.com/steam/apps/9/ss_1.jpg',
            ]),
        },
        [],
        'en'
    );
    assert.match(html, /Game details/);
    assert.match(html, /Dev Studio/);
    assert.match(html, /Action, RPG/);
    assert.match(html, /screenshot 1/);
    assert.match(html, /"genre":\["Action","RPG"\]/);
});
