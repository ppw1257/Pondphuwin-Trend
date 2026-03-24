// ═══════════════════════════════════════════════════════════════════
// config.js — PondPhuwinPermpoon Schedule
// Single source of truth for all constants & configuration
// ═══════════════════════════════════════════════════════════════════

// ── API ENDPOINTS ─────────────────────────────────────────────────
const APPS_SCRIPT_ADMIN_URL = 'https://script.google.com/macros/s/AKfycbwOqV8FAzHRl4jlNTebwOqzm5Si34J8IEW8UijV2grusYeF7TcilC9Lp5E40d-1cwf5/exec';
const JSON_BASE_URL         = 'https://ppw1257.github.io/pppfam/data';
const API_URL               = APPS_SCRIPT_ADMIN_URL;

// ── SECURITY ──────────────────────────────────────────────────────
const PANEL_KEY       = 'pppsecret';
const ADMIN_PASS_HASH = '5a4a4ec01a7430993f869b5d756c6fdf1aa376f81026d3aba6576554789eaa2d';
const SESS_KEY        = 'pppAdminSess';
const PANL_FLAG       = 'pppPanelKey';

// ── CACHE ─────────────────────────────────────────────────────────
const CACHE_VERSION    = 'ppp_v15';
const CACHE_TTL_MS     = 5 * 60 * 1000;
const CACHE_MAX_AGE_MS = 168 * 60 * 60 * 1000;

// ── PERFORMANCE ───────────────────────────────────────────────────
const FETCH_TIMEOUT_MS = 6000;
const RETRY_DELAYS     = [1000, 3000, 6000];
const DEBOUNCE_RENDER  = 16;
const DEBOUNCE_RESIZE  = 200;
const SKELETON_COUNT   = 4;
const PAGE_SIZE        = 20;
const IMG_OBSERVER_OPTS = { rootMargin: '200px 0px', threshold: 0 };

// ── CACHE KEYS ────────────────────────────────────────────────────
const LC = {
  EVENTS : CACHE_VERSION + '_events',
  BDAYS  : CACHE_VERSION + '_bdays',
  ANNIVS : CACHE_VERSION + '_annivs',
  WORKS  : CACHE_VERSION + '_works',
  TS_EV  : CACHE_VERSION + '_ts_events',
  TS_BD  : CACHE_VERSION + '_ts_bdays',
  TS_AN  : CACHE_VERSION + '_ts_annivs',
  TS_WK  : CACHE_VERSION + '_ts_works',
};

// ── ARTIST COLORS ─────────────────────────────────────────────────
const ARTIST_COLORS = {
  Pond:            '#f4845f',
  Phuwin:          '#8fa3b1',
  Permpoon:        '#5fad8e',
  PondPhuwin:      '#b09be0',
  PondPermpoon:    '#7bafd4',
  PhuwinPermpoon:  '#e08fa0',
  All:             '#e08fb5',
};
