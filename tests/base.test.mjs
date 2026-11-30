// GrafitElement (contracts section 13): watch set, render scheduling, theme and language hooks, events, grid plumbing.
// Real DOM through jsdom. Run: node --test tests/base.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const hasJsdom = existsSync(`${root}node_modules/jsdom`);
const { JSDOM } = hasJsdom ? require(require.resolve('jsdom', { paths: [root] })) : {};
const dir = new URL('../card/src/', import.meta.url);
const read = f => readFileSync(new URL(`${f}.js`, dir), 'utf8');
const names = ['00-util', '02-config', '03-i18n', ...readdirSync(dir).filter(f => /^04-strings-/.test(f)).sort().map(f => f.slice(0, -3)),
  '05-motion', '07-demo-config', '08-demo-world', '08-demo', '08-house-flat', '11-registry', '14-shared', '18-base', '84-layout', '86-theme'];

// stand-ins for files of other modules: the plan builder, the key model and the sheet
const PRELUDE = `
const CSS_TEXT = ''; function injectFont() {}
globalThis.SharedRef = Shared; globalThis.SHRef = SH; globalThis.T = { builds: 0, actions: [], sheet: [], phases: null, persons: [] };
function planCfgOf(cfg) { return { k: cfg.k || 0 }; }
function buildPlan(h, extras, pc) { T.builds++; return { home: { phases: T.phases, persons: T.persons }, entities: { 'light.a': { cfg: null } }, provisional: [] }; }
function keyModel(kctx, id) { return { id, confirm: id === 'lock.door' ? 'key.confirm_unlock' : null, tap: { type: 'service', id }, hold: { type: 'sheet', id } }; }
function runAction(el, action, id) { T.actions.push([action.type, id]); }
const Sheet = { open(o, m) { T.sheet.push(['open', m.id]); }, close() { T.sheet.push(['close']); }, isOpen: () => T.sheet.length > 0 && T.sheet[T.sheet.length - 1][0] === 'open' };
function moreInfo(el, id) { T.sheet.push(['more', id]); }
function railDown() {} function railKey() { return null; }
class TestEl extends GrafitElement {
  static normalize(raw) { return { ...raw }; }
  static get GRID() { return { columns: 6, min_columns: 3 }; }
  static cardSize(plan, cfg, size) { T.sizeArgs = [plan, cfg, size]; return 7; }
  watch(ctx) { return ctx.cfg.ids || []; }
  shell() { return '<div class="rg" data-r="a"></div><div class="rg" data-r="b"></div>'; }
  regions(ctx) { T.renders = (T.renders || 0) + 1; return { a: '<b data-k="k1">' + ((ctx.hass.states[(ctx.cfg.ids || [])[0]] || {}).state || '') + '</b>', b: '<span data-a="key" data-p="lock.door" data-hold="lock.door">x</span><div data-a="nav" data-p="/x" role="button">n</div>' }; }
}
customElements.define('test-el', TestEl);
`;

const windows = [];
after(() => windows.forEach(w => w.close()));
const frame = w => new Promise(r => w.requestAnimationFrame(() => setTimeout(r, 0)));

const boot = (url = 'http://x.test/') => {
  const w = new JSDOM('<!doctype html><body></body>', { url, runScripts: 'outside-only', pretendToBeVisual: true }).window;
  windows.push(w);
  w.Element.prototype.animate = () => ({});
  w.eval(names.map(read).join('\n') + PRELUDE);
  return w;
};

const stateMap = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [`sensor.s${i}`, { entity_id: `sensor.s${i}`, state: String(i), attributes: {} }]));
const mkHass = (states, extra = {}) => ({ states, entities: {}, devices: {}, areas: {}, floors: {}, themes: { darkMode: false }, locale: { language: 'de' },
  callService: async () => {}, callWS: async () => null, connection: {}, ...extra });
// a new hass the way HA delivers one: a new states object, one entity replaced
const bump = (h, id, state) => ({ ...h, states: { ...h.states, [id]: { ...h.states[id], entity_id: id, state, attributes: {} } } });

async function card(w, cfg = { ids: ['light.a'] }, hass = null) {
  const el = w.document.createElement('test-el');
  el.setConfig(cfg);
  el.hass = hass || mkHass({ 'light.a': { entity_id: 'light.a', state: 'off', attributes: {} }, ...stateMap(300) });
  w.document.body.appendChild(el);
  await frame(w);
  await frame(w);   // the extras the first plan asked for arrive and replan
  // the first hass after the plan changed rebuilds the watch set once (the plan identity changed): take that render here
  el.hass = bump(el.hass, 'sensor.s0', 'settle');
  await frame(w);
  return el;
}

test('set hass with only unrelated entities changed: at most 0.3 ms median, no DOM write, no render', { skip: !hasJsdom }, async () => {
  const w = boot(), el = await card(w);
  const rec = [];
  const mo = new w.MutationObserver(l => rec.push(...l));
  mo.observe(el.shadowRoot, { subtree: true, childList: true, attributes: true, characterData: true });
  const before = w.T.renders;
  let h = el.hass;
  const times = [];
  for (let i = 0; i < 20; i++) {
    h = bump(h, `sensor.s${i}`, 'x' + i);
    const t0 = w.performance.now();
    el.hass = h;
    times.push(w.performance.now() - t0);
  }
  await frame(w);
  rec.push(...mo.takeRecords());
  times.sort((a, b) => a - b);
  const median = (times[9] + times[10]) / 2;
  assert.equal(rec.length, 0, 'no DOM write');
  assert.equal(w.T.renders, before, 'no render');
  assert.ok(median <= 0.3, `median ${median.toFixed(3)} ms`);
});

test('a change of a watched entity renders once, frames coalesce', { skip: !hasJsdom }, async () => {
  const w = boot(), el = await card(w);
  const shadow = el.shadowRoot;
  assert.equal(shadow.querySelector('[data-r="a"]').textContent, 'off');
  const before = w.T.renders;
  let h = bump(el.hass, 'light.a', 'on');
  el.hass = h;
  el.hass = bump(h, 'light.a', 'dim');
  await frame(w);
  assert.equal(w.T.renders, before + 1);
  assert.equal(shadow.querySelector('[data-r="a"]').textContent, 'dim');
});

test('the watch set follows the config and always holds sun.sun', { skip: !hasJsdom }, async () => {
  const w = boot(), el = await card(w);
  assert.ok(el._watch.has('light.a') && el._watch.has('sun.sun'));
  const old = el._watch;
  el.hass = bump(el.hass, 'sensor.s1', 'z');
  assert.equal(el._watch, old, 'rebuilt only when cfg or plan identity changes');
  el.setConfig({ ids: ['light.b'] });
  assert.ok(el._watch.has('light.b') && !el._watch.has('light.a'));
  const before = w.T.renders;
  el.hass = bump(el.hass, 'light.b', 'on');
  await frame(w);
  assert.ok(w.T.renders > before);
});

test('a plan change rebuilds the watch set at once, not on the next hass update', { skip: !hasJsdom }, async () => {
  const w = boot(), el = await card(w);
  assert.ok(!el._watch.has('input_boolean.night'));
  const real = w.SharedRef.plan;
  w.SharedRef.plan = () => ({ home: { phases: { night_entity: 'input_boolean.night' }, persons: [] }, entities: {}, provisional: [] });
  w.SHRef.planCbs.forEach(cb => cb());
  w.SharedRef.plan = real;
  assert.ok(el._watch.has('input_boolean.night'), 'the new plan entity is watched before any hass update');
});

test('the plan is asked of the shared store per config and registry identity, never per state change', { skip: !hasJsdom }, async () => {
  const w = boot();
  let asked = 0;
  const real = w.SharedRef.plan;
  w.SharedRef.plan = (...a) => { asked++; return real(...a); };
  const el = await card(w);
  const n = asked;
  assert.ok(n >= 1);
  let h = el.hass;
  for (let i = 0; i < 5; i++) { h = bump(h, 'sensor.s2', 'v' + i); el.hass = h; }
  assert.equal(asked, n, 'state changes do not ask');
  el.hass = { ...h, areas: { ...h.areas } };
  assert.equal(asked, n + 1, 'a new registry object asks');
  el.setConfig({ ids: ['light.a'], k: 1 });
  assert.equal(asked, n + 2, 'a new plan config asks');
});

test('phase: the plan phase entity is watched and sets data-phase and the palette', { skip: !hasJsdom }, async () => {
  const w = boot();
  w.T.phases = { entity: 'sensor.phase', night_entity: null, times: { morning: 300, day: 600, evening: 1020, night: 1380 } };
  const hass = mkHass({ 'sensor.phase': { entity_id: 'sensor.phase', state: 'evening', attributes: {} } });
  const el = await card(w, { ids: [], palette: 'phases' }, hass);
  const screen = el.shadowRoot.querySelector('.screen');
  assert.equal(screen.getAttribute('data-phase'), 'evening');
  assert.equal(screen.getAttribute('data-palette'), 'grafit-evening');
  el.hass = bump(el.hass, 'sensor.phase', 'night');
  await frame(w);
  assert.equal(screen.getAttribute('data-phase'), 'night');
  assert.equal(screen.getAttribute('data-palette'), 'grafit-night');
});

test('the theme is applied on a themes identity change or a palette change only', { skip: !hasJsdom }, async () => {
  const w = boot();
  let applied = 0;
  const real = w.applyTheme;
  w.applyTheme = (...a) => { applied++; return real(...a); };
  const el = await card(w);
  assert.equal(applied, 1);
  el.hass = bump(el.hass, 'light.a', 'on');
  await frame(w);
  assert.equal(applied, 1, 'a state change does not touch the theme');
  el.hass = { ...el.hass, themes: { darkMode: true } };
  await frame(w);
  assert.equal(applied, 2);
  assert.equal(el.shadowRoot.querySelector('.screen').getAttribute('data-palette'), 'grafit-dark');
});

test('a card in a section is one surface: the element carries data-surface with the palette, a wall host does not', { skip: !hasJsdom }, async () => {
  const w = boot(), el = await card(w);
  assert.equal(el.getAttribute('data-surface'), 'grafit-day');
  el.hass = { ...el.hass, themes: { darkMode: true } };
  await frame(w);
  assert.equal(el.getAttribute('data-surface'), 'grafit-dark');
  const css = readFileSync(new URL('../card/theme.css', import.meta.url), 'utf8');
  assert.match(css, /:host\(\[data-surface\]\) \.screen\[data-host=card\]\{background:transparent;border-radius:0;border:0\}/);
  const wall = boot(), wel = await card(wall);
  wel.host = wel.ownerDocument.createElement('div');   // a wall mounted grafit-card has its own host element and draws its own surface
  wel.removeAttribute('data-surface');
  wel.hass = { ...wel.hass, themes: { darkMode: true } };
  await frame(wall);
  assert.equal(wel.hasAttribute('data-surface'), false);
  // a card host that is the element itself (the plan Home in a section) takes the surface like every other card
  const own = boot(), oel = await card(own);
  oel.host = oel;
  oel.hass = { ...oel.hass, themes: { darkMode: true } };
  await frame(own);
  assert.equal(oel.getAttribute('data-surface'), 'grafit-dark');
});

test('data-surface is dropped when the grafit ink misses on a loud HA card colour', { skip: !hasJsdom }, async () => {
  for (const [bg, want] of [['#7a00ff', null], ['#ffffff', 'grafit-day']]) {
    const w = boot();
    w.haTokens = () => ({ '--bg': bg });
    const el = await card(w);
    assert.equal(el.getAttribute('data-surface'), want, bg);
  }
});

test('data-surface only for palettes that match the HA profile: phases evening and night keep their own background', { skip: !hasJsdom }, async () => {
  for (const [phase, dark, want] of [['evening', true, null], ['night', false, null], ['day', true, null], ['day', false, 'grafit-day']]) {
    const w = boot();
    w.T.phases = { entity: 'sensor.phase', night_entity: null, times: { morning: 300, day: 600, evening: 1020, night: 1380 } };
    const hass = mkHass({ 'sensor.phase': { entity_id: 'sensor.phase', state: phase, attributes: {} } });
    hass.themes = { darkMode: dark };
    const el = await card(w, { ids: [], palette: 'phases' }, hass);
    await frame(w);
    assert.equal(el.getAttribute('data-surface'), want, `${phase} dark=${dark}`);
  }
});

test('language: cfg beats hass, lang attribute and bound t follow', { skip: !hasJsdom }, async () => {
  const w = boot(), el = await card(w);
  const screen = el.shadowRoot.querySelector('.screen');
  assert.equal(el.lng, 'de');
  assert.equal(screen.getAttribute('lang'), 'de');
  assert.equal(el.t('common.cancel'), w.t('common.cancel', undefined, 'de'));
  el.setConfig({ ids: ['light.a'], language: 'en' });
  await frame(w);
  assert.equal(el.lng, 'en');
  assert.equal(screen.getAttribute('lang'), 'en');
  assert.equal(el.ctx.t('common.cancel'), w.t('common.cancel', undefined, 'en'));
  assert.equal(el.plural('noun.x', 2), '');
});

test('grid plumbing: fresh GRID object and getCardSize from plan, cfg and size', { skip: !hasJsdom }, async () => {
  const w = boot(), el = await card(w);
  const g = el.getGridOptions();
  assert.deepEqual(JSON.parse(JSON.stringify(g)), { columns: 6, min_columns: 3 });
  g.columns = 99;
  assert.equal(el.getGridOptions().columns, 6);
  assert.equal(el.getCardSize(), 7);
  assert.equal(w.T.sizeArgs[0], el.plan);
  assert.equal(w.T.sizeArgs[1], el._cfg);
  assert.equal(w.T.sizeArgs[2].w, el.size.w);
});

test('getCardSize reports the rendered height in units of 50 px, the estimate of the class before it rendered', { skip: !hasJsdom }, async () => {
  const w = boot(), el = await card(w);
  Object.defineProperty(el, 'offsetHeight', { value: 520, configurable: true });
  assert.equal(el.getCardSize(), 11, 'ceil(520 / 50)');
  Object.defineProperty(el, 'offsetHeight', { value: 0, configurable: true });
  assert.equal(el.getCardSize(), 7, 'no height yet: the estimate');
  Object.defineProperty(el, 'offsetHeight', { value: 520, configurable: true });
  el._rendered = false;
  assert.equal(el.getCardSize(), 7, 'not rendered yet: the estimate');
});

test('layout: a resize that changes the size class sets data-w and re-renders, an equal one does not', { skip: !hasJsdom }, async () => {
  const w = boot(), el = await card(w);
  const screen = el.shadowRoot.querySelector('.screen');
  const dims = { w: 700, h: 500 };
  Object.defineProperty(screen, 'clientWidth', { get: () => dims.w });
  Object.defineProperty(screen, 'clientHeight', { get: () => dims.h });
  w.dispatchEvent(new w.Event('resize'));
  await frame(w);
  assert.equal(screen.getAttribute('data-w'), 'm');
  assert.equal(screen.getAttribute('data-shape'), 'wide');
  assert.equal(screen.getAttribute('data-host'), 'card');
  const n = w.T.renders;
  dims.w = 720;
  w.dispatchEvent(new w.Event('resize'));
  await frame(w);
  assert.equal(w.T.renders, n, 'same class and shape: no render');
  dims.w = 1000;
  w.dispatchEvent(new w.Event('resize'));
  await frame(w);
  assert.equal(screen.getAttribute('data-w'), 'l');
  assert.ok(w.T.renders > n);
});

test('regions mount quietly the first time, and a shell change keeps the sheet layer', { skip: !hasJsdom }, async () => {
  const w = boot();
  const quiet = [];
  const real = w.morph;
  w.morph = (el, html, q) => { quiet.push([el.dataset.r, q]); return real(el, html, q); };
  const el = await card(w);
  assert.deepEqual(quiet.filter(q => q[0] === 'a').map(q => q[1]), [true]);
  el.hass = bump(el.hass, 'light.a', 'on');
  await frame(w);
  assert.deepEqual(quiet.filter(q => q[0] === 'a').map(q => q[1]), [true, false]);
  const ov = el.shadowRoot.querySelector('[data-r="ov"]');
  ov.innerHTML = '<p>sheet</p>';
  el.shell = () => '<div class="rg" data-r="a"></div>';
  el.invalidate();
  await frame(w);
  assert.equal(el.shadowRoot.querySelector('[data-r="ov"]'), ov);
  assert.equal(el.shadowRoot.querySelector('[data-r="b"]'), null);
});

test('actions: a confirm key arms on the first tap and runs on the second, another tap disarms', { skip: !hasJsdom }, async () => {
  const w = boot(), el = await card(w);
  const key = el.shadowRoot.querySelector('[data-a="key"]');
  key.click();
  assert.equal(el.armed('lock.door'), 'key.confirm_unlock');
  assert.equal(w.T.actions.length, 0);
  assert.equal(el.ctx.kctx.confirming('lock.door'), 'key.confirm_unlock');
  key.click();
  assert.deepEqual(JSON.parse(JSON.stringify(w.T.actions)), [['service', 'lock.door']]);
  assert.equal(el.armed('lock.door'), null);
  key.click();
  el.shadowRoot.querySelector('[data-a="nav"]').click();
  assert.equal(el.armed('lock.door'), null, 'another tap disarms');
});

test('arm expires after 3 s', { skip: !hasJsdom }, async () => {
  const w = boot(), el = await card(w);
  const realNow = w.Date.now;
  el.arm('lock.door', 'k');
  assert.equal(el.armed('lock.door'), 'k');
  w.Date.now = () => realNow() + 3001;
  assert.equal(el.armed('lock.door'), null);
  w.Date.now = realNow;
});

test('hold: 500 ms opens the sheet action and swallows the click, a release before does not', { skip: !hasJsdom }, async () => {
  const w = boot(), el = await card(w);
  const key = el.shadowRoot.querySelector('[data-hold]');
  const down = () => key.dispatchEvent(new w.Event('pointerdown', { bubbles: true, composed: true }));
  down();
  key.dispatchEvent(new w.Event('pointerup', { bubbles: true, composed: true }));
  await new Promise(r => setTimeout(r, 650));
  assert.equal(w.T.actions.length, 0, 'released early: no hold');
  down();
  await new Promise(r => setTimeout(r, 650));
  assert.deepEqual(JSON.parse(JSON.stringify(w.T.actions)), [['sheet', 'lock.door']]);
  key.click();
  assert.equal(w.T.actions.length, 1, 'the click that ends the hold is swallowed');
});

test('hold: the swallow expires 400 ms after release without a click, a right button does not hold', { skip: !hasJsdom }, async () => {
  const w = boot(), el = await card(w);
  const key = el.shadowRoot.querySelector('[data-hold]');
  const fire = (t, o) => key.dispatchEvent(Object.assign(new w.Event(t, { bubbles: true, composed: true, cancelable: true }), o));
  fire('pointerdown', { button: 2 });
  await new Promise(r => setTimeout(r, 650));
  assert.equal(w.T.actions.length, 0, 'right button: no hold');
  fire('pointerdown', { button: 0 });
  fire('contextmenu');
  fire('pointerup');
  assert.equal(w.T.actions.length, 1);
  await new Promise(r => setTimeout(r, 450));
  const navs = [];
  w.addEventListener('location-changed', () => navs.push(1));
  el.shadowRoot.querySelector('[data-a="nav"]').click();
  assert.equal(navs.length, 1, 'the next real tap is not swallowed');
});

test('contextmenu on a key is cancelled, Enter on a non-button clicks it, Escape closes the sheet', { skip: !hasJsdom }, async () => {
  const w = boot(), el = await card(w);
  const key = el.shadowRoot.querySelector('[data-hold]');
  const ev = new w.Event('contextmenu', { bubbles: true, composed: true, cancelable: true });
  key.dispatchEvent(ev);
  assert.equal(ev.defaultPrevented, true);
  const navs = [];
  w.addEventListener('location-changed', () => navs.push(w.location.pathname));
  el.shadowRoot.querySelector('[data-a="nav"]').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
  assert.deepEqual(navs, ['/x']);
  el.open({ id: 's' });
  el.shadowRoot.querySelector('.screen').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
  assert.deepEqual(JSON.parse(JSON.stringify(w.T.sheet)), [['open', 's'], ['close']]);
});

test('call: wait until the state changes, a failure marks the key, an older world is ignored', { skip: !hasJsdom }, async () => {
  const w = boot(), el = await card(w);
  let fail = true;
  el.hass.callService = () => (fail ? Promise.reject(new Error('no')) : Promise.resolve());
  el._hass = { ...el.hass, callService: el.hass.callService };
  const p = el.call('light', 'turn_on', { entity_id: 'light.a' });
  assert.equal(el.ctx.kctx.waiting('light.a'), true);
  await p;
  assert.equal(el.ctx.kctx.waiting('light.a'), false);
  assert.equal(el.ctx.kctx.failed('light.a'), true);
  el._failed = {};
  const q = el.call('light', 'turn_on', { entity_id: 'light.a' });
  el._gen++;
  await q;
  assert.equal(el.ctx.kctx.failed('light.a'), false, 'a result of an older generation is dropped');
  fail = false;
  el.call('light', 'turn_on', { entity_id: 'light.a' });
  el.hass = bump(el.hass, 'light.a', 'on');
  assert.equal(el._wait['light.a'], undefined, 'the new state ends the wait');
});

test('demo: a demo config swaps in the world and back, stopping it on the way', { skip: !hasJsdom }, async () => {
  const w = boot();
  const el = await card(w, { ids: [], demo: 'flat' });
  assert.equal(el.ctx.demo, true);
  assert.ok(Object.keys(el.hass.states).length > 5, 'the world hass is in use');
  assert.ok(!('light.a' in el.hass.states));
  const world = el._demo;
  el.setConfig({ ids: [] });
  el.hass = mkHass({ 'light.a': { entity_id: 'light.a', state: 'on', attributes: {} } });
  assert.equal(el._demo, null);
  assert.ok('light.a' in el.hass.states && Object.keys(el.hass.states).length === 1);
  assert.equal(world._timer, null, 'the old world is stopped');
  assert.equal(el.ctx.demo, false);
});

test('disconnect stops the clock, the timers and the demo world; connect again renders', { skip: !hasJsdom }, async () => {
  const w = boot(), el = await card(w);
  el.arm('lock.door', 'k');
  el.remove();
  assert.equal(el._timers.size, 0);
  assert.equal(el._started, false);
  const n = w.T.renders;
  el.hass = bump(el.hass, 'light.a', 'on');
  await frame(w);
  assert.equal(w.T.renders, n, 'no render while detached');
  w.document.body.appendChild(el);
  await frame(w);
  assert.ok(w.T.renders > n);
  assert.equal(el.shadowRoot.querySelector('[data-r="a"]').textContent, 'on');
});

test('a render after a size change plays no entry fade and drops leaving nodes at once; a normal change still animates', { skip: !hasJsdom }, async () => {
  const w = boot(), el = await card(w);
  let calls = 0;
  w.Element.prototype.animate = () => { calls++; return {}; };
  const orig = w.TestEl ? w.TestEl.prototype.regions : el.constructor.prototype.regions;
  // a key whose identity follows the state, so a change swaps the node (as a re-laid-out grid does)
  el.constructor.prototype.regions = function (ctx) { const s = (ctx.hass.states['light.a'] || {}).state; return { a: `<b data-k="k-${s}" data-in="fade" data-out="fade">${s}</b>`, b: '' }; };
  try {
    el.hass = bump(el.hass, 'light.a', 'one');
    await frame(w);
    el.hass = bump(el.hass, 'light.a', 'two');
    await frame(w);
    assert.ok(calls > 0, 'a normal change animates');
    calls = 0;
    el._resized = true;
    el.hass = bump(el.hass, 'light.a', 'three');
    await frame(w);
    assert.equal(calls, 0, 'no fade after a size change');
    assert.equal(el.shadowRoot.querySelector('[data-k="k-two"]'), null, 'the old node is gone at once (the stubbed exit of a normal change never finishes, so only a still render removes it)');
    assert.equal(el._resized, false);
  } finally { el.constructor.prototype.regions = orig; }
});
