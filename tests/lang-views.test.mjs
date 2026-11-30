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
  w.eval(`const FONT_DATA = '', FONT_EXT_DATA = '', CSS_TEXT = '';\n${src}\n;globalThis.API = { dateLong, dayName, viewLng, normalizeConfig, GrafitCard, GrafitElement, Data, HomeView, WeatherView, MediaView, NightView, Host, Shared, cfgOf, demoWorld , still: v => { MORPH_STILL = v; } };`);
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


const nightHass = () => ({ ...realHass(), states: { 'input_select.ph_zz': { state: 'nacht', attributes: {}, last_changed: '2026-01-01T00:00:00Z' } } });
const textOf = c => { const x = c.screenEl.cloneNode(true); x.querySelectorAll('style,script').forEach(n => n.remove()); return x.textContent.replace(/\s+/g, ' ').trim(); };
// UI words a German card shows; the demo households name their own things in German, so those words are not on the list
const GERMAN = /(?<![\p{L}])(heute|morgen|frei|termine?|ganztägig|wetter|regen|uhr|nichts|nächste|nächsten|stunden|abend|wecker|trocken|feuchte|druck|sicht|böen|hinweise|draußen|jetzt|schließen|kein|keine|arbeitstag|wochenende|bis|und|auch|mit|noch|steht)(?![\p{L}])/giu;
const germanIn = s => [...new Set((s.match(GERMAN) || []).map(x => x.toLowerCase()))];
// the agenda of the day is empty: the head and the empty state of Home speak the card language
async function homeOf(language) {
  const { c } = await mount({ demo: 'family', language, screen: 'wall' });
  c.agenda = () => [];
  c._html = {};
  c.render();
  return c;
}

t('an English card has no German word in Home, the empty agenda, the weather view and the night view', async () => {
  const home = textOf(await homeOf('en'));
  assert.match(home, /Tuesday|Wednesday|Monday|Thursday|Friday|Saturday|Sunday/);
  assert.match(home, /Nothing else on today|Nothing on tomorrow|Free today|Free tomorrow/);
  assert.deepEqual(germanIn(home), [], home);
  const wx = textOf((await mount({ demo: 'family', view: 'weather', language: 'en' })).c);
  assert.deepEqual(germanIn(wx), [], wx);
  const night = await mount({ display: 'wall', phase_entity: 'input_select.ph_zz', auto: true, language: 'en' }, { hass: nightHass() });
  assert.equal(night.c._key, 'nacht');
  assert.deepEqual(germanIn(textOf(night.c)), [], textOf(night.c));
});

t('a German card keeps its German words: date, agenda head and empty state, weather, night', async () => {
  const home = textOf(await homeOf('de'));
  assert.match(home, /(Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag), \d+\. (Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)/);
  assert.match(home, /Heute steht nichts mehr an\.|Morgen steht nichts an\./);
  assert.match(textOf((await mount({ demo: 'family', view: 'weather', language: 'de' })).c), /Nächste 24 Stunden/);
  const night = await mount({ display: 'wall', phase_entity: 'input_select.ph_zz', auto: true, language: 'de' }, { hass: nightHass() });
  assert.match(textOf(night.c), /Kein Wecker für morgen/);
});

t('dateLong follows the language: German byte for byte, English through Intl', () => {
  const w = page(), d = new Date(2026, 10, 24);
  assert.equal(w.API.dateLong(d), 'Dienstag, 24. November');
  assert.equal(w.API.dateLong(d, 'de'), 'Dienstag, 24. November');
  assert.equal(w.API.dateLong(d, 'en'), 'Tuesday, November 24');
  assert.equal(w.API.dayName(d, 'en', true), 'Tue');
  assert.equal(w.API.dayName(d), 'Dienstag');
});

t('viewLng: cfg.language wins over the hass locale; a bare view stays German', () => {
  const w = page(), viewLng = w.API.viewLng, cfg = w.API.normalizeConfig;
  assert.equal(viewLng({}), 'de');
  assert.equal(viewLng({ hass: { locale: { language: 'en' } }, _cfg: cfg({}) }), 'en');
  assert.equal(viewLng({ hass: { locale: { language: 'en' } }, _cfg: cfg({ language: 'de' }) }), 'de');
  assert.equal(viewLng({ hass: {}, _cfg: cfg({}) }), 'de');
});

t('eink.css: a keyed part is opaque from its first frame, and a still does not stagger the page', () => {
  assert.match(readFileSync(new URL('../card/eink.css', import.meta.url), 'utf8'), /\[data-screen=eink\] \[data-in\]\{opacity:1 !important\}/);
  assert.match(src, /arrive\(opts\) \{\n    if \(this\.screenEl && this\.screenEl\.dataset\.screen === 'eink'\) return;/);
});
