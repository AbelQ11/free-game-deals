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
const { clean_text } = require('./sanitize');

const MAX_TITLE_LENGTH = 160;
const MAX_VERSION_LENGTH = 40;
const MAX_BODY_LENGTH = 5000;

function clean_multiline(value, max_length = MAX_BODY_LENGTH) {
    if (typeof value !== 'string') return '';
    return value
        .replace(/\r\n?/g, '\n')
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
        .split('\n')
        .map((line) => line.replace(/[ \t]+$/g, ''))
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
        .slice(0, max_length);
}

function normalize_title(value) {
    return clean_text(value, MAX_TITLE_LENGTH);
}

function normalize_version(value) {
    return clean_text(value, MAX_VERSION_LENGTH);
}

function normalize_body(value) {
    return clean_multiline(value, MAX_BODY_LENGTH);
}

module.exports = {
    MAX_TITLE_LENGTH,
    MAX_VERSION_LENGTH,
    MAX_BODY_LENGTH,
    clean_multiline,
    normalize_title,
    normalize_version,
    normalize_body,
};
