// The demo world: every view and phase renders from it, nothing private reaches the screen, nothing real is called,
// and the switch resets every cache. The whole card (all of card/src) runs in a vm with browser stubs.
// Run: node --test tests/demo.test.mjs
import { test } from 'node:test';
import strict from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const assert = strict;
const dir = new URL('../card/src/', import.meta.url);
const src = readdirSync(dir).filter(f => f.endsWith('.js')).sort().map(f => {
  const s = readFileSync(new URL(f, dir), 'utf8');
  return f === '90-element.js' ? s.slice(0, s.indexOf('function injectFont')) : s; // the font loader needs import.meta
}).join('\n');

// ----- browser stubs: one location and storage the tests steer, timers that are counted instead of run -----
const store = {}, timers = new Set(), created = [];
let timerId = 0;
const ctx = vm.createContext({
  console, URL, URLSearchParams, Promise,
  location: { search: '' },
  localStorage: { getItem: k => (k in store ? store[k] : null) },
  document: { getElementById: () => null, createElement: tag => { created.push(tag); return { getContext: () => ({ measureText: t => ({ width: String(t).length * 9 }) }) }; } },
  window: { customCards: [], addEventListener() {}, removeEventListener() {} },
  HTMLElement: class { querySelectorAll() { return []; } },
  customElements: { get: () => undefined, define() {} },
  setTimeout: () => 0, clearTimeout() {},
  setInterval: () => { timers.add(++timerId); return timerId; },
  clearInterval: id => { timers.delete(id); },
  requestAnimationFrame: () => 0,
});
vm.runInContext(src, ctx);
const run = code => vm.runInContext(code, ctx);
const { GrafitCard, DEMO_CONFIG } = run('({ GrafitCard, DEMO_CONFIG })');
// a real configuration with these names: they must never reach the screen while demo is on
const REAL_CONFIG = { weather: 'weather.real_a', calendars: [{ entity: 'calendar.real_a', name: 'RealSentinel' }], lights: [{ entity: 'light.real_a', name: 'RealSentinelLicht' }], media_player: 'media_player.real_a' };
const PRIVATE_MARKERS = ['RealSentinel', 'real_a'];

const settle = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };
const demoOff = () => { vm.runInContext('Shared._reset()', ctx); ctx.location.search = ''; for (const k in store) delete store[k]; };
const days = [1, 2, 3].map(() => 0);

// the real hass of the spec: nothing in it may ever be called in demo
const realCalls = [];
const boom = name => () => { realCalls.push(name); throw new Error(`real ${name} called`); };
const throwing = (states = {}) => ({ states, callService: boom('callService'), callApi: boom('callApi'), callWS: boom('callWS'), connection: { subscribeMessage: boom('subscribeMessage') } });

// a card with a real configuration (the sentinel names) and a real hass
const newCard = (real, config = REAL_CONFIG) => { const c = new GrafitCard(); c.setConfig(config); c.hass = real; return c; };
const prime = async c => {
  await c.fetchCalendars();
  c.subscribeWeather();
  await settle();
};

// everything a view puts on the screen, regions and layers together
const VIEWS = { jetzt: 'viewJetzt', musik: 'viewMusik', wetter: 'viewWetter', nacht: 'viewNacht' };
const screen = (c, view) => {
  c.view = view;
  const nav = view === 'nacht' ? 'jetzt' : view;
  // like render(): only Jetzt takes the phase
  const regions = { head: c.header(nav), ...c[VIEWS[view]](view === 'jetzt' ? c.phase() : undefined), ov: c.overlayHtml(), toast: c.toastHtml() };
  return Object.values(regions).join('\n');
};

// what a person can see or load: the text, title and alt, every src, href and style url (not data-* and class names, nobody reads those)
const visible = html => {
  const attrs = [...html.matchAll(/\s(?:title|alt|src|href)="([^"]*)"/g)].map(m => m[1]);
  for (const m of html.matchAll(/\sstyle="([^"]*)"/g)) for (const u of m[1].matchAll(/url\(([^)]*)\)/g)) attrs.push(u[1]); // custom property names like --accent are no text
  return `${html.replace(/<[^>]*>/g, ' ')}\n${attrs.join('\n')}`;
};
const markerRe = m => new RegExp(m, 'i');
const leaks = html => Array.from(PRIVATE_MARKERS).filter(m => markerRe(m).test(visible(html)));

// demo on through the URL; `ph` pins the phase like the tools do (the world itself follows the clock)
const withDemo = (ph = null) => {
  demoOff();
  ctx.location.search = '?grafit-demo';
  const c = newCard(throwing());
  if (ph) c.phase = () => ph;
  return c;
};

// ----- the tests -----

test('the world renders every view in every phase without throwing and shows no empty views', async () => {
  for (const ph of ['morgen', 'tag', 'abend', 'nacht']) {
    const c = withDemo(ph);
    await prime(c);
    for (const view of Object.keys(VIEWS)) {
      const html = screen(c, view);
      assert.ok(html.length > 400, `${ph}/${view} rendered something`);
      assert.doesNotMatch(html, /undefined|NaN|\[object/, `${ph}/${view}`);
      // the world fills the slots each view is about, so none of them shows its empty look
      const must = { wetter: /Windböen|Starkregen/i, musik: /Gute Musik|Küstenwelle|Hafenfunk/ }[view];
      if (must) assert.match(html, must, `${ph}/${view} content`);
    }
  }
});

test('every dialog renders: event, weather day and weather warning', async () => {
  const c = withDemo(); await prime(c);
  const shown = [];
  const day = run('dayStart(new Date())');
  const e = c.agenda(day)[0];
  c.open = m => shown.push(JSON.stringify(m));   // the two details open through the sheet frame
  c.evOpen(`${e.src}|${run('evId')(e)}`);
  c.wtDayOpen(day.getTime());
  const w = c.warnings(new Date());
  assert.ok(w.length >= 1, 'the world carries warnings');
  c.wtOpen(w[0].id); shown.push(c.overlayHtml());
  for (const html of shown) assert.ok(html.length > 100);
  assert.deepEqual(leaks(shown.join('\n')), []);
});

test('nothing private reaches the screen: text, title, alt, src, href and style stay clean', async () => {
  for (const ph of ['morgen', 'tag', 'abend', 'nacht']) {
    const c = withDemo(ph); await prime(c);
    for (const view of Object.keys(VIEWS)) { const l = leaks(screen(c, view)); assert.ok(l.length === 0, `${ph}/${view}: ${l} ${l.map(m => visible(screen(c, view)).match(new RegExp(`.{0,50}${markerRe(m).source}.{0,30}`, 'i'))[0])}`); }
  }
  // the scan itself bites: the real configuration is full of markers
  demoOff();
  const real = newCard({ states: {}, config: {}, callApi: async () => [] });
  assert.match(screen(real, 'jetzt'), /RealSentinel/);
  assert.ok(leaks('<b>RealSentinel</b>').includes('RealSentinel'));
});

test('every image in demo is a data: URI, in every view and phase', async () => {
  let seen = 0;
  for (const ph of ['morgen', 'tag', 'abend', 'nacht']) {
    const c = withDemo(ph); await prime(c);
    for (const view of Object.keys(VIEWS)) {
      const html = screen(c, view);
      assert.doesNotMatch(html, /\/local\//, `${ph}/${view}`);
      for (const m of html.matchAll(/<img\b[^>]*>/g)) {
        const src = (m[0].match(/\ssrc="([^"]*)"/) || [])[1];
        assert.ok(src && src.startsWith('data:'), `${ph}/${view}: ${m[0].slice(0, 80)}`);
        seen++;
      }
    }
  }
  assert.ok(seen > 0, 'the generated cover shows up');
});

test('the source of the demo world holds no /local/ path and no image file name', () => {
  const demo = readFileSync(new URL('08-demo.js', dir), 'utf8');
  assert.doesNotMatch(demo, /\/local\//);
  assert.doesNotMatch(demo, /\.(png|jpe?g|gif|webp|svg)['"`]/i);
});

test('demoCover is deterministic, small, a valid SVG data URI and differs per track', () => {
  const cover = run('demoCover');
  const uris = [0, 1, 2].map(cover);
  for (const u of uris) {
    assert.match(u, /^data:image\/svg\+xml,/);
    assert.ok(u.length < 2048, `${u.length} bytes`);
    const svg = decodeURIComponent(u.slice(u.indexOf(',') + 1));
    assert.match(svg, /^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"[\s\S]*<\/svg>$/);
    assert.equal((svg.match(/<linearGradient/g) || []).length, 2);
  }
  assert.equal(cover(1), uris[1]);
  assert.equal(new Set(uris).size, 3);
});

test('every entity id a view reads in demo is a key of the demo hass states', async () => {
  const c = withDemo('tag'); await prime(c);
  const states = c._hass.states, read = new Set();
  c._hass = { ...c._hass, states: new Proxy(states, { get: (t, k) => { if (typeof k === 'string') read.add(k); return t[k]; }, has: (t, k) => { read.add(k); return k in t; } }) };
  for (const view of Object.keys(VIEWS)) screen(c, view);
  const ids = [...read].filter(k => /^[a-z_]+\.[a-z0-9_]+$/.test(k));
  assert.ok(ids.length > 10, `views read ${ids.length} entities`);
  assert.deepEqual(ids.filter(k => !(k in states) && !k.startsWith('calendar.')), []); // calendars are served by callApi
  // and every id the demo config names is served too
  const named = JSON.stringify(DEMO_CONFIG).match(/[a-z_]+\.demo_[a-z0-9_]+/g);
  assert.deepEqual([...new Set(named)].filter(k => !(k in states) && !k.startsWith('calendar.')), []);
});

test('callService in demo never reaches the real hass: a tour of every action runs clean', async () => {
  const c = withDemo(); await prime(c);
  realCalls.length = 0;
  const toasts = [];
  const toast = c.toast.bind(c);
  c.toast = (t, ms) => { toasts.push(t); toast(t, ms); };
  const params = {
    nav: ['musik', 'wetter', 'jetzt'], scene: ['0', '0', '1', '2', '2'],
    'wt-note': ['x'], 'wt-day': [String(Date.now())], 'wt-hour': [String(Date.now())], 'ev-open': ['x'], 'ov-close': [''], 'ov-go': [''],
    radio: ['0', '1', '2'], playlist: ['0', '1'], mp: ['media_pause', 'media_play'], shuffle: ['1', '0'], plmore: ['', ''], repeat: ['all', 'off'], vol: ['1', '-1'], 'music-off': [''], player: [DEMO_CONFIG.media_player],
    light: [DEMO_CONFIG.lights[0].entity], 'light-off': [DEMO_CONFIG.lights[0].entity], rollo: ['open', 'close', 'stop'], house: ['0', '1', '2', '3'], 'gute-nacht': [''], more: [''], 'key-hold': [''],
  };
  const missing = Object.keys(c.actions).filter(k => !params[k]);
  assert.deepEqual(missing, [], 'a new action needs a line in the tour');
  for (const [name, list] of Object.entries(params)) {
    for (const p of list) {
      c.actions[name].call(c, p, { dataset: {} });
      if (name === 'house' || name === 'scene') c.actions['ov-go'].call(c, '', { dataset: {} });
      await settle();
    }
  }
  assert.deepEqual(realCalls, [], 'the real hass was touched');
  assert.deepEqual(toasts.filter(t => /^Fehler/.test(t)), [], 'an action failed in the world');
  assert.equal(c._real.callService === c._hass.callService, false);
});

test('the card runs on a real hass whose every method throws, from the first state to the data fetches', async () => {
  const c = withDemo();
  realCalls.length = 0;
  await prime(c);
  c._demo.tick();
  assert.deepEqual(realCalls, []);
  assert.ok(Object.keys(c.hass.states).length > 30, 'the world fills the states');
  assert.notEqual(c.hass, c._real);
  assert.ok(c.fc && c.fc.hourly.length === 48 && c.fc.daily.length === 7, 'the forecast came through the world');
  // the world's own ticks hand the card a new hass without touching the real one
  const real = c._real;
  c._demo.tick(); c._demo.sync(real);
  assert.equal(c._real, real);
});

test('switching demo on and off resets the caches: a real calendar title is gone after the switch, a demo one too', async () => {
  demoOff();
  const first = { id: 'calendar.real_a' }, title = 'Echter Termin';
  const t = new Date(); t.setHours(23, 0, 0, 0);
  const real = { states: {}, config: {}, connection: { subscribeMessage: async () => () => {} }, callWS: async () => ({}),
    callApi: async (m, path) => (path.includes(first.id) ? [{ summary: title, start: { dateTime: t.toISOString() }, end: { dateTime: new Date(t.getTime() + 36e5).toISOString() } }] : []) };
  const c = newCard(real);
  await prime(c);
  assert.match(JSON.stringify(c.cal), new RegExp(title));
  assert.ok(c.fc && c._wxUnsub, 'a real forecast subscription is open');

  ctx.location.search = '?grafit-demo';
  c.hass = real; // the next real hass: demo is on now
  assert.doesNotMatch(JSON.stringify(c.cal), new RegExp(title));
  assert.equal(JSON.stringify([c.fc, c._overlay]), '[null,null]');
  await prime(c);
  assert.doesNotMatch(JSON.stringify(c.cal), new RegExp(title));
  assert.match(JSON.stringify(c.cal), /Elternabend/);
  const world = c._demo;
  assert.ok(world.subs.length >= 2, 'the world holds the forecast subscriptions');

  ctx.location.search = '';
  c.hass = real; // and back
  await settle();
  assert.equal(world.subs.length, 0, 'the world forecast subscriptions were closed');
  assert.doesNotMatch(JSON.stringify(c.cal), /Elternabend/);
  assert.equal(JSON.stringify([c.fc, c._wxUnsub]), '[null,null]');
  assert.equal(c._demo, null);
  await prime(c);
  assert.match(JSON.stringify(c.cal), new RegExp(title));
});

test('the world ticks with one timer only, switching to the same state changes nothing, off stops it', async () => {
  timers.clear(); // worlds of earlier tests are not under test here
  const c = withDemo(); await prime(c);
  assert.equal(timers.size, 1, 'one world timer');

  // the same state again changes nothing
  const w = c._demo;
  c.hass = c._real;
  assert.equal(c._demo, w);
  assert.equal(timers.size, 1);

  demoOff();
  c.hass = c._real;
  assert.equal(timers.size, 0, 'the timer stops when demo is off');
});

test('the three switches: cfg.demo, URL and storage; nothing set stays real', () => {
  const on = (cfg, search = '', ls = null) => {
    demoOff(); ctx.location.search = search; if (ls !== null) store.grafit_demo = ls;
    return run('demoSwitch')({ states: {} }, cfg);
  };
  assert.equal(on({ demo: false }), null);
  assert.equal(on(undefined), null);
  assert.equal(on({ demo: true }).variant, 'plain');
  assert.equal(on({ demo: false }, '?grafit-demo').variant, 'plain');
  assert.equal(on({ demo: false }, '?demo'), null, 'the old switch name does nothing');
  assert.equal(on({ demo: false }, '', '1').variant, 'plain');
  demoOff();
});

test('a config with demo: true shows the demo household without any URL or storage switch', async () => {
  demoOff();
  const c = new GrafitCard(); c.setConfig({ ...REAL_CONFIG, demo: true }); c.hass = throwing();
  await prime(c);
  assert.ok(c._demo, 'the world is on');
  assert.deepEqual(leaks(screen(c, 'jetzt')), []);
  c.setConfig(REAL_CONFIG);
  c.hass = c._real;
  assert.equal(c._demo, null, 'switching it off in the config restores the real one');
  assert.match(screen(c, 'jetzt'), /RealSentinel/);
});

test('the demo phase follows the clock, and Gute Nacht puts the world to night until the morning', async () => {
  const c = withDemo();
  const ruled = h => (h < 5 || h >= 23 ? 'nacht' : h < 10 ? 'morgen' : h < 17 ? 'tag' : 'abend');
  assert.equal(c.phase(), ruled(new Date().getHours()));
  await c.hass.callService('script', 'turn_on', { entity_id: DEMO_CONFIG.night.scene });
  assert.equal(c.phase(), 'nacht');
  assert.equal(c.hass.states[DEMO_CONFIG.night_entity].state, 'on');
});

// the warning's start and end make its id: a start that moves with the clock made a new warning every second, and the
// hint row and the bar on the curve slid out and in again with every tick (2026-11-03, seen while filming)
test('the world\'s DWD warnings keep their state object and their ids from tick to tick', () => {
  const W = run('DemoWorld'), parse = run('wtParseWarnings'), id = DEMO_CONFIG.warnings.current;
  for (const hh of [3, 9, 15, 21]) {
    const w = new W(), t0 = new Date(2026, 10, 3, hh, 20, 0);
    w.refresh(t0);
    const first = w.states[id], ids = parse([first], t0).map(x => x.id).join();
    assert.ok(first && Number(first.attributes.warning_count) > 0, `warnings at ${hh}:20`);
    assert.ok(parse([first], t0).some(x => x.wind && x.active), `the wind warning is active at ${hh}:20`);
    for (const sec of [1, 2, 30, 61, 600, 1800]) {
      const t = new Date(t0.getTime() + sec * 1000);
      w.refresh(t);
      assert.equal(w.states[id], first, `same state object ${sec} s after ${hh}:20`);
      assert.equal(parse([w.states[id]], t).map(x => x.id).join(), ids, `same ids ${sec} s after ${hh}:20`);
    }
  }
});

// ----- worlds that overlap: a real request started before the switch must never land in the demo world -----
const gate = () => { let go; const p = new Promise((res, rej) => { go = { res, rej }; }); return { p, ...go }; };
const REAL_TITLE = 'Echter Termin';
const realEvents = () => { const t = new Date(); t.setHours(23, 0, 0, 0); return [{ summary: REAL_TITLE, description: `${REAL_TITLE} an der Haustür`, location: 'Haustür',
  start: { dateTime: t.toISOString() }, end: { dateTime: new Date(t.getTime() + 36e5).toISOString() } }]; };
// a real hass whose calendar and statistics answers are held back until the test lets them go
const gatedReal = () => {
  const gates = { api: [], ws: [], cbs: [] };
  return { gates, states: {}, config: {}, callService: async () => {},
    callApi: () => { const g = gate(); gates.api.push(g); return g.p; },
    callWS: () => { const g = gate(); gates.ws.push(g); return g.p; },
    connection: { subscribeMessage: async cb => { gates.cbs.push(cb); return () => {}; } } };
};
const toDemo = c => { ctx.location.search = '?grafit-demo'; c.hass = c._real; };

test('a real calendar request in flight across the switch never lands in the demo caches', async () => {
  demoOff();
  const real = gatedReal(), c = newCard(real);
  const cal = c.fetchCalendars();
  toDemo(c);
  await prime(c); // the demo answers while the real ones still wait
  const demoCal = c.cal;
  assert.match(JSON.stringify(demoCal), /Elternabend/);
  for (const g of real.gates.api) g.res(realEvents());
  await cal; await settle();
  assert.equal(c.cal, demoCal, 'the calendar cache is still the demo one');
  assert.doesNotMatch(JSON.stringify(c.cal), new RegExp(REAL_TITLE));
});

test('a real forecast message after the switch does not touch the demo forecast', async () => {
  demoOff();
  const real = gatedReal(), c = newCard(real);
  c.subscribeWeather();
  await settle();
  assert.equal(real.gates.cbs.length, 2);
  toDemo(c);
  await prime(c);
  assert.equal(c.fc.hourly.length, 48);
  for (const cb of real.gates.cbs) cb({ forecast: [{ datetime: 'real', temperature: -99 }] });
  assert.equal(c.fc.hourly.length, 48, 'hourly is still the demo one');
  assert.equal(c.fc.daily.length, 7, 'daily is still the demo one');
  assert.doesNotMatch(JSON.stringify(c.fc), /-99/);
});

test('a real service error that arrives after the switch raises no toast in demo, and the toast layer is scanned', async () => {
  demoOff();
  const g = gate();
  const c = newCard({ states: {}, callService: () => g.p });
  const call = c.call('light', 'turn_on', {});
  toDemo(c);
  g.rej(new Error('RealSentinel'));
  await call; await settle();
  assert.equal(c._toast, null);
  assert.equal(c.toastHtml(), '');
  // a toast of the demo world itself passes the same scan as every other region
  c.toast('Guten Morgen läuft');
  assert.deepEqual(leaks(screen(c, 'jetzt')), []);
  assert.match(screen(c, 'jetzt'), /Guten Morgen läuft/, 'the scan includes the toast layer');
  assert.ok(leaks('<div class="toast">Fehler: RealSentinel</div>').length >= 1, 'the scanner does catch a leaking toast');
});

// ----- the household engine, on an invented test house that lives only here -----
run(`HOUSES.tiny = {
  id: 'tiny', lang: 'en', units: 'us',
  floors: [{ floor_id: 'f1', name: 'Ground', level: 0 }],
  areas: [{ area_id: 'a1', name: 'Hall', floor_id: 'f1' }],
  devices: [{ id: 'd1', area_id: 'a1', name: 'Lamp device' }],
  entities: [
    { id: 'light.hall', state: 'off', attributes: { friendly_name: 'Hall' }, device_id: 'd1', area_id: 'a1', labels: ['grafit_hide'], hidden: true, entity_category: 'diagnostic', name: 'Hall lamp', icon: 'mdi:lamp' },
    { id: 'sensor.temp', state: '20', attributes: { unit_of_measurement: '°C' } },
    { id: 'cover.door', state: 'closed', attributes: {} },
  ],
  labels: [{ label_id: 'grafit_hide', name: 'Grafit hide' }],
  energy: { energy_sources: [] },
  calendars: { 'calendar.tiny': now => [{ summary: 'In', start: { dateTime: new Date(now.getTime() + 36e5).toISOString() }, end: { dateTime: new Date(now.getTime() + 72e5).toISOString() } }] },
  forecast: now => ({ hourly: [{ datetime: now.toISOString(), temperature: 50 }], daily: [{ datetime: now.toISOString(), temperature: 55 }] }),
  todo: { 'todo.tiny': [{ uid: '1', summary: 'Milk', status: 'needs_action' }] },
  sim: (w, now) => w.put('sensor.temp', String(20 + now.getMinutes()), { unit_of_measurement: '°C' }),
};`);
const houseNow = new Date(2026, 10, 24, 12, 5);
const house = (user = 'admin') => run('demoWorld')('tiny', { user, now: houseNow });
const reason = p => p.then(() => 'resolved', e => e && e.code);

test('HouseWorld follows the themes of the last real hass on every sync and tick', () => {
  const w = house();
  assert.equal(w.sync({ themes: { darkMode: true } }).themes.darkMode, true);
  assert.equal(w.hass.themes.darkMode, true);
  w.tick();
  assert.equal(w.hass.themes.darkMode, true);
  assert.equal(w.sync({ themes: { darkMode: false } }).themes.darkMode, false);
  assert.equal(w.sync({}).themes.darkMode, false);
});

test('the v1 demo world follows the themes of the last real hass too', () => {
  const w = run('demoWorld')(true);
  assert.equal(w.sync({ themes: { darkMode: true } }).themes.darkMode, true);
  w.tick();
  assert.equal(w.hass.themes.darkMode, true);
  assert.equal(w.sync({ themes: { darkMode: false } }).themes.darkMode, false);
  assert.equal(w.sync({}).themes.darkMode, false);
});

test('HouseWorld publishes the short-form registries, locale, user and a boolean darkMode, and no format helpers', () => {
  const h = house().hass;
  assert.deepEqual(Object.keys(h.entities['light.hall']).sort(), ['area_id', 'device_id', 'entity_category', 'entity_id', 'hidden', 'icon', 'labels', 'name', 'platform']);
  assert.equal(h.entities['light.hall'].entity_category, 'diagnostic');
  assert.deepEqual(Object.keys(h.devices.d1).sort(), ['area_id', 'id', 'labels', 'name', 'name_by_user']);
  assert.deepEqual(Object.keys(h.areas.a1).sort(), ['area_id', 'floor_id', 'humidity_entity_id', 'icon', 'labels', 'name', 'temperature_entity_id']);
  assert.deepEqual(Object.keys(h.floors.f1).sort(), ['floor_id', 'level', 'name']);
  assert.equal(h.themes.darkMode, false);
  assert.equal(h.user.is_admin, true);
  assert.equal(h.locale.language, 'en');
  assert.equal(h.language, 'en');
  assert.equal(h.formatEntityState, undefined);
  assert.equal(h.formatEntityName, undefined);
  assert.equal(h.states['sensor.temp'].state, '25', 'sim ran at the fixed clock');
});

test('HouseWorld answers the data paths: calendars, forecast, labels, energy, display list, todo', async () => {
  const h = house().hass;
  const evs = await h.callApi('GET', `calendars/calendar.tiny?start=${houseNow.toISOString()}&end=${new Date(+houseNow + 864e5).toISOString()}`);
  assert.equal(evs.length, 1);
  assert.equal((await h.callApi('GET', 'calendars/calendar.none?start=2026-11-24T00:00:00Z&end=2026-11-25T00:00:00Z')).length, 0);
  let got;
  const unsub = await h.connection.subscribeMessage(m => { got = m; }, { type: 'weather/subscribe_forecast', forecast_type: 'daily', entity_id: 'weather.x' });
  await settle();
  assert.equal(got.forecast[0].temperature, 55);
  unsub();
  const json = async p => JSON.parse(JSON.stringify(await p)); // vm realm arrays differ in identity
  assert.deepEqual(await json(h.callWS({ type: 'config/label_registry/list' })), [{ label_id: 'grafit_hide', name: 'Grafit hide' }]);
  assert.deepEqual(await json(h.callWS({ type: 'energy/get_prefs' })), { energy_sources: [] });
  const disp = await h.callWS({ type: 'config/entity_registry/list_for_display' });
  assert.deepEqual(JSON.parse(JSON.stringify(disp.entities[0])), { ei: 'light.hall', pl: 'demo', di: 'd1', ai: 'a1', lb: ['grafit_hide'], hb: true, ec: 1, en: 'Hall lamp', ic: 'mdi:lamp' });
  assert.equal(disp.entity_categories[1], 'diagnostic');
  assert.equal((await h.callWS({ type: 'todo/item/list', entity_id: 'todo.tiny' })).items[0].summary, 'Milk');
});

test('user variant nonadmin refuses exactly the admin commands with unauthorized', async () => {
  const h = house('nonadmin').hass;
  assert.equal(h.user.is_admin, false);
  for (const type of ['config/label_registry/list', 'energy/get_prefs', 'config/entity_registry/list_for_display']) assert.equal(await reason(h.callWS({ type })), 'unauthorized');
  assert.equal((await h.callWS({ type: 'todo/item/list', entity_id: 'todo.tiny' })).items.length, 1);
});

test('user variants wsfail and wshang: every callWS rejects with connection_lost, or never resolves', async () => {
  const f = house('wsfail').hass;
  assert.equal(f.user.is_admin, true);
  for (const type of ['config/label_registry/list', 'todo/item/list']) assert.equal(await reason(f.callWS({ type })), 'connection_lost');
  const hang = house('wshang').hass.callWS({ type: 'config/label_registry/list' });
  await settle();
  let state = 'pending';
  hang.then(() => { state = 'settled'; }, () => { state = 'settled'; });
  await settle();
  assert.equal(state, 'pending');
});

test('HouseWorld services and clock: toggle keeps identity until it changes, tick emits, stop clears the timer', async () => {
  const w = house(), seen = [], t0 = timers.size;
  const before = w.hass.states['cover.door'];
  w.start(h => seen.push(h));
  assert.equal(timers.size, t0 + 1);
  await w.hass.callService('light', 'toggle', { entity_id: 'light.hall' });
  assert.equal(w.hass.states['light.hall'].state, 'on');
  assert.equal(w.hass.states['cover.door'], before, 'untouched states keep their identity');
  await w.hass.callService('cover', 'open_cover', { entity_id: 'cover.door' });
  assert.equal(w.hass.states['cover.door'].state, 'open');
  assert.equal(seen.length, 2);
  w.tick(new Date(2026, 10, 24, 12, 9));
  assert.equal(seen.length, 3);
  assert.equal(seen[2].states['sensor.temp'].state, '29');
  w.tick(new Date(2026, 10, 24, 12, 9));
  assert.equal(seen.length, 3, 'a tick without a change emits nothing');
  w.stop();
  assert.equal(timers.size, t0);
});

test('demoWorld: true and v1 keep the v1 DemoWorld, a registered id is a HouseWorld, any other id throws', () => {
  const cls = run('({ DemoWorld, HouseWorld })');
  const mk = run('demoWorld');
  for (const id of [true, 'v1']) assert.ok(mk(id) instanceof cls.DemoWorld, String(id));
  for (const id of ['nope', '']) assert.throws(() => mk(id), /unknown demo house/, `id '${id}'`);
  assert.ok(mk('tiny') instanceof cls.HouseWorld);
  assert.throws(() => new cls.HouseWorld('nope'), /unknown demo house/);
});

test('demoSwitch returns {variant, house, user}: true is flat, ids and users come from config and URL', () => {
  const sw = (cfg, search = '') => { demoOff(); ctx.location.search = search; return run('demoSwitch')({ states: {} }, cfg); };
  assert.deepEqual({ ...sw({ demo: true }) }, { variant: 'plain', house: 'flat', user: 'admin' });
  assert.deepEqual({ ...sw({ demo: 'family' }) }, { variant: 'family/admin', house: 'family', user: 'admin' });
  assert.equal(sw({ demo: false }, '?grafit-demo=estate').house, 'estate');
  assert.equal(sw({ demo: 'family' }, '?grafit-demo=estate').house, 'estate', 'the URL wins');
  assert.equal(sw({ demo: true }, '?grafit-demo-user=wsfail').variant, 'flat/wsfail');
  assert.equal(sw({ demo: true }, '?grafit-demo-user=root').user, 'admin', 'an unknown user is admin');
  assert.equal(sw({ demo: false }, '?grafit-demo-user=nonadmin'), null, 'a user alone does not switch demo on');
  demoOff();
});

test('the family laundry timer has 25 minutes left at any clock, frozen or not', () => {
  for (const now of [new Date(2026, 10, 23, 12, 30), new Date(2027, 2, 1, 8, 7, 41), new Date(2026, 10, 24, 12, 25)]) {
    const w = run('demoWorld')('family', { now });
    const left = run('timerMinLeft')(w.hass.states['timer.laundry'].attributes.finishes_at, now);
    assert.equal(left, 25, `at ${now.toISOString()}`);
    w.tick(new Date(+now + 3 * 60000));
    assert.equal(run('timerMinLeft')(w.hass.states['timer.laundry'].attributes.finishes_at, new Date(+now + 3 * 60000)), 25, 'it follows the clock');
  }
});

test('the family player has a plausible position at any clock', () => {
  for (const now of [new Date(2026, 10, 23, 12, 30), new Date(2027, 2, 1, 8, 7, 41)]) {
    const a = run('demoWorld')('family', { now }).hass.states['media_player.living'].attributes;
    const elapsed = a.media_position + (now - new Date(a.media_position_updated_at)) / 1000;
    assert.ok(elapsed >= 80 && elapsed < 140 && elapsed < a.media_duration, `${elapsed} s at ${now.toISOString()}`);
  }
});
