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
const STORE_OPTIONS = [
    {
        name: 'Steam',
        value: 'steam',
        store: 'Steam',
        column: 'steam_role',
        enabled_column: 'steam_on',
    },
    {
        name: 'Epic Games',
        value: 'epic',
        store: 'Epic Games',
        column: 'epic_role',
        enabled_column: 'epic_on',
    },
    {
        name: 'GOG',
        value: 'gog',
        store: 'GOG',
        column: 'gog_role',
        enabled_column: 'gog_on',
    },
];

function get_store_option(value) {
    return STORE_OPTIONS.find((store) => store.value === value) || null;
}

function role_column_for_store(store) {
    const option = STORE_OPTIONS.find((item) => item.store === store);
    return option ? option.column : null;
}

function resolve_role_for_store(settings, store) {
    const column = role_column_for_store(store);
    if (column && settings && settings[column]) {
        return String(settings[column]);
    }
    return String((settings && settings.ping_role) || 'everyone');
}

module.exports = {
    STORE_OPTIONS,
    get_store_option,
    role_column_for_store,
    resolve_role_for_store,
};
