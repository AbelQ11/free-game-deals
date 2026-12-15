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

const SUPPORTED_JOKE_LANGS = ['en', 'fr', 'es', 'pt', 'de', 'it', 'ru'];
const CACHE_TTL_MS = 10 * 60 * 1000;
const FAILURE_TTL_MS = 60 * 1000;
const REQUEST_TIMEOUT_MS = 3500;

const joke_cache = new Map();
const inflight = new Map();

async function get_chuck_joke(lang = 'en') {
    const code = SUPPORTED_JOKE_LANGS.includes(lang) ? lang : 'en';
    const now = Date.now();
    const cached = joke_cache.get(code);
    if (cached && cached.expires > now) return cached.value;

    if (inflight.has(code)) return inflight.get(code);

    const promise = (async () => {
        try {
            const response = await fetch(
                `https://api.chucknorris.io/jokes/random?language=${encodeURIComponent(code)}`,
                {
                    headers: { Accept: 'application/json' },
                    redirect: 'error',
                    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
                }
            );
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            const value = clean_text(
                typeof data?.value === 'string' ? data.value : '',
                400
            );
            if (!value) throw new Error('empty joke');
            joke_cache.set(code, { value, expires: now + CACHE_TTL_MS });
            return value;
        } catch (error) {
            console.warn(`Could not fetch a Chuck Norris joke (${code}):`, error.message);
            // Briefly remember the failure so a burst of 404s does not wait on
            // the external API each time. The renderer uses its local fallback.
            joke_cache.set(code, { value: null, expires: now + FAILURE_TTL_MS });
            return null;
        } finally {
            inflight.delete(code);
        }
    })();

    inflight.set(code, promise);
    return promise;
}

function clear_chuck_cache() {
    joke_cache.clear();
    inflight.clear();
}

module.exports = { get_chuck_joke, clear_chuck_cache };
