// ---------- shared store: one per page (contract §14) ----------
// Styles, font, registry callWS results with their failure paths, plan cache, ref counted subscriptions, page clock.
// Needs at call time (not at load time): stableKey, registryKey, buildPlan (11-registry, 13-household), injectFont, CSS_TEXT.

const SH_TTL = 60000;       // registry and calendar cache
const SH_TIMEOUT = 5000;    // a callWS that never answers (wshang)
const SH_CMDS = { labels: 'config/label_registry/list', energy: 'energy/get_prefs', display: 'config/entity_registry/list_for_display' };
const SH_NOENT = {};        // WeakMap key for a hass without registries
const SH_NOEXTRAS = { labels: null, energy: null, display: null, degraded: [] };

const SH = {};              // all page state, rebuilt by Shared._reset()

function shInit() {
  if (SH.clockTimer != null) clearTimeout(SH.clockTimer);
  if (SH.clockCbs && SH.clockCbs.size && typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('visibilitychange', SH.onVis);
  Object.assign(SH, {
    sheet: null, roots: new WeakSet(), fontDone: false, logged: new Set(),
    ws: { labels: shWs(), energy: shWs(), display: shWs() }, last: null,
    plans: new WeakMap(), fps: new Map(), byCfg: new Map(), planCbs: new Set(),
    subs: new Map(), cal: new Map(),
    clockCbs: new Set(), clockTimer: null, clockLast: 0, onVis: null,
  });
}
function shWs() { return { at: 0, value: null, fails: 0, failed: false, promise: null }; }

// the debug log of a failure path: once per source and page
function sharedLog(source, err) {
  if (SH.logged.has(source)) return;
  SH.logged.add(source);
  try { console.debug('[grafit] ' + source + ':', err && (err.code || err.message) || err); } catch (e) { /* no console */ }
}

function shCall(fn, what, ...args) {
  try { fn(...args); } catch (e) { sharedLog(what, e); }
}

// the command's promise, rejected after ms; the timer never outlives the answer
function shTimeout(hass, msg, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject({ code: 'timeout', message: 'no answer in ' + ms + ' ms' }), ms);
    let p;
    try { p = Promise.resolve(hass.callWS(msg)); } catch (e) { p = Promise.reject(e); }
    p.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

// one request per command per page: in-flight shared, 60 s cache (failures too), at most one retry per page load
function shWsGet(hass, key) {
  const c = SH.ws[key];
  if (c.promise) return c.promise;
  if (c.at && Date.now() - c.at < SH_TTL) return Promise.resolve(c);
  if (c.fails >= 2) return Promise.resolve(c);
  c.promise = shTimeout(hass, { type: SH_CMDS[key] }, SH_TIMEOUT).then(v => {
    c.value = v == null ? null : v; c.failed = v == null;
  }, e => {
    c.value = null; c.failed = true;
    c.fails += e && e.code === 'unauthorized' ? 2 : 1;   // a permission answer does not change within a page load
    sharedLog(key, e);
  }).then(() => { c.at = Date.now(); c.promise = null; return c; });
  return c.promise;
}

// only when display entries lack `labels` (probe: they carry it, so this is the degraded path)
function shNeedsDisplay(hass) {
  const all = hass && hass.entities ? Object.values(hass.entities) : [];
  return all.length > 0 && all.some(e => !e || !('labels' in e));
}

function shSetLast(next) {
  const prev = SH.last;
  if (prev && ['labels', 'energy', 'display'].every(k => prev[k] === next[k]) && prev.degraded.join() === next.degraded.join()) return prev;
  SH.last = next;
  SH.planCbs.forEach(cb => shCall(cb, 'onPlan'));
  return next;
}

function shFresh(entry, hass) {
  for (const [id, saved] of entry.prov) {
    const cur = hass.states && hass.states[id];
    if (cur !== saved && cur && cur.state !== 'unavailable' && cur.state !== 'unknown') return false;
  }
  return true;
}

function shSub(hass, key, msg, pick, cb) {
  let e = SH.subs.get(key);
  if (!e) SH.subs.set(key, e = { cbs: new Set(), unsub: null, value: undefined, live: true });
  e.cbs.add(cb);
  e.hass = hass;
  if (e.value !== undefined) shCall(cb, key, e.value);
  if (!e.unsub) shSubStart(e, msg, pick);
  return () => {
    if (!e.cbs.delete(cb) || e.cbs.size) return;
    e.live = false;
    if (SH.subs.get(key) === e) SH.subs.delete(key);
    if (e.unsub) e.unsub.then(u => typeof u === 'function' && u(), () => {});
  };
}

// the websocket library resubscribes after a reconnect on its own; a start that failed (connection down) waits for 'ready'
function shSubStart(e, msg, pick) {
  const conn = e.hass && e.hass.connection;
  if (!conn || !conn.subscribeMessage) return;
  const handler = m => { e.value = pick(m); e.cbs.forEach(f => shCall(f, 'sub', e.value)); };
  e.unsub = Promise.resolve().then(() => conn.subscribeMessage(handler, msg)).catch(err => {
    e.unsub = null;
    sharedLog(msg.type, err);
    if (!conn.addEventListener) return;
    const retry = () => {
      if (conn.removeEventListener) conn.removeEventListener('ready', retry);
      if (e.live && !e.unsub) shSubStart(e, msg, pick);
    };
    conn.addEventListener('ready', retry);
  });
}

function shTick() {
  SH.clockTimer = null;
  const now = new Date(), prev = SH.clockLast;
  const minuteChanged = !prev || now.getTime() - prev > 70000 || Math.floor(now.getTime() / 60000) !== Math.floor(prev / 60000);
  SH.clockLast = now.getTime();
  SH.clockCbs.forEach(cb => shCall(cb, 'clock', now, minuteChanged));
  shArm();
}
// next tick on the next full second, so the minute change lands on :00 and drift or a sleep re-aligns by itself
function shArm() {
  if (SH.clockTimer != null || !SH.clockCbs.size || (typeof document !== 'undefined' && document.hidden)) return;
  SH.clockTimer = setTimeout(shTick, 1000 - (Date.now() % 1000) + 5);
}

const Shared = {
  styles(shadowRoot) {
    if (!shadowRoot || SH.roots.has(shadowRoot)) return;
    SH.roots.add(shadowRoot);
    const css = typeof CSS_TEXT === 'string' ? CSS_TEXT : '';
    if (typeof CSSStyleSheet !== 'undefined' && CSSStyleSheet.prototype.replaceSync && 'adoptedStyleSheets' in shadowRoot) {
      try {
        if (!SH.sheet) { SH.sheet = new CSSStyleSheet(); SH.sheet.replaceSync(css); }
        shadowRoot.adoptedStyleSheets = [...shadowRoot.adoptedStyleSheets, SH.sheet];
        return;
      } catch (e) { sharedLog('styles', e); SH.sheet = null; }
    }
    const s = document.createElement('style');
    s.textContent = css;
    shadowRoot.insertBefore(s, shadowRoot.firstChild);
  },

  font() {
    if (SH.fontDone) return;
    SH.fontDone = true;
    if (typeof injectFont === 'function') shCall(injectFont, 'font');
  },

  extras(hass) {
    const keys = ['labels', 'energy'].concat(shNeedsDisplay(hass) ? ['display'] : []);
    return Promise.all(keys.map(k => shWsGet(hass, k))).then(() => {
      const v = k => SH.ws[k].value;
      return shSetLast({ labels: v('labels'), energy: v('energy'), display: v('display'), degraded: keys.filter(k => SH.ws[k].failed) });
    });
  },
  peekExtras() { return SH.last; },
  // the strategy's prefetched results: a null source that is listed as degraded counts as one failed attempt
  seedExtras(extras) {
    if (!extras) return;
    const now = Date.now(), deg = extras.degraded || [];
    for (const k of Object.keys(SH_CMDS)) {
      const c = SH.ws[k];
      if (extras[k] != null) Object.assign(c, { value: extras[k], failed: false, at: now });
      else if (deg.indexOf(k) >= 0) Object.assign(c, { value: null, failed: true, at: now, fails: Math.max(c.fails, 1) });
    }
    shSetLast({ labels: extras.labels == null ? null : extras.labels, energy: extras.energy == null ? null : extras.energy,
      display: extras.display == null ? null : extras.display, degraded: deg.slice() });
  },

  plan(hass, planCfg, extras = Shared.peekExtras()) {
    let cfgKey = '';
    try {
      // a card without a strategy never fetched the energy prefs: the first plan asks once, the answer replans through onPlan
      if (arguments.length < 3 && !SH.last && !SH.ws.energy.promise && !SH.ws.energy.at && hass && typeof hass.callWS === 'function') {
        Shared.extras(hass).catch(e => sharedLog('extras', e));
      }
      extras = extras || SH_NOEXTRAS;
      cfgKey = stableKey(planCfg);
      const labelCount = extras.labels ? extras.labels.length : 0, slot = cfgKey + '|' + labelCount;
      const root = hass.entities || SH_NOENT;
      let per = SH.plans.get(root);
      if (!per) SH.plans.set(root, per = new Map());
      // no identity shortcut (contract §5.4): the probe could not prove identity changes on a registry change
      let e;
      const fp = registryKey(hass, labelCount, cfgKey) + '|' + labelCount;
      e = SH.fps.get(fp);
      if (e && e.extras === extras && shFresh(e, hass)) {
        Object.assign(e, { devices: hass.devices, areas: hass.areas, floors: hass.floors });
        per.set(slot, e);
        return e.plan;
      }
      const plan = buildPlan(hass, extras, planCfg);
      const prov = new Map();
      for (const id of (plan && plan.provisional) || []) prov.set(id, hass.states && hass.states[id]);
      e = { extras, devices: hass.devices, areas: hass.areas, floors: hass.floors, plan, prov };
      per.set(slot, e);
      SH.fps.set(fp, e);
      if (SH.fps.size > 16) SH.fps.delete(SH.fps.keys().next().value);
      const prev = SH.byCfg.get(cfgKey);
      SH.byCfg.set(cfgKey, { plan, extras });
      // the registry changed under the same extras: tell the views (a replan for new extras was announced by shSetLast)
      if (prev && prev.extras === extras && prev.plan !== plan) SH.planCbs.forEach(cb => shCall(cb, 'onPlan'));
      return plan;
    } catch (err) {
      sharedLog('plan', err);
      const last = SH.byCfg.get(cfgKey);
      return last ? last.plan : null;
    }
  },
  onPlan(cb) {
    SH.planCbs.add(cb);
    return () => { SH.planCbs.delete(cb); };
  },

  forecast(hass, entityId, type, cb) {
    return shSub(hass, 'forecast|' + entityId + '|' + type, { type: 'weather/subscribe_forecast', entity_id: entityId, forecast_type: type },
      m => (m && m.forecast) || [], cb);
  },
  todo(hass, entityId, cb) {
    return shSub(hass, 'todo|' + entityId, { type: 'todo/item/subscribe', entity_id: entityId }, m => (m && m.items) || [], cb);
  },
  // a failed fetch resolves with the last good events of that window, else []; failures are not cached
  calendar(hass, entityId, from, to) {
    const key = entityId + '|' + from.toISOString() + '|' + to.toISOString(), now = Date.now();
    for (const [k, c] of SH.cal) if (!c.promise && now - c.at >= SH_TTL && k !== key) SH.cal.delete(k);
    let c = SH.cal.get(key);
    if (c && (c.promise || now - c.at < SH_TTL)) return c.promise || Promise.resolve(c.events);
    if (!c) SH.cal.set(key, c = { at: 0, events: [], promise: null });
    const q = '?start=' + encodeURIComponent(from.toISOString()) + '&end=' + encodeURIComponent(to.toISOString());
    c.promise = Promise.resolve().then(() => hass.callApi('GET', 'calendars/' + entityId + q)).then(ev => {
      c.events = Array.isArray(ev) ? ev : []; c.at = Date.now();
    }, err => { sharedLog('calendar', err); }).then(() => { c.promise = null; return c.events; });
    return c.promise;
  },

  clock(cb) {
    if (!SH.clockCbs.size && typeof document !== 'undefined' && document.addEventListener) {
      SH.onVis = () => {
        if (document.hidden) { if (SH.clockTimer != null) clearTimeout(SH.clockTimer); SH.clockTimer = null; }
        else if (SH.clockCbs.size && SH.clockTimer == null) shTick();   // catch up at once
      };
      document.addEventListener('visibilitychange', SH.onVis);
    }
    if (!SH.clockCbs.size) SH.clockLast = Date.now();
    SH.clockCbs.add(cb);
    shArm();
    return () => {
      SH.clockCbs.delete(cb);
      if (SH.clockCbs.size) return;
      if (SH.clockTimer != null) clearTimeout(SH.clockTimer);
      SH.clockTimer = null;
      if (typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('visibilitychange', SH.onVis);
    };
  },

  _reset() { shInit(); },
};
shInit();
