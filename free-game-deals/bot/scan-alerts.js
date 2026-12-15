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
    notify_owner,
    build_scan_failure_embed,
    build_scan_recovery_embed,
} = require('./owner');
const {
    get_scan_had_errors,
    set_scan_had_errors,
    get_last_failure_alert_time,
    set_last_failure_alert_time,
} = require('./settings');

const SCAN_FAILURE_ALERT_COOLDOWN = 6 * 60 * 60 * 1000;

async function handle_scan_alerts(summary) {
    try {
        const has_errors = Boolean(summary && Array.isArray(summary.errors) && summary.errors.length > 0);
        const previous_had_errors = await get_scan_had_errors();

        if (has_errors) {
            const last_alert = await get_last_failure_alert_time();
            const now = Date.now();
            const should_notify =
                !previous_had_errors ||
                !last_alert ||
                now - last_alert >= SCAN_FAILURE_ALERT_COOLDOWN;

            if (should_notify) {
                await notify_owner(build_scan_failure_embed(summary));
                await set_last_failure_alert_time(now);
            }

            await set_scan_had_errors(true);
            return;
        }

        if (previous_had_errors) {
            await notify_owner(build_scan_recovery_embed(summary));
        }
        await set_scan_had_errors(false);
        await set_last_failure_alert_time(0);
    } catch (error) {
        console.warn('Could not handle scan health notifications:', error.message);
    }
}

module.exports = {
    handle_scan_alerts,
    SCAN_FAILURE_ALERT_COOLDOWN,
};
