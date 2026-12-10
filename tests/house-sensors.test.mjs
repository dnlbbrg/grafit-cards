// The 'sensors' household: readings only, so Home has nothing controllable (spec 12.1, G7).
import { test } from 'node:test';
import strict from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const assert = strict;
const { HouseWorld, HOUSES } = loadSrc(['00-util', '07-demo-config', '08-demo', '08-demo-world', '08-house-sensors'],
  ['HouseWorld', 'HOUSES'], stubContext());
const world = new HouseWorld('sensors');
const hass = world.hass;
const domains = () => Object.keys(hass.states).map(id => id.split('.')[0]);
const count = (d, cls) => Object.values(hass.states).filter(s => s.entity_id.startsWith(`${d}.`) && (!cls || s.attributes.device_class === cls)).length;

test('sensors: registered, 1 floor, 3 areas, energy prefs with solar', async () => {
  assert.equal(HOUSES.sensors.id, 'sensors');
  assert.equal(Object.keys(hass.floors).length, 1);
  assert.equal(Object.keys(hass.areas).length, 3);
  const prefs = await hass.callWS({ type: 'energy/get_prefs' });
  assert.ok(prefs.energy_sources.some(s => s.type === 'solar'));
  assert.ok(prefs.energy_sources.some(s => s.type === 'grid'));
});

test('sensors: temperature, humidity, CO2, contacts, 2 persons, 15 updates', () => {
  assert.equal(count('sensor', 'temperature'), 3);
  assert.equal(count('sensor', 'humidity'), 3);
  assert.equal(count('sensor', 'carbon_dioxide'), 1);
  assert.ok(count('binary_sensor') >= 2);
  assert.equal(count('person'), 2);
  assert.equal(count('update'), 15);
});

test('sensors: nothing controllable', () => {
  const banned = ['light', 'cover', 'climate', 'switch', 'media_player', 'fan', 'lock', 'vacuum', 'button', 'number', 'select'];
  assert.deepEqual(domains().filter(d => banned.includes(d)), []);
});

test('sensors: hass is valid, short form, registries reference existing records', () => {
  const regKeys = ['entity_id', 'device_id', 'area_id', 'labels', 'hidden', 'entity_category', 'name', 'icon', 'platform'];
  for (const id of Object.keys(hass.entities)) assert.ok(hass.states[id], `state for ${id}`);
  for (const [id, s] of Object.entries(hass.states)) {
    assert.equal(s.entity_id, id);
    assert.equal(typeof s.state, 'string');
    assert.equal(typeof s.attributes, 'object');
  }
  for (const e of Object.values(hass.entities)) {
    assert.deepEqual(Object.keys(e).sort(), [...regKeys].sort());
    if (e.area_id) assert.ok(hass.areas[e.area_id], `area ${e.area_id}`);
    if (e.device_id) assert.ok(hass.devices[e.device_id], `device ${e.device_id}`);
  }
  for (const d of Object.values(hass.devices)) assert.ok(hass.areas[d.area_id], `area ${d.area_id}`);
  for (const a of Object.values(hass.areas)) assert.ok(hass.floors[a.floor_id], `floor ${a.floor_id}`);
});

test('sensors: names come from the strings, ids are unique, a battery is low', () => {
  const ids = HOUSES.sensors.entities.map(e => e.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(Object.values(hass.states).every(s => s.attributes.friendly_name && !/\{\w+\}|undefined/.test(s.attributes.friendly_name)));
  const low = ['sensor.cellar_window_battery', 'sensor.office_motion_battery'];
  for (const id of low) assert.ok(Number(hass.states[id].state) < 15, id);
  assert.equal(hass.states['binary_sensor.living_smoke_battery'].state, 'on');
  assert.equal(hass.states['sensor.office_door_battery'].state, '15', 'exactly at the threshold, so not low');
  assert.equal(hass.devices.dev_sensors_office_motion.area_id, 'office');
});

test('sensors: the real house shapes (Battery Notes twins, power stations, template gauge, rain sensor)', () => {
  const plat = id => hass.entities[id].platform, at = (id, k) => hass.states[id].attributes[k];
  assert.equal(plat('sensor.pusher_battery'), 'switchbot');
  assert.equal(plat('sensor.pusher_battery_plus'), 'battery_notes');
  assert.equal(plat('binary_sensor.pusher_battery_plus_low'), 'battery_notes');
  assert.equal(at('sensor.pusher_battery_plus', 'battery_type_and_quantity'), 'CR2');
  assert.equal(at('sensor.cellar_battery_plus', 'battery_type'), 'CR2032');
  assert.equal(at('sensor.cellar_battery_plus', 'device_id'), 'dev_sensors_cellar');
  assert.equal(plat('sensor.battery_total_soc'), 'template');
  assert.equal(hass.entities['sensor.battery_total_soc'].device_id, null);
  assert.ok(hass.devices.dev_sensors_station1.area_id && hass.devices.dev_sensors_station2.area_id);
  assert.equal(hass.states['sensor.station1_power'].attributes.device_class, 'power');
  assert.equal(hass.states['binary_sensor.pool_weather_raining'].state, 'on');
  assert.equal(at('binary_sensor.pool_weather_raining', 'device_class'), 'moisture');
  assert.equal(hass.states['sensor.office_door_battery'].state, '15');
});
