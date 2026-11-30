// One config contract for order (plan 2026-11-28 §6, C1 and C3): the writers (arrange mode, editor drag, editor reset) and the
// readers (plan, columns, editor lists) cannot contradict each other. Real functions on the demo family house, nothing copied.
// Run: node --test tests/order-contract.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { HA_STANDIN } from './lib/ha-standin.mjs';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const { JSDOM } = require(require.resolve('jsdom', { paths: [root] }));
const dir = new URL('../card/src/', import.meta.url);
const names = readdirSync(dir).filter(f => f.endsWith('.js') && !/^(99|92|90|85)-/.test(f)).sort().map(f => f.slice(0, -3));
const SRC = names.map(f => readFileSync(new URL(`${f}.js`, dir), 'utf8')).join('\n');
const PRELUDE = `
const CSS_TEXT = ''; function injectFont() {}
customElements.define('grafit-strategy-editor', GrafitStrategyEditor);
globalThis.X = { arrangeApply, normalizeStrategy, planCfgOf, Shared, demoWorld, colFlow };
`;
const windows = [];
after(() => windows.forEach(w => w.close()));
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0)); };
const js = v => JSON.parse(JSON.stringify(v));

function boot() {
  const w = new JSDOM('<!doctype html><body></body>', { url: 'http://x.test/grafit-dash/home', runScripts: 'outside-only', pretendToBeVisual: true }).window;
  windows.push(w);
  w.eval(HA_STANDIN);
  w.eval(SRC + PRELUDE);
  return w;
}
const q = (el, sel) => [...el.shadowRoot.querySelectorAll(sel)];
async function editor(w, config) {
  w.X.Shared._reset();
  const hass = { ...w.X.demoWorld('family', { user: 'admin', now: new Date('2026-11-24T10:00:00Z') }).hass, locale: { language: 'en' } };
  const el = w.document.createElement('grafit-strategy-editor');
  const events = [];
  el.addEventListener('config-changed', e => events.push(js(e.detail.config)));
  el.setConfig(config);
  el.hass = hass;
  w.document.body.appendChild(el);
  await settle();
  return { el, events, hass };
}
const roomsShown = el => q(el, '.ls[data-list^="rooms:"] .li[data-k]:not(.off)').map(r => r.dataset.k);
const planOrder = (w, hass, raw) => {
  const cfg = w.X.normalizeStrategy(raw), plan = w.X.Shared.plan(hass, w.X.planCfgOf(cfg), undefined);
  return js(plan.roomOrder.filter(x => x !== '_unassigned' && plan.rooms[x]));
};
const altDown = (el, k) => q(el, `.li[data-k="${k}"] .hd`)[0].dispatchEvent(new (el.ownerDocument.defaultView.KeyboardEvent)('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, composed: true, cancelable: true }));

test('C1 arrange: the config arrangeApply writes for a moved room lists the editor rooms in that order', async () => {
  const w = boot();
  const base = await editor(w, { type: 'custom:grafit' });
  const auto = roomsShown(base.el);
  assert.ok(auto.length >= 4);
  const moved = [auto[1], auto[0], ...auto.slice(2)];
  const written = js(w.X.arrangeApply({ type: 'custom:grafit' }, { rooms: moved, keys: {}, favorites: null }, { auto: { rooms: auto } }));
  assert.deepEqual(written.areas.order, moved);
  const again = await editor(w, written);
  assert.deepEqual(roomsShown(again.el).slice(0, 2), [auto[1], auto[0]]);
  assert.deepEqual(roomsShown(again.el), moved.filter(id => roomsShown(again.el).includes(id)));
});

test('C1 arrange: moved favourites render in the editor favourites list in that order', async () => {
  const w = boot();
  const base = await editor(w, { type: 'custom:grafit', favorites: ['scene.a', 'scene.b', 'scene.c'] });
  const ids = ['scene.a', 'scene.b', 'scene.c'];
  const row = ['scene.c', 'scene.a', 'scene.b'];
  const written = js(w.X.arrangeApply({ type: 'custom:grafit', favorites: ids }, { rooms: null, keys: {}, favorites: row }, { auto: { favorites: ids } }));
  assert.deepEqual(written.favorites, row);
  assert.deepEqual(written.layout.favorites, row);
  const again = await editor(w, written);
  const stateName = id => id;   // the demo house has none of these scenes: the row title is the entity id
  assert.deepEqual(q(again.el, '[data-list="favs"] .li').map(r => r.querySelector('.t').textContent), row.map(stateName));
  assert.equal(base.events.length, 0);
});

test('C1 editor drag: its config gives the same room order in the plan and the same reading order in columns as the arrange writer', async () => {
  const w = boot();
  const { el, events, hass } = await editor(w, { type: 'custom:grafit' });
  const auto = roomsShown(el), first = auto[0];
  altDown(el, first);
  const dragged = events.at(-1);
  assert.ok(dragged && dragged.areas && dragged.areas.order, 'the drag wrote areas.order');
  const moved = [auto[1], auto[0], ...auto.slice(2)];
  const arranged = js(w.X.arrangeApply({ type: 'custom:grafit' }, { rooms: moved, keys: {}, favorites: null }, { auto: { rooms: auto } }));
  const a = planOrder(w, hass, dragged), b = planOrder(w, hass, { ...arranged, layout: undefined });
  assert.deepEqual(a, b, 'plan room order');
  assert.deepEqual(a.slice(0, 2), [auto[1], auto[0]]);
  const hs = a.map((x, i) => 100 + (i % 3) * 40);
  assert.deepEqual(js(w.X.colFlow(hs, 2).col), js(w.X.colFlow(b.map((x, i) => 100 + (i % 3) * 40), 2).col), 'reading order in columns');
});

test('C1 a drag back to the automatic order deletes the key', async () => {
  const w = boot();
  const { el, events } = await editor(w, { type: 'custom:grafit' });
  const auto = roomsShown(el);
  altDown(el, auto[0]);
  assert.ok(events.at(-1).areas.order);
  const k = auto[0];
  q(el, `.li[data-k="${k}"] .hd`)[0].dispatchEvent(new (w.KeyboardEvent)('keydown', { key: 'ArrowUp', altKey: true, bubbles: true, composed: true, cancelable: true }));
  assert.deepEqual(events.at(-1), { type: 'custom:grafit' });
});

test('C3 reset-all: the output has no unknown keys and keeps setup, with every setting set before', async () => {
  const w = boot();
  const full = { type: 'custom:grafit', palette: 'ha', font: 'ha', language: 'de', switches: 'all', cameras: true, views: { hide: ['energy'], order: ['lights'] },
    areas: { hide: ['a'], order: ['b'], merge: [{ into: 'a', from: ['b'] }] }, favorites: ['scene.a'], wall: { view: false, dim_after: 3 }, eink: { refresh: 5 },
    layout: { flow: true, favorites: ['scene.a'] }, favorites_auto: false, setup: 2 };
  assert.deepEqual(js(w.X.normalizeStrategy(full).unknown), [], 'the fixture itself is valid');
  const { el, events } = await editor(w, full);
  q(el, '[data-a="reset-all"]')[0].click();
  q(el, '[data-a="reset-all"]')[0].click();
  const out = events.at(-1);
  assert.deepEqual(out, { type: 'custom:grafit', setup: 2 });
  const n = w.X.normalizeStrategy(out);
  assert.deepEqual(js(n.unknown), []);
  assert.equal(n.setup, 2);
});
