// Household 'flat' (spec 12.1): the shape of the data and that the generated hass is valid.
// Run: node --test tests/house-flat.test.mjs
import { test } from 'node:test';
import strict from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const assert = strict;
const { HouseWorld, HOUSES } = loadSrc(['07-demo-config', '08-demo', '08-demo-world', '08-house-flat'], ['HouseWorld', 'HOUSES'], stubContext());
const NOW = new Date(2026, 10, 24, 10, 0);
const world = new HouseWorld('flat', { now: NOW });
const hass = world.hass;
const ids = domain => Object.keys(hass.states).filter(id => id.startsWith(`${domain}.`));

test('flat: shape of spec 12.1', () => {
  assert.equal(Object.keys(hass.areas).length, 4);
  assert.equal(ids('light').length, 9);
  assert.equal(ids('cover').length, 2);
  assert.equal(ids('climate').length, 1);
  assert.equal(ids('media_player').length, 1);
  assert.equal(ids('weather').length, 1);
  assert.equal(ids('calendar').length, 2);
  assert.equal(Object.keys(hass.states).length, 9 + 2 + 1 + 1 + 1 + 2);
  assert.equal(Object.keys(hass.floors).length, 0);
  for (const d of ['lock', 'alarm_control_panel', 'vacuum', 'lawn_mower', 'switch', 'sensor', 'todo', 'person', 'update']) assert.equal(ids(d).length, 0, d);
  assert.equal(HOUSES.flat.labels.length, 0);
  assert.equal(HOUSES.flat.energy, null);
});

test('flat: every entity has a state object and a registry entry that references existing ones', () => {
  for (const e of HOUSES.flat.entities) {
    assert.equal(hass.states[e.id].entity_id, e.id);
    const r = hass.entities[e.id];
    assert.ok(r, e.id);
    if (r.area_id) assert.ok(hass.areas[r.area_id], `${e.id} area`);
    if (r.device_id) assert.ok(hass.devices[r.device_id], `${e.id} device`);
  }
  for (const a of Object.values(hass.areas)) assert.ok(a.floor_id === null || hass.floors[a.floor_id]);
  for (const d of Object.values(hass.devices)) assert.ok(hass.areas[d.area_id], d.id);
  for (const id of Object.keys(hass.entities)) assert.ok(hass.states[id], id);
});

test('flat: registry fields are the short form of contract 5.1 and names are resolved', () => {
  const keys = new Set(['entity_id', 'device_id', 'area_id', 'labels', 'hidden', 'entity_category', 'name', 'icon', 'platform']);
  for (const r of Object.values(hass.entities)) for (const k of Object.keys(r)) assert.ok(keys.has(k), k);
  for (const a of Object.values(hass.areas)) assert.ok(a.name && !a.name.startsWith('demo.'), a.area_id);
  for (const s of Object.values(hass.states)) assert.ok(s.attributes.friendly_name, s.entity_id);
  assert.equal(hass.language, 'de');
});

test('flat: calendars and forecast answer', async () => {
  const start = new Date(2026, 10, 24).toISOString(), end = new Date(2026, 10, 27).toISOString();
  const priv = await hass.callApi('GET', `calendars/calendar.flat_private?start=${start}&end=${end}`);
  const waste = await hass.callApi('GET', `calendars/calendar.flat_waste?start=${start}&end=${end}`);
  assert.equal(priv.length, 2);
  assert.equal(waste.length, 1);
  const fc = HOUSES.flat.forecast(NOW);
  assert.ok(fc.hourly.length > 0 && fc.daily.length > 0);
});
