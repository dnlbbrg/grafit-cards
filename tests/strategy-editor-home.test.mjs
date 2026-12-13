// Strategy editor, issue #9: the Home row in Ansichten (eye, handle, last eye locked) and the Startseite panel
// (blocks, parts, rooms), every write diff only. Real DOM through jsdom on the demo households.
// Run: node --test tests/strategy-editor-home.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const { JSDOM } = require(require.resolve('jsdom', { paths: [root] }));
const dir = new URL('../card/src/', import.meta.url);
import { HA_STANDIN } from './lib/ha-standin.mjs';
const names = readdirSync(dir).filter(f => f.endsWith('.js') && !/^(99|92|90|85)-/.test(f)).sort().map(f => f.slice(0, -3));
const SRC = names.map(f => readFileSync(new URL(`${f}.js`, dir), 'utf8')).join('\n');
const PRELUDE = `
const CSS_TEXT = ''; function injectFont() {}
customElements.define('grafit-strategy-editor', GrafitStrategyEditor);
globalThis.X = { GrafitStrategyEditor, demoWorld, Shared, vwHomeFloor };
`;
const windows = [];
after(() => windows.forEach(w => w.close()));
const tick = () => new Promise(r => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 5; i++) await tick(); };
const js = v => JSON.parse(JSON.stringify(v));

function boot() {
  const w = new JSDOM('<!doctype html><body></body>', { url: 'http://x.test/grafit-dash/home', runScripts: 'outside-only', pretendToBeVisual: true }).window;
  windows.push(w);
  w.eval(HA_STANDIN);
  w.eval(SRC + PRELUDE);
  return w;
}
async function editor(w, config = { type: 'custom:grafit' }, { house = 'family', lang = 'en' } = {}) {
  w.X.Shared._reset();
  const hass = { ...w.X.demoWorld(house, { user: 'admin', now: new Date('2026-11-24T10:00:00Z') }).hass, locale: { language: lang } };
  const el = w.document.createElement('grafit-strategy-editor');
  const events = [];
  el.addEventListener('config-changed', e => events.push(js(e.detail.config)));
  el.setConfig(config);
  el.hass = hass;
  w.document.body.appendChild(el);
  await settle();
  return { el, events, hass };
}
const q = (el, sel) => [...el.shadowRoot.querySelectorAll(sel)];
const click = el => el.dispatchEvent(new (el.ownerDocument.defaultView.MouseEvent)('click', { bubbles: true, composed: true }));
const txt = el => el.textContent.replace(/\s+/g, ' ').trim();
const HOME = 'details.pn[data-r="home"]', VIEWS = 'details.pn[data-r="views"]';
const block = (el, k) => q(el, `${HOME} [data-list="home"] .li[data-k="${k}"]`)[0];
const altMove = (el, scope, k, key) => q(el, `${scope} .li[data-k="${k}"] .hd`)[0].dispatchEvent(new (el.ownerDocument.defaultView.KeyboardEvent)('keydown', { key, altKey: true, bubbles: true, composed: true, cancelable: true }));
const formChange = (el, id, value) => q(el, `[data-form="${id}"]`)[0].dispatchEvent(new (el.ownerDocument.defaultView.CustomEvent)('value-changed', { detail: { value }, bubbles: true, composed: true }));

test('Ansichten: Home has the eye and the handle, the eye hides it, and the last visible eye is locked', async () => {
  const w = boot();
  const { el, events } = await editor(w);
  const home = q(el, `${VIEWS} .li[data-k="home"]`)[0];
  assert.ok(home.querySelector('[data-a="view-hide"]') && home.querySelector('.hd'));
  click(home.querySelector('[data-a="view-hide"]'));
  assert.deepEqual(events.at(-1).views, { hide: ['home'] });
  assert.ok(q(el, `${VIEWS} .li.off[data-k="home"]`)[0], 'a hidden Home is a dimmed row');
  // hide every other view: the one left cannot be hidden
  const ids = q(el, `${VIEWS} .li[data-k]`).map(r => r.dataset.k).filter(k => k !== 'home');
  const { el: e2, events: ev2 } = await editor(w, { type: 'custom:grafit', views: { hide: ids } });
  const eyes = q(e2, `${VIEWS} .li:not(.off) [data-a="view-hide"]`);
  assert.equal(eyes.length, 1);
  assert.equal(eyes[0].getAttribute('aria-disabled'), 'true');
  assert.equal(eyes[0].getAttribute('title'), 'At least one view stays visible.');
  click(eyes[0]);
  assert.equal(ev2.length, 0, 'a locked eye writes nothing');
});

test('Ansichten: moving Home writes views.order with home, moving it back deletes the key', async () => {
  const w = boot();
  const { el, events } = await editor(w);
  const first = q(el, `${VIEWS} .li[data-k]`)[0].dataset.k;
  assert.equal(first, 'home');
  assert.match(txt(q(el, `${VIEWS} .li[data-k="home"]`)[0]), /opens first/);
  altMove(el, VIEWS, 'home', 'ArrowDown');
  const order = events.at(-1).views.order;
  assert.ok(order.includes('home') && order[0] !== 'home', JSON.stringify(order));
  assert.doesNotMatch(txt(q(el, `${VIEWS} .li[data-k="home"]`)[0]), /opens first/, 'only the first view says so');
  altMove(el, VIEWS, 'home', 'ArrowUp');
  assert.equal(events.at(-1).views, undefined, 'equal to automatic: the key goes');
});

test('Startseite: the panel lists the blocks, shown ones first, the ones this house cannot show as rows without controls', async () => {
  const w = boot();
  const { el } = await editor(w, { type: 'custom:grafit' }, { house: 'studio' });
  assert.ok(q(el, HOME)[0], 'the panel is there');
  const ks = q(el, `${HOME} [data-list="home"] .li[data-k]`), empty = ks.filter(r => r.classList.contains('empty')).map(r => r.dataset.k);
  assert.deepEqual(ks.slice(0, 2).map(r => r.dataset.k), ['main', 'now']);
  assert.deepEqual(empty.sort(), ['agenda', 'energy', 'media', 'rooms', 'weather']);
  for (const r of ks.filter(r => r.classList.contains('empty'))) {
    assert.equal(r.querySelectorAll('button').length, 0, `${r.dataset.k} has no control`);
    assert.ok(txt(r.querySelector('.s')).length > 5, 'the reason is the sub line');
  }
  assert.match(txt(block(el, 'weather')), /No weather entity found/);
  for (const r of ks.filter(r => !r.classList.contains('empty'))) assert.ok(r.querySelector('[data-a="home-wide"][aria-pressed]') && r.querySelector('[data-a="home-block"]'), r.dataset.k);
  assert.match(txt(q(el, `${HOME} .ps`)[0]), /^Home card, Now on/);
});

test('Startseite: eye, order and width write home.blocks and home.wide, diff only', async () => {
  const w = boot();
  const { el, events } = await editor(w);
  const eye = k => block(el, k).querySelector('[data-a="home-block"]');
  click(eye('now'));
  assert.deepEqual(events.at(-1).home, { blocks: ['main', 'rooms'] });
  click(eye('now'));
  assert.deepEqual(events.at(-1).home, { blocks: ['main', 'rooms', 'now'] }, 'a block shown again comes in at the end');
  click(eye('now'));
  click(eye('weather'));
  assert.deepEqual(events.at(-1).home, { blocks: ['main', 'rooms', 'weather'] });
  click(eye('weather'));
  click(eye('now'));
  assert.deepEqual(events.at(-1).home, { blocks: ['main', 'rooms', 'now'] });
  const back = await editor(w);
  click(block(back.el, 'weather').querySelector('[data-a="home-block"]'));
  click(block(back.el, 'weather').querySelector('[data-a="home-block"]'));
  assert.equal(back.events.at(-1).home, undefined, 'back to the default list: home goes with it');
  const mv = await editor(w);
  altMove(mv.el, HOME, 'main', 'ArrowDown');
  assert.deepEqual(mv.events.at(-1).home, { blocks: ['now', 'main', 'rooms'] });
  altMove(mv.el, HOME, 'main', 'ArrowUp');
  assert.equal(mv.events.at(-1).home, undefined);
  const wide = k => block(back.el, k).querySelector('[data-a="home-wide"]');
  assert.equal(wide('now').getAttribute('aria-pressed'), 'false');
  click(wide('now'));
  assert.deepEqual(back.events.at(-1).home, { wide: ['now'] });
  assert.equal(wide('now').getAttribute('aria-pressed'), 'true');
  click(wide('now'));
  assert.equal(back.events.at(-1).home, undefined);
});

test('Startseite: the last shown block cannot be hidden', async () => {
  const w = boot();
  const { el, events } = await editor(w, { type: 'custom:grafit', home: { blocks: ['now'] } });
  const eye = block(el, 'now').querySelector('[data-a="home-block"]');
  assert.equal(eye.getAttribute('aria-disabled'), 'true');
  const n = events.length;
  click(eye);
  assert.equal(events.length, n);
});

test('Startseite: a block of the config that this house cannot show stays in the list when others are written', async () => {
  const w = boot();
  const { el, events } = await editor(w, { type: 'custom:grafit', home: { blocks: ['main', 'media', 'now'] } }, { house: 'studio' });
  assert.ok(block(el, 'media').classList.contains('empty'));
  click(block(el, 'now').querySelector('[data-a="home-block"]'));
  assert.deepEqual(events.at(-1).home.blocks, ['main', 'media']);
  const mv = await editor(w, { type: 'custom:grafit', home: { blocks: ['main', 'media', 'now'] } }, { house: 'studio' });
  altMove(mv.el, HOME, 'now', 'ArrowUp');
  assert.deepEqual(mv.events.at(-1).home.blocks, ['now', 'main', 'media'], 'moving keeps the block this house cannot show');
});

test('Startseite: the parts of the Home card are switches that write home.parts, only while the card is on Home', async () => {
  const w = boot();
  const { el, events } = await editor(w);
  const sws = q(el, `${HOME} [data-form^="home_part_"]`).map(f => f.dataset.form);
  assert.deepEqual(sws.filter(s => s !== 'home_part_energy'), ['home_part_masthead', 'home_part_attention', 'home_part_lead', 'home_part_keys']);
  formChange(el, 'home_part_lead', { on: false });
  assert.deepEqual(events.at(-1).home, { parts: ['masthead', 'attention', 'keys'] });
  formChange(el, 'home_part_lead', { on: true });
  assert.equal(events.at(-1).home, undefined, 'the default parts: home goes');
  formChange(el, 'home_part_lead', { on: true });
  const n = events.length;
  formChange(el, 'home_part_lead', { on: true });
  assert.equal(events.length, n, 'an unchanged switch writes nothing');
  for (const p of ['masthead', 'attention', 'lead', 'keys']) formChange(el, `home_part_${p}`, { on: false });
  assert.deepEqual(events.at(-1).home, { parts: [] }, 'every part off is a choice: the empty list is kept');
  assert.match(txt(block(el, 'main')), /Off, every part is switched off/);
  click(block(el, 'main').querySelector('[data-a="home-block"]'));
  assert.equal(q(el, `${HOME} [data-form^="home_part_"]`).length, 0, 'no card, no parts');
});

test('Startseite: the room eyes show the automatic choice, the first tap writes the whole list, Automatisch deletes it', async () => {
  const w = boot();
  const { el, events } = await editor(w, { type: 'custom:grafit' }, { lang: 'de', house: 'estate' });
  const rows = q(el, `${HOME} .ls:not([data-list]) .li[data-k]`);
  assert.ok(rows.length >= 3);
  const auto = rows.filter(r => !r.classList.contains('off')).map(r => r.dataset.k);
  assert.ok(auto.length >= 1 && auto.length < rows.length, 'automatic is one floor, not every room');
  assert.match(txt(q(el, `${HOME} .pb > .hp`)[1]), /^Automatisch: die Räume (im|der Etage)/);
  assert.equal(q(el, `[data-a="home-rooms-auto"]`).length, 0, 'no reset while automatic');
  const other = rows.find(r => r.classList.contains('off')).dataset.k;
  click(rows.find(r => r.dataset.k === other).querySelector('[data-a="home-room"]'));
  assert.deepEqual(events.at(-1).home.rooms, auto.concat(other));
  click(q(el, `${HOME} .li[data-k="${auto[0]}"] [data-a="home-room"]`)[0]);
  assert.deepEqual(events.at(-1).home.rooms, auto.slice(1).concat(other));
  click(q(el, '[data-a="home-rooms-auto"]')[0]);
  assert.equal(events.at(-1).home, undefined, 'Automatisch deletes home.rooms and the emptied home');
});

test('Startseite: hiding every room keeps the empty list (a choice), an unknown id is kept as written', async () => {
  const w = boot();
  const { el, events } = await editor(w, { type: 'custom:grafit' }, { house: 'estate' });
  const rows = q(el, `${HOME} .ls:not([data-list]) .li[data-k]`).filter(r => !r.classList.contains('off'));
  for (const r of rows) click(q(el, `${HOME} .li[data-k="${r.dataset.k}"] [data-a="home-room"]`)[0]);
  assert.deepEqual(events.at(-1).home, { rooms: [] });
  const { el: e2, events: ev2 } = await editor(w, { type: 'custom:grafit', home: { rooms: ['nowhere', rows[0].dataset.k] } }, { house: 'estate' });
  click(q(e2, `${HOME} .li[data-k="${rows[0].dataset.k}"] [data-a="home-room"]`)[0]);
  assert.deepEqual(ev2.at(-1).home, { rooms: ['nowhere'] }, 'an id the house does not know is kept as written');
});

test('Startseite: opening the panel shows the home view on the phone preview, the strings exist in both languages', async () => {
  const w = boot();
  const { el } = await editor(w);
  const d = q(el, HOME)[0];
  d.open = true;
  d.dispatchEvent(new w.Event('toggle'));
  assert.equal(el._pvView, 'home');
  assert.equal(el._screen, 'phone');
  const src = readFileSync(new URL('../card/src/04-strings-de-strategy.js', import.meta.url), 'utf8');
  const keys = f => new Set([...readFileSync(new URL(`../card/src/04-strings-${f}-strategy.js`, import.meta.url), 'utf8').matchAll(/'(strategy\.(?:home[a-z_]*|views_last|view_home_first))'/g)].map(m => m[1]));
  assert.ok(src.length && keys('de').size >= 30);
  assert.deepEqual([...keys('de')].sort(), [...keys('en')].sort());
  assert.ok(!/[—–]/.test(src), 'no dash punctuation in the German strings');
});
