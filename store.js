// ═══════════════════════════════════════════════════════════════════
// store.js — Central State Store (reactive, SPA-style)
// All pages read ONLY from Store. Never from global variables.
// ═══════════════════════════════════════════════════════════════════

const Store = (() => {
  // ── Private state ─────────────────────────────────────────────
  const _state = {
    events:        [],
    works:         [],
    birthdays:     [],
    anniversaries: [],
    // UI state
    currentPage:    'home',
    homeFilter:     'all',
    homeSearch:     '',
    calMonth:       new Date().getMonth(),
    calYear:        new Date().getFullYear(),
    calSelectedDate: null,
    calFilter:      'all',
    worksTab:       'all',
    worksArtist:    'all',
    worksYear:      'all',
    isAdmin:        false,
    // Load state
    apiLoaded:      false,
    worksLoaded:    false,
    // Version for change detection
    version:        0,
    lastUpdate:     0,
  };

  // ── Subscribers (per key) ─────────────────────────────────────
  const _subs = {};

  function _notify(key, val, prev) {
    (_subs[key] || []).forEach(fn => { try { fn(val, prev); } catch(e) {} });
    (_subs['*']  || []).forEach(fn => { try { fn(key, val, prev); } catch(e) {} });
  }

  // ── Public API ────────────────────────────────────────────────
  return {
    // Get a value
    get(key) { return _state[key]; },

    // Set a value and notify subscribers
    set(key, val) {
      const prev = _state[key];
      if (prev === val) return;
      _state[key] = val;
      _state.version++;
      _state.lastUpdate = Date.now();
      _notify(key, val, prev);
    },

    // Batch set — only one notification round at end
    batch(obj) {
      const changed = [];
      for (const [key, val] of Object.entries(obj)) {
        const prev = _state[key];
        if (prev === val) continue;
        _state[key] = val;
        changed.push([key, val, prev]);
      }
      if (!changed.length) return;
      _state.version++;
      _state.lastUpdate = Date.now();
      changed.forEach(([k, v, p]) => _notify(k, v, p));
    },

    // Subscribe to changes on a specific key (or '*' for all)
    on(key, fn) {
      if (!_subs[key]) _subs[key] = [];
      _subs[key].push(fn);
      return () => { _subs[key] = _subs[key].filter(f => f !== fn); }; // unsubscribe
    },

    // Add a single item to an array key — triggers notification
    addItem(key, item) {
      const arr = [...(_state[key] || []), item];
      this.set(key, arr);
    },

    // Update a single item in array by id/__backendId
    updateItem(key, id, patch) {
      const arr = (_state[key] || []).map(item => {
        const itemId = item.__backendId || item.id || item.rowNumber;
        return (String(itemId) === String(id)) ? { ...item, ...patch } : item;
      });
      this.set(key, arr);
    },

    // Remove a single item from array by id
    removeItem(key, id) {
      const arr = (_state[key] || []).filter(item => {
        const itemId = item.__backendId || item.id || item.rowNumber;
        return String(itemId) !== String(id);
      });
      this.set(key, arr);
    },

    // Snapshot for debugging
    snapshot() { return { ..._state }; },
  };
})();

// ── Expose legacy globals so existing code doesn't break ──────────
// These proxy into Store so both old and new code work together
Object.defineProperty(window, 'allEvents', {
  get() { return Store.get('events'); },
  set(v) { Store.set('events', v); },
  configurable: true,
});
Object.defineProperty(window, 'allWorks', {
  get() { return Store.get('works'); },
  set(v) { Store.set('works', v); },
  configurable: true,
});
Object.defineProperty(window, 'allBirthdays', {
  get() { return Store.get('birthdays'); },
  set(v) { Store.set('birthdays', v); },
  configurable: true,
});
Object.defineProperty(window, 'allAnniversaries', {
  get() { return Store.get('anniversaries'); },
  set(v) { Store.set('anniversaries', v); },
  configurable: true,
});
Object.defineProperty(window, 'isAdmin', {
  get() { return Store.get('isAdmin'); },
  set(v) { Store.set('isAdmin', v); },
  configurable: true,
});
Object.defineProperty(window, 'currentPage', {
  get() { return Store.get('currentPage'); },
  set(v) { Store.set('currentPage', v); },
  configurable: true,
});
Object.defineProperty(window, 'apiLoaded', {
  get() { return Store.get('apiLoaded'); },
  set(v) { Store.set('apiLoaded', v); },
  configurable: true,
});
Object.defineProperty(window, 'worksLoaded', {
  get() { return Store.get('worksLoaded'); },
  set(v) { Store.set('worksLoaded', v); },
  configurable: true,
});
