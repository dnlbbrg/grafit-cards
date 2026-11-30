// The household 'v1': a thin HouseSpec around the v1 DemoWorld and DEMO_CONFIG (contracts §12).
// Run: node --test tests/house-v1.test.mjs
import { test } from 'node:test';
import strict from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const assert = strict;
const NAMES = ['HOUSES', 'HouseWorld', 'DemoWorld', 'DEMO_CONFIG', 'demoWorld'];
const load = () => loadSrc(['02-config', '07-demo-config', '08-demo', '08-demo-world', '08-house-v1'], NAMES, stubContext());
const NOW = new Date(2026, 5, 15, 12, 0);
const SHORT_ENTITY = ['entity_id', 'device_id', 'area_id', 'labels', 'hidden', 'entity_category', 'name', 'icon', 'platform'];

test('v1 registers itself and has the shape of the v1 household', () => {
  const { HOUSES } = load();
  assert.equal(HOUSES.v1.id, 'v1');
  const spec = HOUSES.v1;
  assert.deepEqual([spec.floors.length, spec.areas.length, spec.devices.length, spec.labels.length], [0, 0, 0, 0]);
  assert.equal(spec.energy, null);
  const ids = spec.entities.map(e => e.id), domains = new Set(ids.map(i => i.split('.')[0]));
  for (const d of ['light', 'switch', 'cover', 'media_player', 'weather', 'sensor', 'binary_sensor', 'script', 'scene', 'sun', 'input_boolean']) assert.ok(domains.has(d), d);
  for (const d of ['climate', 'lock', 'alarm_control_panel', 'vacuum', 'todo', 'update']) assert.ok(!domains.has(d), d);
  assert.equal(ids.filter(i => i.startsWith('light.')).length, 4);
  assert.equal(ids.filter(i => i.startsWith('cover.')).length, 2);
  assert.equal(new Set(ids).size, ids.length);
});

test('v1 covers exactly the entities of DEMO_CONFIG', () => {
  const { HOUSES, DEMO_CONFIG } = load();
  const ids = new Set(HOUSES.v1.entities.map(e => e.id));
  const wanted = [DEMO_CONFIG.weather, DEMO_CONFIG.temperature_inside, DEMO_CONFIG.door, DEMO_CONFIG.media_player, DEMO_CONFIG.cover.entity,
    ...DEMO_CONFIG.temperature_outside, ...DEMO_CONFIG.lights.map(l => l.entity), ...DEMO_CONFIG.scenes.map(s => s.entity)];
  for (const id of wanted) assert.ok(ids.has(id), id);
  assert.equal(Object.keys(HOUSES.v1.calendars).sort().join(), [...DEMO_CONFIG.calendars.map(c => c.entity), DEMO_CONFIG.holiday_calendar].sort().join());
});

test('a v1 HouseWorld builds a valid hass', async () => {
  const { HouseWorld } = load();
  const w = new HouseWorld('v1', { now: NOW }), h = w.hass;
  assert.ok(Object.keys(h.states).length > 20);
  for (const [id, e] of Object.entries(h.entities)) {
    assert.ok(h.states[id], `state of ${id}`);
    assert.equal(h.states[id].entity_id, id);
    assert.deepEqual(Object.keys(e).sort(), [...SHORT_ENTITY].sort());
    assert.ok(e.area_id === null || h.areas[e.area_id]);
    assert.ok(e.device_id === null || h.devices[e.device_id]);
  }
  assert.equal(Object.keys(h.areas).length + Object.keys(h.floors).length + Object.keys(h.devices).length, 0);
  assert.equal(h.user.is_admin, true);
  assert.equal((await w.callWS({ type: 'config/label_registry/list' })).length, 0);
  const reg = await w.callWS({ type: 'config/entity_registry/list_for_display' });
  assert.equal(reg.entities.length, Object.keys(h.entities).length);
});

test('v1 serves calendars and a forecast from the v1 simulation', async () => {
  const { HouseWorld, DEMO_CONFIG } = load();
  const w = new HouseWorld('v1', { now: NOW });
  const day = d => new Date(2026, 5, 15 + d).toISOString();
  const evs = await w.callApi('GET', `calendars/${DEMO_CONFIG.calendars[0].entity}?start=${day(0)}&end=${day(7)}`);
  assert.ok(evs.length > 0);
  const got = await new Promise(res => w.hass.connection.subscribeMessage(res, { forecast_type: 'daily' }));
  assert.ok(got.forecast.length > 0);
});

test('v1 states move with the clock and keep identity when unchanged', () => {
  const { HouseWorld } = load();
  const w = new HouseWorld('v1', { now: NOW });
  const a = w.sync(null, NOW).states['light.demo_esstisch'];
  assert.equal(w.sync(null, new Date(+NOW + 1000)).states['light.demo_esstisch'], a);
  const sun = w.sync(null, NOW).states['sun.sun'].state;
  assert.ok(['above_horizon', 'below_horizon'].includes(sun));
});
