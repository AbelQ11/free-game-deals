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

    let csrf_token = '';
    let entries = [];
    let editing_id = null;
    let saving = false;

    function by_id(id) {
        return document.getElementById(id);
    }

    function tr(key, fallback) {
        const value = window.FGDI18n ? window.FGDI18n.t(key) : key;
        return value === key ? fallback : value;
    }

    function locale() {
        const lang = window.FGDI18n ? window.FGDI18n.getLang() : 'en';
        const locales = {
            en: 'en-US',
            fr: 'fr-FR',
            es: 'es-ES',
            pt: 'pt-PT',
            de: 'de-DE',
            it: 'it-IT',
            ru: 'ru-RU',
        };
        return locales[lang] || 'en-US';
    }

    function set_status(message, is_error) {
        const status = by_id('admin-status');
        if (!status) return;
        status.textContent = message;
        status.classList.toggle('is-error', Boolean(is_error));
    }

    function show_login_prompt() {
        const prompt = by_id('admin-login-prompt');
        const denied = by_id('admin-denied-prompt');
        const content = by_id('admin-content');
        if (prompt) prompt.hidden = false;
        if (denied) denied.hidden = true;
        if (content) content.hidden = true;
    }

    function show_denied_prompt() {
        const prompt = by_id('admin-login-prompt');
        const denied = by_id('admin-denied-prompt');
        const content = by_id('admin-content');
        if (prompt) prompt.hidden = true;
        if (denied) denied.hidden = false;
        if (content) content.hidden = true;
    }

    function show_content() {
        const prompt = by_id('admin-login-prompt');
        const denied = by_id('admin-denied-prompt');
        const content = by_id('admin-content');
        if (prompt) prompt.hidden = true;
        if (denied) denied.hidden = true;
        if (content) content.hidden = false;
    }

    function reset_form() {
        const form = by_id('admin-changelog-form');
        if (form) form.reset();
        const id_input = by_id('admin-entry-id');
        if (id_input) id_input.value = '';
        const published = by_id('admin-published');
        if (published) published.checked = true;

        editing_id = null;
        const title = by_id('admin-form-title');
        if (title) {
            title.dataset.i18n = 'adminChangelogFormTitle';
            title.textContent = tr('adminChangelogFormTitle', 'New changelog entry');
        }
        const save = by_id('admin-save');
        if (save) {
            save.dataset.i18n = 'adminChangelogSave';
            save.textContent = tr('adminChangelogSave', 'Save entry');
        }
        const cancel = by_id('admin-cancel');
        if (cancel) cancel.hidden = true;
    }

    function create_translated_element(tag, key, fallback, class_name) {
        const element = document.createElement(tag);
        if (class_name) element.className = class_name;
        element.dataset.i18n = key;
        element.textContent = tr(key, fallback);
        return element;
    }

    function render_entries() {
        const list = by_id('admin-list');
        const empty = by_id('admin-empty');
        if (!list) return;

        list.replaceChildren();
        if (empty) empty.hidden = entries.length > 0;

        for (const entry of entries) {
            const item = document.createElement('article');
            item.className = 'admin-entry';
            if (Number(entry.id) === Number(editing_id)) item.classList.add('is-editing');

            const header = document.createElement('div');
            header.className = 'admin-entry-header';

            const title_wrap = document.createElement('div');
            const title = document.createElement('h3');
            title.textContent = entry.title;
            title_wrap.appendChild(title);

            const meta = document.createElement('div');
            meta.className = 'admin-entry-meta';
            if (entry.version) {
                const version = document.createElement('span');
                version.className = 'admin-badge admin-badge-version';
                version.textContent = entry.version;
                meta.appendChild(version);
            }
            meta.appendChild(
                create_translated_element(
                    'span',
                    entry.published
                        ? 'adminChangelogStatusPublished'
                        : 'adminChangelogStatusDraft',
                    entry.published ? 'Published' : 'Draft',
                    `admin-badge ${entry.published ? 'admin-badge-published' : 'admin-badge-draft'}`
                )
            );
            const updated = document.createElement('span');
            updated.className = 'admin-entry-date';
            let date_text = entry.updated_at || '';
            const parsed = new Date(entry.updated_at);
            if (!Number.isNaN(parsed.getTime())) {
                date_text = parsed.toLocaleString(locale(), {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                });
            }
            updated.textContent = `${tr('adminChangelogUpdated', 'Updated')} ${date_text}`;
            meta.appendChild(updated);
            title_wrap.appendChild(meta);
            header.appendChild(title_wrap);

            const actions = document.createElement('div');
            actions.className = 'admin-entry-actions';

            const edit = create_translated_element(
                'button',
                'adminChangelogEdit',
                'Edit',
                'btn btn-outline admin-small-btn'
            );
            edit.type = 'button';
            edit.addEventListener('click', () => begin_edit(entry));

            const remove = create_translated_element(
                'button',
                'adminChangelogDelete',
                'Delete',
                'btn btn-outline admin-small-btn admin-delete-btn'
            );
            remove.type = 'button';
            remove.addEventListener('click', () => delete_entry(entry));

            actions.append(edit, remove);
            header.appendChild(actions);
            item.appendChild(header);

            const body = document.createElement('p');
            body.className = 'admin-entry-body';
            body.textContent = entry.body;
            item.appendChild(body);

            list.appendChild(item);
        }
    }

    function begin_edit(entry) {
        editing_id = Number(entry.id);
        const id_input = by_id('admin-entry-id');
        if (id_input) id_input.value = String(entry.id);
        const title_input = by_id('admin-title');
        if (title_input) title_input.value = entry.title || '';
        const version_input = by_id('admin-version');
        if (version_input) version_input.value = entry.version || '';
        const body_input = by_id('admin-body');
        if (body_input) body_input.value = entry.body || '';
        const published = by_id('admin-published');
        if (published) published.checked = Boolean(entry.published);

        const heading = by_id('admin-form-title');
        if (heading) {
            heading.dataset.i18n = 'adminChangelogEditTitle';
            heading.textContent = tr('adminChangelogEditTitle', 'Edit changelog entry');
        }
        const save = by_id('admin-save');
        if (save) {
            save.dataset.i18n = 'adminChangelogSave';
            save.textContent = tr('adminChangelogSave', 'Save entry');
        }
        const cancel = by_id('admin-cancel');
        if (cancel) cancel.hidden = false;

        render_entries();
        set_status('', false);
        if (title_input) {
            title_input.focus();
            title_input.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
    }

    async function parse_json(response) {
        try {
            return await response.json();
        } catch (_) {
            return null;
        }
    }

    async function load_entries() {
        const response = await fetch('/api/admin/changelog', {
            headers: { Accept: 'application/json' },
            credentials: 'same-origin',
        });

        if (response.status === 401) {
            show_login_prompt();
            return;
        }
        if (response.status === 403) {
            show_denied_prompt();
            return;
        }

        const data = await parse_json(response);
        if (!response.ok || !data) throw new Error('Could not load changelog entries');

        csrf_token = data.csrf_token || '';
        entries = Array.isArray(data.entries) ? data.entries : [];
        show_content();
        render_entries();
    }

    async function save_entry(event) {
        event.preventDefault();
        if (saving) return;

        const title_input = by_id('admin-title');
        const version_input = by_id('admin-version');
        const body_input = by_id('admin-body');
        const published_input = by_id('admin-published');
        const button = by_id('admin-save');

        const payload = {
            title: title_input ? title_input.value : '',
            version: version_input ? version_input.value : '',
            body: body_input ? body_input.value : '',
            published: published_input ? published_input.checked : true,
        };

        saving = true;
        if (button) button.disabled = true;
        set_status(tr('dashboardSaving', 'Saving...'), false);

        try {
            const response = await fetch(
                editing_id
                    ? `/api/admin/changelog/${encodeURIComponent(editing_id)}`
                    : '/api/admin/changelog',
                {
                    method: editing_id ? 'PATCH' : 'POST',
                    credentials: 'same-origin',
                    headers: {
                        'Content-Type': 'application/json',
                        Accept: 'application/json',
                        'X-CSRF-Token': csrf_token || '',
                    },
                    body: JSON.stringify(payload),
                }
            );
            const data = await parse_json(response);
            if (!response.ok || !data || !data.ok) {
                if (response.status === 401) {
                    show_login_prompt();
                    return;
                }
                throw new Error((data && data.error) || 'save failed');
            }

            reset_form();
            await load_entries();
            set_status(tr('adminChangelogSaved', 'Changelog entry saved.'), false);
        } catch (error) {
            console.error('Changelog save error:', error);
            set_status(tr('adminChangelogError', 'Could not save the changelog entry.'), true);
        } finally {
            saving = false;
            if (button) button.disabled = false;
        }
    }

    async function delete_entry(entry) {
        if (!window.confirm(tr('adminChangelogDeleteConfirm', 'Delete this changelog entry?'))) {
            return;
        }
        try {
            const response = await fetch(
                `/api/admin/changelog/${encodeURIComponent(entry.id)}`,
                {
                    method: 'DELETE',
                    credentials: 'same-origin',
                    headers: {
                        Accept: 'application/json',
                        'X-CSRF-Token': csrf_token || '',
                    },
                }
            );
            const data = await parse_json(response);
            if (!response.ok || !data || !data.ok) {
                if (response.status === 401) {
                    show_login_prompt();
                    return;
                }
                throw new Error((data && data.error) || 'delete failed');
            }
            if (Number(editing_id) === Number(entry.id)) reset_form();
            await load_entries();
            set_status(tr('adminChangelogDeleted', 'Changelog entry deleted.'), false);
        } catch (error) {
            console.error('Changelog delete error:', error);
            set_status(tr('adminChangelogError', 'Could not save the changelog entry.'), true);
        }
    }

    async function init() {
        const form = by_id('admin-changelog-form');
        const cancel = by_id('admin-cancel');
        if (form) form.addEventListener('submit', save_entry);
        if (cancel) {
            cancel.addEventListener('click', () => {
                reset_form();
                render_entries();
                set_status('', false);
            });
        }
        try {
            await load_entries();
        } catch (error) {
            console.error('Admin changelog load error:', error);
            show_denied_prompt();
        }
    }

    window.addEventListener('fgd:language', () => {
        render_entries();
        if (editing_id) {
            const heading = by_id('admin-form-title');
            if (heading) heading.textContent = tr('adminChangelogEditTitle', 'Edit changelog entry');
            const save = by_id('admin-save');
            if (save) save.textContent = tr('adminChangelogSave', 'Save entry');
        }
    });

    document.addEventListener('DOMContentLoaded', init);
})();
