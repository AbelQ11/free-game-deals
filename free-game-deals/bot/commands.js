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
    PermissionsBitField,
    REST,
    Routes,
    MessageFlags,
} = require('discord.js');

const { db, CLIENT_ID } = require('./context');
const { run_query, run_exec } = require('../lib/db');
const {
    t,
    ACTIVE_DEALS_SQL,
    generate_embeds,
    generate_ending_embeds,
} = require('./embeds');
const { get_store_option } = require('./roles');
const { build_commands } = require('./command-definitions');

async function register_commands() {
    if (!CLIENT_ID) {
        console.warn('CLIENT_ID is not set; skipping slash command registration.');
        return;
    }

    const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
    try {
        await rest.put(Routes.applicationCommands(CLIENT_ID), { body: build_commands() });
    } catch (error) {
        // A temporary command-registration failure must not take the bot down.
        console.error('Slash command registration failed:', error.message);
    }
}

async function handle_interaction(interaction) {
    if (!interaction.isChatInputCommand()) return;

    if (!interaction.guild) {
        return interaction.reply({
            content: 'This command can only be used in a server.',
            flags: MessageFlags.Ephemeral,
        });
    }

    let user_lang = interaction.locale;
    try {
        const rows = await run_query(
            db,
            'SELECT language FROM guild_settings WHERE guild_id = ?',
            [interaction.guild.id]
        );
        if (rows.length > 0) user_lang = rows[0].language;
    } catch (error) {
        console.warn(
            `Could not fetch guild language for ${interaction.guild.id}: ${error.message}`
        );
    }

    const build_embeds = (rows) => generate_embeds(rows, user_lang);

    // /list
    if (interaction.commandName === 'list') {
        try {
            const rows = await run_query(
                db,
                ACTIVE_DEALS_SQL,
                [Math.floor(Date.now() / 1000)]
            );
            if (rows.length > 0) {
                await interaction.reply({
                    content: t('lastGames', user_lang),
                    embeds: build_embeds(rows),
                });
            } else {
                await interaction.reply({ content: t('noGamesMemory', user_lang) });
            }
        } catch (error) {
            console.error('/list error:', error);
            await interaction.reply({
                content: t('commandError', user_lang),
                flags: MessageFlags.Ephemeral,
            });
        }
        return;
    }

    // /ending
    if (interaction.commandName === 'ending') {
        const hours = Math.max(
            1,
            Math.min(168, Number.parseInt(interaction.options.getString('within') || '48', 10) || 48)
        );
        const now = Math.floor(Date.now() / 1000);
        try {
            const rows = await run_query(
                db,
                `SELECT * FROM sent_deals
                 WHERE end_date IS NOT NULL
                   AND end_date != ''
                   AND end_date != 'null'
                   AND CAST(end_date AS INTEGER) > ?
                   AND CAST(end_date AS INTEGER) <= ?
                 ORDER BY CAST(end_date AS INTEGER) ASC
                 LIMIT 10`,
                [now, now + hours * 3600]
            );
            if (rows.length > 0) {
                await interaction.reply({
                    content: t('endingCommandSummary', user_lang).replace(
                        '{hours}',
                        String(hours)
                    ),
                    embeds: generate_ending_embeds(rows, user_lang),
                });
            } else {
                await interaction.reply({
                    content: t('endingCommandEmpty', user_lang).replace(
                        '{hours}',
                        String(hours)
                    ),
                });
            }
        } catch (error) {
            console.error('/ending error:', error);
            await interaction.reply({
                content: t('commandError', user_lang),
                flags: MessageFlags.Ephemeral,
            });
        }
        return;
    }

    // /lang
    if (interaction.commandName === 'lang') {
        if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.Administrator)) {
            return interaction.reply({
                content: t('adminOnly', user_lang),
                flags: MessageFlags.Ephemeral,
            });
        }

        const selected_lang = interaction.options.getString('language');

        try {
            await run_exec(
                db,
                `INSERT INTO guild_settings (guild_id, language) VALUES (?, ?)
                 ON CONFLICT(guild_id) DO UPDATE SET language = excluded.language`,
                [interaction.guild.id, selected_lang]
            );
            await interaction.reply({
                content: t('langUpdated', user_lang),
                flags: MessageFlags.Ephemeral,
            });
        } catch (error) {
            console.error('/lang error:', error);
            await interaction.reply({
                content: t('langError', user_lang),
                flags: MessageFlags.Ephemeral,
            });
        }
        return;
    }

    // /role
    if (interaction.commandName === 'role') {
        if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.Administrator)) {
            return interaction.reply({
                content: t('adminOnly', user_lang),
                flags: MessageFlags.Ephemeral,
            });
        }

        const role = interaction.options.getRole('ping_role');

        if (!role) {
            return interaction.reply({
                content: t('commandError', user_lang),
                flags: MessageFlags.Ephemeral,
            });
        }

        const is_everyone = role.id === interaction.guild.id;
        const stored_role = is_everyone ? 'everyone' : role.id;
        const display_role = is_everyone ? '@everyone' : `<@&${role.id}>`;

        try {
            await run_exec(
                db,
                `INSERT INTO guild_settings (guild_id, ping_role) VALUES (?, ?)
                 ON CONFLICT(guild_id) DO UPDATE SET ping_role = excluded.ping_role`,
                [interaction.guild.id, stored_role]
            );
            await interaction.reply({
                content: t('roleUpdated', user_lang).replace('{role}', display_role),
                flags: MessageFlags.Ephemeral,
            });
        } catch (error) {
            console.error('/role error:', error);
            await interaction.reply({
                content: t('commandError', user_lang),
                flags: MessageFlags.Ephemeral,
            });
        }
        return;
    }

    // /storerole
    if (interaction.commandName === 'storerole') {
        if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.Administrator)) {
            return interaction.reply({
                content: t('adminOnly', user_lang),
                flags: MessageFlags.Ephemeral,
            });
        }

        const store_option = get_store_option(interaction.options.getString('store'));
        if (!store_option) {
            return interaction.reply({
                content: t('storeUnknown', user_lang),
                flags: MessageFlags.Ephemeral,
            });
        }

        const clear = interaction.options.getBoolean('clear') === true;
        const role = interaction.options.getRole('role');

        if (!clear && !role) {
            return interaction.reply({
                content: t('storeRoleMissingRole', user_lang),
                flags: MessageFlags.Ephemeral,
            });
        }

        try {
            await run_exec(
                db,
                'INSERT INTO guild_settings (guild_id) VALUES (?) ON CONFLICT(guild_id) DO NOTHING',
                [interaction.guild.id]
            );

            if (clear) {
                await run_exec(
                    db,
                    `UPDATE guild_settings SET ${store_option.column} = NULL WHERE guild_id = ?`,
                    [interaction.guild.id]
                );
                await interaction.reply({
                    content: t('storeRoleCleared', user_lang).replace(
                        '{store}',
                        store_option.name
                    ),
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }

            const is_everyone = role.id === interaction.guild.id;
            const stored_role = is_everyone ? 'everyone' : role.id;
            const display_role = is_everyone ? '@everyone' : `<@&${role.id}>`;

            await run_exec(
                db,
                `UPDATE guild_settings SET ${store_option.column} = ? WHERE guild_id = ?`,
                [stored_role, interaction.guild.id]
            );
            await interaction.reply({
                content: t('storeRoleUpdated', user_lang)
                    .replace('{store}', store_option.name)
                    .replace('{role}', display_role),
                flags: MessageFlags.Ephemeral,
            });
        } catch (error) {
            console.error('/storerole error:', error);
            await interaction.reply({
                content: t('commandError', user_lang),
                flags: MessageFlags.Ephemeral,
            });
        }
        return;
    }

    // /store
    if (interaction.commandName === 'store') {
        if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.Administrator)) {
            return interaction.reply({
                content: t('adminOnly', user_lang),
                flags: MessageFlags.Ephemeral,
            });
        }

        const store_value = interaction.options.getString('store');
        const enabled = interaction.options.getBoolean('enabled') ? 1 : 0;
        const status = enabled ? 'ON' : 'OFF';

        try {
            await run_exec(
                db,
                'INSERT INTO guild_settings (guild_id) VALUES (?) ON CONFLICT(guild_id) DO NOTHING',
                [interaction.guild.id]
            );

            if (store_value === 'all') {
                await run_exec(
                    db,
                    'UPDATE guild_settings SET steam_on = ?, epic_on = ?, gog_on = ? WHERE guild_id = ?',
                    [enabled, enabled, enabled, interaction.guild.id]
                );
                await interaction.reply({
                    content: t('storeAllUpdated', user_lang).replace('{status}', status),
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }

            const store_option = get_store_option(store_value);
            if (!store_option) {
                return interaction.reply({
                    content: t('storeUnknown', user_lang),
                    flags: MessageFlags.Ephemeral,
                });
            }

            await run_exec(
                db,
                `UPDATE guild_settings SET ${store_option.enabled_column} = ? WHERE guild_id = ?`,
                [enabled, interaction.guild.id]
            );
            await interaction.reply({
                content: t('storeUpdated', user_lang)
                    .replace('{store}', store_option.name)
                    .replace('{status}', status),
                flags: MessageFlags.Ephemeral,
            });
        } catch (error) {
            console.error('/store error:', error);
            await interaction.reply({
                content: t('commandError', user_lang),
                flags: MessageFlags.Ephemeral,
            });
        }
        return;
    }

    // /remind
    if (interaction.commandName === 'remind') {
        if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.Administrator)) {
            return interaction.reply({
                content: t('adminOnly', user_lang),
                flags: MessageFlags.Ephemeral,
            });
        }

        const enabled = interaction.options.getBoolean('enabled');
        const hours = interaction.options.getInteger('hours');

        try {
            await run_exec(
                db,
                'INSERT INTO guild_settings (guild_id) VALUES (?) ON CONFLICT(guild_id) DO NOTHING',
                [interaction.guild.id]
            );

            if (hours !== null && hours !== undefined) {
                if (!Number.isInteger(hours) || hours < 1 || hours > 168) {
                    return interaction.reply({
                        content: t('remindHoursInvalid', user_lang),
                        flags: MessageFlags.Ephemeral,
                    });
                }
                await run_exec(
                    db,
                    'UPDATE guild_settings SET reminder_hours = ? WHERE guild_id = ?',
                    [hours, interaction.guild.id]
                );
            }

            if (enabled !== null && enabled !== undefined) {
                await run_exec(
                    db,
                    'UPDATE guild_settings SET reminders_on = ? WHERE guild_id = ?',
                    [enabled ? 1 : 0, interaction.guild.id]
                );
            }

            const rows = await run_query(
                db,
                'SELECT reminders_on, reminder_hours FROM guild_settings WHERE guild_id = ?',
                [interaction.guild.id]
            );
            const current = rows[0] || { reminders_on: 0, reminder_hours: 24 };
            await interaction.reply({
                content: t('remindUpdated', user_lang)
                    .replace('{status}', Number(current.reminders_on) ? 'ON' : 'OFF')
                    .replace('{hours}', String(current.reminder_hours || 24)),
                flags: MessageFlags.Ephemeral,
            });
        } catch (error) {
            console.error('/remind error:', error);
            await interaction.reply({
                content: t('remindError', user_lang),
                flags: MessageFlags.Ephemeral,
            });
        }
    }
}

module.exports = {
    register_commands,
    handle_interaction,
};
