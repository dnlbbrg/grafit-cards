// Config keys of the first-run wizard and of arrange mode (build plan 6, wizard spec 8.2 and 10.1 items 3 and 4).
// Run: node --test tests/setup-config.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const HOUSES = ['empty', 'studio', 'flat', 'family', 'estate', 'noareas', 'messy', 'us', 'v1', 'sensors'];
const { HouseWorld, buildPlan, normalizeStrategy, normalizeConfig, normalizeRoom, normalizeGlance, normalizeKey, normalizeMedia, planCfgOf, CONFIG_KEYS } = loadSrc(
  ['00-util', '02-config', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`), '11-registry', '12-classify', '13-household', '17-reorder'],
  ['HouseWorld', 'buildPlan', 'normalizeStrategy', 'normalizeConfig', 'normalizeRoom', 'normalizeGlance', 'normalizeKey', 'normalizeMedia', 'planCfgOf', 'CONFIG_KEYS'], stubContext());
const NOW = new Date('2026-11-24T10:00:00Z');
const NOEXTRAS = { labels: null, energy: null, display: null, degraded: [] };
const js = v => JSON.parse(JSON.stringify(v));
const planOf = (house, cfg = {}) => js(buildPlan(new HouseWorld(house, { now: NOW }).hass, NOEXTRAS, cfg, NOW));

test('normalizeStrategy: setup and favorites_auto are known, a wrong setup is listed and null', () => {
  const s = normalizeStrategy({ setup: 1, favorites_auto: false });
  assert.equal(s.setup, 1);
  assert.equal(s.favoritesAuto, false);
  assert.deepEqual(js(s.unknown), []);
  const d = normalizeStrategy({});
  assert.equal(d.setup, null);
  assert.equal(d.favoritesAuto, true);
  for (const bad of ['x', 0, -1, 1.5, true]) {
    const b = normalizeStrategy({ setup: bad });
    assert.equal(b.setup, null, `setup ${bad}`);
    assert.deepEqual(js(b.unknown), ['setup'], `setup ${bad}`);
  }
  assert.deepEqual(js(normalizeStrategy({ favorites_auto: 'no' }).unknown), ['favorites_auto']);
  assert.equal(normalizeStrategy({ favorites_auto: 'no' }).favoritesAuto, true);
});

test('normalizeStrategy: layout.flow is a boolean, anything else is listed and false', () => {
  assert.equal(normalizeStrategy({ layout: { flow: true } }).layout.flow, true);
  assert.equal(normalizeStrategy({}).layout.flow, false);
  const s = normalizeStrategy({ layout: { flow: 'yes', foo: 1 } });
  assert.equal(s.layout.flow, false);
  assert.deepEqual(js(s.unknown).sort(), ['layout.flow', 'layout.foo']);
});

test('the stamps _grafit_setup and _grafit_preview are accepted on the strategy and on every card, never listed', () => {
  assert.ok(CONFIG_KEYS.includes('_grafit_setup') && CONFIG_KEYS.includes('_grafit_preview'));
  const stamp = { _grafit_setup: 1, _grafit_preview: 1 };
  assert.deepEqual(js(normalizeConfig({ ...stamp }).unknown), []);
  assert.deepEqual(js(normalizeStrategy({ ...stamp }).unknown), []);
  assert.deepEqual(js(normalizeRoom({ area: 'a', ...stamp }).unknown), []);
  assert.deepEqual(js(normalizeGlance({ topic: 'now', ...stamp }).unknown), []);
  assert.deepEqual(js(normalizeKey({ entity: 'light.a', ...stamp }).unknown), []);
  assert.deepEqual(js(normalizeMedia({ ...stamp }).unknown), []);
});

test('a card receives layout and favorites_auto as plan keys', () => {
  const c = normalizeRoom({ area: 'a', layout: { keys: { a: ['light.x'] } }, favorites_auto: false });
  assert.deepEqual(js(c.layout), { keys: { a: ['light.x'] }, favorites: [], flow: false });
  assert.equal(c.favoritesAuto, false);
  assert.deepEqual(js(planCfgOf(c).layout.keys), { a: ['light.x'] });
  assert.equal(planCfgOf(c).favoritesAuto, false);
});

test('planCfgOf: favoritesAuto defaults to true and only an explicit false turns it off', () => {
  assert.equal(planCfgOf({}).favoritesAuto, true);
  assert.equal(planCfgOf({ favoritesAuto: 'no' }).favoritesAuto, true);
  assert.equal(planCfgOf({ favoritesAuto: false }).favoritesAuto, false);
  assert.equal(planCfgOf(planCfgOf({ favoritesAuto: false })).favoritesAuto, false, 'idempotent');
});

test('favorites_auto false: the Home keys are exactly the favorites, in order, even with labels and scenes in the house', () => {
  const auto = planOf('family');
  assert.ok(auto.home.keys.length > 2);
  const pick = auto.home.keys.map(k => k.entity).slice(0, 2).reverse();
  const own = planOf('family', { favorites: pick.map(id => ({ id })), favoritesAuto: false });
  assert.deepEqual(own.home.keys.map(k => k.entity), pick);
  assert.ok(own.home.keys.every(k => k.src === 'favorite'));
  const withAuto = planOf('family', { favorites: pick.map(id => ({ id })) });
  assert.ok(withAuto.home.keys.length > pick.length, 'with auto on, Grafit adds its own keys');
});

test('favorites_auto false with no favorites: an empty row, no light fallback', () => {
  for (const h of HOUSES) assert.deepEqual(planOf(h, { favoritesAuto: false }).home.keys, [], h);
});

test('favorites_auto false keeps at most six favorites', () => {
  const ids = Object.keys(new HouseWorld('estate', { now: NOW }).hass.states).filter(id => id.startsWith('light.')).slice(0, 9);
  assert.equal(ids.length, 9);
  const p = planOf('estate', { favorites: ids.map(id => ({ id })), favoritesAuto: false });
  assert.deepEqual(p.home.keys.map(k => k.entity), ids.slice(0, 6));
});

test('default favorites_auto true keeps the plan of every household as before (no favorites_auto key in the plan config)', () => {
  const bare = p => { delete p.key; return p; };   // the key hashes the config, so it differs by design
  for (const h of HOUSES) assert.deepEqual(bare(planOf(h, { favoritesAuto: true })), bare(planOf(h)), h);
});
