// The flow layout of grafit-columns and what the view strategy emits for it (arrange spec 9, 12.3; plan 4.3): colFlow places the cards in list
// order, the strategy turns flow on only from `layout.flow` (never from the length of `areas.order`), stamps the container with its origin, passes
// `layout` to every card and marks the Home card for the setup wizard. The container in a browser: tests/arrange-columns-browser.test.mjs.
// Run: node --test tests/columns-flow.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const HOUSES = ['empty', 'studio', 'flat', 'family', 'estate', 'noareas', 'messy', 'us', 'v1', 'sensors', 'longnames'];
const { colFlow, colAssign, colLayout, GrafitViewStrategy: View, GrafitDashboardStrategy: Dash, demoWorld, Shared, normalizeStrategy, planCfgOf } = loadSrc(
  ['00-util', '02-config', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`), '11-registry', '12-classify', '13-household', '17-reorder',
    '14-shared', '18-base', '80-strategy', '15b-battery', '15c-people', '81-view-strategy', '88-columns'],
  ['colFlow', 'colAssign', 'colLayout', 'GrafitViewStrategy', 'GrafitDashboardStrategy', 'demoWorld', 'Shared', 'normalizeStrategy', 'planCfgOf'], stubContext({ GBase: class {} }));

const js = v => JSON.parse(JSON.stringify(v));
const NOW = new Date('2026-11-24T10:00:00Z');
beforeEach(() => Shared._reset());

// the items sorted the way the eye reads them: by top, then by column
const reading = (hs, c, glance, gap = 24) => {
  const { col } = colFlow(hs, c, glance, gap), { tops } = colLayout(hs, col, c, glance, gap);
  return hs.map((_, i) => i).sort((a, b) => tops[a] - tops[b] || col[a] - col[b]);
};

test('colFlow, equal heights in three columns: round robin, the Home card in column 0, the reading order is the list order', () => {
  const hs = Array(10).fill(200), { col } = colFlow(hs, 3, -1, 24);
  assert.deepEqual(js(col), [0, 1, 2, 0, 1, 2, 0, 1, 2, 0]);
  assert.deepEqual(reading(hs, 3, -1), hs.map((_, i) => i), 'by top, then left, the items read in list order');
});

test('colFlow: the glance sits under the Home card, the rest follow the list into the column that ends first', () => {
  const hs = [400, 100, 150, 150, 150, 150], { col, ends } = colFlow(hs, 3, 1, 24);
  assert.deepEqual(js(col.slice(0, 2)), [0, 0], 'the glance is under the Home card');
  assert.deepEqual(js(col.slice(2)), [1, 2, 1, 2], 'the next cards go to the columns that end first, the leftmost on a tie');
  assert.deepEqual(js(ends), js(colLayout(hs, col, 3, 1, 24).ends), 'the ends are the ends of the layout');
  assert.equal(colLayout(hs, col, 3, 1, 24).tops[1], 408, 'the gap under the Home card is 8');
});

test('colFlow keeps the order where colAssign would reorder by height', () => {
  const hs = [100, 100, 100, 500, 100, 100, 100];
  assert.deepEqual(js(colAssign(hs, 2, 1, 24).col), [0, 0, 0, 1, 0, 0, 1], 'the balanced assignment moves the last card for the heights');
  // list order: each card into the column that ends first, whatever its height
  assert.deepEqual(js(colFlow(hs, 2, 1, 24).col), [0, 0, 1, 1, 0, 0, 0]);
});

test('colFlow with one column is the list in one column', () => {
  assert.deepEqual(js(colFlow([300, 200, 100], 1, 1, 24).col), [0, 0, 0]);
});

// the cards the strategy builds for a view
async function view(options, id = 'home') {
  Shared._reset();
  const hass = { ...demoWorld('family', { user: 'admin', now: NOW }).hass, locale: { language: 'en' } };
  const dash = await Dash.generate({ type: 'custom:grafit', ...options }, hass);
  const stub = dash.views.find(v => v.strategy.view === id);
  return js(await View.generate(stub.strategy, hass));
}
const boxes = v => v.sections.flatMap(s => s.cards).filter(c => c.type === 'custom:grafit-columns');

test('layout.flow turns the flow layout on, in automatic order too; every container carries its origin', async () => {
  for (const id of ['home', 'rooms', 'lights']) {
    const v = await view({ layout: { flow: true } }, id);
    assert.ok(boxes(v).length, id);
    for (const b of boxes(v)) { assert.equal(b.flow, true, `${id}: flow`); assert.equal(b._grafit_origin, id, `${id}: origin`); }
  }
});

test('a household that only used the editor lists (a full areas.order, no layout.flow) keeps the balanced layout', async () => {
  const hass = demoWorld('family', { user: 'admin', now: NOW }).hass;
  const plan = Shared.plan(hass, planCfgOf(normalizeStrategy({})), { labels: null, energy: null, display: null, degraded: [] });
  const order = plan.roomOrder.filter(id => plan.rooms[id] && plan.rooms[id].name).reverse();
  assert.ok(order.length > 3);
  for (const o of [{ areas: { order } }, { layout: { keys: {}, favorites: [] } }, {}]) {
    for (const id of ['home', 'rooms']) {
      for (const b of boxes(await view(o, id))) assert.ok(!('flow' in b), `${id} ${JSON.stringify(Object.keys(o))}: no flow key`);
    }
  }
});

test('layout reaches every room and glance card, so cards compute the plan of the strategy', async () => {
  const layout = { keys: { x: ['light.a'] }, favorites: ['scene.b'], flow: true };
  const v = await view({ layout, favorites_auto: false });
  const cards = boxes(v).flatMap(b => b.cards).filter(c => /grafit-(room|glance)$/.test(c.type));
  assert.ok(cards.length > 3);
  for (const c of cards) { assert.deepEqual(js(c.layout), layout, c.type); assert.equal(c.favorites_auto, false, c.type); }
});

test('the Home main card asks for the setup wizard until a setup version is stored', async () => {
  const main = v => boxes(v)[0].cards[0];
  assert.equal(main(await view({})).type, 'custom:grafit-card');
  assert.equal(main(await view({})).parts[0], 'masthead');
  assert.equal(main(await view({}))._grafit_setup, 1);
  assert.equal('_grafit_setup' in main(await view({ setup: 1 })), false);
  const rooms = boxes(await view({}, 'rooms')).flatMap(b => b.cards);
  assert.ok(rooms.every(c => !('_grafit_setup' in c)), 'only the Home card');
});
