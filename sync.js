// ═══════════════════════════════════════════════════════════════════
// sync.js — Cross-tab sync + page-scoped render dispatcher
// Uses BroadcastChannel (primary) + storage event (fallback)
// ═══════════════════════════════════════════════════════════════════

const Sync = (() => {
  const CHANNEL_NAME = 'ppp_sync';
  let _channel = null;
  let _handlers = {};

  // ── Init BroadcastChannel ─────────────────────────────────────
  function init() {
    try {
      _channel = new BroadcastChannel(CHANNEL_NAME);
      _channel.onmessage = (e) => _handle(e.data);
    } catch(e) {
      // BroadcastChannel not supported — fall back to storage events
      window.addEventListener('storage', (e) => {
        if (e.key !== CHANNEL_NAME) return;
        try { _handle(JSON.parse(e.newValue)); } catch(_) {}
      });
    }

    // Listen for Store changes and auto-render active page
    Store.on('events',        () => _onStoreChange('events'));
    Store.on('works',         () => _onStoreChange('works'));
    Store.on('birthdays',     () => _onStoreChange('birthdays'));
    Store.on('anniversaries', () => _onStoreChange('anniversaries'));
  }

  // ── Handle incoming message ───────────────────────────────────
  function _handle(msg) {
    if (!msg || !msg.type) return;
    (_handlers[msg.type] || []).forEach(fn => { try { fn(msg); } catch(e) {} });
    (_handlers['*'] || []).forEach(fn => { try { fn(msg); } catch(e) {} });
  }

  // ── Store change → trigger page render ───────────────────────
  let _renderScheduled = false;
  function _onStoreChange(dataType) {
    if (_renderScheduled) return;
    _renderScheduled = true;
    requestAnimationFrame(() => {
      _renderScheduled = false;
      _renderActivePage(dataType);
    });
  }

  // ── Render only the active page ───────────────────────────────
  function _renderActivePage(dataType) {
    const page = Store.get('currentPage') || 'home';
    try {
      if (page === 'home'     && typeof renderHome     === 'function') renderHome();
      if (page === 'calendar' && typeof renderCalendar === 'function') renderCalendar();
      if (page === 'works'    && typeof renderWorks    === 'function') renderWorks();
      if (page === 'admin'    && typeof renderAdmin    === 'function') renderAdmin();
      // Birthday banners always update
      if ((dataType === 'birthdays' || dataType === 'anniversaries') && typeof renderBirthdayBanners === 'function') {
        renderBirthdayBanners();
      }
    } catch(e) { console.warn('Sync render error:', e); }
  }

  // ── Public API ────────────────────────────────────────────────
  return {
    init,

    // Dispatch event to all tabs + current tab
    dispatch(type, detail = {}) {
      const msg = { type, ...detail, _ts: Date.now() };
      // Current tab via CustomEvent
      window.dispatchEvent(new CustomEvent('ppp:' + type, { detail: msg }));
      // Other tabs via BroadcastChannel
      try {
        if (_channel) _channel.postMessage(msg);
        else localStorage.setItem(CHANNEL_NAME, JSON.stringify(msg));
      } catch(e) {}
      // Trigger local render
      _handle(msg);
    },

    // Subscribe to event type
    on(type, fn) {
      if (!_handlers[type]) _handlers[type] = [];
      _handlers[type].push(fn);
      return () => { _handlers[type] = _handlers[type].filter(f => f !== fn); };
    },

    // Force render current page
    renderCurrentPage() { _renderActivePage('all'); },
  };
})();

// ── Auto-refresh timer (replaces scheduleAutoRefresh) ─────────────
// Fires every 5 min only when tab is visible and cache is stale
let _refreshTimer = null;
function scheduleAutoRefresh() {
  clearInterval(_refreshTimer);
  const jitter = Math.random() * 5000;
  _refreshTimer = setInterval(() => {
    if (document.hidden) return;
    if (!Cache.isFresh(LC.TS_EV) && !_fetchingAll) {
      loadAllData(false).catch(() => {});
    }
  }, CACHE_TTL_MS + jitter);

  // Midnight reset
  _scheduleMidnightTimer();
  if (typeof _scheduleEventStartTimers === 'function') _scheduleEventStartTimers();
}

// ── Page visibility: resume fetch when tab becomes visible ────────
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !Cache.isFresh(LC.TS_EV)) {
    loadAllData(false).catch(() => {});
  }
});

// ── Init on load ─────────────────────────────────────────────────
Sync.init();
