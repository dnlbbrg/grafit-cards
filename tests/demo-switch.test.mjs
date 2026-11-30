// The demo switch is a hard rebuild: with real content on screen (toast, head numbers, a slider drag) the first render
// after the switch holds nothing real, even though exit animations never finish.
// Real DOM through jsdom (<repo>/node_modules). Run this file with node --test.
import { test, after } from 'node:test';
import strict from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const assert = strict;
const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const hasJsdom = existsSync(`${root}node_modules/jsdom`);
const { JSDOM } = hasJsdom ? require(require.resolve('jsdom', { paths: [root] })) : {};

const dir = new URL('../card/src/', import.meta.url);
const src = readdirSync(dir).filter(f => f.endsWith('.js')).sort().map(f => {
  const s = readFileSync(new URL(f, dir), 'utf8');
  return f === '90-element.js' ? s.slice(0, s.indexOf('function injectFont')) : s; // the font loader needs FONT_DATA from the build
}).join('\n');

const windows = [];
after(() => windows.forEach(w => w.close())); // the card's ticks and the demo world's timers stop with the window

// a fresh window per test; animate never finishes, like an exit animation that is still running
const boot = () => {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://x.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  windows.push(w);
  w.Element.prototype.animate = function () { return {}; };
  w.fully = undefined;
  w.eval(`${src}\nfunction injectFont() {} const CSS_TEXT = "";`);
  return { w };
};

const REAL_INSIDE = 'sensor.real_inside';
const real = calls => ({
  states: { [REAL_INSIDE]: { state: '5', attributes: {} } },
  callService: (...a) => calls.push(a), callApi: async () => ({}), callWS: async () => [], connection: { subscribeMessage: async () => () => {} },
});

// real card on screen: a toast and the head numbers
const realScreen = () => {
  const b = boot(), calls = [];
  const c = b.w.document.createElement('grafit-card');
  c.setConfig({ temperature_inside: REAL_INSIDE });
  c.phase = () => 'tag';
  c.nightRests = () => false;
  b.w.document.body.appendChild(c);
  c.hass = real(calls);
  c.render();
  c.toast('Real toast text');
  c.render();
  return { ...b, c, calls };
};
const leaksIn = root => {
  const h = root.innerHTML;
  return ['Real toast text', 'class="toast"'].filter(m => h.includes(m));
};
const goDemo = (w, c, extra = {}) => {
  w.history.pushState({}, '', '/?grafit-demo');
  const h = { ...c._real, states: { ...c._real.states, ...extra } };
  c.hass = h;
  c.render(); // the first render after the switch, nothing awaited
};

const t = hasJsdom ? test : (name, fn) => test.skip(`jsdom missing: run npm install (${name})`, fn);

t('the real toast is gone on the first render after the switch', () => {
  const { w, c } = realScreen();
  assert.ok(leaksIn(c.root).includes('Real toast text'), 'real content is up');
  goDemo(w, c);
  assert.deepEqual(leaksIn(c.root), []);
  for (const n of c.root.querySelectorAll('*')) assert.ok(!n._gone, 'no leaving node survives');
});

t('head numbers show the demo value on the first frame, not a count from the real one', () => {
  const { w, c } = realScreen();
  const iv = () => c.root.querySelector('[data-k="jetzt-iv"]');
  assert.equal(iv().textContent, '5\u202f°C');
  goDemo(w, c);
  const demo = Math.round(parseFloat(c.hass.states['sensor.demo_innen'].state));
  assert.notEqual(demo, 5, 'the demo value differs from the real one');
  assert.equal(iv().textContent, `${demo}\u202f°C`);
});

t('a slider drag at the switch neither keeps the real screen up nor calls the real hass on release', () => {
  const { w, c } = realScreen();
  const el = w.document.createElement('div');
  el.dataset.slider = 'media_player.demo_kueche';
  el.innerHTML = '<i class="fill"></i><i class="th"></i>';
  c.root.querySelector('.screen').appendChild(el);
  c.sliderDown({ clientX: 10, pointerId: 1 }, el);
  assert.equal(c._drag, true);
  goDemo(w, c);
  assert.equal(c._drag, false);
  assert.deepEqual(leaksIn(c.root), []);
  const calls = [];
  c.call = (...a) => calls.push(a); // the old release handler would still send its volume_set
  el.dispatchEvent(new w.Event('pointerup'));
  assert.deepEqual(calls, []);
});

// ----- the three switches and the way back -----
const mount = (w, cfg, hass) => {
  const c = w.document.createElement('grafit-card');
  c.setConfig(cfg);
  c.phase = () => 'tag';
  c.nightRests = () => false;
  w.document.body.appendChild(c);
  c.hass = hass;
  c.render();
  return c;
};
const innerText = c => c.root.querySelector('[data-k="jetzt-iv"]').textContent;

t('cfg.demo switches the demo on and back off again, restoring the real config and hass', () => {
  const { w } = boot(), calls = [], h = real(calls);
  const c = mount(w, { temperature_inside: REAL_INSIDE, demo: true }, h);
  assert.ok(c._demo, 'the world is on');
  assert.notEqual(c.hass, h);
  assert.notEqual(innerText(c), '5\u202f°C');
  c.setConfig({ temperature_inside: REAL_INSIDE });
  c.hass = h;
  c.render();
  assert.ok(!c._demo);
  assert.equal(c.hass, h, 'the real hass is back');
  assert.equal(innerText(c), '5\u202f°C', 'the real config is back');
  assert.deepEqual(calls, []);
});

t('?grafit-demo switches the demo on, and removing it switches back to the real hass', () => {
  const { w } = boot(), h = real([]);
  const c = mount(w, { temperature_inside: REAL_INSIDE }, h);
  assert.ok(!c._demo);
  w.history.pushState({}, '', '/?grafit-demo');
  c.hass = h;
  assert.ok(c._demo);
  w.history.pushState({}, '', '/');
  c.hass = h;
  c.render();
  assert.ok(!c._demo);
  assert.equal(c.hass, h);
  assert.equal(innerText(c), '5\u202f°C');
});

t('localStorage grafit_demo switches the demo on, and clearing it switches back', () => {
  const { w } = boot(), h = real([]);
  const c = mount(w, { temperature_inside: REAL_INSIDE }, h);
  w.localStorage.setItem('grafit_demo', '1');
  c.hass = h;
  assert.ok(c._demo);
  w.localStorage.removeItem('grafit_demo');
  c.hass = h;
  c.render();
  assert.ok(!c._demo);
  assert.equal(innerText(c), '5\u202f°C');
});

t('a storage that throws leaves the demo off instead of breaking the card', () => {
  const { w } = boot();
  Object.defineProperty(w, 'localStorage', { get() { throw new Error('denied'); } });
  const c = mount(w, { temperature_inside: REAL_INSIDE }, real([]));
  assert.ok(!c._demo);
});
