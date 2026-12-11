// The household 'family': shape of spec §12.1 and a valid hass (contracts §5.1 short form).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const { demoWorld, HOUSES } = loadSrc(['08-demo-world', '08-demo', '08-house-family'], ['demoWorld', 'HOUSES'], stubContext());
const now = new Date(2026, 10, 24, 12, 5);
const h = demoWorld('family', { now }).hass;
const ids = Object.keys(h.states);
const dom = d => ids.filter(i => i.startsWith(`${d}.`));
const KEYS = {
  entities: ['area_id', 'device_id', 'entity_category', 'entity_id', 'hidden', 'icon', 'labels', 'name', 'platform'],
  devices: ['area_id', 'id', 'labels', 'name', 'name_by_user'], areas: ['area_id', 'floor_id', 'humidity_entity_id', 'icon', 'labels', 'name', 'temperature_entity_id'], floors: ['floor_id', 'level', 'name'],
};

test('family has the row shape: 2 floors, 12 areas, 40 lights, 10 covers incl. the garage door', () => {
  assert.equal(HOUSES.family.id, 'family');
  assert.equal(Object.keys(h.floors).length, 2);
  assert.equal(Object.keys(h.areas).length, 12);
  assert.equal(dom('light').length, 40);
  assert.equal(dom('cover').length, 10);
  assert.equal(h.states['cover.garage_door'].attributes.device_class, 'garage');
  assert.equal(h.entities['cover.garage_door'].device_id && h.devices[h.entities['cover.garage_door'].device_id].area_id, 'garage');
});

test('family has every kind: climates, locks, alarm, robots, players, todo, timers, plants, persons, waste calendar', () => {
  const counts = { climate: 3, lock: 2, alarm_control_panel: 1, vacuum: 1, lawn_mower: 1, media_player: 4, todo: 1, timer: 2, plant: 3, person: 3, calendar: 2, weather: 1 };
  for (const [d, n] of Object.entries(counts)) assert.equal(dom(d).length, n, d);
  assert.ok(h.states['calendar.waste']);
  assert.ok(dom('switch').every(i => h.states[i].attributes.device_class === 'outlet'), 'switches are outlets only');
});

test('family areas split over the two floors and every area holds something', () => {
  const byFloor = f => Object.values(h.areas).filter(a => a.floor_id === f).length;
  assert.equal(byFloor('ground'), 6);
  assert.equal(byFloor('upper'), 6);
  const used = new Set(Object.values(h.entities).map(e => e.area_id || (e.device_id && h.devices[e.device_id].area_id)));
  for (const a of Object.keys(h.areas)) assert.ok(used.has(a), a);
});

test('family hass is valid: states for every entity, references resolve, short form fields only', () => {
  for (const [id, e] of Object.entries(h.entities)) {
    assert.deepEqual(Object.keys(e).sort(), KEYS.entities, id);
    assert.ok(h.states[id] && typeof h.states[id].state === 'string', `state of ${id}`);
    if (e.area_id) assert.ok(h.areas[e.area_id], `area of ${id}`);
    if (e.device_id) assert.ok(h.devices[e.device_id], `device of ${id}`);
  }
  assert.deepEqual(Object.keys(h.states).sort(), Object.keys(h.entities).sort());
  for (const d of Object.values(h.devices)) { assert.deepEqual(Object.keys(d).sort(), KEYS.devices); assert.ok(!d.area_id || h.areas[d.area_id]); }
  for (const a of Object.values(h.areas)) { assert.deepEqual(Object.keys(a).sort(), KEYS.areas); assert.ok(h.floors[a.floor_id]); }
  for (const f of Object.values(h.floors)) assert.deepEqual(Object.keys(f).sort(), KEYS.floors);
});

test('family office: the area setting points at two hidden sensors outside the room', () => {
  for (const [field, id] of [['temperature_entity_id', 'sensor.office_air_temperature'], ['humidity_entity_id', 'sensor.office_air_humidity']]) {
    assert.equal(h.areas.office[field], id);
    assert.equal(h.entities[id].hidden, true); assert.equal(h.entities[id].area_id, null); assert.equal(h.entities[id].device_id, null);
  }
  for (const a of Object.values(h.areas)) for (const id of [a.temperature_entity_id, a.humidity_entity_id]) if (id) assert.ok(h.states[id], `state of ${id}`);
  assert.equal(h.areas.kids.temperature_entity_id, null, 'kids stays the thermostat only room');
});

test('family names are German, resolved from demo.family keys, none empty', () => {
  assert.equal(h.areas.living.name, 'Wohnzimmer');
  assert.equal(h.states['light.kitchen_ceiling'].attributes.friendly_name, 'Küche Deckenlicht');
  for (const s of Object.values(h.states)) assert.ok(s.attributes.friendly_name, s.entity_id);
});

test('family data paths answer: waste events, forecast, energy, todo', async () => {
  const w = demoWorld('family', { now });
  const ev = await w.hass.callApi('GET', `calendars/calendar.waste?start=${now.toISOString()}&end=${new Date(+now + 14 * 864e5).toISOString()}`);
  assert.equal(ev.length, 3);
  assert.ok(ev.every(e => e.start.date));
  assert.equal((await w.hass.callWS({ type: 'todo/item/list', entity_id: 'todo.shopping' })).items.length, 3);
  assert.ok((await w.hass.callWS({ type: 'energy/get_prefs' })).energy_sources.length >= 2);
  assert.ok(HOUSES.family.forecast(now).daily.length >= 5);
});
