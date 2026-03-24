// ═══════════════════════════════════════════════════════════════════
// api.js — Fetch engine + read/write operations
// Rules: never fetch in loop, cache-first, fingerprint dedup
// ═══════════════════════════════════════════════════════════════════

// ── Fetch flags (dedup guard) ─────────────────────────────────────
let _fetchingAll    = false;
let _fetchingEvents = false;
let _fetchingBdays  = false;
let _fetchingAnnivs = false;
let _fetchingWorks  = false;

// ── Low-level fetch with timeout + abort ─────────────────────────
async function fetchWithTimeout(url, timeoutMs = FETCH_TIMEOUT_MS) {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      cache: 'no-store',
      headers: { 'Accept': 'application/json' }
    });
    clearTimeout(tid);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  } catch(e) {
    clearTimeout(tid);
    throw e;
  }
}

// ── Retry with backoff ────────────────────────────────────────────
async function apiGetWithRetry(action, retryIndex = 0) {
  try {
    const url = `${API_URL}?action=${encodeURIComponent(action)}&t=${Date.now()}`;
    return await fetchWithTimeout(url);
  } catch(e) {
    if (retryIndex < RETRY_DELAYS.length) {
      await new Promise(r => setTimeout(r, RETRY_DELAYS[retryIndex]));
      return apiGetWithRetry(action, retryIndex + 1);
    }
    throw e;
  }
}

// ── Static JSON (GitHub Pages primary, GAS fallback) ─────────────
async function fetchStaticJSON(dataType) {
  const actionMap = { events: 'getEvents', works: 'getWorks', birthdays: 'getBirthdays', anniversaries: 'getAnniversaries', all: 'getAll' };
  const action = actionMap[dataType] || ('get' + dataType[0].toUpperCase() + dataType.slice(1));
  const useGASonly = (JSON_BASE_URL === API_URL);
  if (useGASonly) {
    return fetchWithTimeout(`${API_URL}?action=${encodeURIComponent(action)}&t=${Date.now()}`);
  }
  const t = Math.floor(Date.now() / 60000);
  try {
    return await fetchWithTimeout(`${JSON_BASE_URL}/${dataType}.json?t=${t}`);
  } catch(e) {
    return fetchWithTimeout(`${API_URL}?action=${encodeURIComponent(action)}&t=${Date.now()}`);
  }
}

// ── Admin write: POST to GAS ──────────────────────────────────────
async function apiPost(body) {
  const adminPass = (() => { try { return sessionStorage.getItem('pppAdminPass') || ''; } catch(e) { return ''; } })();
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, adminPass }),
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

// ── _fp: fingerprint for change detection ────────────────────────
function _fp(arr) { return arr.length + '|' + (arr[0]?.__backendId || arr[0]?.id || ''); }

// ── processEvents: stamp _isPast, _daysUntil ─────────────────────
function processEvents(raw) {
  const todayStr = _todayInBKK ? _todayInBKK() : new Date().toISOString().slice(0, 10);
  const nowMs = Date.now();
  return raw.map(ev => {
    if (!ev.dateStart) return { ...ev, _isPast: false, _daysUntil: null };
    let isPast = false;
    if (ev.dateStart < todayStr) {
      isPast = true;
    } else if (ev.dateStart === todayStr && ev.startTime) {
      const target = _parseEventTarget ? _parseEventTarget(ev.dateStart, ev.startTime) : null;
      isPast = target && !isNaN(target.getTime()) && nowMs >= target.getTime();
    }
    const daysUntil = Math.round((new Date(ev.dateStart + 'T00:00:00') - new Date(todayStr + 'T00:00:00')) / 86400000);
    return { ...ev, _isPast: isPast, _daysUntil: daysUntil };
  });
}

// ── Main loader: fetch all in parallel, update Store ─────────────
async function loadAllData(force = false) {
  if (_fetchingAll) return;
  const events = Store.get('events');
  const works  = Store.get('works');
  if (!force && Cache.isFresh(LC.TS_EV) && Cache.isFresh(LC.TS_WK) && events.length > 0 && works.length > 0) return;

  _fetchingAll = true;
  try {
    const t = Math.floor(Date.now() / 60000);
    const base = JSON_BASE_URL;
    const [evRes, wkRes, bdRes, anRes] = await Promise.all([
      fetchWithTimeout(`${base}/events.json?t=${t}`).catch(() => null),
      fetchWithTimeout(`${base}/works.json?t=${t}`).catch(() => null),
      fetchWithTimeout(`${base}/birthdays.json?t=${t}`).catch(() => null),
      fetchWithTimeout(`${base}/anniversaries.json?t=${t}`).catch(() => null),
    ]);

    let dataChanged = false;
    const prevEvFP = _fp(events);
    const prevWkFP = _fp(works);

    // Events
    const evData = evRes ? (evRes.events || evRes) : null;
    if (Array.isArray(evData) && evData.length) {
      const processed = processEvents(evData);
      if (_fp(processed) !== prevEvFP) dataChanged = true;
      Cache.set(LC.EVENTS, processed);
      Cache.setTS(LC.TS_EV);
      Store.batch({ events: processed, apiLoaded: true });
    }

    // Works
    const wkData = wkRes ? (wkRes.works || wkRes) : null;
    if (Array.isArray(wkData) && wkData.length) {
      const wk = typeof _ensureWorksBackendId === 'function' ? _ensureWorksBackendId(wkData) : wkData;
      if (_fp(wk) !== prevWkFP) dataChanged = true;
      Cache.set(LC.WORKS, wk);
      Cache.setTS(LC.TS_WK);
      Store.batch({ works: wk, worksLoaded: true });
    }

    // Birthdays
    const bdData = bdRes ? (bdRes.birthdays || bdRes) : null;
    if (Array.isArray(bdData)) {
      const bdays = bdData.map(r => ({
        __backendId: r.id || '',
        artist_name:    r.artist_name    || '',
        birthday_month: parseInt(r.birthday_month) || 0,
        birthday_day:   parseInt(r.birthday_day)   || 0,
        color: r.color || '#6b7280',
      }));
      Cache.set(LC.BDAYS, bdays);
      Cache.setTS(LC.TS_BD);
      Store.set('birthdays', bdays);
    }

    // Anniversaries
    const anData = anRes ? (anRes.anniversaries || anRes) : null;
    if (Array.isArray(anData)) {
      const annivs = anData.map(r => ({
        __backendId:       r.id || '',
        anniversary_name:  r.anniversary_name  || '',
        anniversary_month: parseInt(r.anniversary_month) || 0,
        anniversary_day:   parseInt(r.anniversary_day)   || 0,
        anniversary_year:  r.anniversary_year ? parseInt(r.anniversary_year) : null,
        color: r.color || '#a855f7',
      }));
      Cache.set(LC.ANNIVS, annivs);
      Cache.setTS(LC.TS_AN);
      Store.set('anniversaries', annivs);
    }

    if (typeof hideConnectionError === 'function') hideConnectionError();

    if (dataChanged || force) {
      Sync.dispatch('dataChanged', { type: 'all' });
    }
    if (typeof _scheduleEventStartTimers === 'function') _scheduleEventStartTimers();

  } catch(e) {
    console.warn('Bulk fetch failed, falling back to GAS:', e.message);
    await Promise.all([
      loadEventsFromGAS(force),
      loadBirthdaysFromGAS(force),
      loadAnniversariesFromGAS(force),
      loadWorksFromGAS(force),
    ]).catch(() => {});
  } finally {
    _fetchingAll = false;
  }
}

// ── GAS fallback loaders ──────────────────────────────────────────
async function loadEventsFromGAS(force = false) {
  if (!force && Cache.isFresh(LC.TS_EV) && Store.get('events').length > 0) return;
  if (!force && !RateLimit.allow('events')) return;
  if (_fetchingEvents) return;
  _fetchingEvents = true;
  try {
    const data = await apiGetWithRetry('getEvents');
    if (data?.status === 'ok') {
      const processed = processEvents(data.events || []);
      Cache.set(LC.EVENTS, processed);
      Cache.setTS(LC.TS_EV);
      Store.batch({ events: processed, apiLoaded: true });
      if (typeof hideConnectionError === 'function') hideConnectionError();
      Sync.dispatch('dataChanged', { type: 'events' });
      if (typeof _scheduleEventStartTimers === 'function') _scheduleEventStartTimers();
    }
  } catch(e) {
    console.warn('Events GAS load failed:', e.message);
    const stale = Cache.get(LC.EVENTS);
    if (stale?.length && Store.get('events').length === 0) {
      Store.batch({ events: stale, apiLoaded: true });
      if (typeof showStaleWarning === 'function') showStaleWarning();
    } else if (Store.get('events').length === 0) {
      if (typeof showConnectionError === 'function') showConnectionError();
    }
  } finally { _fetchingEvents = false; }
}

async function loadBirthdaysFromGAS(force = false) {
  if (!force && Cache.isFresh(LC.TS_BD) && Store.get('birthdays').length > 0) return;
  if (!force && !RateLimit.allow('bdays')) return;
  if (_fetchingBdays) return;
  _fetchingBdays = true;
  try {
    const data = await apiGetWithRetry('getBirthdays');
    if (data?.status === 'ok') {
      const bdays = (data.birthdays || []).map(r => ({
        __backendId: r.id || '', artist_name: r.artist_name || '',
        birthday_month: parseInt(r.birthday_month) || 0,
        birthday_day:   parseInt(r.birthday_day)   || 0,
        color: r.color || '#6b7280',
      }));
      Cache.set(LC.BDAYS, bdays); Cache.setTS(LC.TS_BD);
      Store.set('birthdays', bdays);
      Sync.dispatch('dataChanged', { type: 'birthdays' });
    }
  } catch(e) { console.warn('Birthdays GAS load failed:', e.message); }
  finally { _fetchingBdays = false; }
}

async function loadAnniversariesFromGAS(force = false) {
  if (!force && Cache.isFresh(LC.TS_AN) && Store.get('anniversaries').length > 0) return;
  if (!force && !RateLimit.allow('annivs')) return;
  if (_fetchingAnnivs) return;
  _fetchingAnnivs = true;
  try {
    const data = await apiGetWithRetry('getAnniversaries');
    if (data?.status === 'ok') {
      const annivs = (data.anniversaries || []).map(r => ({
        __backendId: r.id || '', anniversary_name: r.anniversary_name || '',
        anniversary_month: parseInt(r.anniversary_month) || 0,
        anniversary_day:   parseInt(r.anniversary_day)   || 0,
        anniversary_year:  r.anniversary_year ? parseInt(r.anniversary_year) : null,
        color: r.color || '#a855f7',
      }));
      Cache.set(LC.ANNIVS, annivs); Cache.setTS(LC.TS_AN);
      Store.set('anniversaries', annivs);
      Sync.dispatch('dataChanged', { type: 'anniversaries' });
    }
  } catch(e) { console.warn('Anniversaries GAS load failed:', e.message); }
  finally { _fetchingAnnivs = false; }
}

async function loadWorksFromGAS(force = false) {
  if (!force && Cache.isFresh(LC.TS_WK) && Store.get('works').length > 0) return;
  if (!force && !RateLimit.allow('works')) return;
  if (_fetchingWorks) return;
  _fetchingWorks = true;
  try {
    const t = Math.floor(Date.now() / 60000);
    let data;
    try {
      data = await fetchWithTimeout(`${JSON_BASE_URL}/works.json?t=${t}`);
      data = data.works || data;
    } catch(e) {
      const res = await apiGetWithRetry('getWorks');
      data = res.works || res;
    }
    if (Array.isArray(data) && data.length) {
      const wk = typeof _ensureWorksBackendId === 'function' ? _ensureWorksBackendId(data) : data;
      Cache.set(LC.WORKS, wk); Cache.setTS(LC.TS_WK);
      Store.batch({ works: wk, worksLoaded: true });
      Sync.dispatch('dataChanged', { type: 'works' });
    }
  } catch(e) { console.warn('Works GAS load failed:', e.message); }
  finally { _fetchingWorks = false; }
}

// ── Admin write operations (optimistic update → Store → GAS) ─────
async function createEventInSheets(data) {
  const res = await apiPost({ action: 'createEvent', event: data });
  if (res.status !== 'ok') throw new Error(res.message || 'Create failed');
  // Optimistic: add to store immediately with temp id
  const newEv = processEvents([{ ...data, __backendId: res.id || String(Date.now()), id: res.id }])[0];
  Store.addItem('events', newEv);
  Cache.set(LC.EVENTS, Store.get('events'));
  Sync.dispatch('dataChanged', { type: 'events', action: 'create', id: res.id });
  return res.id;
}

async function updateEventInSheets(id, data) {
  const res = await apiPost({ action: 'updateEvent', id, event: data });
  if (res.status !== 'ok') throw new Error(res.message || 'Update failed');
  // Optimistic update
  const patch = processEvents([{ ...data, __backendId: id }])[0];
  Store.updateItem('events', id, patch);
  Cache.set(LC.EVENTS, Store.get('events'));
  Sync.dispatch('dataChanged', { type: 'events', action: 'update', id });
}

async function deleteEventInSheets(id, rowNumber) {
  let status = 'not_found';
  if (id) {
    const res = await apiPost({ action: 'deleteEvent', id });
    if (res.status === 'ok') status = 'ok';
    else if (res.message?.toLowerCase().includes('not found')) status = 'not_found';
  }
  if (status !== 'ok' && rowNumber) {
    const res = await apiPost({ action: 'deleteEventByRow', row: rowNumber });
    if (res.status === 'ok') status = 'ok';
    else throw new Error('Delete by row failed: ' + (res.message || 'unknown'));
  }
  if (status === 'ok') {
    Store.removeItem('events', id);
    Cache.set(LC.EVENTS, Store.get('events'));
    Sync.dispatch('dataChanged', { type: 'events', action: 'delete', id });
  }
  return { status };
}

async function createBirthdayInSheets(data) {
  const res = await apiPost({ action: 'createBirthday', birthday: data });
  if (res.status !== 'ok') throw new Error(res.message || 'Create failed');
  await loadBirthdaysFromGAS(true);
}
async function deleteBirthdayInSheets(id) {
  const res = await apiPost({ action: 'deleteBirthday', id });
  if (res.status !== 'ok') throw new Error(res.message || 'Delete failed');
  Store.removeItem('birthdays', id);
  Sync.dispatch('dataChanged', { type: 'birthdays', action: 'delete', id });
}
async function createAnniversaryInSheets(data) {
  const res = await apiPost({ action: 'createAnniversary', anniversary: data });
  if (res.status !== 'ok') throw new Error(res.message || 'Create failed');
  await loadAnniversariesFromGAS(true);
}
async function deleteAnniversaryInSheets(id) {
  const res = await apiPost({ action: 'deleteAnniversary', id });
  if (res.status !== 'ok') throw new Error(res.message || 'Delete failed');
  Store.removeItem('anniversaries', id);
  Sync.dispatch('dataChanged', { type: 'anniversaries', action: 'delete', id });
}

// ── Cache hydration (startup) ─────────────────────────────────────
function hydrateFromCache() {
  const ev = Cache.get(LC.EVENTS);
  if (ev?.length) {
    Store.batch({ events: ev, apiLoaded: true });
  }
  const wk = Cache.get(LC.WORKS);
  if (wk?.length) {
    const w = typeof _ensureWorksBackendId === 'function' ? _ensureWorksBackendId(wk) : wk;
    Store.batch({ works: w, worksLoaded: true });
  }
  const bd = Cache.get(LC.BDAYS);
  if (bd?.length) Store.set('birthdays', bd);
  const an = Cache.get(LC.ANNIVS);
  if (an?.length) Store.set('anniversaries', an);
  return !!(ev?.length);
}

// ── Legacy aliases for backward compatibility ─────────────────────
const _fetchAllData          = loadAllData;
const loadEventsFromSheets   = loadEventsFromGAS;
const loadBirthdaysFromSheets    = loadBirthdaysFromGAS;
const loadAnniversariesFromSheets = loadAnniversariesFromGAS;
const loadWorksFromSheets    = loadWorksFromGAS;
const _fastHydrateFromCache  = hydrateFromCache;
