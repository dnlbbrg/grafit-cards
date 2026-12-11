// Devices without an area never vanish: 'Ohne Raum' is a real room card, last on Rooms and on the topic views, never on Home.
// Run: node --test tests/unassigned.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadSrc, stubContext } from './lib/load.mjs';
const loadSrcText = n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8');

const HOUSES = ['empty', 'studio', 'flat', 'family', 'estate', 'noareas', 'messy', 'us', 'v1', 'sensors', 'longnames'];
const { GrafitDashboardStrategy: Dash, GrafitViewStrategy: View, demoWorld, Shared, normalizeStrategy, planCfgOf, STRINGS } = loadSrc(
  ['00-util', '02-config', '03-i18n', '04-strings-de-unassigned', '04-strings-en-unassigned', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`),
    '11-registry', '12-classify', '13-household', '17-reorder', '14-shared', '18-base', '80-strategy', '15b-battery', '15c-people', '81-view-strategy'],
  ['GrafitDashboardStrategy', 'GrafitViewStrategy', 'demoWorld', 'Shared', 'normalizeStrategy', 'planCfgOf', 'STRINGS'], stubContext());

const js = v => JSON.parse(JSON.stringify(v));
const NOW = new Date('2026-11-24T10:00:00Z');
beforeEach(() => Shared._reset());
const cardsOf = view => (view.sections ? view.sections.flatMap(s => s.cards) : view.cards).flatMap(c => (c.type === 'custom:grafit-columns' ? c.cards : [c]));
const roomCards = view => cardsOf(view).filter(c => c.type === 'custom:grafit-room');

// takes the area off the first n light and switch entities (and their devices), so a house has loose devices
const strip = n => hass => {
  const ids = Object.keys(hass.entities).filter(id => /^(light|switch)\./.test(id) && hass.entities[id].area_id !== null).slice(0, n);
  for (const id of ids) {
    const e = hass.entities[id];
    hass.entities[id] = { ...e, area_id: null };
    if (e.device_id && hass.devices[e.device_id]) hass.devices[e.device_id] = { ...hass.devices[e.device_id], area_id: null };
  }
};

async function build(house, mutate) {
  Shared._reset();
  const hass = { ...demoWorld(house, { user: 'admin', now: NOW }).hass, locale: { language: 'en' } };
  if (mutate) mutate(hass);
  const dash = await Dash.generate({ type: 'custom:grafit' }, hass);
  const views = {};
  for (const v of dash.views) views[v.path] = js(await View.generate(v.strategy, hass));
  return { views, plan: Shared.plan(hass, planCfgOf(normalizeStrategy({})), dash.views[0].strategy.extras) };
}

test('the strings exist in both languages', () => {
  assert.equal(STRINGS.de['room.unassigned_title'], 'Ohne Raum');
  assert.equal(STRINGS.en['room.unassigned_title'], 'No room');
  assert.match(STRINGS.de['room.unassigned_note'], /Geräte/);
  assert.match(STRINGS.en['room.unassigned_note'], /no area/);
});

for (const [house, mutate] of [...HOUSES.map(h => [h, null]), ['family', strip(3)], ['messy', strip(2)], ['longnames', strip(2)]]) {
  test(`${house}${mutate ? ' with loose devices' : ''}: every key of the plan is reachable from some view, and '_unassigned' is last or absent`, async () => {
    const { views, plan } = await build(house, mutate);
    if (plan.synthetic) {
      // one synthetic room holds everything and no view draws room cards, so nothing is shown twice and nothing is dropped
      assert.deepEqual(Object.keys(plan.rooms), ['home'], `${house}: only the synthetic room`);
      for (const [id, view] of Object.entries(views)) assert.deepEqual(view.sections ? roomCards(view) : [], [], `${house} ${id}: no room cards`);
      const all = new Set(Object.values(plan.entities).filter(e => ['light', 'switch'].includes(e.kind) && !e.secondaryOf).map(e => e.id));
      if (house === 'noareas') assert.ok(all.size > 5, 'the guard is not vacuous');
      for (const k of all) assert.ok(plan.rooms.home.keys.includes(k), `${house}: ${k} in the synthetic room`);
      return;
    }
    const want = new Set(Object.values(plan.rooms).flatMap(r => r.keys));
    const got = new Set();
    for (const view of Object.values(views)) {
      if (!view.sections) continue;
      for (const c of roomCards(view)) {
        const r = plan.rooms[c.area], kinds = c.kinds;
        for (const k of r.keys) if (!kinds || kinds.includes(plan.entities[k] && plan.entities[k].kind)) got.add(k);
      }
    }
    const lost = [...want].filter(k => !got.has(k));
    assert.deepEqual(lost, [], `${house}: keys no view reaches`);
    const hasLoose = !!(plan.rooms._unassigned && plan.rooms._unassigned.keys.length);
    if (mutate) assert.ok(hasLoose, `${house}: the stripped house has loose devices`);
    const rooms = roomCards(views.rooms);
    assert.equal(rooms.some(c => c.area === '_unassigned'), hasLoose, `${house}: card on Rooms iff it has keys`);
    if (hasLoose) assert.equal(rooms[rooms.length - 1].area, '_unassigned', `${house}: last on Rooms`);
    assert.ok(!roomCards(views.home).some(c => c.area === '_unassigned'), `${house}: never on Home`);
    for (const [id, view] of Object.entries(views)) {
      const rc = view.sections ? roomCards(view) : [];
      const i = rc.findIndex(c => c.area === '_unassigned');
      if (i >= 0) assert.equal(i, rc.length - 1, `${house} ${id}: last`);
      assert.ok(!id.startsWith('room-') || !id.endsWith('_unassigned'), 'no room sub-view of the loose devices');
    }
  });
}

test('family with loose lights: a card on Rooms and on Lights, last, none on Home, none on Security', async () => {
  const { views, plan } = await build('family', strip(3));
  const loose = plan.rooms._unassigned;
  assert.ok(loose && loose.keys.some(k => plan.entities[k].kind === 'light'), 'the stripped house has loose lights');
  for (const id of ['rooms', 'lights']) { const rc = roomCards(views[id]); assert.equal(rc[rc.length - 1].area, '_unassigned', id); }
  assert.deepEqual(roomCards(views.lights).at(-1).kinds, ['light']);
  assert.ok(!roomCards(views.home).some(c => c.area === '_unassigned'));
  assert.ok(!roomCards(views.security).some(c => c.area === '_unassigned'), 'no security key is loose');
});

test('the loose room is pinned in the columns container, never movable', () => {
  // the container (88-columns) reads the card's area: '_unassigned' must not be a movable id
  const src = loadSrcText('88-columns');
  assert.match(src, /conf\.area !== '_unassigned'/);
});

test('noareas: every light of the house is in the synthetic room and the Lights view exists', async () => {
  const { views, plan } = await build('noareas');
  const lights = Object.keys(plan.entities).filter(id => id.startsWith('light.'));
  assert.ok(lights.length > 0);
  for (const id of lights) assert.ok(plan.rooms.home.keys.includes(id), id);
  assert.ok(views.lights, 'the Lights view is there');
  assert.equal(new Set(plan.rooms.home.keys).size, plan.rooms.home.keys.length, 'no key twice');
});

test('no card when the loose room has no keys', async () => {
  const { views } = await build('family', hass => { for (const e of Object.values(hass.entities)) if (!e.area_id) e.hidden = true; });
  for (const view of Object.values(views)) if (view.sections) assert.ok(!roomCards(view).some(c => c.area === '_unassigned'));
});

test('noareas: the synthetic room shows the devices, no second card for the loose ones', async () => {
  const { views, plan } = await build('noareas');
  assert.ok(plan.synthetic);
  assert.ok(!plan.rooms._unassigned, 'the synthetic plan has no loose room');
  for (const view of Object.values(views)) if (view.sections) assert.ok(!roomCards(view).some(c => c.area === '_unassigned'));
});
