// Household 'noareas': 60 entities, no areas, no floors (spec §12.1, G7), with a valid short-form hass.
// Run: node --test tests/house-noareas.test.mjs
import { test } from 'node:test';
import strict from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const assert = strict;
const { HouseWorld, HOUSES } = loadSrc(['08-demo-world', '08-house-noareas'], ['HouseWorld', 'HOUSES'],
  stubContext({ DEMO_POS: { lat: 54.3, lon: 8.64 } }));
const world = new HouseWorld('noareas');
const hass = world.hass;
const ids = Object.keys(hass.states);
const kinds = new Set(ids.map(id => id.split('.')[0]));

test('shape: 60 entities, no areas, no floors', () => {
  assert.equal(ids.length, 60);
  assert.equal(HOUSES.noareas.entities.length, 60);
  assert.equal(Object.keys(hass.areas).length, 0);
  assert.equal(Object.keys(hass.floors).length, 0);
  assert.equal(hass.entities && Object.keys(hass.entities).length, 60);
  for (const e of Object.values(hass.entities)) assert.equal(e.area_id, null);
});

test('kinds: controllable and read-only kinds are present', () => {
  for (const k of ['light', 'switch', 'cover', 'climate', 'lock', 'media_player', 'person', 'weather', 'sensor', 'binary_sensor'])
    assert.ok(kinds.has(k), k);
});

test('hass is valid: states, registry references, short form', () => {
  for (const id of ids) {
    const s = hass.states[id];
    assert.equal(s.entity_id, id);
    assert.equal(typeof s.state, 'string');
    assert.equal(typeof s.attributes.friendly_name, 'string');
    assert.ok(s.attributes.friendly_name.length > 0, id);
  }
  for (const [id, e] of Object.entries(hass.entities)) {
    assert.ok(hass.states[id], id);
    assert.deepEqual([...Object.keys(e)].sort(), ['area_id', 'device_id', 'entity_category', 'entity_id', 'hidden', 'icon', 'labels', 'name', 'platform']);
    if (e.device_id) assert.ok(hass.devices[e.device_id], e.device_id);
  }
  for (const d of Object.values(hass.devices)) {
    assert.equal(d.area_id, null);
    assert.ok(d.name);
  }
  assert.ok(Object.keys(hass.devices).length > 0);
});

test('names are German viewer text with real umlauts, from demo.noareas keys', () => {
  assert.equal(hass.states['cover.shutter_front'].attributes.friendly_name, 'Rollladen vorne');
  assert.equal(hass.states['light.kitchen_spots'].attributes.friendly_name, 'Küchenspots');
});

test('registry commands answer: no labels, no energy prefs', async () => {
  assert.equal((await world.callWS({ type: 'config/label_registry/list' })).length, 0);
  await assert.rejects(world.callWS({ type: 'energy/get_prefs' }), { code: 'not_found' });
  const r = await world.callWS({ type: 'config/entity_registry/list_for_display' });
  assert.equal(r.entities.length, 60);
  assert.ok(r.entities.every(e => !('ai' in e)));
});
