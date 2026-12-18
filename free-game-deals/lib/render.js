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
const fs = require('fs');
const path = require('path');

const lang_data = require('./lang');
const { BASE_URL, ROOT_DIR } = require('./config');
const {
    clean_text,
    clean_description,
    safe_link,
    safe_image,
    optimized_image_url,
    infer_store,
} = require('./sanitize');

const STATIC_DIR = path.join(ROOT_DIR, 'static');
const TEMPLATES_DIR = path.join(ROOT_DIR, 'templates');
const INDEX_HTML_PATH = path.join(STATIC_DIR, 'index.html');
const STATS_HTML_PATH = path.join(STATIC_DIR, 'stats.html');
const DASHBOARD_HTML_PATH = path.join(STATIC_DIR, 'dashboard.html');
const ADMIN_CHANGELOG_HTML_PATH = path.join(STATIC_DIR, 'admin-changelog.html');
const DEAL_TEMPLATE_PATH = path.join(TEMPLATES_DIR, 'deal.html');
const COLLECTION_TEMPLATE_PATH = path.join(TEMPLATES_DIR, 'collection.html');
const CHANGELOG_TEMPLATE_PATH = path.join(TEMPLATES_DIR, 'changelog.html');
const NOT_FOUND_TEMPLATE_PATH = path.join(TEMPLATES_DIR, '404.html');

const DEAL_TYPE_FALLBACK_KEYS = {
    discount: 'dealTypeDiscount',
    free_weekend: 'dealTypeFreeWeekend',
};

function escape_xml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function escape_html(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function serialize_json_ld(value) {
    return JSON.stringify(value)
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/&/g, '\\u0026')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
}

function store_badge_html(host) {
    if (host === 'steampowered.com' || host.endsWith('.steampowered.com')) {
        return '<span class="badge badge-steam">Steam</span>';
    }
    if (host === 'epicgames.com' || host.endsWith('.epicgames.com')) {
        return '<span class="badge badge-epic">Epic Games</span>';
    }
    if (host === 'gog.com' || host.endsWith('.gog.com')) {
        return '<span class="badge badge-gog">GOG.com</span>';
    }
    return '';
}

function parse_deal_date(value) {
    const text = clean_text(value, 32);
    if (!text) return null;
    const parsed = new Date(`${text.replace(' ', 'T')}Z`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const LOCALE_MAP = {
    en: 'en-US',
    fr: 'fr-FR',
    es: 'es-ES',
    pt: 'pt-PT',
    de: 'de-DE',
    it: 'it-IT',
    ru: 'ru-RU',
};

function locale_for(lang) {
    return LOCALE_MAP[lang] || LOCALE_MAP.en;
}

function format_date_text(value, lang = 'en') {
    const parsed = value instanceof Date ? value : parse_deal_date(value);
    if (!parsed) return '';
    return parsed.toLocaleDateString(locale_for(lang), {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC',
    });
}

function format_unix_text(value, lang = 'en') {
    const timestamp = Number(value);
    if (!Number.isFinite(timestamp)) return '';
    return new Date(timestamp * 1000).toLocaleDateString(locale_for(lang), {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC',
    });
}

function clamp_text(value, max_length) {
    const text = String(value || '');
    return text.length > max_length ? `${text.slice(0, max_length - 1)}…` : text;
}

function translate(key, lang) {
    const translations = lang_data[lang] || lang_data.en || {};
    return translations[key] ?? lang_data.en?.[key] ?? key;
}

function deal_type_fallback_key(row) {
    const deal_type = String(row && row.deal_type ? row.deal_type : '')
        .trim()
        .toLowerCase();
    return DEAL_TYPE_FALLBACK_KEYS[deal_type] || '';
}

function deal_type_fallback_label(row, lang = 'en') {
    const key = deal_type_fallback_key(row);
    if (!key) return '';
    return translate(key, lang);
}

function deal_is_active(row) {
    if (!row || !row.end_date || row.end_date === 'null') return true;
    const end = Number(row.end_date);
    return Number.isFinite(end) ? end > Date.now() / 1000 : true;
}

function parse_text_list(value) {
    if (Array.isArray(value)) return value;
    if (typeof value !== 'string' || !value.trim()) return [];
    try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
        return [];
    }
}

function store_landing_path(store) {
    if (store === 'Steam') return '/free-games/steam';
    if (store === 'Epic Games') return '/free-games/epic-games';
    if (store === 'GOG') return '/free-games/gog';
    return null;
}

function render_related_cards(rows, current_id, lang = 'en') {
    return (rows || [])
        .filter((row) => row.id !== current_id)
        .map((row) => {
            const id = clean_text(row.id, 120);
            if (!id) return '';
            const title = clean_text(row.title, 300) || 'Free game';
            const store = clean_text(row.store, 32) || 'Store';
            const date = format_date_text(row.date, lang) || clean_text(row.date, 32);
            return (
                '<li>' +
                `<a href="${escape_html(
                    lang_url(`/deal/${encodeURIComponent(id)}`, lang)
                )}">${escape_html(title)}</a>` +
                `<span>${escape_html(store)}${date ? ` · ${escape_html(date)}` : ''}</span>` +
                '</li>'
            );
        })
        .join('');
}

function render_deal_page(row, related_rows, lang = 'en') {
    const link = safe_link(row.link);
    const raw_thumb = safe_image(row.thumb);
    const page_image = optimized_image_url(row.thumb, 800, 450) || raw_thumb;
    const title = clean_text(row.title, 200) || 'Free game';
    const store = clean_text(row.store, 32) || infer_store(link);
    const id = clean_text(row.id, 120);
    const canonical = lang_url(`/deal/${encodeURIComponent(id)}`, lang);
    const date_obj = parse_deal_date(row.date);
    const date_text = date_obj
        ? format_date_text(date_obj, lang)
        : clean_text(row.date, 32) || 'a recent day';
    const active = deal_is_active(row);
    const has_end_date =
        row.end_date != null &&
        row.end_date !== '' &&
        row.end_date !== 'null' &&
        Number.isFinite(Number(row.end_date));
    const end_date_text = has_end_date ? format_unix_text(row.end_date, lang) : '';
    const end_text = active
        ? has_end_date
            ? ` The offer ends on ${end_date_text}.`
            : ' This offer is currently active.'
        : ' This offer has ended and is kept as part of the deal history.';

    const headline = translate(active ? 'dealHeadlineActive' : 'dealHeadlineEnded', lang)
        .replace('{title}', title)
        .replace('{store}', store);
    const subtitle_key = active
        ? has_end_date
            ? 'dealTrackedEnds'
            : 'dealTrackedActive'
        : 'dealTrackedEnded';
    const subtitle = translate(subtitle_key, lang)
        .replace('{date}', date_text)
        .replace('{end}', end_date_text);
    const fallback_key = deal_type_fallback_key(row);
    const fallback_label = deal_type_fallback_label(row, lang);
    const deal_type_label_html = fallback_label
        ? `<span class="deal-type-fallback" data-i18n="${escape_html(
              fallback_key
          )}">${escape_html(fallback_label)}</span>`
        : '';
    const developer = clean_text(row.developer, 200);
    const publisher = clean_text(row.publisher, 200);
    const release_date = clean_text(row.release_date, 40);
    const genres = parse_text_list(row.genres)
        .map((genre) => clean_text(genre, 60))
        .filter(Boolean)
        .slice(0, 8);
    const screenshots = parse_text_list(row.screenshots)
        .map((shot) => safe_image(shot))
        .filter(Boolean)
        .slice(0, 6);
    const game_info_items = [
        [translate('gameDeveloper', lang), developer],
        [translate('gamePublisher', lang), publisher],
        [translate('gameReleaseDate', lang), release_date],
        [translate('gameGenres', lang), genres.join(', ')],
    ].filter(([, value]) => Boolean(value));
    const game_info_section =
        game_info_items.length > 0
            ? '<section class="setup-box game-info-box">' +
              `<h2>${escape_html(translate('gameInfoTitle', lang))}</h2>` +
              '<dl class="game-info-grid">' +
              game_info_items
                  .map(
                      ([label, value]) =>
                          `<div class="game-info-item"><dt>${escape_html(
                              label
                          )}</dt><dd>${escape_html(value)}</dd></div>`
                  )
                  .join('') +
              '</dl></section>'
            : '';
    const game_media_section =
        screenshots.length > 0
            ? '<section class="setup-box game-media-box">' +
              `<h2>${escape_html(translate('gameScreenshotsTitle', lang))}</h2>` +
              '<div class="screenshot-grid">' +
              screenshots
                  .map(
                      (url, index) =>
                          `<img src="${escape_html(url)}" alt="${escape_html(
                              `${title} screenshot ${index + 1}`
                          )}" loading="lazy" decoding="async" width="320" height="180" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='/placeholder-game.jpg'">`
                  )
                  .join('') +
              '</div></section>'
            : '';
    let release_date_iso = '';
    if (release_date) {
        const parsed_release = new Date(release_date);
        if (!Number.isNaN(parsed_release.getTime())) {
            release_date_iso = parsed_release.toISOString().slice(0, 10);
        }
    }
    const raw_game_description = clean_description(row.description, 1200);
    const game_description =
        raw_game_description && raw_game_description.toLowerCase() !== title.toLowerCase()
            ? raw_game_description
            : '';
    const description =
        game_description ||
        translate(active ? 'dealDescActive' : 'dealDescEnded', lang)
            .replace('{title}', title)
            .replace('{store}', store)
            .replace('{date}', date_text);
    const structured_description = clamp_text(game_description || description, 1000);
    const meta_description = clamp_text(description, 160);
    const page_title = clamp_text(
        translate(active ? 'dealPageTitleActive' : 'dealPageTitleEnded', lang)
            .replace('{title}', title)
            .replace('{store}', store),
        90
    );
    const og_image =
        optimized_image_url(row.thumb, 1200, 630) ||
        raw_thumb ||
        `${BASE_URL}/og-image.jpg`;
    const published_time = date_obj ? date_obj.toISOString() : new Date().toISOString();
    const store_path = store_landing_path(store);
    const breadcrumb_store_html = store_path
        ? `<a href="${escape_html(lang_url(store_path, lang))}">${escape_html(
              store
          )}</a> <span aria-hidden="true">›</span> `
        : '';
    const offer_label = link
        ? translate(active ? 'offerOnStore' : 'offerOnStoreExpired', lang).replace(
              '{store}',
              store
          )
        : 'Offer link unavailable';
    const link_attrs = link ? ' target="_blank" rel="noopener noreferrer"' : '';
    const status_banner = active
        ? ''
        : `<div class="deal-status-banner deal-status-banner--expired">${escape_html(
              translate('dealExpiredBanner', lang)
          )} <a href="${escape_html(
              lang_url('/', lang)
          )}">${escape_html(translate('browseCurrentDeals', lang))}</a></div>`;

    const offer = {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
        availability: active ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    };
    if (link) offer.url = link;
    if (date_obj) offer.validFrom = date_obj.toISOString();
    if (has_end_date) {
        offer.validThrough = new Date(Number(row.end_date) * 1000).toISOString();
    }
    offer.seller = { '@type': 'Organization', name: store };

    const json_ld = serialize_json_ld({
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'Organization',
                '@id': `${BASE_URL}/#organization`,
                name: 'Free Game Deals',
                url: `${BASE_URL}/`,
                logo: {
                    '@type': 'ImageObject',
                    url: `${BASE_URL}/favicon-512.png`,
                    width: 512,
                    height: 512,
                },
            },
            {
                '@type': 'WebSite',
                '@id': `${BASE_URL}/#website`,
                url: `${BASE_URL}/`,
                name: 'Free Game Deals',
                inLanguage: lang,
                publisher: { '@id': `${BASE_URL}/#organization` },
            },
            {
                '@type': 'ItemPage',
                '@id': `${canonical}#webpage`,
                url: canonical,
                name: page_title,
                description: structured_description,
                inLanguage: lang,
                isPartOf: { '@id': `${BASE_URL}/#website` },
                primaryImageOfPage: { '@type': 'ImageObject', url: og_image },
                datePublished: published_time,
                dateModified: published_time,
            },
            {
                '@type': ['Product', 'VideoGame'],
                '@id': `${canonical}#product`,
                name: title,
                url: canonical,
                image: [og_image],
                description: structured_description,
                category: 'VideoGame',
                applicationCategory: 'Game',
                operatingSystem: 'Windows, macOS, Linux',
                gamePlatform: 'PC',
                inLanguage: lang,
                sku: id,
                brand: { '@type': 'Brand', name: store },
                offers: offer,
                ...(developer
                    ? { author: { '@type': 'Organization', name: developer } }
                    : {}),
                ...(publisher
                    ? { publisher: { '@type': 'Organization', name: publisher } }
                    : {}),
                ...(genres.length ? { genre: genres } : {}),
                ...(screenshots.length ? { screenshot: screenshots } : {}),
                ...(release_date_iso ? { datePublished: release_date_iso } : {}),
            },
            {
                '@type': 'BreadcrumbList',
                itemListElement: [
                    {
                        '@type': 'ListItem',
                        position: 1,
                        name: translate('homeLink', lang),
                        item: lang_url('/', lang),
                    },
                    ...(store_path
                        ? [
                              {
                                  '@type': 'ListItem',
                                  position: 2,
                                  name: store,
                                  item: lang_url(store_path, lang),
                              },
                              {
                                  '@type': 'ListItem',
                                  position: 3,
                                  name: title,
                                  item: canonical,
                              },
                          ]
                        : [
                              {
                                  '@type': 'ListItem',
                                  position: 2,
                                  name: title,
                                  item: canonical,
                              },
                          ]),
                ],
            },
        ],
    });

    const replacements = {
        __PAGE_TITLE__: escape_html(page_title),
        __META_DESCRIPTION__: escape_html(meta_description),
        __CANONICAL__: escape_html(canonical),
        __OG_IMAGE__: escape_html(og_image),
        __PUBLISHED_TIME__: escape_html(published_time),
        __GAME_TITLE__: escape_html(title),
        __GAME_TITLE_TEXT__: escape_html(title),
        __STORE__: escape_html(store),
        __STORE_TEXT__: escape_html(store),
        __HEADLINE__: escape_html(headline),
        __SUBTITLE__: escape_html(subtitle),
        __DATE_TEXT__: escape_html(date_text),
        __DATE_ISO__: escape_html(date_obj ? date_obj.toISOString() : ''),
        __ACTIVE__: active ? 'true' : 'false',
        __END_DATE_TEXT__: escape_html(end_date_text),
        __END_TS__: has_end_date ? String(row.end_date) : '',
        __END_TEXT__: escape_html(end_text),
        __DESCRIPTION__: escape_html(description),
        __DESCRIPTION_ATTR__: game_description ? 'data-game-description="true"' : '',
        __GAME_IMAGE__: escape_html(
            page_image || `${BASE_URL}/placeholder-game.jpg`
        ),
        __BREADCRUMB_STORE__: breadcrumb_store_html,
        __GAME_URL__: escape_html(link || '#'),
        __GAME_LINK_ATTRS__: link_attrs,
        __OFFER_LABEL__: escape_html(offer_label),
        __STATUS_BANNER__: status_banner,
        __DEAL_TYPE_LABEL_HTML__: deal_type_label_html,
        __GAME_INFO_SECTION__: game_info_section,
        __GAME_MEDIA_SECTION__: game_media_section,
        __HREFLANG_HTML__: hreflang_html(`/deal/${encodeURIComponent(id)}`),
        __OG_LOCALE__: og_locale(lang),
        __OG_LOCALE_ALTERNATES__: og_locale_alternates(lang),
        __LANG__: lang,
        __RELATED_HTML__: render_related_cards(related_rows, id, lang),
        __JSON_LD__: json_ld,
    };

    let html = get_deal_template(lang);
    for (const [key, value] of Object.entries(replacements)) {
        html = html.split(key).join(value);
    }
    return html;
}

function render_game_cards(rows, lang = 'en', empty_key = 'scanning', options = {}) {
    if (!rows || rows.length === 0) {
        return `<p id="loading-text" data-i18n="${empty_key}">${escape_html(
            translate(empty_key, lang)
        )}</p>`;
    }

    return rows
        .map((row, index) => {
            const link = safe_link(row.link);
            const thumb =
                optimized_image_url(row.thumb, 640, 360) || '/placeholder-game.jpg';
            const title = clean_text(row.title, 300) || 'Free game';
            const date = clean_text(row.date, 32);
            const store = clean_text(row.store, 32) || infer_store(link);
            const raw_description = clean_description(row.description, 180);
            const description =
                raw_description && raw_description.toLowerCase() !== title.toLowerCase()
                    ? raw_description
                    : '';

            let host = '';
            try {
                host = link ? new URL(link).hostname.toLowerCase() : '';
            } catch (_) {
                host = '';
            }

            const badge = store_badge_html(host);
            const end_timestamp = Number(row.end_date);
            const has_end_date =
                row.end_date != null &&
                row.end_date !== '' &&
                row.end_date !== 'null' &&
                Number.isFinite(end_timestamp);
            const end_label_key =
                end_timestamp <= Date.now() / 1000 ? 'endedLabel' : 'endsLabel';
            const end_date = has_end_date
                ? `<span class="end-date"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg><span data-timestamp="${escape_html(
                      row.end_date
                  )}">${escape_html(translate(end_label_key, lang))}: ${escape_html(
                      format_unix_text(row.end_date, lang)
                  )}</span></span>`
                : '';
            const fallback_key = deal_type_fallback_key(row);
            const fallback_label = deal_type_fallback_label(row, lang);
            const archive = Boolean(options && options.archive);
            const archive_badge = archive
                ? `<span class="archive-badge" data-i18n="archivePastBadge">${escape_html(
                      translate('archivePastBadge', lang)
                  )}</span>`
                : '';
            const target = link ? ' target="_blank" rel="noopener noreferrer"' : '';
            const deal_id = clean_text(row.id, 120);
            const deal_path = deal_id
                ? lang_url(`/deal/${encodeURIComponent(deal_id)}`, lang)
                : '#';
            const button_key =
                store === 'Epic Games'
                    ? 'viewEpic'
                    : store === 'GOG'
                      ? 'viewGog'
                      : store === 'Steam'
                        ? 'viewSteam'
                        : 'viewOffer';
            const button_label = translate(button_key, lang);

            const overlay = deal_id
                ? `<a class="card-link-overlay" href="${escape_html(
                      deal_path
                  )}" aria-label="${escape_html(
                      translate('viewDetailsFor', lang).replace('{title}', title)
                  )}"></a>`
                : '';

            return (
                `<article class="card${archive ? ' card--archive' : ''}">` +
                overlay +
                '<div class="img-wrapper">' +
                `<img src="${escape_html(thumb)}" alt="${escape_html(
                    `${title} — free game cover`
                )}" loading="${index === 0 ? 'eager' : 'lazy'}" fetchpriority="${
                    index === 0 ? 'high' : 'auto'
                }" decoding="async" width="640" height="360" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='/placeholder-game.jpg'">` +
                badge +
                archive_badge +
                '</div>' +
                '<div class="info">' +
                `<h3>${escape_html(title)}</h3>` +
                (description
                    ? `<p class="card-description">${escape_html(description)}</p>`
                    : '') +
                `<span class="date">${escape_html(date)}</span>` +
                (fallback_label
                    ? `<span class="deal-type-fallback" data-i18n="${escape_html(
                          fallback_key
                      )}">${escape_html(fallback_label)}</span>`
                    : '') +
                end_date +
                `<a href="${escape_html(link || '#')}"${target} class="btn-card" data-i18n="${button_key}">${escape_html(
                    button_label
                )}</a>` +
                '</div>' +
                '</article>'
            );
        })
        .join('');
}

function render_ending_soon_section(rows, lang = 'en') {
    const list = Array.isArray(rows) ? rows : [];
    const heading = translate('endingSoonTitle', lang);
    const subtitle = translate('endingSoonSubtitle', lang);
    const view_all = translate('endingSoonViewAll', lang);
    const empty = translate('endingSoonEmpty', lang);
    const body =
        list.length > 0
            ? `<div class="grid ending-soon-grid">${render_game_cards(list, lang)}</div>`
            : `<p class="ending-soon-empty" data-i18n="endingSoonEmpty">${escape_html(
                  empty
              )}</p>`;

    return (
        '<section class="container ending-soon" aria-labelledby="ending-soon-title">' +
        '<div class="section-header-row">' +
        '<div>' +
        `<h2 id="ending-soon-title" class="section-title" data-i18n="endingSoonTitle">${escape_html(
            heading
        )}</h2>` +
        `<p class="subtitle" data-i18n="endingSoonSubtitle">${escape_html(subtitle)}</p>` +
        '</div>' +
        `<a class="btn btn-outline" href="${escape_html(
            lang_url('/free-games/ending-soon', lang)
        )}" data-i18n="endingSoonViewAll">${escape_html(view_all)}</a>` +
        '</div>' +
        body +
        '</section>'
    );
}

function render_pagination({
    page,
    total_pages,
    path_base,
    lang = 'en',
    aria_label_key = 'archiveLandingTitle',
}) {
    if (!Number.isFinite(page) || !Number.isFinite(total_pages) || total_pages <= 1) {
        return '';
    }

    const page_path = (value) => (value <= 1 ? path_base : `${path_base}?page=${value}`);
    const previous =
        page > 1
            ? `<a class="btn btn-outline pagination-prev" rel="prev" href="${escape_html(
                  lang_url(page_path(page - 1), lang)
              )}" data-i18n="archivePrevious">${escape_html(
                  translate('archivePrevious', lang)
              )}</a>`
            : '<span class="pagination-spacer" aria-hidden="true"></span>';
    const next =
        page < total_pages
            ? `<a class="btn btn-outline pagination-next" rel="next" href="${escape_html(
                  lang_url(page_path(page + 1), lang)
              )}" data-i18n="archiveNext">${escape_html(
                  translate('archiveNext', lang)
              )}</a>`
            : '<span class="pagination-spacer" aria-hidden="true"></span>';
    const indicator = translate('archivePageIndicator', lang)
        .replace('{page}', String(page))
        .replace('{total}', String(total_pages));

    return (
        `<nav class="pagination" aria-label="${escape_html(
            translate(aria_label_key, lang)
        )}">` +
        previous +
        `<span class="pagination-info">${escape_html(indicator)}</span>` +
        next +
        '</nav>'
    );
}

// The public base URL is configurable through BASE_URL, so inject it into the
// static HTML instead of hardcoding a domain in the page. The language is
// stored in a cookie so the server can render the first paint in the right
// language instead of flashing English before page-i18n runs.
function fill_i18n(html, lang = 'en') {
    const translations = lang_data[lang] || lang_data.en || {};
    return html.replace(
        /<([a-zA-Z0-9]+)([^>]*\bdata-i18n="([^"]+)"[^>]*)>([^<]*)<\/\1>/g,
        (match, tag, attrs, key) => {
            let value = translations[key];
            if (!value) return match;

            const store_match = attrs.match(/\bdata-i18n-store="([^"]*)"/);
            if (store_match) value = value.replace(/{store}/g, store_match[1]);

            return `<${tag}${attrs}>${value}</${tag}>`;
        }
    );
}

function get_request_lang(req) {
    const query_lang = String(req?.query?.lang || '').toLowerCase();
    if (lang_data[query_lang]) return query_lang;

    const cookies = String(req?.headers?.cookie || '');
    const match = cookies.match(/(?:^|;\s*)fgd_lang=([a-z]{2})(?:;|$)/);
    const cookie_lang = match && match[1];
    if (cookie_lang && lang_data[cookie_lang]) return cookie_lang;

    const accept_language = String(req?.headers?.['accept-language'] || '');
    for (const part of accept_language.split(',')) {
        const code = part.trim().slice(0, 2).toLowerCase();
        if (lang_data[code]) return code;
    }

    return 'en';
}

const LANGUAGES = ['en', 'fr', 'es', 'pt', 'de', 'it', 'ru'];
const OG_LOCALES = {
    en: 'en_US',
    fr: 'fr_FR',
    es: 'es_ES',
    pt: 'pt_PT',
    de: 'de_DE',
    it: 'it_IT',
    ru: 'ru_RU',
};

function og_locale(lang) {
    return OG_LOCALES[lang] || OG_LOCALES.en;
}

function og_locale_alternates(lang) {
    return LANGUAGES.filter((code) => code !== lang)
        .map(
            (code) =>
                `<meta property="og:locale:alternate" content="${og_locale(code)}">`
        )
        .join('\n    ');
}

function lang_url(path, lang) {
    const normalized = path.startsWith('/') ? path : `/${path}`;
    const base = `${BASE_URL}${normalized}`;
    if (lang === 'en') return base;
    return `${base}${base.includes('?') ? '&' : '?'}lang=${lang}`;
}

function hreflang_html(path) {
    const links = LANGUAGES.map(
        (code) =>
            `<link rel="alternate" hreflang="${code}" href="${escape_html(
                lang_url(path, code)
            )}">`
    );
    links.push(
        `<link rel="alternate" hreflang="x-default" href="${escape_html(
            lang_url(path, 'en')
        )}">`
    );
    return links.join('\n    ');
}

function set_lang_headers(req, res, lang) {
    res.set('Content-Language', lang);
    res.set('Vary', 'Accept-Language, Cookie');

    const has_cookie = /(?:^|;\s*)fgd_lang=/.test(String(req.headers.cookie || ''));
    if (!has_cookie || req.query?.lang) {
        res.cookie('fgd_lang', lang, {
            path: '/',
            maxAge: 365 * 24 * 60 * 60 * 1000,
            sameSite: 'lax',
        });
    }
}

function faq_main_entity(lang) {
    const translations = lang_data[lang] || lang_data.en || {};
    const questions = [];

    for (let index = 1; index <= 3; index++) {
        const name = translations[`faq${index}Q`] || lang_data.en[`faq${index}Q`];
        const answer = translations[`faq${index}A`] || lang_data.en[`faq${index}A`];
        if (!name || !answer) continue;
        questions.push({
            '@type': 'Question',
            name: clean_description(name, 300),
            acceptedAnswer: {
                '@type': 'Answer',
                text: clean_description(answer, 1000),
            },
        });
    }

    return serialize_json_ld(questions);
}

function render_item_list_json_ld(rows, lang = 'en') {
    return serialize_json_ld(item_list_object(rows, lang));
}

function item_list_object(rows, lang = 'en') {
    const items = (rows || []).map((row, index) => {
        const id = clean_text(row.id, 120);
        return {
            '@type': 'ListItem',
            position: index + 1,
            name: clean_text(row.title, 300) || 'Free game',
            url: id ? lang_url(`/deal/${encodeURIComponent(id)}`, lang) : BASE_URL,
        };
    });

    return {
        '@type': 'ItemList',
        numberOfItems: items.length,
        itemListElement: items,
    };
}

function render_store_links(lang, current_path) {
    const links = [
        { path: '/free-games/steam', key: 'browseSteam', label: 'Steam' },
        { path: '/free-games/epic-games', key: 'browseEpic', label: 'Epic Games' },
        { path: '/free-games/gog', key: 'browseGog', label: 'GOG' },
        { path: '/free-games-this-week', key: 'browseThisWeek', label: 'This week' },
        {
            path: '/free-games/ending-soon',
            key: 'endingSoonTitle',
            label: 'Ending soon',
        },
    ];

    return links
        .map((link) => {
            const translated = translate(link.key, lang);
            const label = translated === link.key ? link.label : translated;
            const current = link.path === current_path ? ' aria-current="page"' : '';
            return `<a class="store-link" href="${escape_html(
                lang_url(link.path, lang)
            )}"${current}>${escape_html(label)}</a>`;
        })
        .join('');
}

function render_store_faq(lang) {
    const title = translate('storePageFaqTitle', lang);
    const questions = [];

    for (let index = 1; index <= 3; index++) {
        const question = translate(`storePageFaq${index}Q`, lang);
        const answer = translate(`storePageFaq${index}A`, lang);
        if (!question || question.startsWith('storePageFaq')) continue;
        if (!answer || answer.startsWith('storePageFaq')) continue;
        questions.push(
            `<div class="faq-item"><h3>${escape_html(question)}</h3><p>${escape_html(
                answer
            )}</p></div>`
        );
    }

    if (questions.length === 0) return '';
    return `<h2 class="section-title">${escape_html(
        title
    )}</h2><div class="faq-grid">${questions.join('')}</div>`;
}

function render_collection_json_ld({ lang, path, title, description, heading, rows }) {
    const canonical = lang_url(path, lang);
    const faq = [];

    for (let index = 1; index <= 3; index++) {
        const question = translate(`storePageFaq${index}Q`, lang);
        const answer = translate(`storePageFaq${index}A`, lang);
        if (!question || question.startsWith('storePageFaq')) continue;
        if (!answer || answer.startsWith('storePageFaq')) continue;
        faq.push({
            '@type': 'Question',
            name: clean_description(question, 300),
            acceptedAnswer: {
                '@type': 'Answer',
                text: clean_description(answer, 1000),
            },
        });
    }

    const graph = [
        {
            '@type': 'WebSite',
            '@id': `${BASE_URL}/#website`,
            url: `${BASE_URL}/`,
            name: 'Free Game Deals',
            inLanguage: lang,
            publisher: { '@id': `${BASE_URL}/#organization` },
        },
        {
            '@type': 'Organization',
            '@id': `${BASE_URL}/#organization`,
            name: 'Free Game Deals',
            url: `${BASE_URL}/`,
            logo: {
                '@type': 'ImageObject',
                url: `${BASE_URL}/favicon-512.png`,
                width: 512,
                height: 512,
            },
        },
        {
            '@type': 'CollectionPage',
            '@id': `${canonical}#webpage`,
            url: canonical,
            name: title,
            description,
            inLanguage: lang,
            isPartOf: { '@id': `${BASE_URL}/#website` },
            publisher: { '@id': `${BASE_URL}/#organization` },
            mainEntity: item_list_object(rows, lang),
        },
        {
            '@type': 'BreadcrumbList',
            itemListElement: [
                {
                    '@type': 'ListItem',
                    position: 1,
                    name: translate('homeLink', lang),
                    item: lang_url('/', lang),
                },
                {
                    '@type': 'ListItem',
                    position: 2,
                    name: heading,
                    item: canonical,
                },
            ],
        },
    ];

    if (faq.length > 0) {
        graph.push({ '@type': 'FAQPage', mainEntity: faq });
    }

    return serialize_json_ld({
        '@context': 'https://schema.org',
        '@graph': graph,
    });
}

function render_collection_page({
    lang = 'en',
    path,
    title_key,
    description_key,
    heading_key,
    intro_key,
    rows = [],
    archive = false,
    pagination = null,
}) {
    const title = translate(title_key, lang);
    const description = translate(description_key, lang);
    const heading = translate(heading_key, lang);
    const intro = translate(intro_key, lang);
    const json_ld = render_collection_json_ld({
        lang,
        path,
        title,
        description,
        heading,
        rows,
    });
    const archive_banner = archive
        ? `<div class="deal-status-banner archive-banner" role="note" data-i18n="archiveBanner">${escape_html(
              translate('archiveBanner', lang)
          )}</div>`
        : '';
    const pagination_html = pagination
        ? render_pagination({ ...pagination, lang })
        : '';

    let html = get_collection_template(lang)
        .replace(/__HEADING__/g, escape_html(heading))
        .replace('__INTRO__', escape_html(intro))
        .replace('__ARCHIVE_BANNER__', archive_banner)
        .replace('__GRID_CLASS__', archive ? 'archive-grid' : '')
        .replace('__STORE_LINKS__', render_store_links(lang, path))
        .replace(
            '__GAMES_HTML__',
            render_game_cards(
                rows,
                lang,
                archive ? 'archiveEmpty' : 'collectionEmpty',
                { archive }
            )
        )
        .replace('__PAGINATION_HTML__', pagination_html)
        .replace('__FAQ_HTML__', render_store_faq(lang))
        .replace('__JSON_LD__', json_ld);

    return apply_page_meta(html, {
        lang,
        path,
        title_key,
        description_key,
    });
}

function render_changelog_page({
    lang = 'en',
    entries = [],
    page = 1,
    total_pages = 1,
}) {
    const path = page > 1 ? `/changelog?page=${page}` : '/changelog';
    const heading = translate('changelogHeading', lang);
    const intro = translate('changelogIntro', lang);
    const empty = translate('changelogEmpty', lang);
    const updated_label = translate('changelogUpdatedLabel', lang);

    const entries_html =
        entries.length > 0
            ? entries
                  .map((entry) => {
                      const id = Number(entry.id) || 0;
                      const title = clean_text(entry.title, 160) || 'Update';
                      const version = clean_text(entry.version, 40);
                      const body = clamp_text(String(entry.body || ''), 5000);
                      let updated_text = '';
                      if (entry.updated_at) {
                          const date = new Date(entry.updated_at);
                          if (!Number.isNaN(date.getTime())) {
                              updated_text = date.toLocaleString(locale_for(lang), {
                                  dateStyle: 'medium',
                                  timeStyle: 'short',
                              });
                          }
                      }
                      return (
                          `<article class="changelog-entry" id="entry-${id}">` +
                          '<div class="changelog-entry-header">' +
                          `<div><h2>${escape_html(title)}</h2>` +
                          (version
                              ? `<span class="changelog-entry-version">${escape_html(
                                    version
                                )}</span>`
                              : '') +
                          '</div>' +
                          (updated_text
                              ? `<time class="changelog-entry-date">${escape_html(
                                    `${updated_label} ${updated_text}`
                                )}</time>`
                              : '') +
                          '</div>' +
                          `<p class="changelog-entry-body">${escape_html(body)}</p>` +
                          '</article>'
                      );
                  })
                  .join('')
            : `<p id="loading-text">${escape_html(empty)}</p>`;

    const pagination_html = render_pagination({
        page,
        total_pages,
        path_base: '/changelog',
        lang,
        aria_label_key: 'changelogHeading',
    });

    const canonical = lang_url(path, lang);
    const json_ld = serialize_json_ld({
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'WebSite',
                '@id': `${BASE_URL}/#website`,
                url: `${BASE_URL}/`,
                name: 'Free Game Deals',
                inLanguage: lang,
            },
            {
                '@type': 'CollectionPage',
                '@id': `${canonical}#webpage`,
                url: canonical,
                name: translate('changelogPageTitle', lang),
                description: translate('changelogMetaDescription', lang),
                inLanguage: lang,
                mainEntity: {
                    '@type': 'ItemList',
                    itemListElement: entries.map((entry, index) => ({
                        '@type': 'ListItem',
                        position: index + 1,
                        name: clean_text(entry.title, 160) || 'Update',
                        url: `${lang_url('/changelog', lang)}#entry-${Number(entry.id) || 0}`,
                    })),
                },
            },
            {
                '@type': 'BreadcrumbList',
                itemListElement: [
                    {
                        '@type': 'ListItem',
                        position: 1,
                        name: translate('homeLink', lang),
                        item: lang_url('/', lang),
                    },
                    {
                        '@type': 'ListItem',
                        position: 2,
                        name: heading,
                        item: lang_url('/changelog', lang),
                    },
                ],
            },
        ],
    });

    let html = load_template(CHANGELOG_TEMPLATE_PATH, lang)
        .replace(/__HEADING__/g, escape_html(heading))
        .replace('__INTRO__', escape_html(intro))
        .replace('__ENTRIES_HTML__', entries_html)
        .replace('__PAGINATION_HTML__', pagination_html)
        .replace('__JSON_LD__', json_ld);

    return apply_page_meta(html, {
        lang,
        path,
        title_key: 'changelogPageTitle',
        description_key: 'changelogMetaDescription',
    });
}

function render_not_found_page(lang = 'en', joke = '') {
    const fallback = translate('notFoundJokeFallback', lang);
    const joke_text = String(joke || fallback).trim() || fallback;
    const html = get_not_found_template(lang)
        .replace(/__JOKE_TEXT__/g, escape_html(joke_text))
        .replace(/<html lang="[^"]*"/, `<html lang="${lang}"`);

    return html;
}

function apply_page_meta(html, { lang, path, title_key, description_key }) {
    const translations = lang_data[lang] || lang_data.en || {};
    const raw_title = translations[title_key] || lang_data.en[title_key] || '';
    const title = raw_title.includes('Free Game Deals')
        ? raw_title
        : `${raw_title} — Free Game Deals`;
    const description =
        translations[description_key] || lang_data.en[description_key] || '';

    return html
        .replace(/<html lang="[^"]*"/, `<html lang="${lang}"`)
        .replace(/__PAGE_TITLE__/g, escape_html(title))
        .replace(/__META_DESCRIPTION__/g, escape_html(description))
        .replace(/__CANONICAL__/g, escape_html(lang_url(path, lang)))
        .replace(/__OG_LOCALE__/g, og_locale(lang))
        .replace(/__OG_LOCALE_ALTERNATES__/g, og_locale_alternates(lang))
        .replace(/__HREFLANG_HTML__/g, hreflang_html(path))
        .replace(/__LANG__/g, lang)
        .replace(/__FAQ_MAIN_ENTITY__/g, faq_main_entity(lang));
}

const template_cache = new Map();

function load_template(file_path, lang = 'en') {
    const key = `${file_path}:${lang}`;
    if (!template_cache.has(key)) {
        template_cache.set(
            key,
            fill_i18n(
                fs.readFileSync(file_path, 'utf8').replace(/__BASE_URL__/g, BASE_URL),
                lang
            )
        );
    }
    return template_cache.get(key);
}

function get_index_template(lang = 'en') {
    return load_template(INDEX_HTML_PATH, lang);
}

function get_index_html(games_html, lang = 'en', rows = [], ending_soon_html = '') {
    return get_index_template(lang)
        .replace('__ENDING_SOON_SECTION__', ending_soon_html)
        .replace('__GAMES_HTML__', games_html)
        .replace('__ITEM_LIST_JSON_LD__', render_item_list_json_ld(rows, lang));
}

function get_stats_html(lang = 'en') {
    return load_template(STATS_HTML_PATH, lang);
}

function get_dashboard_html(lang = 'en') {
    return load_template(DASHBOARD_HTML_PATH, lang);
}

function get_admin_changelog_html(lang = 'en') {
    return load_template(ADMIN_CHANGELOG_HTML_PATH, lang);
}

function get_deal_template(lang = 'en') {
    return load_template(DEAL_TEMPLATE_PATH, lang);
}

function get_collection_template(lang = 'en') {
    return load_template(COLLECTION_TEMPLATE_PATH, lang);
}

function get_not_found_template(lang = 'en') {
    return load_template(NOT_FOUND_TEMPLATE_PATH, lang);
}

module.exports = {
    escape_xml,
    escape_html,
    store_badge_html,
    parse_deal_date,
    format_date_text,
    format_unix_text,
    clamp_text,
    deal_type_fallback_key,
    deal_type_fallback_label,
    deal_is_active,
    render_related_cards,
    render_deal_page,
    render_game_cards,
    render_ending_soon_section,
    render_pagination,
    render_changelog_page,
    render_not_found_page,
    fill_i18n,
    get_request_lang,
    set_lang_headers,
    lang_url,
    hreflang_html,
    og_locale,
    og_locale_alternates,
    apply_page_meta,
    render_item_list_json_ld,
    render_collection_page,
    LANGUAGES,
    get_index_html,
    get_stats_html,
    get_dashboard_html,
    get_admin_changelog_html,
    get_deal_template,
    get_not_found_template,
};
