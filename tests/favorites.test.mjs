// Strategy favorites on Home: configured favourites come first with their names, an area prefix drops off an automatic key.
// Run: node --test tests/favorites.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const K = loadSrc(['00-util', '02-config', '03-i18n', '06-glyphs', '11-registry', '12-classify', '13-household', '17-reorder', '40-key'],
  ['buildPlan', 'normalizeStrategy', 'keyModel', 'entityName', 't'], stubContext());
const { buildPlan, normalizeStrategy, keyModel } = K;
const js = v => JSON.parse(JSON.stringify(v));
const NOW = new Date('2026-11-27T10:00:00Z');
const NOEXTRAS = { labels: null, energy: null, display: null, degraded: [] };

function world(states, areas = []) {
  const hass = { states: {}, entities: {}, devices: {}, areas: {}, config: {} };
  for (const [id, name, reg = {}] of states) {
    hass.states[id] = { entity_id: id, state: 'unknown', attributes: { friendly_name: name }, last_changed: reg.last_changed || '2026-11-27T08:00:00Z' };
    hass.entities[id] = { entity_id: id, device_id: null, area_id: reg.area_id ?? null, labels: reg.labels || [], hidden: false, entity_category: null, name: null, icon: null, platform: 'test' };
  }
  for (const [id, name] of areas) hass.areas[id] = { area_id: id, name, floor_id: null, icon: null, labels: [] };
  return hass;
}
const kctx = (hass, plan) => ({ hass, plan, lng: 'de', t: (k, v) => K.t(k, v, 'de'), plural: () => '', fmt: null, now: NOW, size: { w: 'm' },
  waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true });

const SHOW = [['script.good_morning', 'Guten Morgen', 'Guten Morgen'], ['scene.coffee', 'Kaffee', 'Kaffee'], ['script.living_cosy', 'Wohnzimmer: Gemütlich', 'Gemütlich'],
  ['script.living_movie', 'Wohnzimmer: Filmabend', 'Filmabend'], ['scene.garden_lights', 'Garten Lichter', 'Garten'], ['scene.good_night', 'Haus: Gute Nacht', 'Gute Nacht']];
// competing automatic picks: phase scripts, a labelled scene, area-less scripts
const RIVALS = [['script.blinds_toggle', 'Rollos unten umschalten', { area_id: 'dining' }], ['script.away', 'Diele: Ich bin weg', { area_id: 'dining' }],
  ['scene.tagged', 'Tagged', { labels: ['grafit_scene'] }], ['script.morning_routine', 'Morning routine', { area_id: 'dining' }]];
const AREAS = [['dining', 'Diele'], ['living', 'Wohnzimmer']];
const options = { favorites: SHOW.map(([id, , name]) => ({ id, name })) };

test('the strategy keeps favourites written with id or entity, with their names', () => {
  const s = normalizeStrategy({ favorites: [{ id: 'script.a', name: 'A' }, { entity: 'scene.b', name: 'B' }, 'scene.c'] });
  assert.deepEqual(js(s.favorites.map(f => [f.id, f.name])), [['script.a', 'A'], ['scene.b', 'B'], ['scene.c', null]]);
  assert.deepEqual(js(s.unknown), []);
});

test('Home keys: the six configured favourites come first, in order, with their names', () => {
  const hass = world([...SHOW.map(([id, n]) => [id, n]), ...RIVALS], AREAS);
  const plan = buildPlan(hass, NOEXTRAS, normalizeStrategy(options), NOW);
  assert.deepEqual(js(plan.home.keys.map(k => k.entity)), SHOW.map(s => s[0]));
  const names = plan.home.keys.map(k => keyModel(kctx(hass, plan), k.entity).name);
  assert.deepEqual(js(names), SHOW.map(s => s[2]));
});

test('Home keys: free places after the favourites are filled by automatic picks', () => {
  const hass = world([...SHOW.slice(0, 2).map(([id, n]) => [id, n]), ...RIVALS], AREAS);
  const plan = buildPlan(hass, NOEXTRAS, normalizeStrategy({ favorites: options.favorites.slice(0, 2) }), NOW);
  const ids = plan.home.keys.map(k => k.entity);
  assert.deepEqual(js(ids.slice(0, 2)), ['script.good_morning', 'scene.coffee']);
  assert.ok(ids.length > 2 && ids.length <= 6);
});

test('an automatic key drops its own area name and the colon, with or without the area in the plan', () => {
  const hass = world([...RIVALS], AREAS);
  const plan = buildPlan(hass, NOEXTRAS, normalizeStrategy({}), NOW);
  const k = id => keyModel(kctx(hass, plan), id).name;
  assert.equal(k('script.away'), 'Ich bin weg');
  // HA's own formatter returns the friendly name unchanged
  hass.formatEntityName = st => st.attributes.friendly_name;
  assert.equal(k('script.away'), 'Ich bin weg');
  // the area is hidden from the plan: the registry still names it
  const hidden = buildPlan(hass, NOEXTRAS, normalizeStrategy({ areas: { hide: ['dining'] } }), NOW);
  assert.equal(keyModel(kctx(hass, hidden), 'script.away').name, 'Ich bin weg');
});

test('configured favourites go before labelled favourites', () => {
  const hass = world([['scene.lab', 'Lab', { labels: ['grafit_favorite'] }], ['scene.mine', 'Mine']]);
  const plan = buildPlan(hass, NOEXTRAS, normalizeStrategy({ favorites: [{ id: 'scene.mine', name: 'Mine' }] }), NOW);
  assert.deepEqual(js(plan.home.keys.map(k => k.entity)), ['scene.mine', 'scene.lab']);
});
