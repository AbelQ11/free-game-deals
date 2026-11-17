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
const {
    get_dashboard_html,
    get_request_lang,
    set_lang_headers,
    apply_page_meta,
} = require('../lib/render');

function register_dashboard_routes(app) {
    app.get('/dashboard', (req, res) => {
        const lang = get_request_lang(req);
        set_lang_headers(req, res, lang);
        const html = apply_page_meta(get_dashboard_html(lang), {
            lang,
            path: '/dashboard',
            title_key: 'dashboardPageTitle',
            description_key: 'dashboardMetaDescription',
        });
        res.set('Content-Type', 'text/html; charset=utf-8');
        res.set('Cache-Control', 'no-cache');
        res.send(html);
    });

    app.get('/dashboard.html', (req, res) => {
        res.redirect(301, '/dashboard');
    });
}

module.exports = { register_dashboard_routes };
