// Household 'longnames': long German names on purpose, so the word-broken-inside guard (17) has something to bite on.
// Run: node --test tests/house-longnames.test.mjs
import { test } from 'node:test';
import strict from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const assert = strict;
const { HouseWorld, HOUSES, t, missingKeys } = loadSrc(['07-demo-config', '08-demo', '08-demo-world', '08-house-longnames'], ['HouseWorld', 'HOUSES', 't', 'missingKeys'], stubContext());
const NOW = new Date(2026, 10, 24, 10, 0);
const world = new HouseWorld('longnames', { now: NOW });
const hass = world.hass;
const name = id => hass.states[id].attributes.friendly_name;

test('longnames: the realistic long names are there', () => {
  assert.equal(name('cover.living_right'), 'Rollladen Wohnzimmer rechts');
  assert.equal(name('light.dining_left'), 'Deckenleuchte Esstisch links');
  assert.equal(name('switch.dishwasher'), 'Spülmaschine Steckdose Spülmaschine');
  assert.equal(name('lock.front_door'), 'Smart Lock Pro Haustür');
  assert.equal(name('cover.garage_drive'), 'Garagentor Antrieb');
  assert.equal(name('media_player.living_assistant'), 'Musikassistent Warteschlange');
  assert.deepEqual(Object.values(hass.areas).slice(0, 3).map(a => a.name), ['Wohnzimmer', 'Gästezimmer', 'Hauswirtschaftsraum']);
});

test('longnames: entities sit in existing areas, outlets are outlets, the garage door has been open for an hour', () => {
  for (const e of HOUSES.longnames.entities) assert.ok(e.area_id === null || hass.areas[e.area_id], e.id);
  for (const id of ['switch.dishwasher', 'switch.washer', 'switch.dryer']) assert.equal(hass.states[id].attributes.device_class, 'outlet');
  assert.equal(NOW.getTime() - new Date(hass.states['cover.garage_drive'].last_changed).getTime(), 3600e3);
});

test('longnames: both languages are complete', () => {
  assert.equal(missingKeys('de').length, 0);
  assert.equal(missingKeys('en').length, 0);
  assert.equal(t('demo.longnames.area_guest', undefined, 'en'), 'Guest room');
});

const ids = prefix => Object.keys(hass.states).filter(id => id.startsWith(prefix));

test('longnames: the real data shapes, ten rooms with temperature and humidity', () => {
  assert.equal(Object.keys(hass.areas).length, 10);
  for (const a of Object.keys(hass.areas)) {
    const own = Object.values(hass.states).filter(s => hass.entities[s.entity_id].area_id === a && s.entity_id.startsWith('sensor.'));
    assert.ok(own.some(s => s.attributes.device_class === 'temperature'), `${a} temperature`);
    assert.ok(own.some(s => s.attributes.device_class === 'humidity'), `${a} humidity`);
  }
});

test('longnames: 15 media players, two groups, two room names used twice', () => {
  const players = ids('media_player.');
  assert.equal(players.length, 15);
  assert.equal(players.filter(id => hass.states[id].attributes.group_members).length, 2);
  const names = players.map(name), twice = names.filter((x, i) => names.indexOf(x) !== i);
  assert.deepEqual(twice.sort(), ['Büro', 'Küche']);
});

test('longnames: the energy setup has three batteries, two of them in W next to a SoC sensor, solar, grid and long W names', () => {
  const sources = HOUSES.longnames.energy.energy_sources;
  assert.equal(sources.filter(s => s.type === 'battery').length, 3);
  assert.deepEqual(['grid', 'solar'].map(t => sources.filter(s => s.type === t).length), [1, 3]);
  for (const s of sources.filter(s => s.type === 'solar')) assert.equal(hass.states[s.stat_rate].attributes.unit_of_measurement, 'W');
  const rates = sources.filter(s => s.type === 'battery').flatMap(s => [s.stat_rate, s.power_config && s.power_config.stat_rate_from, s.power_config && s.power_config.stat_rate_to]).filter(Boolean);
  assert.equal(rates.length, 4);
  for (const r of rates) assert.equal(hass.states[r].attributes.unit_of_measurement, 'W');
  assert.equal(sources.filter(s => s.type === 'battery' && s.stat_soc).length, 1, 'only one battery names its SoC');
  assert.equal(hass.states['sensor.battery_garage_soc'].attributes.unit_of_measurement, '%');
  const watts = ids('sensor.').filter(id => hass.states[id].attributes.unit_of_measurement === 'W');
  assert.ok(watts.length >= 8);
  assert.ok(watts.filter(id => name(id).length > 28).length >= 6);
});

test('longnames: a lock stands open for 32 minutes and a mower sits in the garden', () => {
  assert.equal(hass.states['lock.cellar_door'].state, 'unlocked');
  assert.equal(NOW.getTime() - new Date(hass.states['lock.cellar_door'].last_changed).getTime(), 32 * 60e3);
  assert.equal(hass.states['lawn_mower.garden'].state, 'docked');
});
