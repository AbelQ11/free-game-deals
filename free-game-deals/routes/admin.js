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
const crypto = require('crypto');

const { is_admin_user, owner_id } = require('../lib/admin');
const {
    normalize_title,
    normalize_version,
    normalize_body,
} = require('../lib/changelog');
const {
    get_admin_changelog_html,
    get_request_lang,
    set_lang_headers,
    apply_page_meta,
    render_changelog_page,
} = require('../lib/render');

function get_csrf_token(req) {
    if (!req.session.csrf_token) {
        req.session.csrf_token = crypto.randomBytes(32).toString('hex');
    }
    return req.session.csrf_token;
}

function require_admin(req, res, next) {
    if (!req.isAuthenticated || !req.isAuthenticated()) {
        return res.status(401).json({ error: 'Authentication required' });
    }
    if (!owner_id()) {
        return res.status(403).json({ error: 'Admin account is not configured' });
    }
    if (!is_admin_user(req.user)) {
        return res.status(403).json({ error: 'Admin access required' });
    }
    next();
}

function require_csrf(req, res, next) {
    const csrf_token = req.get('x-csrf-token');
    if (!csrf_token || csrf_token !== req.session.csrf_token) {
        return res.status(403).json({ error: 'Invalid CSRF token' });
    }
    next();
}

function parse_id(value) {
    const text = String(value || '');
    return /^\d+$/.test(text) ? Number.parseInt(text, 10) : null;
}

function parse_published(value) {
    if (value === undefined) return undefined;
    if (value === false || value === 0 || value === '0' || value === 'false') return 0;
    if (value === true || value === 1 || value === '1' || value === 'true') return 1;
    return null;
}

function serialize_entry(row) {
    if (!row) return null;
    return {
        id: Number(row.id),
        title: row.title,
        version: row.version || null,
        body: row.body,
        published: Number(row.published) === 1,
        created_at: row.created_at,
        updated_at: row.updated_at,
    };
}

function register_admin_routes(app, { db, run_query, run_get, run_exec }) {
    app.get('/api/changelog', async (req, res, next) => {
        try {
            const row = await run_get(
                db,
                `SELECT id, title, version, body, published, created_at, updated_at
                 FROM changelog_entries
                 WHERE published = 1
                 ORDER BY updated_at DESC, id DESC
                 LIMIT 1`
            );
            res.set(
                'Cache-Control',
                'public, max-age=30, stale-while-revalidate=120'
            );
            res.json({ entry: serialize_entry(row) });
        } catch (error) {
            next(error);
        }
    });

    app.get('/changelog', async (req, res, next) => {
        const lang = get_request_lang(req);
        set_lang_headers(req, res, lang);
        const requested = Number.parseInt(req.query.page, 10);
        const requested_page =
            Number.isFinite(requested) && requested > 0 ? requested : 1;
        const page_size = 10;

        try {
            const count_row = await run_get(
                db,
                'SELECT COUNT(*) AS count FROM changelog_entries WHERE published = 1'
            );
            const total = Number(count_row?.count) || 0;
            const total_pages = Math.max(1, Math.ceil(total / page_size));
            const page = Math.min(requested_page, total_pages);
            const offset = (page - 1) * page_size;
            const entries = await run_query(
                db,
                `SELECT id, title, version, body, created_at, updated_at
                 FROM changelog_entries
                 WHERE published = 1
                 ORDER BY updated_at DESC, id DESC
                 LIMIT ? OFFSET ?`,
                [page_size, offset]
            );

            res.set('Content-Type', 'text/html; charset=utf-8');
            res.set('Cache-Control', 'no-cache');
            res.send(
                render_changelog_page({
                    lang,
                    entries,
                    page,
                    total_pages,
                })
            );
        } catch (error) {
            next(error);
        }
    });

    app.get('/admin/changelog', (req, res) => {
        const lang = get_request_lang(req);
        set_lang_headers(req, res, lang);
        const html = apply_page_meta(get_admin_changelog_html(lang), {
            lang,
            path: '/admin/changelog',
            title_key: 'adminChangelogPageTitle',
            description_key: 'adminChangelogMetaDescription',
        });
        res.set('Content-Type', 'text/html; charset=utf-8');
        res.set('Cache-Control', 'no-cache');
        res.set('X-Robots-Tag', 'noindex, nofollow');
        res.send(html);
    });

    app.get('/admin/changelog.html', (req, res) => {
        res.redirect(301, '/admin/changelog');
    });

    app.get('/api/admin/changelog', require_admin, async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            const rows = await run_query(
                db,
                `SELECT id, title, version, body, published, created_at, updated_at
                 FROM changelog_entries
                 ORDER BY updated_at DESC, id DESC`
            );
            res.json({
                csrf_token: get_csrf_token(req),
                entries: rows.map(serialize_entry),
            });
        } catch (error) {
            console.error('Admin changelog load error:', error.message);
            res.status(500).json({ error: 'Unable to load changelog entries' });
        }
    });

    app.post(
        '/api/admin/changelog',
        require_admin,
        require_csrf,
        async (req, res) => {
            const title = normalize_title(req.body?.title);
            const version = normalize_version(req.body?.version);
            const body = normalize_body(req.body?.body);
            const published = parse_published(req.body?.published);

            if (!title) {
                return res.status(400).json({ error: 'Title is required' });
            }
            if (!body) {
                return res.status(400).json({ error: 'Message is required' });
            }
            if (published === null) {
                return res.status(400).json({ error: 'Invalid published value' });
            }

            try {
                const now = new Date().toISOString();
                const result = await run_exec(
                    db,
                    `INSERT INTO changelog_entries
                        (title, version, body, published, created_at, updated_at)
                     VALUES (?, ?, ?, ?, ?, ?)`,
                    [
                        title,
                        version || null,
                        body,
                        published === undefined ? 1 : published,
                        now,
                        now,
                    ]
                );
                const row = await run_get(
                    db,
                    `SELECT id, title, version, body, published, created_at, updated_at
                     FROM changelog_entries
                     WHERE id = ?`,
                    [result.lastID]
                );
                res.status(201).json({ ok: true, entry: serialize_entry(row) });
            } catch (error) {
                console.error('Admin changelog create error:', error.message);
                res.status(500).json({ error: 'Unable to save the entry' });
            }
        }
    );

    app.patch(
        '/api/admin/changelog/:id',
        require_admin,
        require_csrf,
        async (req, res) => {
            const id = parse_id(req.params.id);
            if (!id) {
                return res.status(400).json({ error: 'Invalid entry ID' });
            }

            const existing = await run_get(
                db,
                `SELECT id, title, version, body, published, created_at, updated_at
                 FROM changelog_entries
                 WHERE id = ?`,
                [id]
            );
            if (!existing) {
                return res.status(404).json({ error: 'Entry not found' });
            }

            const updates = {};
            if (req.body && Object.prototype.hasOwnProperty.call(req.body, 'title')) {
                const title = normalize_title(req.body.title);
                if (!title) {
                    return res.status(400).json({ error: 'Title is required' });
                }
                updates.title = title;
            }
            if (req.body && Object.prototype.hasOwnProperty.call(req.body, 'version')) {
                updates.version = normalize_version(req.body.version) || null;
            }
            if (req.body && Object.prototype.hasOwnProperty.call(req.body, 'body')) {
                const body = normalize_body(req.body.body);
                if (!body) {
                    return res.status(400).json({ error: 'Message is required' });
                }
                updates.body = body;
            }
            if (req.body && Object.prototype.hasOwnProperty.call(req.body, 'published')) {
                const published = parse_published(req.body.published);
                if (published === null || published === undefined) {
                    return res.status(400).json({ error: 'Invalid published value' });
                }
                updates.published = published;
            }

            if (Object.keys(updates).length === 0) {
                return res.status(400).json({ error: 'No changes provided' });
            }

            updates.updated_at = new Date().toISOString();
            const columns = Object.keys(updates);
            const values = columns.map((column) => updates[column]);

            try {
                await run_exec(
                    db,
                    `UPDATE changelog_entries
                     SET ${columns.map((column) => `${column} = ?`).join(', ')}
                     WHERE id = ?`,
                    [...values, id]
                );
                const row = await run_get(
                    db,
                    `SELECT id, title, version, body, published, created_at, updated_at
                     FROM changelog_entries
                     WHERE id = ?`,
                    [id]
                );
                res.json({ ok: true, entry: serialize_entry(row) });
            } catch (error) {
                console.error('Admin changelog update error:', error.message);
                res.status(500).json({ error: 'Unable to save the entry' });
            }
        }
    );

    app.delete(
        '/api/admin/changelog/:id',
        require_admin,
        require_csrf,
        async (req, res) => {
            const id = parse_id(req.params.id);
            if (!id) {
                return res.status(400).json({ error: 'Invalid entry ID' });
            }

            try {
                const result = await run_exec(
                    db,
                    'DELETE FROM changelog_entries WHERE id = ?',
                    [id]
                );
                if (!result.changes) {
                    return res.status(404).json({ error: 'Entry not found' });
                }
                res.json({ ok: true });
            } catch (error) {
                console.error('Admin changelog delete error:', error.message);
                res.status(500).json({ error: 'Unable to delete the entry' });
            }
        }
    );
}

module.exports = { register_admin_routes };
