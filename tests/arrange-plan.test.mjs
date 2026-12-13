// Arrange mode in the plan (arrange spec 4.2, 12.2): stored orders are read against today's items, new items keep appearing.
// Run: node --test tests/arrange-plan.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const { buildPlan, normalizeStrategy, planCfgOf } = loadSrc(
  ['00-util', '02-config', '11-registry', '12-classify', '13-household', '17-reorder'],
  ['buildPlan', 'normalizeStrategy', 'planCfgOf'], stubContext());
const NOW = new Date('2026-11-24T10:00:00Z');
const NOEXTRAS = { labels: null, energy: null, display: null, degraded: [] };
const js = v => JSON.parse(JSON.stringify(v));   // the vm context has other prototypes
const plan = (hass, cfg = {}) => js(buildPlan(hass, NOEXTRAS, cfg, NOW));

function world(states, areas) {
  const hass = { states: {}, entities: {}, devices: {}, areas: {}, config: {} };
  for (const [id, state, attributes = {}, reg = {}] of states) {
    hass.states[id] = { entity_id: id, state, attributes, last_changed: '2026-11-24T08:00:00Z' };
    hass.entities[id] = { entity_id: id, device_id: null, area_id: reg.area_id ?? null, labels: reg.labels || [], hidden: false, entity_category: null, name: null, icon: null, platform: 'test' };
  }
  for (const id of areas) hass.areas[id] = { area_id: id, name: id.toUpperCase(), floor_id: null, icon: null, labels: [] };
  return hass;
}
const light = (id, area) => [`light.${id}`, 'on', { friendly_name: id, supported_color_modes: ['brightness'] }, { area_id: area }];
const scene = (id, labels = []) => [`scene.${id}`, 'scening', { friendly_name: id }, { labels }];
const fan = (id, area) => [`fan.${id}`, 'off', { friendly_name: id }, { area_id: area }];
const houseStates = () => [light('l1', 'a1'), light('l2', 'a1'), light('l3', 'a1'), fan('f1', 'a1'), light('m1', 'a2'), light('m2', 'a2'), light('m3', 'a2'), light('n1', 'a3'), light('n2', 'a3'), light('n3', 'a3'),
  light('p1', 'a4'), light('p2', 'a4'), light('p3', 'a4'), light('q1', 'a5'), light('q2', 'a5'), light('q3', 'a5')];
const AREAS = ['a1', 'a2', 'a3', 'a4', 'a5'];
const hass = () => world(houseStates(), AREAS);
const layoutOf = o => planCfgOf({ layout: o });

test('layout.keys reorders the keys of one room, membership of primary and secondary stays', () => {
  const auto = plan(hass()).rooms.a1;
  assert.equal(auto.arranged, false);
  assert.ok(auto.keys.length >= 4 && auto.primary.length && auto.secondary.length, 'the room has both kinds of key');
  const reversed = auto.keys.slice().reverse();
  const p = plan(hass(), { layout: { keys: { a1: reversed }, favorites: [], flow: false } });
  assert.deepEqual(p.rooms.a1.keys, reversed);
  assert.equal(p.rooms.a1.arranged, true);
  assert.deepEqual(p.rooms.a1.primary, reversed.filter(id => auto.primary.includes(id)));
  assert.deepEqual(p.rooms.a1.secondary, reversed.filter(id => auto.secondary.includes(id)));
  assert.deepEqual(p.rooms.a2.keys, auto.keys.length ? plan(hass()).rooms.a2.keys : [], 'other rooms are untouched');
  assert.equal(p.rooms.a2.arranged, false);
});

test('a new key lands after its plan predecessor, a removed key disappears, without any config change', () => {
  const auto = plan(hass()).rooms.a1.keys;
  const stored = auto.slice().reverse();
  const cfg = { layout: { keys: { a1: stored }, favorites: [], flow: false } };
  const h = hass();
  const more = world([...houseStates(), light('l0new', 'a1')], AREAS);
  const grown = plan(more, cfg).rooms.a1.keys;
  assert.equal(grown.length, auto.length + 1);
  const plain = plan(more).rooms.a1.keys, at = plain.indexOf('light.l0new');
  const pred = at > 0 ? plain[at - 1] : null;
  assert.equal(grown.indexOf('light.l0new'), pred ? grown.indexOf(pred) + 1 : 0, 'right behind its plan predecessor');
  delete h.states['light.l1']; delete h.entities['light.l1'];
  assert.ok(!plan(h, cfg).rooms.a1.keys.includes('light.l1'));
});

test('layout.favorites reorders the Home keys, the chosen set stays the same', () => {
  const states = [...houseStates(), scene('s1'), scene('s2'), scene('s3'), scene('s4')];
  const auto = plan(world(states, AREAS)).home.keys.map(k => k.entity);
  assert.ok(auto.length >= 3);
  assert.equal(plan(world(states, AREAS)).home.arranged, false);
  const rev = auto.slice().reverse();
  const p = plan(world(states, AREAS), { layout: { keys: {}, favorites: rev, flow: false } });
  assert.deepEqual(p.home.keys.map(k => k.entity), rev);
  assert.equal(p.home.arranged, true);
  assert.deepEqual(p.home.keys.map(k => k.entity).sort(), auto.slice().sort());
});

test('areas.order with hide and merge: a hidden room is absent, a merged room folds into its target, the order stays anchored', () => {
  const p = plan(hass(), { areas: { order: ['a5', 'a3'], hide: ['a2'], merge: [{ into: 'a4', from: ['a1'] }] } });
  assert.ok(!p.roomOrder.includes('a2'));
  assert.ok(p.rooms.a4.keys.some(id => id.startsWith('light.l')), 'the keys of the merged room sit under the target');
  assert.deepEqual(p.roomOrder.filter(a => ['a5', 'a3'].includes(a)), ['a5', 'a3']);
  assert.ok(p.roomOrder.indexOf('a5') < p.roomOrder.indexOf('a3'));
  assert.equal(p.roomOrder.length, new Set(p.roomOrder).size);
});

test('a partial areas.order keeps the unlisted rooms next to their plan neighbours', () => {
  assert.deepEqual(plan(hass()).roomOrder, ['a1', 'a2', 'a3', 'a4', 'a5']);
  assert.deepEqual(plan(hass(), { areas: { order: ['a5', 'a2'], hide: [], merge: [] } }).roomOrder, ['a1', 'a5', 'a2', 'a3', 'a4']);
});

test('normalizeStrategy: unknown layout keys are listed and never throw', () => {
  let s;
  assert.doesNotThrow(() => { s = normalizeStrategy({ layout: { foo: 1, keys: { x: 3, y: ['light.a', 4] } } }); });
  assert.deepEqual(js(s.unknown).sort(), ['layout.foo', 'layout.keys.x', 'layout.keys.y[1]']);
  assert.deepEqual(js(s.layout), { keys: { y: ['light.a'] }, favorites: [], flow: false });
  assert.ok(normalizeStrategy({ layout: { keys: 'x' } }).unknown.includes('layout.keys'));
});

test('stored orders are capped on read: 200 areas, 120 ids per list, 120 areas.order', () => {
  const ids = n => Array.from({ length: n }, (_, i) => `light.x${i}`);
  const keys = Object.fromEntries(Array.from({ length: 250 }, (_, i) => [`a${i}`, ids(130)]));
  const s = normalizeStrategy({ layout: { keys, favorites: ids(130) }, areas: { order: ids(130) } });
  assert.equal(Object.keys(s.layout.keys).length, 200);
  assert.equal(s.layout.keys.a0.length, 120);
  assert.equal(s.layout.favorites.length, 120);
  assert.equal(s.areas.order.length, 120);
  assert.equal(s.layout.favorites[119], 'light.x119', 'cut from the end');
});

test('the plan cache tells two configs apart that differ only in layout', () => {
  const h = hass();
  const a = buildPlan(h, NOEXTRAS, { layout: { keys: { a1: ['light.l2', 'light.l1'] } } }, NOW);
  const b = buildPlan(h, NOEXTRAS, { layout: { keys: { a1: ['light.l1', 'light.l2'] } } }, NOW);
  assert.notEqual(a, b);
  assert.notDeepEqual(js(a).rooms.a1.keys, js(b).rooms.a1.keys);
});

test('planCfgOf passes layout through and is idempotent', () => {
  const c = js(layoutOf({ keys: { a1: ['x'], bad: 3 }, favorites: ['y'], flow: true }));
  assert.deepEqual(c.layout, { keys: { a1: ['x'] }, favorites: ['y'], flow: true });
  assert.deepEqual(js(planCfgOf(c)), c);
});

test('views.order is read anchored: an unlisted view follows its table predecessor, Home orders like the others', () => {
  const states = [...houseStates(), ['weather.w', 'sunny', { friendly_name: 'W' }, {}]];
  const ids = cfg => plan(world(states, AREAS), cfg).views.map(v => v.id).filter(id => id !== 'wall');
  assert.deepEqual(ids({}), ['home', 'rooms', 'lights', 'climate', 'weather']);
  // stored [lights, rooms]: climate and weather hang behind lights (their predecessor), rooms keeps the stored place
  assert.deepEqual(ids({ views: { hide: [], order: ['lights', 'rooms'] } }), ['home', 'lights', 'climate', 'weather', 'rooms']);
  assert.deepEqual(ids({ views: { hide: [], order: ['weather', 'rooms'] } }), ['home', 'weather', 'rooms', 'lights', 'climate'], 'weather moves up, the rest keeps its order');
  assert.deepEqual(ids({ views: { hide: [], order: ['home', 'lights'] } }).slice(0, 2), ['home', 'rooms'], 'home first stays first, rooms follows its predecessor');
  assert.deepEqual(ids({ views: { hide: [], order: ['rooms', 'home', 'lights', 'climate', 'weather'] } }), ['rooms', 'home', 'lights', 'climate', 'weather'], 'a stored home moves like any view');
});
