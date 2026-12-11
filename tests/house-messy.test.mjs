// The household 'messy': odd data on purpose (spec §12.1). The engine plus this house in one vm context.
// Run: node --test tests/house-messy.test.mjs
import { test } from 'node:test';
import strict from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const assert = strict;
const { HouseWorld, HOUSES } = loadSrc(['07-demo-config', '08-demo', '08-demo-world', '08-house-messy'], ['HouseWorld', 'HOUSES'], stubContext());
const world = new HouseWorld('messy');
const hass = world.hass;
const spec = HOUSES.messy;
const ids = Object.keys(hass.states);
const byDomain = d => ids.filter(i => i.startsWith(`${d}.`));
const name = id => hass.states[id].attributes.friendly_name;

test('registered at evaluation time with a German house and no strings of its own', () => {
  assert.equal(spec.id, 'messy');
  assert.equal(spec.lang, 'de');
  assert.equal(hass.language, 'de');
});

test('two floors and four areas, every area on an existing floor', () => {
  assert.equal(Object.keys(hass.floors).length, 2);
  assert.equal(Object.keys(hass.areas).length, 4);
  for (const a of Object.values(hass.areas)) assert.ok(hass.floors[a.floor_id], a.area_id);
});

test('hass is valid: every entity has a state, registry entries reference existing areas, devices and labels', () => {
  assert.equal(new Set(spec.entities.map(e => e.id)).size, spec.entities.length);
  for (const e of spec.entities) {
    const s = hass.states[e.id];
    assert.ok(s && typeof s.state === 'string' && typeof s.attributes === 'object', e.id);
    const r = hass.entities[e.id];
    assert.equal(r.entity_id, e.id);
    if (r.area_id) assert.ok(hass.areas[r.area_id], `${e.id} area`);
    if (r.device_id) assert.ok(hass.devices[r.device_id], `${e.id} device`);
    for (const l of r.labels) assert.ok(spec.labels.some(x => x.label_id === l), `${e.id} label ${l}`);
  }
  for (const d of Object.values(hass.devices)) assert.ok(hass.areas[d.area_id], d.id);
  assert.deepEqual(Object.keys(hass.entities).sort(), ids.sort());
});

test('registries are short form: only the fields of contracts §5.1', () => {
  assert.deepEqual(Object.keys(hass.entities['light.lounge_bulb']).sort(),
    ['area_id', 'device_id', 'entity_category', 'entity_id', 'hidden', 'icon', 'labels', 'name', 'platform']);
  assert.deepEqual(Object.keys(hass.areas.lounge).sort(), ['area_id', 'floor_id', 'humidity_entity_id', 'icon', 'labels', 'name', 'temperature_entity_id']);
  assert.deepEqual(Object.keys(hass.floors.ground).sort(), ['floor_id', 'level', 'name']);
});

test('40 switches in one area, the first ten outlets', () => {
  const sw = spec.entities.filter(e => e.id.startsWith('switch.workshop_socket_'));
  assert.equal(sw.length, 40);
  assert.ok(sw.every(e => e.area_id === 'workshop'));
  assert.equal(sw.filter(e => e.attributes.device_class === 'outlet').length, 10);
});

test('groups carry members that exist', () => {
  for (const g of ['light.lounge_all', 'group.downstairs_lights']) {
    const members = hass.states[g].attributes.entity_id;
    assert.ok(members.length >= 3, g);
    for (const m of members) assert.ok(hass.states[m], `${g} member ${m}`);
  }
  assert.ok(hass.states['group.downstairs_lights'].attributes.entity_id.includes('light.lounge_all'));
});

test('relay and bulb are separate devices in one area', () => {
  const r = hass.entities['switch.lounge_relay'], b = hass.entities['light.lounge_bulb'];
  assert.notEqual(r.device_id, b.device_id);
  assert.equal(hass.devices[r.device_id].area_id, hass.devices[b.device_id].area_id);
});

test('unavailable, unknown, hidden, diagnostic, config and grafit_hide entities are present', () => {
  const states = new Set(ids.map(i => hass.states[i].state));
  assert.ok(states.has('unavailable') && states.has('unknown'));
  const regs = Object.values(hass.entities);
  assert.ok(regs.some(r => r.hidden));
  assert.ok(regs.some(r => r.entity_category === 'diagnostic'));
  assert.ok(regs.some(r => r.entity_category === 'config'));
  assert.deepEqual(regs.filter(r => r.labels.includes('grafit_hide')).map(r => r.entity_id), ['light.strip_test']);
  assert.ok(spec.labels.some(l => l.label_id === 'grafit_hide'));
});

test('names of 40 and 60 characters, an emoji, English names in a German house', () => {
  const lens = ids.map(i => [...(name(i) || '')].length);
  assert.ok(lens.includes(40) && lens.includes(60));
  assert.ok(ids.some(i => /\p{Extended_Pictographic}/u.test(name(i) || '')));
  assert.equal(name('switch.lounge_relay'), 'Lounge relay');
});

test('odd units are present', () => {
  const units = new Set(ids.map(i => hass.states[i].attributes.unit_of_measurement).filter(Boolean));
  for (const u of ['%', 'ppm', 'µg/m³', 'W/m²', 'dB', 'l/min']) assert.ok(units.has(u), u);
  assert.ok(byDomain('sensor').some(i => !hass.states[i].attributes.unit_of_measurement));
});

test('no calendars, energy, todo; an empty forecast; no climate, player or camera, one lock', () => {
  assert.equal(spec.energy, null);
  assert.equal(Object.keys(spec.calendars).length + Object.keys(spec.todo).length, 0);
  const fc = spec.forecast(new Date());
  assert.equal(fc.hourly.length + fc.daily.length, 0);
  for (const d of ['climate', 'media_player', 'camera', 'calendar']) assert.equal(byDomain(d).length, 0, d);
  assert.deepEqual(byDomain('lock'), ['lock.loft_door']);
});

test('the registry command and a service call work on the house', async () => {
  const reg = await hass.callWS({ type: 'config/entity_registry/list_for_display' });
  assert.equal(reg.entities.length, spec.entities.length);
  await hass.callService('switch', 'toggle', { entity_id: 'switch.lounge_relay' });
  assert.equal(world.states['switch.lounge_relay'].state, 'off');
});

test('state word fixtures: a light group of switches, a standby outlet, an open lock, a closed gate, a probe fault', () => {
  const g = hass.states['light.garden_string'];
  assert.equal(g.state, 'on');
  for (const m of g.attributes.entity_id) assert.ok(m.startsWith('switch.') && hass.states[m].state === 'off', m);
  assert.equal(hass.states['sensor.galley_plug_power'].state, '2');
  assert.equal(hass.entities['sensor.galley_plug_power'].device_id, hass.entities['switch.galley_plug'].device_id);
  assert.equal(hass.states['lock.loft_door'].state, 'unlocked');
  assert.equal(hass.states['cover.loft_gate'].state, 'closed');
  assert.equal(hass.states['binary_sensor.galley_leak_probe'].attributes.device_class, 'problem');
});
