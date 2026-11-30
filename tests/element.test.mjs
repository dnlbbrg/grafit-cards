// grafit-card on GrafitElement: views, watch set, hosts, v1 configs, demo worlds, perf budgets of spec 11b (set hass).
// Real DOM through jsdom, the whole card (every file of card/src). Run: node --test tests/element.test.mjs
process.env.TZ = 'Europe/Berlin';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const hasJsdom = existsSync(`${root}node_modules/jsdom`);
const { JSDOM } = hasJsdom ? require(require.resolve('jsdom', { paths: [root] })) : {};
const dir = new URL('../card/src/', import.meta.url);
const src = readdirSync(dir).filter(f => f.endsWith('.js')).sort().map(f => readFileSync(new URL(f, dir), 'utf8')).join('\n');
const t = hasJsdom ? test : (name, fn) => test.skip(`jsdom missing: run npm install (${name})`, fn);

const windows = [];
after(() => windows.forEach(w => w.close()));

// a page with the card defined; `api` hands the globals of the bundle (const and class are not window properties)
function page(url = 'http://x.test/') {
  const w = new JSDOM('<!doctype html><body></body>', { url, runScripts: 'outside-only', pretendToBeVisual: true }).window;
  windows.push(w);
  // a fixed afternoon clock that still runs: phase, agenda and night views depend on the hour (these tests failed after 23:00)
  w.eval(`(() => { const R = Date, off = new R(2026, 10, 24, 14, 0).getTime() - R.now();
    class D extends R { constructor(...a) { super(...(a.length ? a : [R.now() + off])); } static now() { return R.now() + off; } }
    globalThis.Date = D; })();`);
  w.Element.prototype.animate = function () { return {}; };
  Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get() { return 900; }, configurable: true });
  Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { get() { return 700; }, configurable: true });
  w.eval(`const FONT_DATA = '', FONT_EXT_DATA = '', CSS_TEXT = '';\n${src}\n;globalThis.API = { GrafitCard, GrafitElement, Data, HomeView, WeatherView, MediaView, NightView, Host, Shared, cfgOf, demoWorld, capEnd, tomorrowHead, still: v => { MORPH_STILL = v; } };`);
  return w;
}
const realHass = () => ({ states: {}, config: {}, callService: async () => {}, callApi: async () => [], callWS: async () => ({}), connection: { subscribeMessage: async () => () => {} } });
const frame = w => new Promise(r => w.requestAnimationFrame(() => setTimeout(r, 0)));
// a connected card with its config and a hass (demo worlds answer through the real stub)
async function mount(config, { w = page(), hass = realHass() } = {}) {
  const c = w.document.createElement('grafit-card');
  c.setConfig(config);
  w.document.body.appendChild(c);
  c.hass = hass;
  await frame(w);
  return { w, c, hass };
}
const regionOf = (c, k) => c.screenEl.querySelector(`[data-r="${k}"]`);

t('the card is a GrafitElement and keeps its tag, actions and grid', () => {
  const w = page(), { GrafitCard, GrafitElement } = w.API;
  assert.ok(w.customElements.get('grafit-card'));
  assert.ok(GrafitCard.prototype instanceof GrafitElement);
  const c = new GrafitCard();
  const g = c.getGridOptions();
  assert.deepEqual(JSON.parse(JSON.stringify(g)), { columns: 12, min_columns: 6, max_columns: 12, rows: 'auto', min_rows: 3 });
  g.columns = 1;
  assert.equal(c.getGridOptions().columns, 12, 'a fresh object every call');
  for (const a of ['key', 'key-hold', 'sheet-close', 'nav', 'scene', 'light', 'radio', 'house', 'gute-nacht', 'wt-day', 'ov-close', 'ov-go']) assert.equal(typeof c.actions[a], 'function', a);
});

t('no mixin silently replaces a method of the base or of the class body', () => {
  const w = page(), { GrafitElement, Data, HomeView, WeatherView, MediaView, NightView, Host } = w.API;
  const body = src.slice(src.indexOf('class GrafitCard extends'), src.indexOf('// Mixins last'));
  const own = [...body.matchAll(/^  (?:static (?:get )?|async |get )?([A-Za-z_]\w*)\(/gm)].map(m => m[1]);
  assert.ok(own.includes('render') && own.includes('_decorate'), 'the class body was found');
  const base = Object.getOwnPropertyNames(GrafitElement.prototype);
  // replaced on purpose: the host answers hostKind, the card re-states what it overrides after the mixins
  const intended = new Set(['hostKind', 'phase', 'nightRests', 'remount', 'holdDown', 'players', 'tt', 'fetchCalendars', 'subscribeWeather', 'layoutChanged']); // layoutChanged: the weather view redraws its plot when only the content width changed
  const clash = [];
  for (const [n, m] of Object.entries({ Data, HomeView, WeatherView, MediaView, NightView, Host })) {
    for (const k of Object.keys(m)) if ((base.includes(k) || own.includes(k)) && !intended.has(k)) clash.push(`${n}.${k}`);
  }
  assert.deepEqual(clash, []);
});

t('the agenda head is one nowrap row: the heading gives way, the count keeps its line', () => {
  const css = readFileSync(new URL('../card/base.css', import.meta.url), 'utf8');
  assert.match(css, /\.agenda \.head\{[^}]*flex-wrap:nowrap/);
  assert.match(css, /\.agenda \.head > \.cap:first-child\{[^}]*min-width:0[^}]*text-overflow:ellipsis/);
  assert.match(css, /\.agenda \.head > \.cnt\{[^}]*flex:none;white-space:nowrap/);
  assert.match(css, /@container \(max-width:229px\)\{\.agenda \.head > \.cnt \.cw\{display:none\}\}/);
});

t('the agenda head drops the weekday after Morgen, then the count word: parts by priority', () => {
  const css = readFileSync(new URL('../card/base.css', import.meta.url), 'utf8');
  assert.match(css, /\.agenda \.head\[data-nowd\] \.wd\{display:none\}/, 'the weekday goes first, when fitWords marks the head (tests/home-layout.test.mjs measures it)');
  assert.doesNotMatch(css, /max-width:\d+px\)\{\.agenda \.head \.wd/, 'no fixed container width drops the weekday');
  assert.match(css, /@container \(max-width:229px\)\{\.agenda \.head > \.cnt \.cw\{display:none\}\}/);
  const { tomorrowHead } = page().API;
  assert.match(tomorrowHead({ lng: 'de' }, new Date(2026, 10, 25)), /^[^<]*<span class="wd"> · <b>[^<]+<\/b><\/span>$/);
});

t('the agenda head markup keeps the count as one .cnt item whose word can drop', () => {
  const { capEnd } = page().API;
  assert.equal(capEnd('2 Termine'), '<span class="cap cnt">2<span class="cw"> Termine</span></span>');
  assert.equal(capEnd('Frei'), '<span class="cap cnt">Frei</span>');
});

t('a render that follows a size change drops leaving nodes at once and measures no box', () => {
  const w = page(), d = w.document, morph = w.eval('morph');
  const box = d.createElement('div');
  d.body.append(box);
  morph(box, '<p data-k="a" data-out="fade">a</p><p data-k="b">b</p>', true);
  let measured = 0;
  box.firstElementChild.getBoundingClientRect = () => { measured++; return { left: 0, top: 0, width: 10, height: 10 }; };
  w.API.still(true);
  morph(box, '<p data-k="b">b</p>');
  w.API.still(false);
  assert.equal(measured, 0, 'no box measured between the writes and the one layout');
  assert.equal(box.children.length, 1, 'the node is gone, not fading');
  morph(box, '<p data-k="b">b</p><p data-k="c" data-out="fade">c</p>', true);
  measured = 0;
  box.lastElementChild.getBoundingClientRect = () => { measured++; return { left: 0, top: 0, width: 10, height: 10 }; };
  morph(box, '<p data-k="b">b</p>');
  assert.equal(measured, 1, 'outside a size change a leaving node is still pinned where it stood');
});

t('a render keeps the data-row flag of the keys and writes no text that is already whole (each write made the settle measure in a layout of its own)', () => {
  const w = page(), d = w.document, morph = w.eval('morph'), Jetzt = w.API.HomeView;
  const box = d.createElement('div');
  d.body.append(box);
  morph(box, '<div class="home"><div class="homekeys"><button class="key" data-a="key">Licht</button></div></div>', true);
  const key = box.querySelector('.key');
  key.setAttribute('data-row', '');
  morph(box, '<div class="home"><div class="homekeys"><button class="key" data-a="key">Licht</button></div></div>');
  assert.ok(key.hasAttribute('data-row'), 'the flag set by homeRowKeys survives the same html');
  morph(box, '<div class="home"><div class="homekeys"><button class="key" data-a="key" data-x="1">Licht</button></div></div>');
  assert.equal(key.getAttribute('data-x'), '1', 'other attributes still follow the html');
  box.innerHTML = '<div class="home"><div class="agenda"><div class="first"><p><span class="tx">Ganzer Text</span></p></div></div></div>';
  const records = [];
  const mo = new w.MutationObserver(r => records.push(...r));
  mo.observe(box, { characterData: true, subtree: true });
  Jetzt.homeClipTexts.call({}, box);
  assert.equal(mo.takeRecords().length + records.length, 0, 'a text that fits is not assigned again');
});

t('cardSize is a stable estimate from the plan in units of 50 px, v1 height on a legacy card', () => {
  const { GrafitCard } = page().API;
  const plan = (cals, keys, { weather = null, energy = null, rooms = 0, persons = 0, phases = undefined } = {}) => ({ home: { calendars: new Array(cals).fill({}), keys: new Array(keys).fill({ phases }), weather, energy, persons: new Array(persons).fill('person.x') },
    roomOrder: new Array(rooms).fill(0).map((_, i) => `r${i}`), rooms: Object.fromEntries(new Array(rooms).fill(0).map((_, i) => [`r${i}`, { keys: [1] }])) });
  const now = { auto: true, view: 'now' };
  assert.equal(GrafitCard.cardSize(plan(0, 0), now), 4, 'masthead only: 200 px at least');
  assert.equal(GrafitCard.cardSize(plan(0, 3, { rooms: 1 }), now), 8, 'masthead, one key row, one room line: 362 px');
  assert.equal(GrafitCard.cardSize(plan(2, 3, { weather: 'weather.home', rooms: 12 }), now), 15, 'weather, agenda, keys, three room lines at most');
  assert.equal(GrafitCard.cardSize(plan(0, 30, { rooms: 0 }), now), 10, 'key rows stop at three');
  assert.equal(GrafitCard.cardSize(plan(0, 3, { energy: {} }), now) - GrafitCard.cardSize(plan(0, 3), now), 2, 'the energy footer adds about 100 px');
  assert.equal(GrafitCard.cardSize(plan(0, 3, { rooms: 1, persons: 2 }), now) - GrafitCard.cardSize(plan(0, 3, { rooms: 1 }), now), 0, 'the people line is 30 px: under one unit here');
  assert.equal(GrafitCard.cardSize(plan(0, 3, { rooms: 1, persons: 2, weather: 'weather.home' }), now), 9, 'masthead, weather and people lines, keys, one room line: 449 px');
  assert.equal(GrafitCard.cardSize(plan(0, 3, { rooms: 1, phases: ['evening'] }), now), 4, 'keys the day phase does not show take no room');
  assert.equal(GrafitCard.cardSize(plan(0, 3, { rooms: 1, phases: ['day'] }), now), 8, 'keys of the day phase do');
  assert.equal(GrafitCard.cardSize(null, now), 4);
  assert.equal(GrafitCard.cardSize(plan(1, 4), { auto: false, view: 'now' }), 39, 'the legacy card is about 1950 px tall at a column width');
  assert.equal(GrafitCard.cardSize(plan(1, 4), { auto: true, view: 'media' }), 4);
});

t('getCardSize comes from the plan and the world on show, never from states', async () => {
  const { GrafitCard } = page().API;
  const { c: v1 } = await mount({ type: 'custom:grafit-card', demo: 'v1' });
  assert.equal(v1.getCardSize(), 39, 'the v1 demo is a legacy card: its blocks one under the other');
  const { c } = await mount({ type: 'custom:grafit-card', demo: 'family' });
  const size = c.getCardSize();
  assert.equal(size, GrafitCard.cardSize(c.plan, c._cfg));
  c._hass = { ...c._hass, states: {} };
  assert.equal(c.getCardSize(), size, 'the states do not move it');
});

t('getCardSize: the estimate before the first render, the measured height after it, following later growth', async () => {
  const w = page(), { GrafitCard } = w.API;
  const c = w.document.createElement('grafit-card');
  c.setConfig({ type: 'custom:grafit-card', demo: 'family', display: 'card' });
  const est = () => GrafitCard.cardSize(c.plan, c._cfg);
  assert.equal(c.getCardSize(), est(), 'before the render: the plan estimate');
  w.document.body.appendChild(c);
  c.hass = realHass();
  await frame(w);
  let h = 0;
  Object.defineProperty(c, 'offsetHeight', { get() { return h; }, configurable: true });
  assert.equal(c.getCardSize(), est(), 'rendered but not laid out (height 0): still the estimate');
  h = 956;
  assert.equal(c.getCardSize(), 20, 'after the render: ceil(956 / 50)');
  h = 1400;
  assert.equal(c.getCardSize(), 28, 'the Home card grew later: the new height, not the first measure');
  h = 30;
  assert.equal(c.getCardSize(), 4, 'never below the minimum of 4');
  h = 700;
  assert.equal(c.getCardSize(), 14, 'it follows the rendered height every time it is asked');
});

t('Home is a single-cell page: the card host takes its content height, the wall fills its box (a sections grid clipped the card to 72 px)', async () => {
  const { c } = await mount({ type: 'custom:grafit-card', demo: 'family', display: 'card' });
  assert.equal(c.screenEl.style.gridTemplateAreas, '"main"');
  assert.equal(c.screenEl.style.gridTemplateRows, 'auto');
  const { c: wall } = await mount({ type: 'custom:grafit-card', demo: 'family', display: 'wall' });
  assert.equal(wall.screenEl.style.gridTemplateRows, 'minmax(0,1fr)');
});

t('screen tv: arrow focus attached once per mount, roving tabindex after each render, off function runs on unmount', async () => {
  const { w, c } = await mount({ type: 'custom:grafit-card', demo: 'family', screen: 'tv' });
  assert.ok(c.screenEl.hasAttribute('data-tv'), 'Tv.tvAttach marked the screen');
  const off = c._tvOff;
  assert.equal(typeof off, 'function');
  c.render();
  assert.equal(c._tvOff, off, 'attached once, not per render');
  const stops = [...c.root.querySelectorAll('[data-r]')].map(rg => [...rg.querySelectorAll('[tabindex]')].filter(e => e.getAttribute('tabindex') === '0').length);
  assert.ok(stops.every(n => n <= 1), 'one Tab stop per region');
  assert.ok(c.root.querySelector('[data-a="nav"][tabindex]'), 'links with data-a are focusable too');
  w.document.body.removeChild(c);
  assert.equal(c._tvOff, null);
  const { c: plain } = await mount({ type: 'custom:grafit-card', demo: 'family', screen: 'wall' });
  assert.equal(plain._tvOff, undefined, 'no Tv outside the tv screen');
});

t('screen tv: Tab walks every action in document order and leaves the card at both ends (guard 14)', async () => {
  const { w, c } = await mount({ type: 'custom:grafit-card', demo: 'family', screen: 'tv' });
  w.Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 10, height: 10, right: 10, bottom: 10 });
  c.render();
  const items = [...c.root.querySelectorAll('button,[role="slider"],[role="button"],[role="tab"],[tabindex]')];
  assert.ok(items.length > 3);
  const tab = (el, shiftKey) => { const e = new w.KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true }); el.dispatchEvent(e); return e; };
  items[0].focus();
  for (let i = 1; i < items.length; i++) {
    const e = tab(items[i - 1], false);
    assert.ok(e.defaultPrevented, `Tab from item ${i - 1} is ours`);
    assert.equal(c.root.activeElement, items[i], `Tab reaches item ${i}, also a roving item with tabindex -1`);
  }
  assert.equal(tab(items[items.length - 1], false).defaultPrevented, false, 'Tab at the end is the browser\'s');
  items[1].focus();
  assert.ok(tab(items[1], true).defaultPrevented);
  assert.equal(c.root.activeElement, items[0]);
  items[0].focus();
  assert.equal(tab(items[0], true).defaultPrevented, false, 'Shift+Tab at the start is the browser\'s');
});

t('screen eink: the clock stands at the refresh step with the Stand line, no keys, only state lines', async () => {
  const { c } = await mount({ type: 'custom:grafit-card', demo: 'family', screen: 'eink', language: 'en' });
  const stand = c.root.querySelector('.stand');
  assert.ok(stand, 'Stand line');
  const m = /(\d\d):(\d\d)/.exec(stand.textContent);
  assert.ok(m && Number(m[2]) % 15 === 0, stand.textContent);
  const digits = [...c.root.querySelectorAll('.digits .dg')].map(e => e.textContent).join(':');
  assert.equal(digits, `${m[1]}:${m[2]}`, 'the digits show the stamp, not the minute');
  assert.equal(c.root.querySelectorAll('.homekeys').length, 0, 'no keys');
  assert.ok(c.root.querySelector('.on .row'), 'state lines of the rooms');
  const { c: wall } = await mount({ type: 'custom:grafit-card', demo: 'family', screen: 'wall', language: 'en' });
  assert.equal(wall.root.querySelector('.stand'), null);
  assert.ok(wall.root.querySelector('.homekeys'));
});

t('the still route sets the ready title after the first full render, and only on ?grafit-still', async () => {
  const hass = () => ({ ...realHass(), user: { id: 'u1' }, states: { 'light.a': { state: 'on', attributes: {} } } });
  const w = page('http://x.test/?grafit-still');
  await mount({ type: 'custom:grafit-card', demo: 'family' }, { w, hass: hass() });
  assert.equal(w.document.title, 'grafit-ready');
  const w3 = page('http://x.test/');
  await mount({ type: 'custom:grafit-card', demo: 'family' }, { w: w3, hass: hass() });
  assert.notEqual(w3.document.title, 'grafit-ready', 'no still flag, no signal');
});

t('a zero config card draws Home from the plan of a demo house: masthead, keys, no v1 tab line, watch set from the plan', async () => {
  const { c } = await mount({ demo: 'family' });
  assert.equal(c._demoKey.startsWith('family'), true);
  assert.equal(c.view, 'home');
  assert.ok(regionOf(c, 'masthead').innerHTML.includes('class="clock"'), 'the masthead has the clock');
  assert.ok(regionOf(c, 'keys').querySelector('.key'), 'the plan keys are there');
  assert.equal(c.screenEl.querySelector('.nav'), null, 'a card on a dashboard draws no tab line');
  assert.equal(c.screenEl.getAttribute('data-host'), 'card');
  const plan = c.plan;
  assert.ok(plan.home.keys.length > 0);
  for (const k of plan.home.keys) assert.ok(c._watch.has(k.entity), `${k.entity} is watched`);
  assert.ok(c._watch.has('sun.sun'));
  assert.doesNotMatch(c.root.innerHTML, /undefined|NaN|\[object/);
});

t('config parts pick the Home regions that show', async () => {
  const { c } = await mount({ demo: 'family', parts: ['masthead'] });
  assert.ok(regionOf(c, 'masthead').innerHTML.length > 0);
  for (const k of ['keys', 'on', 'foot', 'lead']) assert.equal(regionOf(c, k).innerHTML, '', k);
});

t('view media and view weather show only that view, without a tab line', async () => {
  const media = await mount({ demo: 'family', view: 'media' });
  assert.equal(media.c.view, 'musik');
  assert.ok(media.c.screenEl.classList.contains('v-media'));
  assert.ok(regionOf(media.c, 'main').querySelector('.mu'));
  assert.equal(media.c.screenEl.querySelector('.nav'), null);
  const wx = await mount({ demo: 'family', view: 'weather' });
  assert.equal(wx.c.view, 'wetter');
  assert.ok(wx.c.screenEl.querySelector('.wt'));
  assert.equal(wx.c.screenEl.querySelector('.nav'), null);
});

t('a view the house cannot show falls back to Home', async () => {
  const { c } = await mount({ demo: 'empty', view: 'weather' });
  assert.equal(c.view, 'home');
});

t('a v1 config keeps v1 blocks: tab line, Jetzt view, v1 classes, nav switches the view', async () => {
  const { c } = await mount({ demo: true });   // demo: true is v1's household on this card
  assert.equal(c._v1World, true);
  assert.equal(w(c).API.cfgOf(c).auto, false);
  assert.equal(c.view, 'jetzt');
  assert.ok(c.screenEl.classList.contains('v-jetzt') && c.screenEl.classList.contains('a-1610'));
  assert.ok(c.screenEl.querySelector('.nav a[data-p="musik"]'), 'the v1 tab line');
  c.actions.nav.call(c, 'musik');
  await frame(w(c));
  assert.equal(c.view, 'musik');
  assert.ok(c.screenEl.classList.contains('v-musik'));
  assert.ok(regionOf(c, 'main').querySelector('.mu'));
  c.actions.nav.call(c, 'jetzt');
  await frame(w(c));
  assert.ok(c.screenEl.classList.contains('v-jetzt'));
});
const w = c => c.ownerDocument.defaultView;

t('a card with v1 entity keys is legacy (auto false), one without them is not', () => {
  const { GrafitCard } = page().API;
  assert.equal(GrafitCard.normalize({ weather: 'weather.a' }).auto, false);
  assert.equal(GrafitCard.normalize({}).auto, true);
  assert.equal(GrafitCard.normalize({ auto: true, weather: 'weather.a' }).auto, true);
});

t('set hass with an unrelated change: no DOM write and at most 0.3 ms (spec 11b)', async () => {
  const { c, w: win } = await mount({ demo: 'family' });
  const h0 = c._real;
  const mo = new win.MutationObserver(() => {});
  mo.observe(c.shadowRoot, { subtree: true, childList: true, attributes: true, characterData: true });
  const states = { ...h0.states, 'sensor.unrelated_zz': { state: '1', attributes: {} } };
  const N = 400;
  let spent = 0;
  for (let i = 0; i < N; i++) {
    const h = { ...h0, states: { ...states, 'sensor.unrelated_zz': { state: String(i), attributes: {} } } };
    const t0 = performance.now();
    c.hass = h;
    spent += performance.now() - t0;
  }
  await frame(win);
  assert.equal(mo.takeRecords().length, 0, 'no DOM write');
  assert.equal(c._raf, null, 'no render scheduled');
  assert.ok(spent / N <= 0.3, `${(spent / N).toFixed(3)} ms per set hass`);
  mo.disconnect();
});

t('set hass with one watched key changed: renders once, only that key patched, setter within 4 ms (spec 11b)', async () => {
  const { c, w: win } = await mount({ demo: 'family' });
  const key = c.plan.home.keys.map(k => k.entity).find(id => /^(light|switch|scene|script)\./.test(id)) || c.plan.home.keys[0].entity;
  const before = c.hass.states[key];
  const next = { ...c.hass, states: { ...c.hass.states, [key]: { ...before, state: before.state === 'on' ? 'off' : 'on', last_changed: new Date().toISOString() } } };
  const t0 = performance.now();
  c._setHass(next);
  const took = performance.now() - t0;
  assert.ok(took <= 4, `${took.toFixed(2)} ms`);
  assert.ok(c._raf, 'a render is scheduled');
  let renders = 0;
  const orig = c.regions.bind(c);
  c.regions = ctx => { renders++; return orig(ctx); };
  await frame(win);
  assert.equal(renders, 1);
});

t('the card follows the calendars and the forecast of the plan, once per source', async () => {
  const hass = realHass(), subs = [], api = [];
  hass.connection = { subscribeMessage: async (cb, msg) => { subs.push(msg.entity_id + '|' + msg.forecast_type); return () => {}; } };
  hass.callApi = async (m, path) => { api.push(path.split('?')[0]); return []; };
  const win = page();
  win.API.Shared._reset();
  // a real house: one weather entity and one calendar in the registry-less states are enough for the plan
  hass.states = { 'weather.home_zz': { state: 'sunny', attributes: { temperature: 12 } }, 'calendar.plan_zz': { state: 'off', attributes: { friendly_name: 'Plan' } } };
  const { c } = await mount({}, { w: win, hass });
  await frame(win);
  assert.deepEqual([...new Set(subs)].sort(), ['weather.home_zz|daily', 'weather.home_zz|hourly']);
  assert.ok(api.includes('calendars/calendar.plan_zz'), JSON.stringify(api));
  const n = api.length;
  c.hass = { ...hass, states: { ...hass.states } };
  await frame(win);
  assert.equal(api.length, n, 'no second fetch for the same list');
});

t('display wall mounts the overlay once per page and leaves with the card; the wall nav switches the card view', async () => {
  const win = page();
  const a = await mount({ demo: 'family', display: 'wall' }, { w: win });
  assert.equal(a.c.hostKind(), 'wall');
  assert.equal(win.document.body.lastElementChild.style.position, 'fixed');
  assert.equal(a.c.screenEl.getAttribute('data-host'), 'wall');
  assert.ok(a.c.screenEl.querySelector('.nav'), 'the wall draws the plan tab line');
  const media = a.c.plan.views.find(v => v.id === 'media');
  if (media) {
    a.c.actions.nav.call(a.c, media.path);
    await frame(win);
    assert.equal(a.c.view, 'musik');
    assert.ok(a.c.screenEl.querySelector('.mu'));
  }
  const b = await mount({ demo: 'family', display: 'wall' }, { w: win });
  assert.equal(b.c.hostKind(), 'card', 'a second wall falls back to a card');
  a.c.remove();
  assert.equal(win.document.body.querySelectorAll('div[style*="z-index:10000"]').length, 0);
});

t('a display change through the config mounts the host again and the card still renders', async () => {
  const { c, w: win } = await mount({ demo: 'family' });
  c.setConfig({ demo: 'family', display: 'wall' });
  await frame(win);
  assert.equal(c.hostKind(), 'wall');
  assert.ok(c.screenEl.querySelector('.clock'), 'Home or the night view, both have the clock');
  c.setConfig({ demo: 'family', display: 'card' });
  await frame(win);
  assert.equal(c.hostKind(), 'card');
  assert.ok(c.screenEl.querySelector('.clock'));
  assert.equal(win.document.body.querySelectorAll('div[style*="z-index:10000"]').length, 0);
});

t('disconnect stops the clock, the forecast and the wall; the same card mounts again', async () => {
  const { c, w: win } = await mount({ demo: 'family' });
  c.remove();
  assert.equal(c._started, false);
  assert.equal(c._wxUnsub, null);
  assert.equal(c.root, null);
  win.document.body.appendChild(c);
  await frame(win);
  assert.ok(regionOf(c, 'masthead').innerHTML.length > 0);
});

t('the v1 dialog and toast regions are separate from the sheet layer', async () => {
  const { c, w: win } = await mount({ demo: 'family' });
  c.confirm({ title: 'Titel', cap: 'Kap', go: 'Los', run() {} });
  await frame(win);
  assert.ok(regionOf(c, 'dlg').querySelector('.ov'));
  assert.equal(regionOf(c, 'ov').querySelector('.ov'), null);
  c.actions['ov-close'].call(c);
  await frame(win);
  assert.equal(c._overlay, null);
  assert.equal(c.overlayHtml(), '');
  c.toast('Hallo');
  await frame(win);
  assert.match(regionOf(c, 'toast').innerHTML, /Hallo/);
});

t('a failed service call raises a toast and marks nothing as waiting', async () => {
  const { c, w: win } = await mount({ demo: 'family' });
  c._hass = { ...c._hass, callService: async () => { throw new Error('nope'); } };
  await c.call('light', 'turn_on', { entity_id: 'light.zz' });
  assert.match(c._toast.text, /nope/);
  assert.equal(c.waiting('light.zz'), false);
  await frame(win);
});

t('a second world after the first: the demo switch drops forecast, calendars and dialogs of the old one', async () => {
  const { c } = await mount({ demo: 'family' });
  c.confirm({ title: 'x' });
  c._demoSwitch({ variant: 'studio/admin', house: 'studio', user: 'admin' }, c._real);
  assert.equal(c._overlay, null);
  assert.equal(c._wxUnsub, null);
});

const nightHass = () => ({ ...realHass(), states: { 'input_select.ph_zz': { state: 'nacht', attributes: {}, last_changed: '2026-01-01T00:00:00Z' } } });

t('a legacy card keeps v1 phase rule (phase entity of its config) and the v1 phase classes', async () => {
  const hass = { ...realHass(), states: { 'input_select.ph_zz': { state: 'abend', attributes: {} } } };
  const { c } = await mount({ weather: 'weather.zz', phase_entity: 'input_select.ph_zz' }, { hass });
  assert.equal(c.phase(), 'abend');
  assert.equal(c.ctx.phase, 'evening');
  assert.ok(c.screenEl.classList.contains('abend'));
  assert.equal(c.screenEl.getAttribute('data-phase'), 'evening');
});

t('night: a wall rests on the night view and wakes on a tap on free space; an inline card stays on Home', async () => {
  const wall = await mount({ display: 'wall', phase_entity: 'input_select.ph_zz', auto: true }, { hass: nightHass() });
  assert.equal(wall.c._key, 'nacht');
  assert.ok(wall.c.screenEl.classList.contains('v-nacht'));
  wall.c.onClick({ target: { closest: () => null } });
  await frame(wall.w);
  assert.equal(wall.c._key, 'home', 'awake: the full Home');
  const card = await mount({ phase_entity: 'input_select.ph_zz', auto: true }, { hass: nightHass() });
  assert.equal(card.c.ctx.phase, 'night');
  assert.equal(card.c._key, 'home');
  assert.ok(!card.c.screenEl.classList.contains('nacht'), 'no dark class against a light dashboard');
});

t('the screen wake of the page re-renders and is not the alarm lookup of Data', async () => {
  const { c, w: win } = await mount({ demo: 'family' });
  assert.equal(typeof c.wakeScreen, 'function');
  c._woke = 0;
  let renders = 0;
  const r = c.render.bind(c);
  c.render = () => { renders++; r(); };
  win.dispatchEvent(new win.Event('grafit-wake'));
  assert.equal(renders, 1);
});

t('idle: a view other than the configured one returns after IDLE_MS', async () => {
  const { c, w: win } = await mount({ demo: 'family' });
  c.view = 'wetter';
  c._lastTouch = win.Date.now() - 4 * 60000;
  c._second(new win.Date());
  assert.equal(c.view, null);
  await frame(win);
  assert.equal(c.view, 'home');
});

t('one tap runs its action once although the host and the base both listen on the root', async () => {
  const { c, w: win } = await mount({ demo: 'family' });
  let n = 0;
  c.actions = Object.assign(Object.create(c.actions), { probe() { n++; } });
  const el = win.document.createElement('div');
  el.setAttribute('data-a', 'probe');
  c.screenEl.appendChild(el);
  el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, composed: true }));
  assert.equal(n, 1);
});

t('a render follows a changed source list: the calendars are fetched again only then', async () => {
  const { c, w: win } = await mount({ demo: 'family' });
  let n = 0;
  const f = c.fetchCalendars.bind(c);
  c.fetchCalendars = () => { n++; return f(); };
  c.invalidate();
  await frame(win);
  assert.equal(n, 0, 'same list, no fetch');
  c._calSig = 'other';
  c.invalidate();
  await frame(win);
  assert.equal(n, 1);
});

t('numeric rows (grid_options or getGridOptions): the card sizes like a panel but is mounted and themed as a card, auto rows stay a flowing card', async () => {
  const { c: auto } = await mount({ type: 'custom:grafit-card', demo: 'family', display: 'card' });
  assert.equal(auto.hostKind(), 'card');
  assert.equal(auto.frame.hasAttribute('data-fixed'), false);
  assert.equal(auto.style.height, '');
  const { c: rows } = await mount({ type: 'custom:grafit-card', demo: 'family', display: 'card', grid_options: { rows: 4 } });
  assert.equal(rows.hostKind(), 'panel', 'sized from the box the grid gives');
  assert.equal(rows._mode, 'card', 'mounted as a card');
  assert.equal(rows.screenEl.getAttribute('data-host'), 'panel');
  assert.ok(rows.frame.hasAttribute('data-fixed'));
  assert.equal(rows.style.height, '100%');
  assert.equal(rows.ctx.palette, auto.ctx.palette, 'the palette of a card, not the phase palette of a wall');
  const { c: opt } = await mount({ type: 'custom:grafit-card', demo: 'family', display: 'card' }, {});
  opt.getGridOptions = () => ({ rows: 2 });
  assert.equal(opt.hostKind(), 'panel', 'getGridOptions answers the same way');
  const { c: prev } = await mount({ type: 'custom:grafit-card', demo: 'family', grid_options: { rows: 4 } }, {});
  prev.preview = true;
  assert.equal(prev.hostKind(), 'card', 'the editor preview is always a flowing card');
});

t('hostPrune: text below or right of the box goes, whole boxes once empty, and a later fit brings it back', async () => {
  const { w, c } = await mount({ type: 'custom:grafit-card', demo: 'family', display: 'card', grid_options: { rows: 4 } });
  const home = c.screenEl.querySelector('.home');
  assert.ok(home);
  let boxBottom = 100;
  w.Element.prototype.getClientRects = () => [1];
  w.Element.prototype.getBoundingClientRect = function () { return this === home ? { left: 0, top: 0, right: 100, bottom: boxBottom, width: 100, height: boxBottom } : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; };
  w.Range.prototype.getBoundingClientRect = function () { const n = this.startContainer; return { left: 0, top: 0, right: 50, bottom: n._at || 0 }; };
  const leaves = [...home.querySelectorAll('*')].filter(n => [...n.childNodes].some(k => k.nodeType === 3 && k.nodeValue.trim()));
  assert.ok(leaves.length > 8, 'the Home view has text to prune');
  leaves.forEach((n, i) => { n._at = 30 * (i + 1); });
  c.hostPrune();
  const gone = leaves.filter(n => n.closest('.pruned'));
  assert.deepEqual(gone.map(n => n._at), leaves.filter(n => n._at > boxBottom + 1).map(n => n._at), 'exactly what ends below the box');
  assert.ok(home.querySelector('.pruned'));
  boxBottom = 100000;
  c.hostPrune();
  assert.equal(home.querySelectorAll('.pruned').length, 0, 'nothing is cut once the box is tall');
  // wider than the box: the right edge counts too
  w.Range.prototype.getBoundingClientRect = function () { const n = this.startContainer; return { left: 0, top: 0, right: n === leaves[2] ? 400 : 50, bottom: 0 }; };
  boxBottom = 100;
  c.hostPrune();
  assert.deepEqual(leaves.filter(n => n.closest('.pruned')).map(n => n._at), [leaves[2]._at]);
  // a flowing card is never pruned
  const { c: flow } = await mount({ type: 'custom:grafit-card', demo: 'family', display: 'card' }, { w });
  flow.hostPrune();
  assert.equal(flow.root.querySelectorAll('.pruned').length, 0);
});

t('hostPrune: a button whose text fits but whose box ends below the box goes whole', async () => {
  const { w, c } = await mount({ type: 'custom:grafit-card', demo: 'family', display: 'card', grid_options: { rows: 4 } });
  const home = c.screenEl.querySelector('.home');
  const btn = home.querySelector('button, [data-a]');
  assert.ok(btn && home.contains(btn), 'the Home view has an action');
  w.Element.prototype.getClientRects = () => [1];
  w.Element.prototype.getBoundingClientRect = function () {
    return this === home ? { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }
      : this === btn ? { left: 0, top: 80, right: 100, bottom: 130, width: 100, height: 50 } : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  };
  w.Range.prototype.getBoundingClientRect = () => ({ left: 0, top: 80, right: 50, bottom: 95 });
  c.hostPrune();
  const gone = [...home.querySelectorAll('.pruned')];
  assert.ok(gone.some(n => n === btn || n.contains(btn)), 'the half cut button is gone with its box');
  assert.ok(!home.querySelector('.clock .digits')?.closest('.pruned'), 'what fits stays');
});

t('homeClipped: a view that is not cut is measured as it stands, the animations are only touched when it is cut (one layout per rotation)', async () => {
  const { c } = await mount({ type: 'custom:grafit-card', demo: 'family', display: 'wall' });
  let seeks = 0;
  c.screenEl.getAnimations = () => { seeks++; return []; };
  assert.equal(c.homeClipped([{ scrollHeight: 100, clientHeight: 100 }]), false);
  assert.equal(seeks, 0, 'no second look, nothing touched');
  assert.equal(c.homeClipped([{ scrollHeight: 140, clientHeight: 100 }]), true);
  assert.equal(seeks, 1, 'a cut view is looked at again with every animation at its end state');
  assert.equal(c.homeClipped([{ scrollHeight: 140, clientHeight: 139.5 }]), false, 'a pixel of rounding is not a cut');
});

t('homeCutFit remembers the cut of a size it settled on, so a rotation back renders at it at once', async () => {
  const { c } = await mount({ type: 'custom:grafit-card', demo: 'family', display: 'wall' });
  const fit = { foot: false, also: false, on: 3, keyRows: 1, lead: null };
  c._homeSig = null;
  assert.equal(c.homeCutFit(fit, 'tall').on, 3);
  c._homeCut = 2; c._homeCuts.set('tall', 2);               // what homeSettle does after two steps
  assert.equal(c.homeCutFit(fit, 'wide').on, 3, 'a new situation starts from the estimate');
  assert.equal(c.homeCutFit(fit, 'tall').on, 1, 'the known one starts at its two steps');
  for (let i = 0; i < 30; i++) { c.homeCutFit(fit, `s${i}`); c._homeCuts.set(`s${i}`, 1); }
  assert.ok(c._homeCuts.size <= 25, 'the memory stays small');
});

// ---- the first-run wizard is asked for by the card itself (94-setup-wizard setupMaybeOpen, called after the first render) ----

// a page on the Home view of a dashboard at /grafit-dash; every show-dialog that reaches the document is recorded
function setupPage() {
  const w = page('http://x.test/grafit-dash/home');
  w.shows = [];
  w.document.addEventListener('show-dialog', e => w.shows.push(e.detail));
  return w;
}
const adminHass = (w, user = 'admin') => w.API.demoWorld('family', { user }).hass;

t('first render: an admin on Home without a setup version gets exactly one show-dialog, and a second hass or a second card adds none', async () => {
  const w = setupPage(), hass = adminHass(w);
  const { c } = await mount({ type: 'custom:grafit-card', _grafit_origin: 'home', _grafit_setup: 1, view: 'now', display: 'card' }, { w, hass });
  assert.equal(w.shows.length, 1);
  assert.equal(w.shows[0].dialogTag, 'grafit-setup-dialog');
  assert.equal(w.shows[0].addHistory, true);
  assert.deepEqual(JSON.parse(JSON.stringify(w.shows[0].dialogParams)), { urlPath: 'grafit-dash' });
  c.hass = { ...hass };
  await frame(w);
  await mount({ type: 'custom:grafit-card', _grafit_origin: 'home', _grafit_setup: 1, view: 'now', display: 'card' }, { w, hass });
  assert.equal(w.shows.length, 1, 'neither a later hass nor a re-mounted card asks again');
});

t('first render: a non-admin, and a card without the marker never ask', async () => {
  const w = setupPage();
  await mount({ type: 'custom:grafit-card', _grafit_origin: 'home', _grafit_setup: 1, view: 'now', display: 'card' }, { w, hass: adminHass(w, 'nonadmin') });
  await mount({ type: 'custom:grafit-card', view: 'now', display: 'card' }, { w, hass: adminHass(w) });
  assert.equal(w.shows.length, 0);
});

t('an editor preview card never asks, whether it carries _grafit_preview or sits inside a preview stage', async () => {
  const w = setupPage(), hass = adminHass(w);
  await mount({ type: 'custom:grafit-card', _grafit_origin: 'home', _grafit_setup: 1, _grafit_preview: 1, view: 'now', display: 'card' }, { w, hass });
  assert.equal(w.shows.length, 0, 'the preview stamp closes the door (plan 5.2 rule 8)');
  // the stamp is gone but the card hangs under a stage: the stage alone is enough
  const stage = w.document.createElement('div');
  stage.setAttribute('data-pv', '');
  w.document.body.appendChild(stage);
  const c = w.document.createElement('grafit-card');
  c.setConfig({ type: 'custom:grafit-card', _grafit_origin: 'home', _grafit_setup: 1, view: 'now', display: 'card' });
  stage.appendChild(c);
  c.hass = hass;
  await frame(w);
  assert.equal(w.shows.length, 0, 'inside [data-pv] (rule 8)');
});

t('the wall view and ?grafit-screen=wall never ask', async () => {
  const w = setupPage();
  await mount({ type: 'custom:grafit-card', _grafit_origin: 'wall', _grafit_setup: 1, view: 'now', display: 'wall', screen: 'wall' }, { w, hass: adminHass(w) });
  const q = page('http://x.test/grafit-dash/home?grafit-screen=wall');
  q.shows = [];
  q.document.addEventListener('show-dialog', e => q.shows.push(e.detail));
  await mount({ type: 'custom:grafit-card', _grafit_origin: 'home', _grafit_setup: 1, view: 'now', display: 'card' }, { w: q, hass: adminHass(q) });
  assert.equal(w.shows.length + q.shows.length, 0);
});

t('the frame language follows the household language that arrives with hass, after the mount', async () => {
  const { c } = await mount({ type: 'custom:grafit-card', demo: 'family', language: 'de' });
  assert.equal(c.frame.lang, 'de');
  c.setConfig({ type: 'custom:grafit-card', demo: 'family', language: 'en' });
  c.hass = realHass();
  await frame(c.ownerDocument.defaultView);
  assert.equal(c.frame.lang, 'en');
});
