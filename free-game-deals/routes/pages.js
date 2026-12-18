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
const rateLimit = require('express-rate-limit');

const { ACTIVE_DEALS_WHERE, BASE_URL } = require('../lib/config');
const {
    clean_text,
    clean_description,
    safe_link,
    safe_image,
    infer_store,
} = require('../lib/sanitize');
const {
    escape_xml,
    render_game_cards,
    render_deal_page,
    get_index_html,
    get_stats_html,
    get_request_lang,
    set_lang_headers,
    apply_page_meta,
    render_collection_page,
    render_ending_soon_section,
    render_not_found_page,
    lang_url,
    LANGUAGES,
} = require('../lib/render');
const { get_chuck_joke } = require('../lib/chuck');
const { ensure_deal_description } = require('../lib/descriptions');

const ADS_TXT = 'google.com, pub-7079129901617673, DIRECT, f08c47fec0942fa0\n';
const ARCHIVE_PAGE_SIZE = 24;

async function send_not_found(req, res) {
    const lang = get_request_lang(req);
    set_lang_headers(req, res, lang);
    const joke = await get_chuck_joke(lang);
    res.status(404);
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'no-cache');
    res.set('X-Robots-Tag', 'noindex, follow');
    res.send(render_not_found_page(lang, joke));
}

function register_page_routes(app, { db, run_query, run_get }) {
    const sitemap_limiter = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 180,
        standardHeaders: 'draft-8',
        legacyHeaders: false,
    });

    function sitemap_alternates(path) {
        const links = LANGUAGES.map(
            (code) =>
                `<xhtml:link rel="alternate" hreflang="${code}" href="${escape_xml(
                    lang_url(path, code)
                )}"/>`
        );
        links.push(
            `<xhtml:link rel="alternate" hreflang="x-default" href="${escape_xml(
                lang_url(path, 'en')
            )}"/>`
        );
        return links.join('');
    }

    function sitemap_entry(path, lastmod, changefreq, priority, images = []) {
        const image_tags = images
            .filter(Boolean)
            .map(
                (url) =>
                    `<image:image><image:loc>${escape_xml(url)}</image:loc></image:image>`
            )
            .join('');

        return (
            '<url>' +
            `<loc>${escape_xml(lang_url(path, 'en'))}</loc>` +
            `<lastmod>${escape_xml(lastmod)}</lastmod>` +
            `<changefreq>${changefreq}</changefreq>` +
            `<priority>${priority}</priority>` +
            sitemap_alternates(path) +
            image_tags +
            '</url>'
        );
    }

    app.get('/sitemap.xml', sitemap_limiter, (req, res, next) => {
        run_query(
            db,
            `SELECT id, date, thumb FROM sent_deals
             WHERE notified = 1
             ORDER BY date DESC
             LIMIT 500`
        )
            .then((rows) => {
                let last_mod_date = new Date().toISOString().split('T')[0];
                if (rows.length > 0 && rows[0].date) {
                    last_mod_date =
                        clean_text(rows[0].date, 32).split(' ')[0] || last_mod_date;
                }

                let xml = '<?xml version="1.0" encoding="UTF-8"?>';
                xml +=
                    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" ' +
                    'xmlns:xhtml="http://www.w3.org/1999/xhtml" ' +
                    'xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">';

                xml += sitemap_entry('/', last_mod_date, 'hourly', '1.0');
                xml += sitemap_entry(
                    '/free-games-this-week',
                    last_mod_date,
                    'daily',
                    '0.9'
                );
                xml += sitemap_entry(
                    '/free-games/steam',
                    last_mod_date,
                    'daily',
                    '0.8'
                );
                xml += sitemap_entry(
                    '/free-games/epic-games',
                    last_mod_date,
                    'daily',
                    '0.8'
                );
                xml += sitemap_entry('/free-games/gog', last_mod_date, 'daily', '0.8');
                xml += sitemap_entry(
                    '/free-games/ending-soon',
                    last_mod_date,
                    'daily',
                    '0.8'
                );
                xml += sitemap_entry('/archive', last_mod_date, 'weekly', '0.5');
                xml += sitemap_entry('/changelog', last_mod_date, 'weekly', '0.6');
                xml += sitemap_entry('/stats', last_mod_date, 'daily', '0.7');

                for (const row of rows) {
                    const id = clean_text(row.id, 120);
                    if (!id) continue;
                    const lastmod =
                        clean_text(row.date, 32).split(' ')[0] || last_mod_date;
                    const image = safe_image(row.thumb);
                    xml += sitemap_entry(
                        `/deal/${encodeURIComponent(id)}`,
                        lastmod,
                        'weekly',
                        '0.6',
                        image ? [image] : []
                    );
                }

                xml += '</urlset>';

                res.set('Content-Type', 'text/xml; charset=utf-8');
                res.set('Cache-Control', 'public, max-age=3600');
                res.send(xml);
            })
            .catch((error) => next(error));
    });

    app.get('/robots.txt', (req, res) => {
        res.type('text/plain');
        res.set('Cache-Control', 'public, max-age=86400');
        res.send(
            `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /auth/\nDisallow: /admin/\nDisallow: /dashboard\nSitemap: ${BASE_URL}/sitemap.xml\n`
        );
    });

    app.get('/ads.txt', (req, res) => {
        res.set('Content-Type', 'text/plain; charset=utf-8');
        res.set('Cache-Control', 'public, max-age=86400');
        res.send(ADS_TXT);
    });

    app.get('/feed.xml', sitemap_limiter, (req, res, next) => {
        run_query(
            db,
            `SELECT id, title, link, description, date, end_date, store
             FROM sent_deals
             WHERE ${ACTIVE_DEALS_WHERE}
             ORDER BY date DESC
             LIMIT 50`,
            [Math.floor(Date.now() / 1000)]
        )
            .then((rows) => {
                const items = rows
                    .map((row) => {
                        const link = safe_link(row.link);
                        if (!link) return '';

                        const title = clean_text(row.title, 300) || 'Free game';
                        const store = clean_text(row.store, 32) || infer_store(link);
                        const id = clean_text(row.id, 120);
                        const deal_url = id
                            ? `${BASE_URL}/deal/${encodeURIComponent(id)}`
                            : link;
                        const parsed_date = new Date(
                            `${clean_text(row.date, 32).replace(' ', 'T')}Z`
                        );
                        const pub_date = Number.isNaN(parsed_date.getTime())
                            ? new Date()
                            : parsed_date;

                        return (
                            '<item>' +
                            `<title>${escape_xml(title)}</title>` +
                            `<link>${escape_xml(deal_url)}</link>` +
                            `<guid isPermaLink="true">${escape_xml(deal_url)}</guid>` +
                            `<pubDate>${pub_date.toUTCString()}</pubDate>` +
                            `<description>${escape_xml(
                                clean_description(row.description, 400) ||
                                    `100% free on ${store} — tracked by Free Game Deals.`
                            )}</description>` +
                            '</item>'
                        );
                    })
                    .join('');

                const xml =
                    '<?xml version="1.0" encoding="UTF-8"?>' +
                    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">' +
                    '<channel>' +
                    '<title>Free Game Deals</title>' +
                    `<link>${BASE_URL}/</link>` +
                    '<description>Free PC games on Steam, Epic Games and GOG.</description>' +
                    '<language>en</language>' +
                    `<atom:link href="${BASE_URL}/feed.xml" rel="self" type="application/rss+xml"/>` +
                    items +
                    '</channel></rss>';

                res.set('Content-Type', 'application/rss+xml; charset=utf-8');
                res.set('Cache-Control', 'public, max-age=600');
                res.send(xml);
            })
            .catch((error) => next(error));
    });

    app.get('/site.webmanifest', (req, res) => {
        res.type('application/manifest+json');
        res.set('Cache-Control', 'public, max-age=86400');
        res.json({
            name: 'Free Game Deals',
            short_name: 'FGD',
            description:
                'Track 100% free PC games on Steam, Epic Games Store and GOG, with Discord alerts.',
            start_url: '/',
            scope: '/',
            display: 'standalone',
            background_color: '#0b0f1a',
            theme_color: '#ff3da6',
            icons: [
                {
                    src: '/favicon-192.png',
                    sizes: '192x192',
                    type: 'image/png',
                    purpose: 'any',
                },
                {
                    src: '/favicon-512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'any',
                },
                {
                    src: '/apple-touch-icon.png',
                    sizes: '180x180',
                    type: 'image/png',
                    purpose: 'any',
                },
            ],
        });
    });

    app.get('/', (req, res, next) => {
        const now = Math.floor(Date.now() / 1000);
        Promise.all([
            run_query(
                db,
                `SELECT id, title, thumb, link, description, date, end_date, store, deal_type
                 FROM sent_deals
                 WHERE ${ACTIVE_DEALS_WHERE}
                 ORDER BY date DESC
                 LIMIT 12`,
                [now]
            ),
            run_query(
                db,
                `SELECT id, title, thumb, link, description, date, end_date, store, deal_type
                 FROM sent_deals
                 WHERE ${ACTIVE_DEALS_WHERE}
                   AND end_date IS NOT NULL
                   AND end_date != ''
                   AND end_date != 'null'
                   AND CAST(end_date AS INTEGER) > ?
                 ORDER BY CAST(end_date AS INTEGER) ASC
                 LIMIT 4`,
                [now, now]
            ),
        ])
            .then(([rows, ending_soon_rows]) => {
                const lang = get_request_lang(req);
                set_lang_headers(req, res, lang);
                const ending_soon_html = render_ending_soon_section(ending_soon_rows, lang);
                const html = apply_page_meta(
                    get_index_html(
                        render_game_cards(rows, lang),
                        lang,
                        rows,
                        ending_soon_html
                    ),
                    {
                        lang,
                        path: '/',
                        title_key: 'homePageTitle',
                        description_key: 'homeMetaDescription',
                    }
                );
                res.set('Content-Type', 'text/html; charset=utf-8');
                res.set('Cache-Control', 'no-cache');
                res.send(html);
            })
            .catch((error) => next(error));
    });

    app.get('/index.html', (req, res) => {
        // Consolidate duplicate URLs under the canonical homepage.
        res.redirect(301, '/');
    });

    app.get('/stats', (req, res) => {
        const lang = get_request_lang(req);
        set_lang_headers(req, res, lang);
        const html = apply_page_meta(get_stats_html(lang), {
            lang,
            path: '/stats',
            title_key: 'statsPageTitle',
            description_key: 'statsMetaDescription',
        });
        res.set('Content-Type', 'text/html; charset=utf-8');
        res.set('Cache-Control', 'no-cache');
        res.send(html);
    });

    app.get('/stats.html', (req, res) => {
        res.redirect(301, '/stats');
    });

    const STORE_PAGES = [
        {
            path: '/free-games/steam',
            store: 'Steam',
            title_key: 'steamLandingTitle',
            description_key: 'steamLandingDescription',
            intro_key: 'steamLandingIntro',
        },
        {
            path: '/free-games/epic-games',
            store: 'Epic Games',
            title_key: 'epicLandingTitle',
            description_key: 'epicLandingDescription',
            intro_key: 'epicLandingIntro',
        },
        {
            path: '/free-games/gog',
            store: 'GOG',
            title_key: 'gogLandingTitle',
            description_key: 'gogLandingDescription',
            intro_key: 'gogLandingIntro',
        },
    ];

    for (const page of STORE_PAGES) {
        app.get(page.path, (req, res, next) => {
            const lang = get_request_lang(req);
            set_lang_headers(req, res, lang);

            run_query(
                db,
                `SELECT id, title, thumb, link, description, date, end_date, store, deal_type
                 FROM sent_deals
                 WHERE store = ? AND ${ACTIVE_DEALS_WHERE}
                 ORDER BY date DESC
                 LIMIT 100`,
                [page.store, Math.floor(Date.now() / 1000)]
            )
                .then((rows) => {
                    res.set('Content-Type', 'text/html; charset=utf-8');
                    res.set('Cache-Control', 'no-cache');
                    res.send(
                        render_collection_page({
                            lang,
                            path: page.path,
                            title_key: page.title_key,
                            description_key: page.description_key,
                            heading_key: page.title_key,
                            intro_key: page.intro_key,
                            rows,
                        })
                    );
                })
                .catch((error) => next(error));
        });
    }

    app.get('/free-games-this-week', (req, res, next) => {
        const lang = get_request_lang(req);
        set_lang_headers(req, res, lang);

        run_query(
            db,
            `SELECT id, title, thumb, link, description, date, end_date, store, deal_type
             FROM sent_deals
             WHERE ${ACTIVE_DEALS_WHERE}
             ORDER BY date DESC
             LIMIT 100`,
            [Math.floor(Date.now() / 1000)]
        )
            .then((rows) => {
                res.set('Content-Type', 'text/html; charset=utf-8');
                res.set('Cache-Control', 'no-cache');
                res.send(
                    render_collection_page({
                        lang,
                        path: '/free-games-this-week',
                        title_key: 'thisWeekLandingTitle',
                        description_key: 'thisWeekLandingDescription',
                        heading_key: 'thisWeekLandingTitle',
                        intro_key: 'thisWeekLandingIntro',
                        rows,
                    })
                );
            })
            .catch((error) => next(error));
    });

    app.get('/free-games/ending-soon', (req, res, next) => {
        const lang = get_request_lang(req);
        set_lang_headers(req, res, lang);
        const now = Math.floor(Date.now() / 1000);

        run_query(
            db,
            `SELECT id, title, thumb, link, description, date, end_date, store, deal_type
             FROM sent_deals
             WHERE ${ACTIVE_DEALS_WHERE}
               AND end_date IS NOT NULL
               AND end_date != ''
               AND end_date != 'null'
               AND CAST(end_date AS INTEGER) > ?
             ORDER BY CAST(end_date AS INTEGER) ASC
             LIMIT 100`,
            [now, now]
        )
            .then((rows) => {
                res.set('Content-Type', 'text/html; charset=utf-8');
                res.set('Cache-Control', 'no-cache');
                res.send(
                    render_collection_page({
                        lang,
                        path: '/free-games/ending-soon',
                        title_key: 'endingSoonLandingTitle',
                        description_key: 'endingSoonLandingDescription',
                        heading_key: 'endingSoonLandingTitle',
                        intro_key: 'endingSoonLandingIntro',
                        rows,
                    })
                );
            })
            .catch((error) => next(error));
    });

    app.get('/archive', (req, res, next) => {
        const lang = get_request_lang(req);
        set_lang_headers(req, res, lang);
        const now = Math.floor(Date.now() / 1000);
        const requested_page = Number.parseInt(req.query.page, 10);
        const requested = Number.isFinite(requested_page) && requested_page > 0
            ? requested_page
            : 1;

        run_get(
            db,
            `SELECT COUNT(*) AS count FROM sent_deals
             WHERE end_date IS NOT NULL
               AND end_date != ''
               AND end_date != 'null'
               AND CAST(end_date AS INTEGER) <= ?`,
            [now]
        )
            .then((count_row) => {
                const total = Number(count_row?.count) || 0;
                const total_pages = Math.max(1, Math.ceil(total / ARCHIVE_PAGE_SIZE));
                const page = Math.min(requested, total_pages);
                const offset = (page - 1) * ARCHIVE_PAGE_SIZE;
                const path = page > 1 ? `/archive?page=${page}` : '/archive';

                return run_query(
                    db,
                    `SELECT id, title, thumb, link, description, date, end_date, store, deal_type
                     FROM sent_deals
                     WHERE end_date IS NOT NULL
                       AND end_date != ''
                       AND end_date != 'null'
                       AND CAST(end_date AS INTEGER) <= ?
                     ORDER BY CAST(end_date AS INTEGER) DESC, date DESC
                     LIMIT ? OFFSET ?`,
                    [now, ARCHIVE_PAGE_SIZE, offset]
                ).then((rows) => {
                    res.set('Content-Type', 'text/html; charset=utf-8');
                    res.set('Cache-Control', 'no-cache');
                    res.send(
                        render_collection_page({
                            lang,
                            path,
                            title_key: 'archivePageTitle',
                            description_key: 'archiveMetaDescription',
                            heading_key: 'archiveLandingTitle',
                            intro_key: 'archiveIntro',
                            rows,
                            archive: true,
                            pagination: {
                                page,
                                total_pages,
                                path_base: '/archive',
                            },
                        })
                    );
                });
            })
            .catch((error) => next(error));
    });

    app.get('/deal/:id', (req, res, next) => {
        const deal_id = String(req.params.id || '');
        if (!/^[A-Za-z0-9_-]{1,120}$/.test(deal_id)) {
            return send_not_found(req, res).catch(next);
        }

        run_get(
            db,
            `SELECT id, title, thumb, link, description, date, end_date, store, deal_type,
                    developer, publisher, genres, release_date, screenshots
             FROM sent_deals
             WHERE id = ?`,
            [deal_id]
        )
            .then(async (row) => {
                if (!row) return send_not_found(req, res);

                const description = await ensure_deal_description(db, row);
                if (description) row.description = description;

                const related = await run_query(
                    db,
                    `SELECT id, title, thumb, link, date, end_date, store
                     FROM sent_deals
                     WHERE id != ? AND ${ACTIVE_DEALS_WHERE}
                     ORDER BY date DESC
                     LIMIT 6`,
                    [deal_id, Math.floor(Date.now() / 1000)]
                );

                const lang = get_request_lang(req);
                set_lang_headers(req, res, lang);
                res.set('Content-Type', 'text/html; charset=utf-8');
                res.set('Cache-Control', 'no-cache');
                res.send(render_deal_page(row, related, lang));
            })
            .catch((error) => next(error));
    });
}

module.exports = { register_page_routes, send_not_found, ADS_TXT };
