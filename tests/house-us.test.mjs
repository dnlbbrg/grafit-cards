// The household 'us': the family shape in en-US, °F, 12 h, MDY, Sunday first, and a valid hass (contracts §5.1 short form).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const { demoWorld, HOUSES } = loadSrc(['08-demo-world', '08-demo', '08-house-us', '08-house-family'], ['demoWorld', 'HOUSES'], stubContext());
const now = new Date(2026, 10, 24, 12, 5);
const h = demoWorld('us', { now }).hass;
const fam = demoWorld('family', { now }).hass;
const ids = Object.keys(h.states);
const dom = d => ids.filter(i => i.startsWith(`${d}.`));
const KEYS = {
  entities: ['area_id', 'device_id', 'entity_category', 'entity_id', 'hidden', 'icon', 'labels', 'name', 'platform'],
  devices: ['area_id', 'id', 'labels', 'name', 'name_by_user'], areas: ['area_id', 'floor_id', 'humidity_entity_id', 'icon', 'labels', 'name', 'temperature_entity_id'], floors: ['floor_id', 'level', 'name'],
};

test('us is registered lazily, even when its file comes before family', () => {
  assert.equal(HOUSES.us.id, 'us');
  assert.equal(HOUSES.us, HOUSES.us);
});

test('us has the family shape: 2 floors, 12 areas, 40 lights, 10 covers, every kind', () => {
  assert.equal(Object.keys(h.floors).length, 2);
  assert.equal(Object.keys(h.areas).length, 12);
  assert.equal(dom('light').length, 40);
  assert.equal(dom('cover').length, 10);
  const counts = { climate: 3, lock: 2, alarm_control_panel: 1, vacuum: 1, lawn_mower: 1, media_player: 4, todo: 1, timer: 2, plant: 3, person: 3, calendar: 2, weather: 1 };
  for (const [d, n] of Object.entries(counts)) assert.equal(dom(d).length, n, d);
  assert.deepEqual(ids.sort(), Object.keys(fam.states).sort());
});

test('us is en-US, 12 h, MDY, Sunday first, in Fahrenheit', () => {
  assert.equal(h.language, 'en');
  assert.deepEqual({ ...h.locale }, { language: 'en', number_format: 'comma_decimal', time_format: '12', date_format: 'MDY', first_weekday: 'sunday', time_zone: 'local' });
  assert.equal(h.config.unit_system.temperature, '°F');
  assert.equal(h.states['climate.living'].attributes.current_temperature, 70.7);
  assert.equal(h.states['sensor.living_temperature'].attributes.unit_of_measurement, '°F');
  assert.equal(h.states['sensor.living_temperature'].state, '70.5');
  assert.equal(h.states['weather.home'].attributes.temperature, 46.4);
  assert.equal(fam.states['climate.living'].attributes.current_temperature, 21.5, 'family stays metric');
});

test('us names are English, none empty, no umlauts left', () => {
  assert.equal(h.areas.living.name, 'Living room');
  assert.equal(h.floors.ground.name, 'Ground floor');
  for (const s of Object.values(h.states)) assert.ok(s.attributes.friendly_name && !/[äöüß]/i.test(s.attributes.friendly_name), s.entity_id);
  for (const d of Object.values(h.devices)) assert.ok(!/[äöüß]/i.test(d.name), d.id);
});

test('us hass is valid: states for every entity, references resolve, short form fields only', () => {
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

test('us data paths answer in English and Fahrenheit: events, todo, forecast, energy', async () => {
  const w = demoWorld('us', { now });
  const ev = await w.hass.callApi('GET', `calendars/calendar.waste?start=${new Date(2026, 10, 24).toISOString()}&end=${new Date(2026, 11, 24).toISOString()}`);
  assert.ok(ev.length && ev.every(e => /^[\x20-\x7e]+$/.test(e.summary)), JSON.stringify(ev.map(e => e.summary)));
  const td = await w.hass.callWS({ type: 'todo/item/list', entity_id: 'todo.shopping' });
  assert.equal(td.items.map(x => x.summary).join(','), 'Milk,Bread,Apples');
  const got = await new Promise(res => w.hass.connection.subscribeMessage(res, { type: 'weather/subscribe_forecast', forecast_type: 'daily', entity_id: 'weather.home' }));
  const famF = HOUSES.family.forecast(now).daily[0].temperature;
  assert.equal(got.forecast[0].temperature, Math.round((famF * 9 / 5 + 32) * 10) / 10);
  assert.ok((await w.hass.callWS({ type: 'energy/get_prefs' })).energy_sources.length);
});
