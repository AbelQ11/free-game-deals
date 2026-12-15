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
const { ActivityType } = require('discord.js');

const { client, db } = require('./context');
const { run_query } = require('../lib/db');

const DEFAULT_ROTATION_MS = 60 * 1000;
let rotation_timer = null;
let rotation_index = 0;
let cached_free_count = 0;

async function count_free_games() {
    try {
        const rows = await run_query(
            db,
            `SELECT COUNT(*) AS count FROM sent_deals
             WHERE end_date IS NULL
                OR end_date = ''
                OR end_date = 'null'
                OR CAST(end_date AS INTEGER) > ?`,
            [Math.floor(Date.now() / 1000)]
        );
        return Number(rows[0]?.count) || 0;
    } catch (error) {
        console.warn('Could not count free games for bot activity:', error.message);
        return cached_free_count;
    }
}

function activities_for(count) {
    return [
        { name: 'Steam, Epic Games & GOG', type: ActivityType.Watching },
        { name: `${count} free games tracked`, type: ActivityType.Watching },
        { name: 'for new free game giveaways', type: ActivityType.Watching },
        { name: 'Automatic scan every 30 minutes', type: ActivityType.Watching },
    ];
}

function apply_next_activity() {
    if (!client.user) return;

    const activities = activities_for(cached_free_count);
    const activity = activities[rotation_index % activities.length];
    rotation_index = (rotation_index + 1) % activities.length;
    client.user.setActivity(activity);
}

async function refresh_and_apply() {
    cached_free_count = await count_free_games();
    apply_next_activity();
}

function start_activity_rotation({ interval_ms = DEFAULT_ROTATION_MS } = {}) {
    if (rotation_timer) return rotation_timer;

    refresh_and_apply().catch((error) =>
        console.warn('Could not start bot activity rotation:', error.message)
    );

    rotation_timer = setInterval(() => {
        refresh_and_apply().catch((error) =>
            console.warn('Bot activity rotation error:', error.message)
        );
    }, interval_ms);

    return rotation_timer;
}

function stop_activity_rotation() {
    if (rotation_timer) {
        clearInterval(rotation_timer);
        rotation_timer = null;
    }
}

module.exports = {
    start_activity_rotation,
    stop_activity_rotation,
    activities_for,
    count_free_games,
};
