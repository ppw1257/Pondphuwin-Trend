// ═══════════════════════════════════════════════════════════════════
// cache.js — Two-layer cache (L1 memory + L2 localStorage)
// Rules: cache-first, version-aware, TTL-based, never fetch in loop
// ═══════════════════════════════════════════════════════════════════

// ── L1: In-memory cache (current session, instant) ────────────────
const MemCache = {
  _store: {},
  get(key) {
    const e = this._store[key];
    return (e && Date.now() < e.exp) ? e.val : null;
  },
  set(key, val, ttlMs = CACHE_TTL_MS) {
    this._store[key] = { val, exp: Date.now() + ttlMs };
  },
  del(key)   { delete this._store[key]; },
  clear()    { this._store = {}; },
  has(key)   { return this.get(key) !== null; },
};

// ── L2: localStorage cache (persists across sessions) ─────────────
const DiskCache = {
  get(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch(e) {
      try { localStorage.removeItem(key); } catch(_) {}
      return null;
    }
  },
  set(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch(e) {
      // QuotaExceededError — evict oldest ppp_ keys and retry
      try {
        const keys = Object.keys(localStorage).filter(k => k.startsWith('ppp_v'));
        keys.sort((a, b) => (localStorage.getItem(a) || '').length - (localStorage.getItem(b) || '').length);
        if (keys.length) localStorage.removeItem(keys[0]);
        localStorage.setItem(key, JSON.stringify(data));
      } catch(e2) {}
    }
  },
  del(key)   { try { localStorage.removeItem(key); } catch(e) {} },
  getTS(key) { return parseInt(this.get(key) || '0'); },
  setTS(key) { this.set(key, Date.now()); },
};

// ── Unified Cache API (used by api.js) ────────────────────────────
const Cache = {
  // Read: L1 first, fall back to L2
  get(key) {
    return MemCache.get(key) || DiskCache.get(key);
  },

  // Write: both layers
  set(key, data) {
    MemCache.set(key, data);
    DiskCache.set(key, data);
  },

  // Timestamps
  getTS(key) {
    const mem = MemCache.get('ts_' + key);
    if (mem) return mem;
    return DiskCache.getTS(key);
  },
  setTS(key) {
    const now = Date.now();
    MemCache.set('ts_' + key, now, CACHE_TTL_MS);
    DiskCache.set(key, now);
  },

  // Is cache fresh (within TTL)?
  isFresh(tsKey) {
    const memKey = tsKey.replace(CACHE_VERSION + '_ts_', '');
    if (MemCache.has(memKey)) return true;
    const ts = DiskCache.getTS(tsKey);
    return ts > 0 && (Date.now() - ts) < CACHE_TTL_MS;
  },

  // Delete one key from both layers
  del(key) {
    MemCache.del(key);
    DiskCache.del(key);
  },

  // Wipe all ppp_ data (used on version bump / force refresh)
  clearAll() {
    MemCache.clear();
    Object.values(LC).forEach(k => DiskCache.del(k));
    // Also clear any old version keys
    try {
      Object.keys(localStorage)
        .filter(k => k.startsWith('ppp_v'))
        .forEach(k => DiskCache.del(k));
    } catch(e) {}
  },

  // Remove stale version keys (old CACHE_VERSION)
  evictOldVersions() {
    try {
      Object.keys(localStorage)
        .filter(k => k.startsWith('ppp_v') && !k.startsWith(CACHE_VERSION))
        .forEach(k => DiskCache.del(k));
    } catch(e) {}
  },
};

// ── Rate limiter — prevents API spam ─────────────────────────────
const RateLimit = {
  _calls: {},
  allow(key, windowMs = CACHE_TTL_MS) {
    const now = Date.now();
    const last = this._calls[key] || 0;
    if (now - last < windowMs) return false;
    this._calls[key] = now;
    return true;
  },
  reset(key) { delete this._calls[key]; },
};

// Run once on load
Cache.evictOldVersions();
