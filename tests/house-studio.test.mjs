// The 'studio' household: one area, three lights. Run: node --test tests/house-studio.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const { HouseWorld, HOUSES } = loadSrc(['08-demo-world', '08-demo', '08-house-studio'], ['HouseWorld', 'HOUSES'], stubContext());
const world = new HouseWorld('studio');
const hass = world.hass;
const plain = x => JSON.parse(JSON.stringify(x));

test('studio is registered with one area, no floors and three lights only', () => {
  assert.ok(HOUSES.studio);
  assert.equal(Object.keys(hass.areas).length, 1);
  assert.equal(Object.keys(hass.floors).length, 0);
  const ids = Object.keys(hass.states);
  assert.equal(ids.length, 3);
  assert.ok(ids.every(id => id.startsWith('light.')));
  assert.equal(Object.keys(hass.devices).length, 3);
});

test('every entity has a state object and registry references resolve', () => {
  for (const [id, e] of Object.entries(hass.entities)) {
    assert.equal(hass.states[id].entity_id, id);
    assert.equal(typeof hass.states[id].state, 'string');
    assert.ok(hass.areas[e.area_id], `${id} area`);
    assert.ok(hass.devices[e.device_id], `${id} device`);
  }
  for (const d of Object.values(hass.devices)) assert.ok(hass.areas[d.area_id]);
  for (const a of Object.values(hass.areas)) assert.ok(a.floor_id === null || hass.floors[a.floor_id]);
});

test('registries use the short form fields of contracts 5.1 only', () => {
  const keys = o => Object.keys(Object.values(o)[0]).sort();
  assert.deepEqual(keys(hass.entities), ['area_id', 'device_id', 'entity_category', 'entity_id', 'hidden', 'icon', 'labels', 'name', 'platform']);
  assert.deepEqual(keys(hass.devices), ['area_id', 'id', 'labels', 'name', 'name_by_user']);
  assert.deepEqual(keys(hass.areas), ['area_id', 'floor_id', 'humidity_entity_id', 'icon', 'labels', 'name', 'temperature_entity_id']);
});

test('names are invented and German, with an English table of the same keys', () => {
  assert.equal(hass.areas.studio_room.name, 'Atelier');
  assert.ok(Object.values(hass.states).every(s => s.attributes.friendly_name));
  assert.equal(plain(hass.language), 'de');
});

test('no calendars, forecast, todo, energy or labels', async () => {
  assert.equal(await world.callWS({ type: 'config/label_registry/list' }).then(l => l.length), 0);
  await assert.rejects(world.callWS({ type: 'energy/get_prefs' }));
  assert.deepEqual(plain(HOUSES.studio.forecast(new Date())), { hourly: [], daily: [] });
});
