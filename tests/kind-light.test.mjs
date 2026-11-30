// Kinds light, fan, outlet, switch, flag (contracts 10.1, spec 5): key text, sheet content, inline rail, word actions.
// Run: node --test tests/kind-light.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const HOUSES = ['empty', 'estate', 'family', 'flat', 'messy', 'noareas', 'sensors', 'studio', 'us', 'v1'];
class FakeBase {}
FakeBase.prototype.actions = {};
const ctx = stubContext({ moreInfo() {}, railHtml: () => '', wordRowHtml: () => '', GrafitElement: FakeBase });
const K = loadSrc(['00-util', '02-config', '03-i18n', '06-glyphs', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`),
  '11-registry', '12-classify', '13-household', '17-reorder', '40-key', '41-rail', '43-kind-light', '44-kind-cover'],
  ['KEY_KINDS', 'keyModel', 'keyHtml', 'HouseWorld', 'buildPlan', 'planCfgOf', 'missingKeys', 't', 'GrafitElement', 'classify', 'railSnap'], ctx);
const { KEY_KINDS, keyModel } = K;
const js = v => JSON.parse(JSON.stringify(v));

const st = (id, state, attributes = {}) => ({ entity_id: id, state, attributes });
const hassOf = (states, entities = {}) => ({ states: Object.fromEntries(states.map(s => [s.entity_id, s])), entities });
const mkCtx = (lng, hass, extra = {}) => ({ hass, plan: null, lng, t: (k, v) => K.t(k, v, lng), plural: () => '', fmt: null, now: new Date(),
  size: { w: 'm' }, waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true, ...extra });
const classify_ = (...a) => K.classify(...a);
const sheetOf = (c, id) => {
  const s = c.hass.states[id], cls = classify_(id, c.hass.entities[id], s);
  return KEY_KINDS[cls.kind].sheet(c, id, cls, s);
};

test('light key shows the brightness in percent, On without brightness, Off when off', () => {
  const h = hassOf([st('light.a', 'on', { supported_color_modes: ['brightness'], brightness: 153 }), st('light.b', 'on', { supported_color_modes: ['onoff'] }),
    st('light.c', 'off', { supported_color_modes: ['brightness'] })]);
  const c = mkCtx('en', h);
  assert.equal(keyModel(c, 'light.a').state, '60 %');
  assert.equal(keyModel(c, 'light.b').state, 'On');
  assert.equal(keyModel(c, 'light.c').state, 'Off');
  assert.equal(keyModel(c, 'light.a').tap.service, 'toggle');
});

test('light group shows n of total and lists its members in the sheet', () => {
  const h = hassOf([st('light.g', 'on', { supported_color_modes: ['brightness'], brightness: 100, entity_id: ['light.a', 'light.b', 'light.c'] }),
    st('light.a', 'on', { friendly_name: 'Lamp A', supported_color_modes: ['brightness'], brightness: 255 }), st('light.b', 'on', { friendly_name: 'Lamp B' }),
    st('light.c', 'off', { friendly_name: 'Lamp C' })]);
  const c = mkCtx('de', h);
  assert.equal(keyModel(c, 'light.g').state, '2 von 3');
  const s = sheetOf(c, 'light.g');
  assert.equal(s.rows, undefined);
  assert.deepEqual(js(s.keys).map(k => k.name), ['Lamp A', 'Lamp B', 'Lamp C']);
  assert.equal(s.rails[0].attr, 'brightness');
});

test('light sheet: brightness rail, colour temperature rail only with the capability, effects as words', () => {
  const h = hassOf([st('light.a', 'on', { friendly_name: 'Lamp', supported_color_modes: ['color_temp', 'xy'], brightness: 128, color_temp_kelvin: 2700,
    min_color_temp_kelvin: 2000, max_color_temp_kelvin: 6500, effect_list: ['rainbow', 'pulse'], effect: 'pulse' }),
    st('light.b', 'on', { supported_color_modes: ['onoff'] })]);
  const c = mkCtx('en', h), s = sheetOf(c, 'light.a');
  assert.deepEqual(js(s.rails).map(r => r.attr), ['brightness', 'color_temp']);
  assert.deepEqual(js(s.rails[0].call), { domain: 'light', service: 'turn_on', field: 'brightness_pct' });
  assert.equal(s.rails[0].value, 50);
  assert.deepEqual([s.rails[1].value, s.rails[1].min, s.rails[1].max, s.rails[1].text, s.rails[1].call.field], [2700, 2000, 6500, '2700\u00A0K', 'color_temp_kelvin']);
  assert.equal(s.words[0].action, 'light-effect');
  assert.deepEqual(js(s.words[0].options).map(o => [o.value, o.on]), [['rainbow', false], ['pulse', true]]);
  assert.equal(s.moreInfo, 'light.a');
  const plain = sheetOf(c, 'light.b');
  assert.deepEqual([plain.rails.length, plain.words.length], [0, 0]);
});

test('light inline rail needs brightness; an unavailable light has no controls', () => {
  const h = hassOf([st('light.a', 'on', { supported_color_modes: ['brightness'], brightness: 255 }), st('light.b', 'on', { supported_color_modes: ['onoff'] }), st('light.c', 'unavailable')]);
  const c = mkCtx('en', h, { rows: 3 });
  assert.equal(keyModel(c, 'light.a').inline.value, 100);
  assert.equal(keyModel(c, 'light.b').inline, null);
  assert.equal(keyModel(c, 'light.c').inline, null);
  const down = sheetOf(c, 'light.c');
  assert.deepEqual([down.cap, down.rails, down.lead, down.moreInfo], ['Offline', undefined, undefined, 'light.c']);
});

test('fan: speed percent on the key, rail, oscillation, direction and preset words by capability', () => {
  const h = hassOf([st('fan.a', 'on', { friendly_name: 'Fan', percentage: 66, percentage_step: 33.33, supported_features: 15, oscillating: true, direction: 'reverse',
    preset_modes: ['auto', 'sleep'], preset_mode: 'auto' }), st('fan.b', 'on', { supported_features: 0 }), st('fan.c', 'off', { supported_features: 1, percentage: 0 })]);
  const c = mkCtx('en', h), s = sheetOf(c, 'fan.a');
  assert.equal(keyModel(c, 'fan.a').state, '66 %');
  assert.equal(keyModel(c, 'fan.b').state, 'On');
  assert.equal(keyModel(c, 'fan.c').state, 'Off');
  assert.deepEqual([s.rails[0].value, s.rails[0].call.service, s.rails[0].call.field], [66, 'set_percentage', 'percentage']);
  assert.deepEqual([33, 66, 100].map(v => +K.railSnap(v, s.rails[0]).toFixed(2)), [33.33, 66.67, 100]);
  assert.equal(K.railSnap(100, s.rails[0]), 100);
  assert.deepEqual(js(s.words).map(w => w.action), ['fan-oscillate', 'fan-direction', 'fan-preset']);
  assert.deepEqual(js(s.words[0].options).map(o => [o.value, o.on]), [['true', true], ['false', false]]);
  assert.deepEqual(js(s.words[1].options).map(o => o.on), [false, true]);
  assert.deepEqual(js(sheetOf(c, 'fan.b').words), []);
  assert.equal(sheetOf(c, 'fan.b').rails.length, 0);
});

test('word actions call the service with the entity of the row', () => {
  const act = K.GrafitElement.prototype.actions, calls = [];
  const self = { call: (d, s, data) => calls.push([d, s, data]) };
  act['fan-oscillate'].call(self, 'false', { dataset: { e: 'fan.a' } });
  act['fan-direction'].call(self, 'reverse', { dataset: { e: 'fan.a' } });
  act['fan-preset'].call(self, 'sleep', { dataset: { e: 'fan.a' } });
  act['light-effect'].call(self, 'pulse', { dataset: { e: 'light.a' } });
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ['fan', 'oscillate', { entity_id: 'fan.a', oscillating: false }], ['fan', 'set_direction', { entity_id: 'fan.a', direction: 'reverse' }],
    ['fan', 'set_preset_mode', { entity_id: 'fan.a', preset_mode: 'sleep' }], ['light', 'turn_on', { entity_id: 'light.a', effect: 'pulse' }]]);
});

test('outlet: watts of the sibling power sensor on the key and in the sheet, plain without one', () => {
  const ents = { 'switch.o': { device_id: 'd1' }, 'sensor.o_power': { device_id: 'd1' }, 'sensor.o_energy': { device_id: 'd1' }, 'switch.p': { device_id: 'd2' } };
  const h = hassOf([st('switch.o', 'on', { friendly_name: 'Plug', device_class: 'outlet' }), st('sensor.o_power', '1250', { device_class: 'power', unit_of_measurement: 'W' }),
    st('sensor.o_energy', '12.5', { device_class: 'energy', unit_of_measurement: 'kWh' }), st('switch.p', 'on', { device_class: 'outlet' })], ents);
  const c = mkCtx('en', h);
  assert.equal(keyModel(c, 'switch.o').state, 'On · 1.3 kW');
  assert.equal(keyModel(c, 'switch.p').state, 'On');
  assert.deepEqual(js(sheetOf(c, 'switch.o').rows).map(r => r.text), ['Power', 'Energy']);
  assert.equal(sheetOf(c, 'switch.o').rows[1].fig, '12.5\u00A0kWh');
  h.states['switch.o'].state = 'off';
  assert.equal(keyModel(c, 'switch.o').state, 'Off');
});

test('switch and flag: a toggle key with a sheet that only names it and links to Home Assistant', () => {
  const h = hassOf([st('switch.s', 'on', { friendly_name: 'Pump' }), st('input_boolean.f', 'off', { friendly_name: 'Guest mode' })]);
  const c = mkCtx('en', h);
  for (const [id, state] of [['switch.s', 'On'], ['input_boolean.f', 'Off']]) {
    const m = keyModel(c, id), s = sheetOf(c, id);
    assert.equal(m.state, state);
    assert.equal(m.toggle, true);
    assert.deepEqual([s.title, s.moreInfo, s.cap], [m.name, id, state]);
  }
});

test('every light, fan, outlet, switch and flag of every demo house builds a key and a sheet', () => {
  let n = 0;
  for (const house of HOUSES) {
    const hass = new K.HouseWorld(house).hass;
    const plan = K.buildPlan(hass, { labels: null, energy: null, display: null, degraded: [] }, K.planCfgOf({}), new Date('2026-11-24T10:00:00Z'));
    const c = mkCtx('en', hass, { plan });
    for (const id of Object.keys(plan.entities)) {
      const cls = classify_(id, hass.entities[id], hass.states[id]);
      if (!cls || !['light', 'fan', 'outlet', 'switch', 'flag'].includes(cls.kind)) continue;
      const m = keyModel(c, id), s = KEY_KINDS[cls.kind].sheet(c, id, cls, hass.states[id]);
      assert.ok(m.state && s.title && s.moreInfo === id, `${house} ${id}`);
      n++;
    }
  }
  assert.ok(n > 20);
});

test('kind strings exist in both languages', () => {
  assert.deepEqual(js(K.missingKeys('de')), []);
  assert.deepEqual(js(K.missingKeys('en')), []);
});

test('light group: the on look and the text come from the same source', () => {
  const group = (members, a = {}) => st('light.g', 'on', { supported_color_modes: ['brightness'], brightness: 255, entity_id: members, ...a });
  // light members that are all off: the key is not lit and says 0 of 2
  let c = mkCtx('de', hassOf([group(['light.a', 'light.b']), st('light.a', 'off'), st('light.b', 'off')]));
  let m = keyModel(c, 'light.g');
  assert.deepEqual([m.state, m.on, m.led], ['0 von 2', false, false]);
  c = mkCtx('de', hassOf([group(['light.a', 'light.b']), st('light.a', 'on'), st('light.b', 'off')]));
  m = keyModel(c, 'light.g');
  assert.deepEqual([m.state, m.on, m.led], ['1 von 2', true, true]);
  // members that are switches say nothing about the group: the group entity speaks
  c = mkCtx('de', hassOf([group(['switch.a', 'switch.b']), st('switch.a', 'off'), st('switch.b', 'off')]));
  m = keyModel(c, 'light.g');
  assert.deepEqual([m.state, m.on], ['An · 100 %', true]);
  assert.equal(keyModel(mkCtx('en', hassOf([group(['switch.a']), st('switch.a', 'on')])), 'light.g').state, 'On · 100 %');
});

test('outlet: a standby reading under 5 W is not shown on the key, 5 W and more are', () => {
  const ents = { 'switch.o': { device_id: 'd1' }, 'sensor.o_power': { device_id: 'd1' } };
  const mk = w => mkCtx('en', hassOf([st('switch.o', 'on', { device_class: 'outlet' }), st('sensor.o_power', w, { device_class: 'power', unit_of_measurement: 'W' })], ents));
  assert.equal(keyModel(mk('2'), 'switch.o').state, 'On');
  assert.equal(keyModel(mk('4.6'), 'switch.o').state, 'On');
  assert.equal(keyModel(mk('5'), 'switch.o').state, 'On · 5 W');
});

test('light group whose every member is unavailable is offline: no lit key, no rail, no count', () => {
  const group = members => st('light.g', 'on', { supported_color_modes: ['brightness'], brightness: 255, entity_id: members });
  const dead = mkCtx('en', hassOf([group(['light.a', 'light.b']), st('light.a', 'unavailable'), st('light.b', 'unavailable')]));
  const m = keyModel(dead, 'light.g');
  assert.deepEqual(js([m.on, m.led, m.state]), [false, false, 'Offline']);
  const sheet = sheetOf(dead, 'light.g');
  assert.deepEqual(js(sheet.rails), []);
  const live = keyModel(mkCtx('en', hassOf([group(['light.a', 'light.b']), st('light.a', 'unavailable'), st('light.b', 'on')])), 'light.g');
  assert.deepEqual(js([live.on, live.state]), [true, '1 of 2']);
});
