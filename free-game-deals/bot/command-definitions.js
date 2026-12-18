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
const { SlashCommandBuilder } = require('discord.js');

const { STORE_OPTIONS } = require('./roles');

function build_commands() {
    const store_role_choices = STORE_OPTIONS.map((store) => ({
        name: store.name,
        value: store.value,
    }));

    const store_choices = [
        ...store_role_choices,
        { name: 'All stores', value: 'all' },
    ];

    return [
        new SlashCommandBuilder().setName('list').setDescription('See the latest free games'),
        new SlashCommandBuilder()
            .setName('ending')
            .setDescription('Show free games ending soon')
            .addStringOption((option) =>
                option
                    .setName('within')
                    .setDescription('Time window')
                    .setRequired(false)
                    .addChoices(
                        { name: '24 hours', value: '24' },
                        { name: '48 hours', value: '48' },
                        { name: '7 days', value: '168' }
                    )
            ),
        new SlashCommandBuilder()
            .setName('lang')
            .setDescription('Admin: Set the bot language for this server')
            .addStringOption((option) =>
                option
                    .setName('language')
                    .setDescription('Select the language')
                    .setRequired(true)
                    .addChoices(
                        { name: 'English', value: 'en' },
                        { name: 'Français', value: 'fr' },
                        { name: 'Español', value: 'es' },
                        { name: 'Português', value: 'pt' },
                        { name: 'Deutsch', value: 'de' },
                        { name: 'Italiano', value: 'it' },
                        { name: 'Русский', value: 'ru' }
                    )
            ),
        new SlashCommandBuilder()
            .setName('role')
            .setDescription('Admin: Set the default role to ping for all stores')
            .addRoleOption((option) =>
                option.setName('ping_role').setDescription('The role to ping').setRequired(true)
            ),
        new SlashCommandBuilder()
            .setName('storerole')
            .setDescription('Admin: Set a role to ping for a specific store')
            .addStringOption((option) =>
                option
                    .setName('store')
                    .setDescription('Store')
                    .setRequired(true)
                    .addChoices(...store_role_choices)
            )
            .addRoleOption((option) =>
                option.setName('role').setDescription('Role to ping').setRequired(false)
            )
            .addBooleanOption((option) =>
                option
                    .setName('clear')
                    .setDescription('Reset this store to the global role')
                    .setRequired(false)
            ),
        new SlashCommandBuilder()
            .setName('remind')
            .setDescription('Admin: Configure ending-soon reminders')
            .addBooleanOption((option) =>
                option
                    .setName('enabled')
                    .setDescription('Enable or disable ending-soon reminders')
                    .setRequired(false)
            )
            .addIntegerOption((option) =>
                option
                    .setName('hours')
                    .setDescription('Remind when this many hours remain (1-168)')
                    .setMinValue(1)
                    .setMaxValue(168)
                    .setRequired(false)
            ),
        new SlashCommandBuilder()
            .setName('store')
            .setDescription('Admin: Enable or disable alerts for a store')
            .addStringOption((option) =>
                option
                    .setName('store')
                    .setDescription('Store')
                    .setRequired(true)
                    .addChoices(...store_choices)
            )
            .addBooleanOption((option) =>
                option
                    .setName('enabled')
                    .setDescription('True to receive games, False to ignore')
                    .setRequired(true)
            ),
    ].map((command) => command.toJSON());
}

module.exports = { build_commands };
