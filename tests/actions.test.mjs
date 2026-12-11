// Every tap of plan section 5 as a service call on a fake hass: scenes, lights (tap and hold), the Rollo keys, the night
// house rows and Gute Nacht. The music rows are tested elsewhere.
// Run: node --test tests/actions.test.mjs
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const dir = new URL('../card/src/', import.meta.url);
const src = readdirSync(dir).filter(f => f.endsWith('.js')).sort().map(f => {
  const s = readFileSync(new URL(f, dir), 'utf8');
  return f === '90-element.js' ? s.slice(0, s.indexOf('function injectFont')) : s; // the font loader needs import.meta
}).join('\n');

// timers are collected, the test fires them by hand
let timers = [];
const ctx = vm.createContext({
  console, URL, URLSearchParams, Promise,
  location: { search: '' }, localStorage: { getItem: () => null },
  document: { getElementById: () => null, createElement: () => ({ getContext: () => ({ measureText: t => ({ width: String(t).length * 9 }) }) }) },
  window: { customCards: [], addEventListener() {}, removeEventListener() {} },
  HTMLElement: class {}, customElements: { get: () => undefined, define() {} },
  setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: id => { if (timers[id - 1]) timers[id - 1].fn = null; },
  setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0,
});
vm.runInContext(src, ctx);
const { GrafitCard } = vm.runInContext('({ GrafitCard })', ctx);
const fire = ms => { const t = timers.find(x => x.ms === ms && x.fn); if (t) { const f = t.fn; t.fn = null; f(); } };

const st = (state, attributes = {}) => ({ state, attributes });
// a card on a fake hass that records every callService
const make = (config, states = {}) => {
  const calls = [];
  const c = new GrafitCard();
  c.setConfig(config);
  c._hass = { states, callService: async (...a) => { calls.push(a); } };
  return { c, calls };
};
const ok = (c, name, p) => { c.actions[name].call(c, p, {}); };
const go = c => c.actions['ov-go'].call(c, '', {});

test('scene keys call the service of their domain', () => {
  const { c, calls } = make({ scenes: ['script.a', 'scene.b', 'automation.c', 'input_boolean.d', 'switch.e'] });
  for (let i = 0; i < 5; i++) ok(c, 'scene', String(i));
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ['script', 'turn_on', { entity_id: 'script.a' }], ['scene', 'turn_on', { entity_id: 'scene.b' }], ['automation', 'trigger', { entity_id: 'automation.c' }],
    ['homeassistant', 'toggle', { entity_id: 'input_boolean.d' }], ['homeassistant', 'toggle', { entity_id: 'switch.e' }]]);
});

test('a running script asks to stop, then script.turn_off', () => {
  const { c, calls } = make({ scenes: [{ entity: 'script.a', name: 'Morgen' }] }, { 'script.a': st('on') });
  ok(c, 'scene', '0');
  assert.equal(calls.length, 0);
  assert.equal(c._overlay.title, 'Morgen stoppen?');
  go(c);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [['script', 'turn_off', { entity_id: 'script.a' }]]);
});

test('a scene with confirm opens the dialog with its text and calls only after the go key', () => {
  const { c, calls } = make({ scenes: [{ entity: 'script.a', name: 'Weg', confirm: 'Licht aus?' }] });
  ok(c, 'scene', '0');
  assert.equal(calls.length, 0);
  assert.equal(c._overlay.title, 'Weg');
  assert.equal(c._overlay.text, 'Licht aus?');
  go(c);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [['script', 'turn_on', { entity_id: 'script.a' }]]);
});

test('a light key tap toggles through homeassistant.toggle and marks the key as waiting', () => {
  const { c, calls } = make({ lights: ['light.a'] });
  ok(c, 'light', 'light.a');
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [['homeassistant', 'toggle', { entity_id: 'light.a' }]]);
  assert.equal(c.waiting('light.a'), true);
});

test('the Rollo keys call open, close and stop on the configured cover', () => {
  const { c, calls } = make({ cover: 'cover.a' });
  for (const p of ['open', 'close', 'stop']) ok(c, 'rollo', p);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), ['open_cover', 'close_cover', 'stop_cover'].map(s => ['cover', s, { entity_id: 'cover.a' }]));
});

// ----- the hold on a light key -----
const pointer = () => {
  const handlers = {};
  const root = { addEventListener: (t, f) => { handlers[t] = f; }, removeEventListener: t => { delete handlers[t]; } };
  return { root, handlers };
};
const keyOf = id => ({ target: { closest: sel => (sel === '[data-hold]' ? { dataset: { hold: id } } : null) }, clientX: 10, clientY: 10, button: 0 });
const dimmable = st('on', { brightness: 128, supported_color_modes: ['brightness'] });

test('a 500 ms hold on a dimmable light opens the brightness overlay and swallows the click', () => {
  timers = [];
  const { c, calls } = make({ lights: [{ entity: 'light.a', name: 'Lampe' }] }, { 'light.a': dimmable });
  const p = pointer(); c.root = p.root;
  c.holdDown(keyOf('light.a'));
  assert.ok(!c._overlay, 'nothing before the 500 ms');
  fire(500);
  assert.equal(c._overlay.cap, 'Lampe');
  assert.match(c._overlay.html, /data-slider="light\.a" role="slider" tabindex="0"[^>]* data-rel="light\.turn_on" data-key="brightness_pct" data-zero="light\.turn_off"/);
  assert.match(c._overlay.html, />50<\/b>/, '128 of 255 reads as 50 %');
  assert.equal(c._overlay.keys.map(k => k[1]).join(), 'Aus,Schließen');
  // the click that ends the hold does nothing
  c.onClick({ target: { closest: () => ({ dataset: { a: 'light', p: 'light.a' } }) } });
  assert.equal(calls.length, 0);
  assert.equal(c._swallow, false, 'only that one click is swallowed');
});

test('moving more than 12 px, or lifting early, cancels the hold; other domains and on/off lights do nothing', () => {
  timers = [];
  const { c } = make({ lights: ['light.a', 'light.b', 'switch.c'] }, { 'light.a': dimmable, 'light.b': st('on', { supported_color_modes: ['onoff'] }), 'switch.c': st('on') });
  const p = pointer(); c.root = p.root;
  c.holdDown(keyOf('light.a'));
  p.handlers.pointermove({ clientX: 30, clientY: 10 });
  fire(500);
  assert.ok(!c._overlay, 'moved away');
  c.holdDown(keyOf('light.a'));
  p.handlers.pointerup();
  fire(500);
  assert.ok(!c._overlay, 'lifted early');
  for (const id of ['light.b', 'switch.c']) { c.holdDown(keyOf(id)); fire(500); assert.ok(!c._overlay, id); }
  assert.equal(c._swallow, undefined);
});

// the slider of the overlay: the release sends brightness_pct, 0 sends turn_off (the contract of sliderDown)
const slide = (c, to) => {
  const fill = { style: {} }, th = { style: {} }, ls = {};
  const el = { dataset: { slider: 'light.a', rel: 'light.turn_on', key: 'brightness_pct', zero: 'light.turn_off' }, classList: { add() {}, remove() {} },
    getBoundingClientRect: () => ({ left: 0, width: 100 }), querySelector: s => (s === '.fill' ? fill : th), setPointerCapture() {}, setAttribute() {},
    addEventListener: (t, f) => { ls[t] = f; }, removeEventListener() {} };
  c.root = { querySelector: () => null };
  c.sliderDown({ clientX: 50, pointerId: 1 }, el);
  ls.pointermove({ clientX: to });
  ls.pointerup();
};

test('releasing the brightness slider sends brightness_pct, 0 sends light.turn_off', () => {
  const { c, calls } = make({ lights: ['light.a'] });
  slide(c, 70);
  slide(c, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [['light', 'turn_on', { entity_id: 'light.a', brightness_pct: 70 }], ['light', 'turn_off', { entity_id: 'light.a' }]]);
});

test('a slider takes arrow keys: 5 per arrow, Home and End jump, one call each, other keys pass', () => {
  const { c, calls } = make({ lights: ['light.a'] });
  const fill = { style: {} }, th = { style: {} }, attrs = { 'aria-valuenow': '40' };
  const el = { dataset: { slider: 'light.a', rel: 'light.turn_on', key: 'brightness_pct', zero: 'light.turn_off' }, querySelector: s => (s === '.fill' ? fill : th),
    getAttribute: k => attrs[k], setAttribute: (k, v) => { attrs[k] = String(v); } };
  c.root = { querySelector: () => null };
  const key = k => { let stopped = false; c.sliderKey({ key: k, preventDefault: () => { stopped = true; } }, el); return stopped; };
  assert.equal(key('ArrowRight'), true);
  key('PageDown');
  key('End');
  key('End');
  key('Home');
  assert.equal(key('a'), false);
  assert.equal(attrs['aria-valuenow'], '0');
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [['light', 'turn_on', { entity_id: 'light.a', brightness_pct: 45 }], ['light', 'turn_on', { entity_id: 'light.a', brightness_pct: 35 }],
    ['light', 'turn_on', { entity_id: 'light.a', brightness_pct: 100 }], ['light', 'turn_off', { entity_id: 'light.a' }]]);
});

test('the Aus key of the brightness overlay turns the light off and closes it', () => {
  const { c, calls } = make({ lights: ['light.a'] });
  c._overlay = { title: 'x' };
  ok(c, 'light-off', 'light.a');
  assert.equal(c._overlay, null);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [['light', 'turn_off', { entity_id: 'light.a' }]]);
});

// ----- the night view (the config keeps at most four checks, so two cards) -----
const A = { night: { checks: ['cover.a', 'cover.g', 'light.b', 'switch.c'] } };
const B = { night: { checks: ['lock.d', 'binary_sensor.e'] } };
const NSTATES = { 'cover.a': st('open'), 'cover.g': st('open', { device_class: 'garage' }), 'light.b': st('on'), 'switch.c': st('on'), 'lock.d': st('unlocked'), 'binary_sensor.e': st('on') };
const seen = calls => JSON.parse(JSON.stringify(calls.splice(0)));

test('night house rows: cover closes, a garage asks first, light and switch turn off', () => {
  const { c, calls } = make(A, NSTATES);
  ok(c, 'house', '0');
  assert.deepEqual(seen(calls), [['cover', 'close_cover', { entity_id: 'cover.a' }]]);
  ok(c, 'house', '1');
  assert.equal(calls.length, 0, 'the garage waits for the confirm');
  go(c);
  assert.deepEqual(seen(calls), [['cover', 'close_cover', { entity_id: 'cover.g' }]]);
  ok(c, 'house', '2'); ok(c, 'house', '3');
  assert.deepEqual(seen(calls), [['light', 'turn_off', { entity_id: 'light.b' }], ['switch', 'turn_off', { entity_id: 'switch.c' }]]);
});

test('night house rows: a lock asks first, a binary sensor only shows', () => {
  const { c, calls } = make(B, NSTATES);
  ok(c, 'house', '0');
  assert.equal(calls.length, 0, 'the lock waits for the confirm');
  go(c);
  assert.deepEqual(seen(calls), [['lock', 'lock', { entity_id: 'lock.d' }]]);
  ok(c, 'house', '1');
  assert.equal(calls.length, 0, 'a binary sensor has no action');
  const rows = c.stateRows(c.houseRows());
  assert.equal((rows.match(/data-a="house"/g) || []).length, 1, 'only the open lock row carries an action');
});

test('night rows that act are named buttons, rows that only show stay plain', () => {
  const { c } = make(B, NSTATES);
  const rows = c.stateRows(c.houseRows());
  const buttons = rows.match(/<button type="button" class="r on"[^>]*>/g) || [];
  assert.equal(buttons.length, 1, 'the open lock row is one button');
  assert.match(buttons[0], /data-a="house" data-p="0">$/, 'no aria-label: the name is the visible text (name and action), so the two never differ');
  assert.equal((rows.match(/<div class="r/g) || []).length, 1, 'the sensor row stays a div');
  assert.equal((rows.match(/<\/button>/g) || []).length, 1);
});

test('the Gute Nacht key is a button', () => {
  const { c } = make({ night: { scene: 'script.n' } }, { 'script.n': st('off') });
  c.hass = c._hass;
  const hs = c.viewNacht.call(Object.assign(Object.create(c), { ruler: () => '' })).hs;
  assert.match(hs, /<button type="button" class="scene" data-a="gute-nacht">.*<\/button>/s);
});

test('Gute Nacht calls the script or scene of night.scene and toasts', () => {
  for (const [id, domain] of [['script.n', 'script'], ['scene.n', 'scene']]) {
    const { c, calls } = make({ night: { scene: id } });
    ok(c, 'gute-nacht', '');
    assert.deepEqual(JSON.parse(JSON.stringify(calls)), [[domain, 'turn_on', { entity_id: id }]]);
    assert.equal(c._toast.text, 'Gute Nacht');
  }
  const none = make({});
  ok(none.c, 'gute-nacht', '');
  assert.equal(none.calls.length, 0);
});

// a navigate action (weather keys, tap_action navigate) runs the card's own nav with the card as `this`; before 0.1.3 it ran
// on the actions object and threw in cfgOf(this). Outside a wall tablet the card hands the path to Home Assistant.
test('a navigate action reaches the nav of the card it was tapped on', async () => {
  const pushed = [], events = [];
  ctx.history = { pushState: (s, t, path) => pushed.push(path) };
  ctx.CustomEvent = class { constructor(type) { this.type = type; } };
  ctx.window.dispatchEvent = e => events.push(e.type);
  const { c } = make({ weather: 'weather.home' }, { 'weather.home': st('sunny', { temperature: 20 }) });
  await vm.runInContext('runAction', ctx)(c, { type: 'navigate', path: 'weather' }, 'weather.home');
  assert.deepEqual(pushed, ['weather']);
  assert.deepEqual(events, ['location-changed']);
});
