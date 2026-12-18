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

    const LANGUAGES = [
        ['en', 'English'],
        ['fr', 'Français'],
        ['es', 'Español'],
        ['pt', 'Português'],
        ['de', 'Deutsch'],
        ['it', 'Italiano'],
        ['ru', 'Русский'],
    ];

    const LOCALES = {
        en: 'en-US',
        fr: 'fr-FR',
        es: 'es-ES',
        pt: 'pt-PT',
        de: 'de-DE',
        it: 'it-IT',
        ru: 'ru-RU',
    };

    let csrf_token = null;
    let guilds = [];
    let selected_guild = null;
    let saving = false;
    let dashboard_status = null;
    let status_timeout = null;

    function tr(key, fallback) {
        const value = window.FGDI18n ? window.FGDI18n.t(key) : key;
        return value === key ? fallback : value;
    }

    function current_locale() {
        const lang = window.FGDI18n ? window.FGDI18n.getLang() : 'en';
        return LOCALES[lang] || 'en-US';
    }

    function format_number(value) {
        return new Intl.NumberFormat(current_locale()).format(Number(value) || 0);
    }

    function format_date(value) {
        if (!value) return tr('dashboardStatusNever', 'Never');
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return tr('dashboardStatusNever', 'Never');
        const date_part = date.toLocaleDateString(current_locale(), {
            dateStyle: 'medium',
        });
        const time_part = date.toLocaleTimeString(current_locale(), {
            timeStyle: 'short',
        });
        return `${date_part}\n${time_part}`;
    }

    function format_duration(milliseconds) {
        const total_seconds = Math.max(0, Math.ceil(Number(milliseconds) / 1000));
        const minutes = Math.floor(total_seconds / 60);
        const seconds = total_seconds % 60;
        return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
    }

    function avatar_url(user) {
        const id = /^\d+$/.test(String(user.id || '')) ? String(user.id) : null;
        const avatar = /^[A-Za-z0-9_]+$/.test(String(user.avatar || ''))
            ? String(user.avatar)
            : null;

        if (id && avatar) {
            return `https://cdn.discordapp.com/avatars/${id}/${avatar}.png?size=64`;
        }
        return `https://cdn.discordapp.com/embed/avatars/0.png`;
    }

    function guild_icon_url(guild) {
        if (guild.icon && /^[A-Za-z0-9_]+$/.test(String(guild.icon))) {
            return `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=64`;
        }
        return null;
    }

    function show_login_prompt(message) {
        const prompt = document.getElementById('dashboard-login-prompt');
        const content = document.getElementById('dashboard-content');
        if (prompt) {
            prompt.hidden = false;
            const text = prompt.querySelector('p');
            if (text && message) text.textContent = message;
        }
        if (content) content.hidden = true;
    }

    function show_content() {
        const prompt = document.getElementById('dashboard-login-prompt');
        const content = document.getElementById('dashboard-content');
        if (prompt) prompt.hidden = true;
        if (content) content.hidden = false;
    }

    function build_nav(user) {
        const nav = document.getElementById('user-nav');
        if (!nav || !user) return;

        const login = document.getElementById('dashboard-login');
        if (login) login.remove();

        const profile = document.createElement('div');
        profile.className = 'user-profile';

        const identity = document.createElement('a');
        identity.className = 'user-identity';
        identity.href = '/dashboard';
        identity.title = tr('dashboardLink', 'Dashboard');

        const avatar = document.createElement('img');
        avatar.className = 'user-avatar';
        avatar.alt = 'Avatar';
        avatar.src = avatar_url(user);

        const name = document.createElement('span');
        name.className = 'user-name';
        name.textContent = String(user.username || 'Discord user');

        identity.append(avatar, name);

        const form = document.createElement('form');
        form.method = 'POST';
        form.action = '/auth/logout';
        form.className = 'logout-form';

        const logout = document.createElement('button');
        logout.type = 'submit';
        logout.className = 'btn-logout';
        logout.dataset.i18n = 'logoutLink';
        logout.textContent = tr('logoutLink', 'Logout');

        form.appendChild(logout);
        profile.append(identity, form);
        nav.appendChild(profile);
    }

    function render_languages(select, selected) {
        select.replaceChildren();
        for (const [value, label] of LANGUAGES) {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = label;
            option.selected = value === selected;
            select.appendChild(option);
        }
    }

    function render_roles(select, roles, selected) {
        select.replaceChildren();

        const everyone = document.createElement('option');
        everyone.value = 'everyone';
        everyone.textContent = '@everyone';
        everyone.selected = !selected || selected === 'everyone';
        select.appendChild(everyone);

        for (const role of roles || []) {
            const option = document.createElement('option');
            option.value = role.id;
            option.textContent = role.name;
            option.selected = role.id === selected;
            select.appendChild(option);
        }

        if (
            selected &&
            selected !== 'everyone' &&
            !(roles || []).some((role) => role.id === selected)
        ) {
            const option = document.createElement('option');
            option.value = selected;
            option.textContent = selected;
            option.selected = true;
            select.appendChild(option);
        }
    }

    function render_store_roles(select, roles, selected) {
        select.replaceChildren();

        const default_option = document.createElement('option');
        default_option.value = '';
        default_option.textContent = tr('dashboardUseDefaultRole', 'Use default role');
        default_option.selected = !selected;
        select.appendChild(default_option);

        const everyone = document.createElement('option');
        everyone.value = 'everyone';
        everyone.textContent = '@everyone';
        everyone.selected = selected === 'everyone';
        select.appendChild(everyone);

        for (const role of roles || []) {
            const option = document.createElement('option');
            option.value = role.id;
            option.textContent = role.name;
            option.selected = role.id === selected;
            select.appendChild(option);
        }

        if (
            selected &&
            selected !== 'everyone' &&
            !(roles || []).some((role) => role.id === selected)
        ) {
            const option = document.createElement('option');
            option.value = selected;
            option.textContent = selected;
            option.selected = true;
            select.appendChild(option);
        }
    }

    function render_channels(select, channels, selected) {
        select.replaceChildren();

        const default_option = document.createElement('option');
        default_option.value = '';
        default_option.textContent = tr('dashboardChannelDefault', 'Default (#free-games)');
        default_option.selected = !selected;
        select.appendChild(default_option);

        for (const channel of channels || []) {
            const option = document.createElement('option');
            option.value = channel.id;
            option.textContent = `#${channel.name}`;
            option.selected = channel.id === selected;
            select.appendChild(option);
        }

        if (selected && !(channels || []).some((channel) => channel.id === selected)) {
            const option = document.createElement('option');
            option.value = selected;
            option.textContent = selected;
            option.selected = true;
            select.appendChild(option);
        }
    }

    function render_guild_list() {
        const list = document.getElementById('dashboard-guild-list');
        const empty = document.getElementById('dashboard-no-guilds');
        if (!list) return;

        list.replaceChildren();

        if (guilds.length === 0) {
            if (empty) empty.hidden = false;
            return;
        }
        if (empty) empty.hidden = true;

        for (const guild of guilds) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'dashboard-guild';
            button.dataset.guildId = guild.id;
            button.setAttribute(
                'aria-pressed',
                selected_guild && selected_guild.id === guild.id ? 'true' : 'false'
            );

            const icon_url = guild_icon_url(guild);
            if (icon_url) {
                const img = document.createElement('img');
                img.src = icon_url;
                img.alt = '';
                img.loading = 'lazy';
                button.appendChild(img);
            } else {
                const fallback = document.createElement('span');
                fallback.className = 'dashboard-guild-fallback';
                fallback.textContent = String(guild.name || '?').slice(0, 1).toUpperCase();
                button.appendChild(fallback);
            }

            const name = document.createElement('span');
            name.textContent = guild.name;
            button.appendChild(name);

            button.addEventListener('click', () => select_guild(guild));
            list.appendChild(button);
        }
    }

    function select_guild(guild) {
        selected_guild = guild;

        const title = document.getElementById('dashboard-settings-title');
        const form = document.getElementById('dashboard-form');
        const status = document.getElementById('dashboard-status');
        if (title) title.textContent = guild.name;
        if (form) form.hidden = false;
        if (status) status.textContent = '';

        const language = document.getElementById('dashboard-language');
        const ping_role = document.getElementById('dashboard-ping-role');
        const steam_role = document.getElementById('dashboard-steam-role');
        const epic_role = document.getElementById('dashboard-epic-role');
        const gog_role = document.getElementById('dashboard-gog-role');
        const channel = document.getElementById('dashboard-channel');
        const steam = document.getElementById('dashboard-steam');
        const epic = document.getElementById('dashboard-epic');
        const gog = document.getElementById('dashboard-gog');
        const reminders = document.getElementById('dashboard-reminders');
        const reminder_hours = document.getElementById('dashboard-reminder-hours');

        if (language) render_languages(language, guild.settings.language);
        if (ping_role) render_roles(ping_role, guild.roles, guild.settings.ping_role);
        if (steam_role) render_store_roles(steam_role, guild.roles, guild.settings.steam_role);
        if (epic_role) render_store_roles(epic_role, guild.roles, guild.settings.epic_role);
        if (gog_role) render_store_roles(gog_role, guild.roles, guild.settings.gog_role);
        if (channel) render_channels(channel, guild.channels, guild.settings.channel_id);
        if (steam) steam.checked = Boolean(guild.settings.steam_on);
        if (epic) epic.checked = Boolean(guild.settings.epic_on);
        if (gog) gog.checked = Boolean(guild.settings.gog_on);
        if (reminders) reminders.checked = Boolean(guild.settings.reminders_on);
        if (reminder_hours) {
            reminder_hours.value = String(guild.settings.reminder_hours || 24);
        }
        const preview = document.getElementById('dashboard-alert-preview');
        if (preview) preview.hidden = true;
        const alert_status = document.getElementById('dashboard-alert-status');
        if (alert_status) alert_status.textContent = '';

        render_guild_list();
    }

    function set_status(message, is_error) {
        const status = document.getElementById('dashboard-status');
        if (!status) return;
        status.textContent = message;
        status.classList.toggle('is-error', Boolean(is_error));
    }

    function set_scan_state(message) {
        const element = document.getElementById('dashboard-scan-state');
        if (element) element.textContent = message;
    }

    function set_alert_status(message, is_error) {
        const element = document.getElementById('dashboard-alert-status');
        if (!element) return;
        element.textContent = message;
        element.classList.toggle('is-error', Boolean(is_error));
    }

    function render_alert_preview() {
        const preview = document.getElementById('dashboard-alert-preview');
        if (!preview) return;
        const steam = document.getElementById('dashboard-steam');
        const epic = document.getElementById('dashboard-epic');
        const gog = document.getElementById('dashboard-gog');
        let store = 'Steam';
        if (steam && !steam.checked) {
            if (epic && epic.checked) store = 'Epic Games';
            else if (gog && gog.checked) store = 'GOG';
        }
        preview.replaceChildren();

        const embed = document.createElement('div');
        embed.className = 'alert-preview-embed';
        const title = document.createElement('div');
        title.className = 'alert-preview-title';
        title.textContent = `${tr('newGameTitle', 'FREE GAME')} : ${tr(
            'dashboardTestAlertSample',
            'Sample Game'
        )}`;
        const description = document.createElement('div');
        description.className = 'alert-preview-description';
        description.textContent = tr(
            'newGameDesc',
            'A new game is currently 100% free on **{store}**!'
        ).replaceAll('{store}', store);
        const footer = document.createElement('div');
        footer.className = 'alert-preview-footer';
        footer.textContent = 'Deal ID: test | Free Game Deals';
        embed.append(title, description, footer);
        preview.appendChild(embed);
        preview.hidden = false;
    }

    async function send_test_alert() {
        if (!selected_guild) return;
        const button = document.getElementById('dashboard-test-alert');
        const channel = document.getElementById('dashboard-channel');
        if (button) button.disabled = true;
        set_alert_status(tr('dashboardTestAlertSending', 'Sending test alert...'), false);

        try {
            const response = await fetch('/api/dashboard/test-alert', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    'X-CSRF-Token': csrf_token || '',
                },
                body: JSON.stringify({
                    guild_id: selected_guild.id,
                    channel_id: channel && channel.value ? channel.value : null,
                }),
            });
            let data = null;
            try {
                data = await response.json();
            } catch (_) {
                data = null;
            }
            if (!response.ok || !data || !data.ok) {
                if (response.status === 400) {
                    throw new Error(
                        tr('dashboardTestAlertNoChannel', 'Select an alert channel first.')
                    );
                }
                throw new Error(
                    (data && (data.detail || data.error)) || 'test alert failed'
                );
            }
            set_alert_status(tr('dashboardTestAlertSent', 'Test alert sent.'), false);
        } catch (error) {
            console.error('Dashboard test alert error:', error);
            set_alert_status(
                tr('dashboardTestAlertError', 'Could not send the test alert.'),
                true
            );
        } finally {
            if (button) button.disabled = false;
        }
    }

    function render_history(history) {
        const details = document.getElementById('dashboard-history-details');
        const list = document.getElementById('dashboard-history-list');
        if (!details || !list) return;
        const rows = Array.isArray(history) ? history : [];
        details.hidden = rows.length === 0;
        list.replaceChildren();
        for (const item of rows.slice(0, 10)) {
            const row = document.createElement('div');
            row.className = 'dashboard-history-row';
            const when = item.finished_at
                ? new Date(item.finished_at).toLocaleString(current_locale(), {
                      dateStyle: 'short',
                      timeStyle: 'short',
                  })
                : '—';
            const parts = [
                when,
                `${format_number(item.new_deals)} ${tr('dashboardStatusNewDeals', 'New deals')}`,
                `${format_number(item.messages_sent)} ${tr('dashboardStatusMessages', 'Messages sent')}`,
                `${item.duration_ms ? format_duration(item.duration_ms) : '—'}`,
                `${format_number(Array.isArray(item.errors) ? item.errors.length : 0)} ${tr(
                    'dashboardStatusErrors',
                    'Errors'
                )}`,
            ];
            row.textContent = parts.join(' · ');
            list.appendChild(row);
        }
    }

    function update_status_display() {
        const status = dashboard_status;
        if (!status) return;

        const last_scan = document.getElementById('dashboard-last-scan');
        const active_games = document.getElementById('dashboard-active-games');
        const last_errors = document.getElementById('dashboard-last-errors');
        const updated = document.getElementById('dashboard-status-updated');

        if (last_scan) last_scan.textContent = format_date(status.last_scan_at);
        if (active_games) active_games.textContent = format_number(status.active_games);
        const scan_errors = Array.isArray(status.last_scan?.errors)
            ? status.last_scan.errors
            : [];
        if (last_errors) last_errors.textContent = format_number(scan_errors.length);

        const new_deals = document.getElementById('dashboard-last-new-deals');
        if (new_deals) {
            new_deals.textContent = format_number(status.last_scan?.new_deals || 0);
        }

        const messages = document.getElementById('dashboard-last-messages');
        if (messages) {
            messages.textContent = format_number(status.last_scan?.messages_sent || 0);
        }

        const duration = document.getElementById('dashboard-last-duration');
        if (duration) {
            duration.textContent = status.last_scan?.duration_ms
                ? format_duration(status.last_scan.duration_ms)
                : '—';
        }

        if (updated) {
            updated.textContent = `${tr('dashboardStatusUpdated', 'Updated')} ${new Date(
                status.updated_at
            ).toLocaleTimeString(current_locale())}`;
        }

        const next_scan = document.getElementById('dashboard-next-scan');
        if (next_scan) {
            next_scan.textContent = status.next_scan_at
                ? `${tr('dashboardStatusNextScan', 'Next scan')} ${new Date(
                      status.next_scan_at
                  ).toLocaleTimeString(current_locale())}`
                : '';
        }

        render_history(status.history);

        const download = document.getElementById('dashboard-download-errors');
        if (download) download.hidden = scan_errors.length === 0;

        const errors_details = document.getElementById('dashboard-errors-details');
        const errors_list = document.getElementById('dashboard-errors-list');
        if (errors_details) {
            const was_hidden = errors_details.hidden;
            const show = scan_errors.length > 0;
            errors_details.hidden = !show;
            if (show && was_hidden) errors_details.open = true;
        }
        if (errors_list) {
            errors_list.textContent = scan_errors.length
                ? scan_errors.map((error, index) => `${index + 1}. ${error}`).join('\n\n')
                : '';
        }

        set_scan_state(
            status.scan_in_progress ? tr('dashboardScanRunning', 'Scan in progress...') : ''
        );
    }

    function schedule_status_poll(delay) {
        clearTimeout(status_timeout);
        const running = Boolean(dashboard_status && dashboard_status.scan_in_progress);
        status_timeout = setTimeout(load_status, delay ?? (running ? 5000 : 30000));
    }

    async function load_status() {
        try {
            const response = await fetch('/api/dashboard/status', {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
            });

            if (response.status === 401) {
                show_login_prompt();
                return;
            }
            if (!response.ok) throw new Error(`status request failed (${response.status})`);

            dashboard_status = await response.json();
            update_status_display();
            schedule_status_poll();
        } catch (error) {
            console.error('Dashboard status error:', error);
            schedule_status_poll(30000);
        }
    }

    function build_scan_report(status) {
        const last_scan = status?.last_scan || null;
        const errors = Array.isArray(last_scan?.errors) ? last_scan.errors : [];
        const lines = [
            'Free Game Deals — Last scan report',
            `Generated: ${new Date().toISOString()}`,
            `Last scan: ${
                status?.last_scan_at
                    ? new Date(status.last_scan_at).toISOString()
                    : 'never'
            }`,
            `Duration: ${
                last_scan && Number.isFinite(last_scan.duration_ms)
                    ? format_duration(last_scan.duration_ms)
                    : 'n/a'
            }`,
            `New deals: ${last_scan?.new_deals ?? 0}`,
            `Messages sent: ${last_scan?.messages_sent ?? 0}`,
            `Active games: ${status?.active_games ?? 0}`,
            `Errors: ${errors.length}`,
            '',
            'Errors:',
        ];
        if (errors.length > 0) {
            errors.forEach((error, index) => {
                lines.push(`${index + 1}. ${error}`);
            });
        } else {
            lines.push('No errors recorded.');
        }

        return `${lines.join('\n')}\n`;
    }

    function download_errors() {
        const report = build_scan_report(dashboard_status);
        const blob = new Blob([report], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        link.href = url;
        link.download = `fgd-scan-errors-${stamp}.txt`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    }

    async function load_dashboard() {
        const response = await fetch('/api/dashboard', {
            headers: { Accept: 'application/json' },
            credentials: 'same-origin',
        });

        if (response.status === 401) {
            show_login_prompt();
            return;
        }

        let data = null;
        try {
            data = await response.json();
        } catch (_) {
            data = null;
        }

        if (response.status === 403 && data && data.reauth) {
            show_login_prompt(
                tr(
                    'dashboardReauth',
                    'Your Discord permissions are outdated. Please log in again.'
                )
            );
            return;
        }

        if (!response.ok || !data) {
            show_login_prompt(
                tr('dashboardUnavailable', 'The dashboard is temporarily unavailable.')
            );
            return;
        }

        csrf_token = data.csrf_token;
        guilds = Array.isArray(data.guilds) ? data.guilds : [];

        show_content();
        render_guild_list();

        if (guilds.length > 0) {
            select_guild(guilds[0]);
        }
    }

    async function save_settings(event) {
        event.preventDefault();
        if (!selected_guild || saving) return;

        const language = document.getElementById('dashboard-language');
        const ping_role = document.getElementById('dashboard-ping-role');
        const steam_role = document.getElementById('dashboard-steam-role');
        const epic_role = document.getElementById('dashboard-epic-role');
        const gog_role = document.getElementById('dashboard-gog-role');
        const channel = document.getElementById('dashboard-channel');
        const steam = document.getElementById('dashboard-steam');
        const epic = document.getElementById('dashboard-epic');
        const gog = document.getElementById('dashboard-gog');
        const reminders = document.getElementById('dashboard-reminders');
        const reminder_hours = document.getElementById('dashboard-reminder-hours');
        const button = document.getElementById('dashboard-save');

        saving = true;
        if (button) button.disabled = true;
        set_status(tr('dashboardSaving', 'Saving...'), false);

        try {
            const response = await fetch(
                `/api/dashboard/guilds/${encodeURIComponent(selected_guild.id)}`,
                {
                    method: 'PATCH',
                    credentials: 'same-origin',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-CSRF-Token': csrf_token || '',
                    },
                    body: JSON.stringify({
                        language: language ? language.value : undefined,
                        ping_role: ping_role ? ping_role.value : undefined,
                        steam_role: steam_role ? steam_role.value || null : undefined,
                        epic_role: epic_role ? epic_role.value || null : undefined,
                        gog_role: gog_role ? gog_role.value || null : undefined,
                        channel_id: channel ? channel.value || null : undefined,
                        steam_on: steam ? steam.checked : undefined,
                        epic_on: epic ? epic.checked : undefined,
                        gog_on: gog ? gog.checked : undefined,
                        reminders_on: reminders ? reminders.checked : undefined,
                        reminder_hours: reminder_hours
                            ? Number.parseInt(reminder_hours.value, 10)
                            : undefined,
                    }),
                }
            );

            let data = null;
            try {
                data = await response.json();
            } catch (_) {
                data = null;
            }

            if (!response.ok || !data || !data.ok) {
                throw new Error((data && data.error) || 'save failed');
            }

            selected_guild.settings = data.settings;
            set_status(tr('dashboardSaved', 'Settings saved.'), false);
        } catch (error) {
            console.error('Dashboard save error:', error);
            set_status(tr('dashboardSaveError', 'Could not save the settings.'), true);
        } finally {
            saving = false;
            if (button) button.disabled = false;
        }
    }

    async function init() {
        const form = document.getElementById('dashboard-form');
        const download_button = document.getElementById('dashboard-download-errors');
        const preview_button = document.getElementById('dashboard-preview-button');
        const test_alert_button = document.getElementById('dashboard-test-alert');
        const login = document.getElementById('dashboard-login');
        if (form) form.addEventListener('submit', save_settings);
        if (download_button) download_button.addEventListener('click', download_errors);
        if (preview_button) preview_button.addEventListener('click', render_alert_preview);
        if (test_alert_button) test_alert_button.addEventListener('click', send_test_alert);

        try {
            const response = await fetch('/api/user', {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
            });
            if (!response.ok) throw new Error('auth check failed');
            const data = await response.json();
            if (!data.loggedIn || !data.user) {
                if (login) login.hidden = false;
                show_login_prompt();
                return;
            }
            const admin_link = document.getElementById('dashboard-admin-link');
            if (admin_link) admin_link.hidden = !data.is_admin;
            build_nav(data.user);
        } catch (error) {
            console.error('Dashboard auth error:', error);
            if (login) login.hidden = false;
            show_login_prompt();
            return;
        }

        try {
            await Promise.all([load_dashboard(), load_status()]);
        } catch (error) {
            console.error('Dashboard load error:', error);
            show_login_prompt(
                tr('dashboardUnavailable', 'The dashboard is temporarily unavailable.')
            );
        }

    }

    window.addEventListener('fgd:language', () => {
        update_status_display();
        const preview = document.getElementById('dashboard-alert-preview');
        if (preview && !preview.hidden) render_alert_preview();
        if (selected_guild) {
            const status = document.getElementById('dashboard-status');
            if (status) status.textContent = '';
        }
    });

    document.addEventListener('DOMContentLoaded', init);
})();
