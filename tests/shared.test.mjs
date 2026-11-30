// Shared store (contract §14): styles with fallback, ref counted subscriptions, registry callWS failure paths, plan cache, page clock.
// Run: node --test tests/shared.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../card/src/14-shared.js', import.meta.url), 'utf8');
const T = { now: Date.UTC(2026, 10, 24, 10, 0, 0, 0), timers: [], seq: 0 };
class FDate extends Date {
  constructor(...a) { if (a.length) super(...a); else super(T.now); }
  static now() { return T.now; }
}
// manual timers: advance(ms) runs due timers in order
const timers = {
  setTimeout(fn, ms) { const id = ++T.seq; T.timers.push({ id, at: T.now + ms, fn }); return id; },
  clearTimeout(id) { T.timers = T.timers.filter(t => t.id !== id); },
};
function advance(ms) {
  const end = T.now + ms;
  for (;;) {
    const next = T.timers.filter(t => t.at <= end).sort((a, b) => a.at - b.at)[0];
    if (!next) break;
    T.timers = T.timers.filter(t => t !== next);
    T.now = Math.max(T.now, next.at);
    next.fn();
  }
  T.now = end;
}
// values built inside the vm context have another realm's prototypes
const deq = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

const docListeners = {};
const doc = {
  hidden: false,
  createElement: tag => ({ tag, textContent: '' }),
  addEventListener: (n, f) => { docListeners[n] = f; },
  removeEventListener: n => { delete docListeners[n]; },
};
const calls = { stable: 0, key: 0, build: 0 };
let logs = [];
let font = 0;
let sheets = 0;
function makeCtx(extra = {}) {
  return {
    console: { debug: (...a) => logs.push(a.join(' ')) }, Promise, Date: FDate, ...timers, document: doc, CSS_TEXT: '.x{color:red}',
    injectFont: () => { font++; },
    CSSStyleSheet: class { constructor() { sheets++; } replaceSync(c) { this.css = c; } },
    stableKey: v => { calls.stable++; return JSON.stringify(v); },
    registryKey: (h, n, c) => { calls.key++; return 'k' + Object.keys(h.entities || {}).join(',') + n + c; },
    buildPlan: (h, ex, cfg) => { calls.build++; return { v: 2, degraded: ex.degraded, provisional: h.prov || [] }; },
    ...extra,
  };
}
function load(extra) {
  const ctx = makeCtx(extra);
  return vm.runInNewContext(`${src}\n({ Shared, sharedLog })`, ctx);
}
let Shared, sharedLog;
beforeEach(() => {
  T.now = Date.UTC(2026, 10, 24, 10, 0, 0, 0); T.timers = [];
  for (const k of Object.keys(docListeners)) delete docListeners[k];
  doc.hidden = false;
  Object.assign(calls, { stable: 0, key: 0, build: 0 }); logs = []; font = 0; sheets = 0;
  ({ Shared, sharedLog } = load());
});

const shadow = (adopt = true) => {
  const r = { children: [], insertBefore(el) { this.children.unshift(el); }, get firstChild() { return this.children[0] || null; } };
  if (adopt) r.adoptedStyleSheets = [];
  return r;
};

test('styles: five roots adopt one shared sheet, idempotent per root', () => {
  const roots = [1, 2, 3, 4, 5].map(() => shadow());
  roots.forEach(r => { Shared.styles(r); Shared.styles(r); });
  assert.equal(sheets, 1);
  for (const r of roots) { assert.equal(r.adoptedStyleSheets.length, 1); assert.equal(r.adoptedStyleSheets[0].css, '.x{color:red}'); assert.equal(r.children.length, 0); }
  assert.equal(roots[0].adoptedStyleSheets[0], roots[4].adoptedStyleSheets[0]);
});

test('styles: without adoptedStyleSheets each root gets one <style> with the cached CSS', () => {
  const noApi = load({ CSSStyleSheet: undefined }).Shared;
  const a = shadow(false), b = shadow(false);
  noApi.styles(a); noApi.styles(a); noApi.styles(b);
  assert.equal(a.children.length, 1);
  assert.equal(a.children[0].tag, 'style');
  assert.equal(a.children[0].textContent, '.x{color:red}');
  assert.equal(b.children.length, 1);
  // a root of an engine that has CSSStyleSheet but no adoptedStyleSheets property falls back too
  const c = shadow(false);
  Shared.styles(c);
  assert.equal(c.children.length, 1);
});

test('font: injected once per document', () => {
  Shared.font(); Shared.font(); Shared.font();
  assert.equal(font, 1);
});

function conn() {
  const c = { subs: [], unsubbed: 0, fail: false, listeners: {},
    subscribeMessage(cb, msg) {
      if (c.fail) return Promise.reject(new Error('down'));
      const s = { cb, msg }; c.subs.push(s);
      return Promise.resolve(() => { c.unsubbed++; });
    },
    addEventListener(n, f) { c.listeners[n] = f; }, removeEventListener(n) { delete c.listeners[n]; } };
  return c;
}

test('forecast: five cards open one subscription, all get the data, the last one closes it', async () => {
  const connection = conn(), hass = { connection };
  const got = [[], [], [], [], []];
  const offs = got.map((g, i) => Shared.forecast(hass, 'weather.home', 'hourly', f => g.push(f)));
  await flush();
  assert.equal(connection.subs.length, 1);
  deq(connection.subs[0].msg, { type: 'weather/subscribe_forecast', entity_id: 'weather.home', forecast_type: 'hourly' });
  connection.subs[0].cb({ forecast: [{ t: 1 }] });
  got.forEach(g => deq(g, [[{ t: 1 }]]));
  // a late card gets the last value at once and opens nothing
  const late = []; const offLate = Shared.forecast(hass, 'weather.home', 'hourly', f => late.push(f));
  deq(late, [[{ t: 1 }]]);
  assert.equal(connection.subs.length, 1);
  // daily is its own subscription
  Shared.forecast(hass, 'weather.home', 'daily', () => {});
  await flush();
  assert.equal(connection.subs.length, 2);
  offs.forEach(o => o());
  await flush();
  assert.equal(connection.unsubbed, 0);
  offLate(); offLate();
  await flush();
  assert.equal(connection.unsubbed, 1);
  // after the last card left a new card subscribes again
  Shared.forecast(hass, 'weather.home', 'hourly', () => {});
  await flush();
  assert.equal(connection.subs.length, 3);
});

test('a throwing callback does not stop the others', async () => {
  const connection = conn(), hass = { connection }, ok = [];
  Shared.todo(hass, 'todo.list', () => { throw new Error('boom'); });
  Shared.todo(hass, 'todo.list', i => ok.push(i));
  await flush();
  assert.equal(connection.subs.length, 1);
  assert.equal(connection.subs[0].msg.type, 'todo/item/subscribe');
  connection.subs[0].cb({ items: [1] });
  deq(ok, [[1]]);
});

test('a subscription that failed to start is retried on the connection ready event', async () => {
  const connection = conn(); connection.fail = true;
  const hass = { connection }, got = [];
  Shared.todo(hass, 'todo.list', i => got.push(i));
  await flush();
  assert.equal(connection.subs.length, 0);
  connection.fail = false;
  connection.listeners.ready();
  await flush();
  assert.equal(connection.subs.length, 1);
  connection.subs[0].cb({ items: ['a'] });
  deq(got, [['a']]);
  assert.equal(logs.length, 1);
});

test('no connection: no throw, the unsubscribe works', () => {
  const off = Shared.forecast({}, 'weather.home', 'daily', () => {});
  off();
});

function wsHass(impl) {
  const h = { calls: [], callWS(m) { h.calls.push(m.type); return impl(m); }, entities: { 'light.a': { labels: [] } } };
  return h;
}

test('extras: five concurrent cards make one call per command, then the 60 s cache holds', async () => {
  const hass = wsHass(m => Promise.resolve([m.type]));
  const rs = await Promise.all([1, 2, 3, 4, 5].map(() => Shared.extras(hass)));
  deq(hass.calls.sort(), ['config/label_registry/list', 'energy/get_prefs']);
  deq(rs[0], { labels: ['config/label_registry/list'], energy: ['energy/get_prefs'], display: null, degraded: [] });
  assert.equal(Shared.peekExtras(), rs[0]);
  assert.ok(rs.every(r => r === rs[0]));
  advance(59000);
  await Shared.extras(hass);
  assert.equal(hass.calls.length, 2);
  advance(2000);
  await Shared.extras(hass);
  assert.equal(hass.calls.length, 4);
});

test('extras: list_for_display only when a display entry lacks labels', async () => {
  const hass = wsHass(m => Promise.resolve({}));
  hass.entities = { 'light.a': { labels: [] }, 'light.b': {} };
  const r = await Shared.extras(hass);
  assert.ok(hass.calls.includes('config/entity_registry/list_for_display'));
  deq(r.display, {});
});

test('extras: unauthorized gives null results and degraded, never throws, never retries', async () => {
  const hass = wsHass(() => Promise.reject({ code: 'unauthorized' }));
  hass.entities = { 'light.a': {} };
  const r = await Shared.extras(hass);
  deq(r, { labels: null, energy: null, display: null, degraded: ['labels', 'energy', 'display'] });
  advance(120000);
  await Shared.extras(hass);
  assert.equal(hass.calls.length, 3);
  assert.equal(logs.length, 3);   // once per source
});

test('extras: connection_lost is retried once per page load, then left alone', async () => {
  const hass = wsHass(() => Promise.reject({ code: 'connection_lost' }));
  const r = await Shared.extras(hass);
  deq(r.degraded, ['labels', 'energy']);
  assert.equal(hass.calls.length, 2);
  await Shared.extras(hass);
  assert.equal(hass.calls.length, 2, 'the failure is cached for 60 s');
  advance(61000);
  await Shared.extras(hass);
  assert.equal(hass.calls.length, 4, 'one retry');
  advance(61000);
  await Shared.extras(hass);
  advance(61000);
  const last = await Shared.extras(hass);
  assert.equal(hass.calls.length, 4, 'no second retry');
  deq(last.degraded, ['labels', 'energy']);
});

test('extras: a command that never answers times out after 5 s', async () => {
  const hass = wsHass(() => new Promise(() => {}));
  let done = null;
  Shared.extras(hass).then(r => { done = r; });
  advance(4900); await flush();
  assert.equal(done, null);
  advance(200); await flush();
  deq(done, { labels: null, energy: null, display: null, degraded: ['labels', 'energy'] });
  assert.equal(T.timers.length, 0);
});

test('extras: a partial failure keeps the other result', async () => {
  const hass = wsHass(m => m.type === 'energy/get_prefs' ? Promise.reject({ code: 'unauthorized' }) : Promise.resolve([{ label_id: 'x' }]));
  const r = await Shared.extras(hass);
  deq(r, { labels: [{ label_id: 'x' }], energy: null, display: null, degraded: ['energy'] });
});

test('seedExtras: the strategy results serve peekExtras and the cache, a failed source is not retried more than once', async () => {
  const seeded = { labels: [{ label_id: 'a' }], energy: null, display: null, degraded: ['energy'] };
  Shared.seedExtras(seeded);
  deq(Shared.peekExtras(), seeded);
  const hass = wsHass(() => Promise.reject({ code: 'connection_lost' }));
  const r = await Shared.extras(hass);
  assert.equal(hass.calls.length, 0);
  deq(r.labels, [{ label_id: 'a' }]);
  advance(61000);
  await Shared.extras(hass);
  assert.equal(hass.calls.length, 2, 'after the window: the seeded labels refresh, the failed energy gets its one retry');
  assert.ok(!hass.calls.includes('config/entity_registry/list_for_display'));
});

test('plan: a new hass object with the same registries reuses the plan, the registry is hashed on every call (no identity shortcut)', () => {
  const entities = { 'light.a': { labels: [] } }, devices = {}, areas = {}, floors = {};
  const mk = () => ({ entities, devices, areas, floors, states: {} });
  const cfg = { include: [] };
  const p1 = Shared.plan(mk(), cfg);
  const p2 = Shared.plan(mk(), cfg);
  assert.equal(p1, p2);
  assert.equal(calls.build, 1);
  assert.equal(calls.key, 2);
  // other config: own plan
  const p3 = Shared.plan(mk(), { include: ['x'] });
  assert.notEqual(p3, p1);
  assert.equal(calls.build, 2);
  assert.equal(Shared.plan(mk(), cfg), p1);
});

test('plan: an in-place registry change under the same object identities builds a new plan', () => {
  const h = { entities: { 'light.a': {} }, devices: {}, areas: {}, floors: {}, states: {} };
  const p1 = Shared.plan(h, {});
  h.entities['light.b'] = {};          // same objects, changed content: the fingerprint must decide
  const p2 = Shared.plan(h, {});
  assert.notEqual(p2, p1);
  assert.equal(calls.build, 2);
});

test('plan: new object identities with an equal fingerprint reuse the plan', () => {
  const mk = () => ({ entities: { 'light.a': {} }, devices: {}, areas: {}, floors: {}, states: {} });
  const p1 = Shared.plan(mk(), {});
  assert.equal(Shared.plan(mk(), {}), p1);
  assert.equal(calls.build, 1);
  assert.equal(calls.key, 2);
});

test('plan: a changed registry builds a new plan and calls onPlan', () => {
  const a = { entities: { 'light.a': {} }, devices: {}, areas: {}, floors: {}, states: {} };
  const b = { ...a, entities: { 'light.a': {}, 'light.b': {} } };
  let n = 0;
  const off = Shared.onPlan(() => n++);
  const p1 = Shared.plan(a, {});
  assert.equal(n, 0);
  const p2 = Shared.plan(b, {});
  assert.notEqual(p1, p2);
  assert.equal(n, 1);
  off();
  Shared.plan({ ...b, entities: { 'light.c': {} } }, {});
  assert.equal(n, 1);
});

test('plan: new extras replace the plan and announce it once', async () => {
  const hass = wsHass(() => Promise.resolve([]));
  hass.devices = {}; hass.areas = {}; hass.floors = {}; hass.states = {};
  const first = Shared.plan(hass, {});
  let n = 0;
  Shared.onPlan(() => n++);
  await Shared.extras(hass);
  assert.equal(n, 1);
  const second = Shared.plan(hass, {});
  assert.notEqual(second, first);
  assert.equal(n, 1, 'building for the new extras is not a second announcement');
  assert.equal(Shared.plan(hass, {}), second);
});

test('plan: a provisional entity that becomes available drops the cached plan', () => {
  const offline = { state: 'unavailable', attributes: {} };
  const base = { entities: { 'light.a': {} }, devices: {}, areas: {}, floors: {}, prov: ['light.a'] };
  const p1 = Shared.plan({ ...base, states: { 'light.a': offline } }, {});
  assert.equal(Shared.plan({ ...base, states: { 'light.a': { ...offline } } }, {}), p1, 'still unavailable');
  assert.equal(calls.build, 1);
  const p2 = Shared.plan({ ...base, states: { 'light.a': { state: 'on', attributes: { friendly_name: 'A' } } } }, {});
  assert.notEqual(p2, p1);
  assert.equal(calls.build, 2);
});

test('plan: never throws, returns the last plan or null', () => {
  const S = load({ buildPlan: () => { throw new Error('bad'); } }).Shared;
  assert.equal(S.plan({ entities: {} }, {}), null);
  assert.equal(S.plan(null, {}), null);
  let fail = false;
  const S2 = load({ buildPlan: () => { if (fail) throw new Error('bad'); return { v: 2 }; } }).Shared;
  const p = S2.plan({ entities: { a: {} } }, {});
  fail = true;
  assert.equal(S2.plan({ entities: { b: {} } }, {}), p);
});

test('calendar: one fetch per calendar and window for 60 s, concurrent callers share it', async () => {
  const urls = [];
  const hass = { callApi: (m, u) => { urls.push(u); return Promise.resolve([{ summary: 'x' }]); } };
  const from = new Date(T.now), to = new Date(T.now + 86400000);
  const rs = await Promise.all([1, 2, 3].map(() => Shared.calendar(hass, 'calendar.a', from, to)));
  assert.equal(urls.length, 1);
  assert.match(urls[0], /^calendars\/calendar\.a\?start=.+&end=/);
  deq(rs[2], [{ summary: 'x' }]);
  await Shared.calendar(hass, 'calendar.b', from, to);
  assert.equal(urls.length, 2);
  advance(61000);
  await Shared.calendar(hass, 'calendar.a', from, to);
  assert.equal(urls.length, 3);
});

test('calendar: a failed fetch resolves with the last good events and is not cached', async () => {
  let ok = true, n = 0;
  const hass = { callApi: () => { n++; return ok ? Promise.resolve([{ summary: 'x' }]) : Promise.reject(new Error('x')); } };
  const from = new Date(T.now), to = new Date(T.now + 1000);
  await Shared.calendar(hass, 'calendar.a', from, to);
  ok = false; advance(61000);
  deq(await Shared.calendar(hass, 'calendar.a', from, to), [{ summary: 'x' }]);
  deq(await Shared.calendar(hass, 'calendar.a', from, to), [{ summary: 'x' }]);
  assert.equal(n, 3);
  deq(await Shared.calendar(hass, 'calendar.zz', from, to), []);
});

test('clock: one timer for all callbacks, a tick every second, minuteChanged on the full minute', () => {
  T.now = Date.UTC(2026, 10, 24, 10, 0, 58, 300);
  const a = [], b = [];
  const offA = Shared.clock((d, m) => a.push([d.getUTCSeconds(), m]));
  const offB = Shared.clock((d, m) => b.push(m));
  assert.equal(T.timers.length, 1);
  advance(3000);
  deq(a.map(x => x[0]), [59, 0, 1]);
  deq(a.map(x => x[1]), [false, true, false]);
  assert.equal(b.length, 3);
  offA();
  advance(1000);
  assert.equal(a.length, 3);
  assert.equal(b.length, 4);
  offB();
  assert.equal(T.timers.length, 0);
  assert.equal(docListeners.visibilitychange, undefined);
});

test('clock: paused while hidden, catches up on show, a long gap counts as a minute change', () => {
  const got = [];
  Shared.clock((d, m) => got.push(m));
  advance(2100);
  assert.equal(got.length, 2);
  doc.hidden = true; docListeners.visibilitychange();
  assert.equal(T.timers.length, 0);
  advance(300000);
  assert.equal(got.length, 2);
  doc.hidden = false; docListeners.visibilitychange();
  assert.equal(got.length, 3);
  assert.equal(got[2], true);
  assert.equal(T.timers.length, 1);
  // the system clock jumped 90 s forward without a hidden phase
  T.now += 89000; advance(500);
  assert.equal(got[got.length - 1], true);
});

test('_reset clears caches, subscriptions and the clock', async () => {
  const hass = wsHass(() => Promise.resolve([]));
  await Shared.extras(hass);
  Shared.clock(() => {});
  Shared.styles(shadow());
  Shared._reset();
  assert.equal(Shared.peekExtras(), null);
  assert.equal(T.timers.length, 0);
  await Shared.extras(hass);
  assert.equal(hass.calls.length, 4);
  sharedLog('a', 'x'); sharedLog('a', 'y');
  assert.equal(logs.length, 1);
});

test('plan: a card with no strategy asks for the energy prefs once and replans with the answer', async () => {
  const prefs = { energy_sources: [{ type: 'grid' }] };
  const hass = Object.assign(wsHass(m => Promise.resolve(m.type === 'energy/get_prefs' ? prefs : [])), { devices: {}, areas: {}, floors: {}, states: {} });
  let n = 0;
  const off = Shared.onPlan(() => n++);
  Shared.plan(hass, {});
  Shared.plan(hass, {});
  await flush();
  deq(hass.calls.sort(), ['config/label_registry/list', 'energy/get_prefs']);
  assert.equal(n, 1, 'the arriving extras announce a new plan');
  assert.equal(Shared.peekExtras().energy, prefs);
  Shared.plan(hass, {});
  assert.equal(hass.calls.length, 2, 'asked once per page');
  off();
});
