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

/**
 * Local development runner.
 *
 * Uses a separate SQLite database (deals_memory.dev.db), seeds a few sample
 * deals if the database is empty, and starts the website in watch mode.
 *
 * Usage:
 *   npm run dev
 *   npm run dev -- --seed
 *   npm run dev -- --port 3000
 *   npm run dev -- --no-watch
 *   npm run dev -- --reset --seed
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const dotenv = require('dotenv');

const {
    open_database,
    ensure_schema,
    run_query,
    run_exec,
} = require('../lib/db');

const ROOT_DIR = path.join(__dirname, '..');
const ARGS = process.argv.slice(2);
const PROD_DB = path.join(ROOT_DIR, 'deals_memory.db');

function has_flag(name) {
    return ARGS.includes(name);
}

function get_option(name, fallback = null) {
    const index = ARGS.indexOf(name);
    if (index === -1) return fallback;
    const value = ARGS[index + 1];
    return value && !value.startsWith('--') ? value : fallback;
}

function print_help() {
    console.log(`
Free Game Deals — local development

Usage:
  npm run dev
  npm run dev -- [options]

Options:
  --port <number>   Port to listen on (default: PORT or 5000)
  --db <path>       SQLite database path (default: deals_memory.dev.db)
  --seed            Insert/update the sample deals in the dev database
  --reset           Delete the dev database before starting
  --no-watch        Do not restart when source files change
  --help            Show this help

The dev server uses http://localhost:<port> and never uses the production
database unless you explicitly pass --db deals_memory.db (which is refused).
`);
}

if (has_flag('--help') || has_flag('-h')) {
    print_help();
    process.exit(0);
}

function load_env_file(file_path) {
    if (!fs.existsSync(file_path)) return {};
    try {
        return dotenv.parse(fs.readFileSync(file_path, 'utf8'));
    } catch (error) {
        console.warn(`Could not read ${file_path}: ${error.message}`);
        return {};
    }
}

function is_placeholder(value) {
    return !value || /your_|replace_|change_me|insert_|local-dev/i.test(String(value));
}

function make_env() {
    const file_env = load_env_file(path.join(ROOT_DIR, '.env'));
    const env = { ...file_env, ...process.env };

    const port_value = get_option('--port') || env.PORT || '5000';
    const port = Number.parseInt(port_value, 10) || 5000;
    const base_url = `http://localhost:${port}`;

    const real_client_id = /^\d{17,20}$/.test(String(env.CLIENT_ID || ''));
    const real_client_secret =
        !is_placeholder(env.CLIENT_SECRET) && String(env.CLIENT_SECRET || '').length >= 10;

    env.NODE_ENV = 'development';
    env.PORT = String(port);
    env.BASE_URL = base_url;
    env.CALLBACK_URL = `${base_url}/auth/discord/callback`;
    env.TRUST_PROXY = 'false';

    env.CLIENT_ID = real_client_id ? String(env.CLIENT_ID) : '000000000000000000';
    env.CLIENT_SECRET =
        real_client_id && real_client_secret ? String(env.CLIENT_SECRET) : 'local-dev-client-secret';

    if (is_placeholder(env.SESSION_SECRET) || String(env.SESSION_SECRET || '').length < 16) {
        env.SESSION_SECRET = 'local-dev-session-secret-0123456789abcdef';
    }

    const db_option = get_option('--db') || env.DEV_DB_PATH || 'deals_memory.dev.db';
    const db_path = path.resolve(ROOT_DIR, db_option);
    if (db_path === path.resolve(PROD_DB)) {
        console.error(
            'Refusing to use deals_memory.db for local development. Use deals_memory.dev.db or pass --db with another path.'
        );
        process.exit(1);
    }
    env.DB_PATH = db_path;

    return {
        env,
        port,
        base_url,
        db_path,
        real_oauth: real_client_id && real_client_secret,
        ads_enabled: Boolean(env.ADSENSE_CLIENT),
    };
}

function date_now() {
    return new Date().toISOString().replace('T', ' ').substring(0, 16);
}

function sample_deals() {
    const now = Math.floor(Date.now() / 1000);
    const date = date_now();

    return [
        {
            id: 'dev_steam_active',
            title: 'House Flipper',
            thumb: 'https://cdn.cloudflare.steamstatic.com/steam/apps/613100/header.jpg',
            link: 'https://store.steampowered.com/app/613100',
            description:
                'A relaxing renovation game: buy, repair and remodel devastated houses, then sell them at a profit.',
            date,
            end_date: now + 7 * 24 * 60 * 60,
            store: 'Steam',
            deal_type: 'giveaway',
        },
        {
            id: 'dev_epic_active',
            title: 'Flotsam',
            thumb: 'https://cdn1.epicgames.com/spt-assets/5c36b876e80d4285b9993947efeeaf2b/flotsam-1yczl.jpg',
            link: 'https://store.epicgames.com/p/flotsam-266287',
            description:
                'A floating garbage town survival game: scavenge the ocean surface and grow your city while trying to survive.',
            date,
            end_date: now + 3 * 24 * 60 * 60,
            store: 'Epic Games',
            deal_type: 'giveaway',
        },
        {
            id: 'dev_gog_active',
            title: 'A New Beginning: Final Cut',
            thumb: null,
            link: 'https://www.gog.com/en/game/a_new_beginning',
            description:
                'A hand-drawn adventure game about two scientists trying to save a dying world.',
            date,
            end_date: now + 14 * 24 * 60 * 60,
            store: 'GOG',
            deal_type: 'discount',
        },
        {
            id: 'dev_steam_expired',
            title: 'Old Free Weekend',
            thumb: null,
            link: 'https://store.steampowered.com/app/613100',
            description:
                'An expired sample deal used to test the expired banner and the sitemap.',
            date,
            end_date: now - 24 * 60 * 60,
            store: 'Steam',
            deal_type: 'giveaway',
        },
    ];
}

async function seed_dev_database(db, force = false) {
    const rows = await run_query(db, 'SELECT COUNT(*) AS count FROM sent_deals');
    const existing = Number(rows[0]?.count) || 0;

    if (existing > 0 && !force) {
        console.log(
            `Dev database already contains ${existing} deal(s); sample data skipped. Use --seed to add/update samples.`
        );
        return;
    }

    for (const deal of sample_deals()) {
        await run_exec(
            db,
            `INSERT INTO sent_deals
                (id, title, thumb, link, description, date, end_date, store, deal_type, notified)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
             ON CONFLICT(id) DO UPDATE SET
                title = excluded.title,
                thumb = excluded.thumb,
                link = excluded.link,
                description = excluded.description,
                date = excluded.date,
                end_date = excluded.end_date,
                store = excluded.store,
                deal_type = excluded.deal_type,
                notified = 1`,
            [
                deal.id,
                deal.title,
                deal.thumb,
                deal.link,
                deal.description,
                deal.date,
                String(deal.end_date),
                deal.store,
                deal.deal_type || null,
            ]
        );
    }

    const now = Date.now();
    const fake_summary = JSON.stringify({
        duration_ms: 1400,
        started_at: now - 1400,
        finished_at: now,
        new_deals: 3,
        messages_sent: 1,
        errors: [],
    });

    await run_exec(
        db,
        "INSERT OR REPLACE INTO bot_meta (key, value) VALUES ('guild_count', '1')"
    );
    await run_exec(
        db,
        "INSERT OR REPLACE INTO bot_meta (key, value) VALUES ('last_scan_time', ?)",
        [String(now)]
    );
    await run_exec(
        db,
        "INSERT OR REPLACE INTO bot_meta (key, value) VALUES ('last_scan_summary', ?)",
        [fake_summary]
    );
    await run_exec(
        db,
        "INSERT OR REPLACE INTO bot_meta (key, value) VALUES ('scan_in_progress', '0')"
    );

    console.log(`Seeded ${sample_deals().length} sample deal(s) in the dev database.`);
}

async function prepare_database(db_path) {
    if (has_flag('--reset')) {
        for (const suffix of ['', '-wal', '-shm']) {
            try {
                fs.rmSync(`${db_path}${suffix}`, { force: true });
            } catch (_) {
            }
        }
        console.log('Dev database reset.');
    }

    const db = open_database(db_path);
    try {
        await ensure_schema(db);
        await seed_dev_database(db, has_flag('--seed'));
    } finally {
        await new Promise((resolve) => db.close(resolve));
    }
}

async function main() {
    const config = make_env();
    await prepare_database(config.db_path);

    const watch = !has_flag('--no-watch');
    const node_args = [];
    if (watch) {
        node_args.push('--watch');
        for (const watched of ['templates', 'static', 'routes', 'lib', 'bot', 'website.js']) {
            node_args.push(`--watch-path=${watched}`);
        }
    }
    node_args.push('website.js');

    console.log('');
    console.log('Free Game Deals — local development');
    console.log(`URL:            ${config.base_url}`);
    console.log(`Dev database:   ${config.db_path}`);
    console.log(`Watch mode:     ${watch ? 'enabled' : 'disabled'}`);
    console.log(
        `Discord OAuth:  ${
            config.real_oauth
                ? `configured (callback: ${config.env.CALLBACK_URL})`
                : 'not configured (placeholder credentials; login will not work)'
        }`
    );
    console.log(`Ads:            ${config.ads_enabled ? 'enabled from env' : 'disabled'}`);
    if (config.real_oauth) {
        console.log(
            'Add the callback URL above to Discord Developer Portal → OAuth2 → Redirects to test login.'
        );
    } else {
        console.log(
            'To test Discord login, copy .env.example to .env and set CLIENT_ID / CLIENT_SECRET.'
        );
    }
    console.log('Press Ctrl+C to stop.');
    console.log('');

    const child = spawn(process.execPath, node_args, {
        cwd: ROOT_DIR,
        env: config.env,
        stdio: 'inherit',
    });

    child.on('error', (error) => {
        console.error('Could not start the dev server:', error.message);
        process.exit(1);
    });

    child.on('exit', (code, signal) => {
        if (signal) {
            process.kill(process.pid, signal);
            return;
        }
        process.exit(code ?? 0);
    });

    const stop = (signal) => {
        if (child.exitCode === null && !child.killed) {
            child.kill(signal);
        }
    };

    process.on('SIGINT', () => stop('SIGINT'));
    process.on('SIGTERM', () => stop('SIGTERM'));
}

main().catch((error) => {
    console.error('Dev startup failed:', error);
    process.exit(1);
});
