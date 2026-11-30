// The 'estate' household (spec 12.1): shape, valid short-form hass, build speed. Run: node --test tests/house-estate.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc } from './lib/load.mjs';

const { HouseWorld, HOUSES } = loadSrc(['08-demo-world', '08-house-estate'], ['HouseWorld', 'HOUSES'], { DEMO_POS: { lat: 54.3, lon: 8.64 } });
const count = (list, domain) => list.filter(e => e.id.startsWith(`${domain}.`)).length;

test('estate has the row shape: floors, areas, kinds and counts', () => {
  const h = HOUSES.estate;
  assert.equal(h.floors.length, 3);
  assert.equal(h.areas.length, 25);
  for (const [d, n] of Object.entries({ light: 100, switch: 290, number: 260, select: 220, button: 330, sensor: 2301, device_tracker: 120, update: 120, binary_sensor: 290 })) assert.equal(count(h.entities, d), n, d);
  assert.equal(h.entities.length, 4031);
  assert.equal(h.entities.filter(e => /^sensor\.solar_\d$/.test(e.id)).length, 3);
  assert.equal(h.entities.filter(e => /^sensor\.battery_\d$/.test(e.id) && e.attributes.device_class === 'battery').length, 2);
  for (const d of ['cover', 'climate', 'lock', 'media_player', 'alarm_control_panel']) assert.equal(count(h.entities, d), 0, d);
  assert.ok(h.entities.some(e => e.entity_category === 'config') && h.entities.some(e => e.entity_category === 'diagnostic') && h.entities.some(e => e.hidden));
  assert.equal(new Set(h.entities.map(e => e.id)).size, h.entities.length);
});

test('estate hass is valid: states for every entity, registries reference existing parents, short form only', () => {
  const hass = new HouseWorld('estate').hass, ids = Object.keys(hass.entities);
  assert.equal(ids.length, 4031);
  for (const id of ids) {
    const r = hass.entities[id];
    assert.ok(hass.states[id] && typeof hass.states[id].state === 'string', id);
    assert.deepEqual(Object.keys(r).sort(), ['area_id', 'device_id', 'entity_category', 'entity_id', 'hidden', 'icon', 'labels', 'name', 'platform']);
    if (r.area_id) assert.ok(hass.areas[r.area_id], id);
    if (r.device_id) assert.ok(hass.devices[r.device_id], id);
  }
  for (const d of Object.values(hass.devices)) assert.ok(hass.areas[d.area_id]);
  for (const a of Object.values(hass.areas)) { assert.ok(hass.floors[a.floor_id]); assert.ok(a.name && !a.name.startsWith('demo.')); }
  assert.equal(Object.keys(hass.floors).length, 3);
  assert.equal(hass.language, 'de');
});

test('estate hass builds in under 500 ms', () => {
  const t0 = performance.now();
  const hass = new HouseWorld('estate').hass;
  const ms = performance.now() - t0;
  assert.ok(Object.keys(hass.states).length > 4000);
  assert.ok(ms < 500, `built in ${ms.toFixed(0)} ms`);
});
