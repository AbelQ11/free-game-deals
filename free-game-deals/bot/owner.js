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
const { EmbedBuilder } = require('discord.js');

const { client } = require('./context');
const { t, truncate } = require('./embeds');

let owner_id = /^\d+$/.test(process.env.OWNER_ID || '') ? process.env.OWNER_ID : null;
const OWNER_LOG_CHANNEL_ID = /^\d+$/.test(process.env.OWNER_LOG_CHANNEL_ID || '')
    ? process.env.OWNER_LOG_CHANNEL_ID
    : null;

async function resolve_owner_id() {
    if (!owner_id) {
        try {
            const application = await client.application.fetch();
            const owner = application.owner;
            const resolved = owner && (owner.ownerId || owner.id);
            if (resolved) owner_id = String(resolved);
        } catch (error) {
            console.warn('Could not resolve the Discord application owner:', error.message);
        }
    }

    if (!owner_id) {
        console.warn(
            'Owner scan failure notifications are disabled: set OWNER_ID in .env to enable them.'
        );
        return owner_id;
    }

    try {
        const user = await client.users.fetch(owner_id);
        console.log(`Owner scan failure notifications enabled for ${user.tag} (${owner_id}).`);
    } catch (error) {
        console.log(`Owner scan failure notifications enabled for ${owner_id}.`);
    }

    return owner_id;
}

async function send_dm(embed) {
    if (!owner_id) return null;

    try {
        const user = await client.users.fetch(owner_id);
        return await user.send({ embeds: [embed] });
    } catch (error) {
        // Closed DMs must never break a scan.
        console.warn('Owner scan notification failed:', error.message);
        return null;
    }
}

async function send_log(embed) {
    if (!OWNER_LOG_CHANNEL_ID) return null;

    try {
        const channel = await client.channels.fetch(OWNER_LOG_CHANNEL_ID);
        if (!channel || !channel.isTextBased()) return null;
        return await channel.send({
            content: owner_id ? `<@${owner_id}>` : undefined,
            embeds: [embed],
            allowedMentions: owner_id ? { users: [owner_id] } : { parse: [] },
        });
    } catch (error) {
        console.warn('Owner log channel notification failed:', error.message);
        return null;
    }
}

async function notify_owner(embed) {
    const dm = await send_dm(embed);
    const log = await send_log(embed);
    return { dm, log };
}

function summary_fields(summary) {
    const errors = summary && Array.isArray(summary.errors) ? summary.errors : [];
    const duration_seconds =
        summary && Number.isFinite(summary.duration_ms)
            ? Math.max(1, Math.round(summary.duration_ms / 1000))
            : 0;

    return {
        duration_seconds,
        new_deals: summary ? summary.new_deals : 0,
        messages_sent: summary ? summary.messages_sent : 0,
        errors,
    };
}

function build_scan_failure_embed(summary) {
    const lang = 'en';
    const { duration_seconds, new_deals, messages_sent, errors } = summary_fields(summary);
    const error_details = errors
        .map((error) => `- ${String(error)}`)
        .join('\n');

    const embed = new EmbedBuilder()
        .setColor('#ef4444')
        .setTitle(t('ownerScanFailureTitle', lang))
        .setDescription(t('ownerScanFailureDesc', lang))
        .addFields(
            {
                name: t('ownerScanDuration', lang),
                value: `${duration_seconds}s`,
                inline: true,
            },
            {
                name: t('ownerScanNewDeals', lang),
                value: String(new_deals),
                inline: true,
            },
            {
                name: t('ownerScanSent', lang),
                value: String(messages_sent),
                inline: true,
            },
            {
                name: t('ownerScanErrors', lang),
                value: String(errors.length),
                inline: true,
            }
        )
        .setTimestamp();

    if (error_details) {
        embed.addFields({
            name: t('ownerScanErrorDetails', lang),
            value: truncate(error_details, 1000),
            inline: false,
        });
    }

    return embed;
}

function build_scan_recovery_embed(summary) {
    const lang = 'en';
    const { duration_seconds, new_deals, messages_sent } = summary_fields(summary);

    return new EmbedBuilder()
        .setColor('#22c55e')
        .setTitle(t('ownerScanRecoveryTitle', lang))
        .setDescription(t('ownerScanRecoveryDesc', lang))
        .addFields(
            {
                name: t('ownerScanDuration', lang),
                value: `${duration_seconds}s`,
                inline: true,
            },
            {
                name: t('ownerScanNewDeals', lang),
                value: String(new_deals),
                inline: true,
            },
            {
                name: t('ownerScanSent', lang),
                value: String(messages_sent),
                inline: true,
            }
        )
        .setTimestamp();
}

module.exports = {
    resolve_owner_id,
    notify_owner,
    build_scan_failure_embed,
    build_scan_recovery_embed,
};
