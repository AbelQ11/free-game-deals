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
(function () {
    'use strict';

    const STORAGE_KEY = 'fgd_changelog_seen';

    function tr(key, fallback) {
        const value = window.FGDI18n ? window.FGDI18n.t(key) : key;
        return value === key ? fallback : value;
    }

    function apply_i18n() {
        // Homepage translations are managed by main.js; secondary pages use
        // page-i18n.js and are translated through data-i18n attributes.
        if (typeof window.apply_language === 'function') {
            try {
                window.apply_language(document.documentElement.lang || 'en');
            } catch (_) {
                // Ignore translation application when the homepage script is not ready.
            }
        }
    }

    function get_seen() {
        try {
            return localStorage.getItem(STORAGE_KEY) || '';
        } catch (_) {
            return '';
        }
    }

    function set_seen(token) {
        try {
            localStorage.setItem(STORAGE_KEY, token);
        } catch (_) {
            // Private browsing may not allow localStorage.
        }
    }

    function close_popup() {
        const popup = document.getElementById('changelogPopup');
        if (popup) popup.remove();
    }

    function show_popup(entry, token) {
        if (document.getElementById('changelogPopup')) return;

        const popup = document.createElement('section');
        popup.id = 'changelogPopup';
        popup.className = 'changelog-popup';
        popup.setAttribute('role', 'dialog');
        popup.setAttribute('aria-live', 'polite');
        popup.setAttribute('aria-label', tr('changelogWhatsNew', "What's new"));

        const header = document.createElement('div');
        header.className = 'changelog-popup-header';

        const heading_wrap = document.createElement('div');
        const kicker = document.createElement('span');
        kicker.className = 'changelog-popup-kicker';
        kicker.dataset.i18n = 'changelogWhatsNew';
        kicker.textContent = tr('changelogWhatsNew', "What's new");
        heading_wrap.appendChild(kicker);

        const title = document.createElement('h2');
        title.className = 'changelog-popup-title';
        title.textContent = entry.title || '';
        heading_wrap.appendChild(title);

        if (entry.version) {
            const version = document.createElement('span');
            version.className = 'changelog-popup-version';
            version.textContent = entry.version;
            heading_wrap.appendChild(version);
        }

        const close_button = document.createElement('button');
        close_button.type = 'button';
        close_button.className = 'changelog-popup-close';
        close_button.setAttribute('aria-label', tr('changelogClose', 'Close'));
        close_button.innerHTML =
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';

        header.append(heading_wrap, close_button);
        popup.appendChild(header);

        const body = document.createElement('p');
        body.className = 'changelog-popup-body';
        body.textContent = entry.body || '';
        popup.appendChild(body);

        const footer = document.createElement('div');
        footer.className = 'changelog-popup-actions';
        const archive_link = document.createElement('a');
        archive_link.className = 'changelog-popup-link';
        archive_link.href = `/changelog#entry-${Number(entry.id) || 0}`;
        archive_link.dataset.i18n = 'changelogArchiveLink';
        archive_link.textContent = tr('changelogArchiveLink', 'Changelog');
        const dismiss = document.createElement('button');
        dismiss.type = 'button';
        dismiss.className = 'btn btn-outline changelog-popup-dismiss';
        dismiss.dataset.i18n = 'changelogDismiss';
        dismiss.textContent = tr('changelogDismiss', 'Got it');
        footer.append(archive_link, dismiss);
        popup.appendChild(footer);

        const close = () => {
            set_seen(token);
            close_popup();
            document.removeEventListener('keydown', on_keydown);
        };
        const on_keydown = (event) => {
            if (event.key === 'Escape') close();
        };

        close_button.addEventListener('click', close);
        dismiss.addEventListener('click', close);
        document.addEventListener('keydown', on_keydown);

        document.body.appendChild(popup);
        apply_i18n();
        try {
            close_button.focus({ preventScroll: true });
        } catch (_) {
            // Older browsers ignore the focus options.
        }
    }

    async function init() {
        try {
            const response = await fetch('/api/changelog', {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
            });
            if (!response.ok) return;
            const data = await response.json();
            const entry = data && data.entry;
            if (!entry || !entry.id || !entry.body) return;

            const token = `${entry.id}:${entry.updated_at || ''}`;
            if (get_seen() === token) return;
            show_popup(entry, token);
        } catch (error) {
            console.error('Changelog popup error:', error);
        }
    }

    document.addEventListener('DOMContentLoaded', init);
})();
