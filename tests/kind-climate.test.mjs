// Kinds climate, water, humidifier, temp, humidity, air (contracts 10.1, spec 5): key models, sheets, rails, actions.
// Run: node --test tests/kind-climate.test.mjs
import { test } from 'node:test';
import assertStrict from 'node:assert/strict';
// values from the vm context have foreign prototypes: compare their JSON form
const assert = Object.assign((...a) => assertStrict(...a), assertStrict, { deepEqual: (a, b, m) => assertStrict.deepEqual(JSON.parse(JSON.stringify(a ?? null)), b ?? null, m) });
import { loadSrc, stubContext, stringsFiles } from './lib/load.mjs';

const HOUSES = ['empty', 'estate', 'family', 'flat', 'messy', 'noareas', 'sensors', 'studio', 'us', 'v1'];
class StubElement {}
StubElement.prototype.actions = {};   // the table 18-base creates; the kind file adds its actions at evaluation time
const ctx = stubContext({ GrafitElement: StubElement, moreInfo() {}, railHtml: m => `<div role="slider" data-rail="${m.id}"></div>`, wordRowHtml: m => `<div data-words="${m.label}"></div>` });
const K = loadSrc(['00-util', '02-config', '03-i18n', '06-glyphs', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`), '11-registry', '12-classify', '13-household', '17-reorder', '40-key', '43-kind-light', '44-kind-cover', '45-kind-climate'],
  ['KEY_KINDS', 'keyModel', 'classify', 'HouseWorld', 'buildPlan', 'planCfgOf', 'missingKeys', 'STRINGS', 't'], ctx);
const { KEY_KINDS, keyModel, classify, HouseWorld, buildPlan, planCfgOf } = K;
const js = v => JSON.parse(JSON.stringify(v));

const st = (id, state, attributes = {}) => ({ entity_id: id, state, attributes });
const hassOf = (states, extra = {}) => ({ states: Object.fromEntries(states.map(s => [s.entity_id, s])), entities: {}, ...extra });
const mkCtx = (lng, hass, extra = {}) => ({ hass, plan: null, lng, t: (k, v) => K.t(k, v, lng), plural: () => '', fmt: null, now: new Date(),
  size: { w: 'm' }, waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true, ...extra });
const modelOf = (lng, s, extra) => { const h = hassOf([s]); return keyModel(mkCtx(lng, h, extra), s.entity_id); };
const sheetOf = (lng, s) => { const h = hassOf([s]), c = mkCtx(lng, h), cls = classify(s.entity_id, undefined, s); return KEY_KINDS[cls.kind].sheet(c, s.entity_id, cls, s); };
const railOf = (lng, s) => { const h = hassOf([s]), c = mkCtx(lng, h), cls = classify(s.entity_id, undefined, s); return KEY_KINDS[cls.kind].rail(c, s.entity_id, cls, s); };

const heat = (extra = {}) => st('climate.hall', 'heat', { friendly_name: 'Hall Heating', current_temperature: 21.5, temperature: 22, hvac_action: 'heating',
  hvac_modes: ['off', 'heat', 'auto'], min_temp: 5, max_temp: 30, target_temp_step: 0.5, supported_features: 1, ...extra });

test('climate key: current, target and the action word; tap opens the sheet', () => {
  const m = modelOf('de', heat());
  assert.equal(m.kind, 'climate');
  assert.equal(m.state, '21,5°\u202f→\u202f22° · Heizt');
  assert.equal(m.on, true);
  assert.equal(m.toggle, false);
  assert.deepEqual(js(m.tap), { type: 'sheet' });
  assert.equal(modelOf('en', heat({ hvac_action: 'cooling' })).state, '21.5°\u202f→\u202f22° · Cooling');
  assert.equal(modelOf('de', heat({ hvac_action: 'idle' })).state, '21,5°\u202f→\u202f22° · Bereit');
});

test('climate key: off shows the current temperature and "Aus" only, no action means the mode word', () => {
  const off = modelOf('de', st('climate.hall', 'off', { current_temperature: 19, temperature: 22, supported_features: 1 }));
  assert.equal(off.state, '19° · Aus');
  assert.equal(off.on, false);
  assert.equal(off.led, false);
  assert.equal(modelOf('de', heat({ hvac_action: undefined })).state, '21,5°\u202f→\u202f22° · Heizen');
});

test('climate key: range mode shows low/high and offline keeps the generic words', () => {
  const r = st('climate.hall', 'heat_cool', { current_temperature: 22, target_temp_low: 20, target_temp_high: 24, supported_features: 2 });
  assert.equal(modelOf('en', r).state, '22°\u202f→\u202f20/24° · Heat/Cool');
  assert.equal(modelOf('de', st('climate.hall', 'unavailable')).state, 'Offline');
});

test('climate sheet: dial with current, target, step, hvac modes; presets and fan modes as word rows', () => {
  const s = sheetOf('de', heat({ preset_modes: ['eco', 'away'], preset_mode: 'eco', fan_modes: ['auto', 'low'], fan_mode: 'auto' }));
  assert.equal(s.title, 'Hall Heating');
  assert.equal(s.moreInfo, 'climate.hall');
  assert.deepEqual(js({ ...s.dial, modes: undefined }), { id: 'climate.hall', value: 22, current: 21.5, min: 5, max: 30, step: 0.5, unit: '°', text: '22°' });
  assert.deepEqual(s.dial.modes.options.map(o => [o.value, o.text, o.on]), [['off', 'Aus', false], ['heat', 'Heizen', true], ['auto', 'Auto', false]]);
  assert.equal(s.dial.modes.action, 'climate-hvac');
  assert.deepEqual(s.words.map(w => [w.action, w.label]), [['climate-preset', 'Programm'], ['climate-fan', 'Lüfter']]);
  assert.deepEqual(s.words[0].options.map(o => [o.text, o.on]), [['Eco', true], ['Abwesend', false]]);
  assert.equal(s.html, undefined);
});

test('climate sheet: no presets or fan modes means no rows; step and span fall back', () => {
  const s = sheetOf('en', st('climate.x', 'heat', { temperature: 20, hvac_modes: ['heat'], supported_features: 1 }));
  assert.deepEqual(s.words, []);
  assert.deepEqual([s.dial.min, s.dial.max, s.dial.step], [7, 35, 0.5]);
});

test('climate sheet: range mode carries low and high marks, no single value and a stepper per limit', () => {
  const s = sheetOf('en', st('climate.hall', 'heat_cool', { current_temperature: 22, target_temp_low: 20, target_temp_high: 24, hvac_modes: ['heat_cool'], supported_features: 2, target_temp_step: 1 }));
  assert.equal(s.dial.value, null);
  assert.equal(s.dial.low, 20);
  assert.equal(s.dial.high, 24);
  assert.equal(s.dial.text, '20/24°');
  assert.equal((s.html.match(/data-a="climate-range"/g) || []).length, 4);
  assert.match(s.html, /data-p="low" data-d="-1" data-e="climate\.hall"/);
  assert.match(s.html, /data-p="high" data-d="1"/);
});

test('climate rail: target temperature call, none in range mode, offline or without target', () => {
  assert.deepEqual(js(railOf('en', heat())), { id: 'climate.hall', attr: 'target', min: 5, max: 30, step: 0.5, value: 22, text: '22°', label: 'Target',
    call: { domain: 'climate', service: 'set_temperature', field: 'temperature' } });
  assert.equal(railOf('en', st('climate.hall', 'heat_cool', { target_temp_low: 20, target_temp_high: 24, supported_features: 3 })), null);
  assert.equal(railOf('en', st('climate.hall', 'unavailable')), null);
  assert.equal(railOf('en', st('climate.hall', 'heat', { supported_features: 0, temperature: 20 })), null);
});

test('climate inline form with rows >= 3 is the target rail', () => {
  const h = hassOf([heat()]), m = keyModel(mkCtx('en', h, { rows: 3 }), 'climate.hall');
  assert.equal(m.form, 'inline');
  assert.equal(m.inline.attr, 'target');
});

test('water heater: temperature and mode on the key, rail and operation modes in the sheet', () => {
  const w = st('water_heater.boiler', 'eco', { friendly_name: 'Boiler', current_temperature: 48, temperature: 55, operation_list: ['off', 'eco', 'electric'], min_temp: 30, max_temp: 65, supported_features: 1 });
  const m = modelOf('de', w);
  assert.equal(m.kind, 'water');
  assert.equal(m.state, '48° · Eco');
  assert.equal(m.on, true);
  assert.deepEqual(js(m.tap), { type: 'sheet' });
  assert.equal(modelOf('de', st('water_heater.boiler', 'off', { current_temperature: 40 })).state, '40° · Aus');
  const s = sheetOf('de', w);
  assert.deepEqual(js(s.rails[0]), { id: 'water_heater.boiler', attr: 'target', min: 30, max: 65, step: 1, value: 55, text: '55°', label: 'Zielwert',
    call: { domain: 'water_heater', service: 'set_temperature', field: 'temperature' } });
  assert.deepEqual(s.words[0].options.map(o => [o.value, o.text, o.on]), [['off', 'Aus', false], ['eco', 'Eco', true], ['electric', 'Elektrisch', false]]);
  assert.equal(s.words[0].action, 'water-mode');
});

test('humidifier: humidity and target, toggle tap, rail and mode words', () => {
  const h = st('humidifier.bedroom', 'on', { friendly_name: 'Bedroom Humidifier', current_humidity: 41, humidity: 50, min_humidity: 30, max_humidity: 80, available_modes: ['normal', 'sleep'], mode: 'sleep' });
  const m = modelOf('de', h);
  assert.equal(m.kind, 'humidifier');
  assert.equal(m.state, '41 %\u202f→\u202f50 %');
  assert.equal(modelOf('en', h).state, '41%\u202f→\u202f50%');
  assert.equal(m.toggle, true);
  assert.equal(modelOf('de', st('humidifier.bedroom', 'off', { humidity: 50 })).state, 'Aus');
  assert.equal(modelOf('de', st('humidifier.bedroom', 'off', { humidity: 50 })).on, false);
  const s = sheetOf('de', h);
  assert.deepEqual(js(s.rails[0]), { id: 'humidifier.bedroom', attr: 'humidity', min: 30, max: 80, step: 1, value: 50, text: '50 %', label: 'Zielwert',
    call: { domain: 'humidifier', service: 'set_humidity', field: 'humidity' } });
  assert.deepEqual(s.words[0].options.map(o => [o.value, o.text, o.on]), [['normal', 'Normal', false], ['sleep', 'Schlafen', true]]);
  assert.equal(s.words[0].action, 'humidifier-mode');
  assert.equal(railOf('en', st('humidifier.x', 'on', {})), null);
});

test('temp and humidity readings: own figure, the Home Assistant formatter wins, more-info tap', () => {
  const t1 = st('sensor.hall_temp', '21.5', { device_class: 'temperature', unit_of_measurement: '°C' });
  const m = modelOf('de', t1);
  assert.equal(m.kind, 'temp');
  assert.equal(m.state, '21,5°');
  assert.equal(m.led, null);
  assert.deepEqual(js(m.tap), { type: 'more-info' });
  assert.equal(modelOf('de', st('sensor.h', '48', { device_class: 'humidity', unit_of_measurement: '%' })).state, '48 %');
  assert.equal(modelOf('en', st('sensor.h', '48', { device_class: 'humidity', unit_of_measurement: '%' })).state, '48%');
  const h = hassOf([t1], { formatEntityState: s => `HA ${s.state}` });
  assert.equal(keyModel(mkCtx('de', h), 'sensor.hall_temp').state, 'HA 21.5');
  assert.equal(modelOf('de', st('sensor.hall_temp', 'unavailable', { device_class: 'temperature' })).state, 'Offline');
});

test('air key: figure plus Gut, Mäßig or Schlecht by device class, same bad limit as the room sentence', () => {
  const air = (dc, v, unit) => modelOf('de', st(`sensor.air_${dc}`, String(v), { device_class: dc, unit_of_measurement: unit }));
  assert.equal(air('carbon_dioxide', 600, 'ppm').state, '600\u00a0ppm · Gut');
  assert.equal(air('carbon_dioxide', 900, 'ppm').state, '900\u00a0ppm · Mäßig');
  assert.equal(air('carbon_dioxide', 1000, 'ppm').state, '1000\u00a0ppm · Mäßig');
  assert.equal(air('carbon_dioxide', 1001, 'ppm').state, '1001\u00a0ppm · Schlecht');
  assert.equal(air('pm25', 36, 'µg/m³').state, '36\u00a0µg/m³ · Schlecht');
  assert.equal(air('pm25', 10, 'µg/m³').state.endsWith('Gut'), true);
  assert.equal(modelOf('en', st('sensor.a', '1200', { device_class: 'carbon_dioxide', unit_of_measurement: 'ppm' })).state, '1200\u00a0ppm · Poor');
  assert.equal(air('aqi', 20, '').kind, 'air');
  assert.equal(modelOf('de', st('sensor.a', 'unavailable', { device_class: 'carbon_dioxide' })).state, 'Offline');
});

test('word rows: unknown options are made readable, off and on use the state words', () => {
  const s = sheetOf('en', heat({ preset_modes: ['deep_clean', 'on'], preset_mode: 'on' }));
  assert.deepEqual(s.words[0].options.map(o => o.text), ['Deep clean', 'On']);
});

test('strings: both languages complete', () => {
  assert.deepEqual(K.missingKeys('de'), []);
  assert.deepEqual(K.missingKeys('en'), []);
  assert.ok(stringsFiles('de').includes('04-strings-de-kind-climate'));
});

// the actions run with an element as `this`: a fake that records the service calls
const acts = StubElement.prototype.actions;
function fakeEl(states, kctx = null) {
  const calls = [];
  return { calls, _hass: hassOf(states), ctx: { kctx }, call: (d, s, data) => calls.push([d, s, js(data)]) };
}
const btn = (e, p, d) => ({ dataset: { e, ...(d != null ? { d: String(d) } : {}) }, p });

test('actions: word rows call the service of their kind for the entity of the row', () => {
  const run = (name, entity, value) => { const el = fakeEl([]); acts[name].call(el, value, { dataset: { e: entity } }); return el.calls; };
  assert.deepEqual(run('climate-hvac', 'climate.hall', 'cool'), [['climate', 'set_hvac_mode', { entity_id: 'climate.hall', hvac_mode: 'cool' }]]);
  assert.deepEqual(run('climate-preset', 'climate.hall', 'eco'), [['climate', 'set_preset_mode', { entity_id: 'climate.hall', preset_mode: 'eco' }]]);
  assert.deepEqual(run('climate-fan', 'climate.hall', 'low'), [['climate', 'set_fan_mode', { entity_id: 'climate.hall', fan_mode: 'low' }]]);
  assert.deepEqual(run('water-mode', 'water_heater.boiler', 'eco'), [['water_heater', 'set_operation_mode', { entity_id: 'water_heater.boiler', operation_mode: 'eco' }]]);
  assert.deepEqual(run('humidifier-mode', 'humidifier.bedroom', 'sleep'), [['humidifier', 'set_mode', { entity_id: 'humidifier.bedroom', mode: 'sleep' }]]);
  const el = fakeEl([]);
  acts['climate-hvac'].call(el, 'cool', { dataset: {} });
  assert.deepEqual(el.calls, [], 'no entity, no call');
});

test('actions: a range step moves one limit by the step and sends both limits in one call', () => {
  const r = () => st('climate.hall', 'heat_cool', { target_temp_low: 20, target_temp_high: 24, min_temp: 16, max_temp: 26, target_temp_step: 0.5, supported_features: 2 });
  const c = mkCtx('en', hassOf([r()]));
  const step = (p, d) => { const el = fakeEl([r()], c); acts['climate-range'].call(el, p, { dataset: { e: 'climate.hall', d: String(d) } }); return el.calls; };
  assert.deepEqual(step('low', 1), [['climate', 'set_temperature', { entity_id: 'climate.hall', target_temp_low: 20.5, target_temp_high: 24 }]]);
  assert.deepEqual(step('high', -1), [['climate', 'set_temperature', { entity_id: 'climate.hall', target_temp_low: 20, target_temp_high: 23.5 }]]);
  assert.deepEqual(step('high', 1), [['climate', 'set_temperature', { entity_id: 'climate.hall', target_temp_low: 20, target_temp_high: 24.5 }]]);
  const tight = () => st('climate.hall', 'heat_cool', { target_temp_low: 23.5, target_temp_high: 24, min_temp: 16, max_temp: 26, target_temp_step: 0.5, supported_features: 2 });
  const el = fakeEl([tight()], c);
  acts['climate-range'].call(el, 'low', { dataset: { e: 'climate.hall', d: '1' } });
  assert.deepEqual(el.calls, [], 'the low limit never reaches the high limit');
  const el2 = fakeEl([heat()], c);
  acts['climate-range'].call(el2, 'low', { dataset: { e: 'climate.hall', d: '1' } });
  assert.deepEqual(el2.calls, [], 'no range, no call');
});

test('demo households: every climate, water, humidifier, temp, humidity and air entity builds a key and a sheet', () => {
  let seen = 0;
  for (const id of HOUSES) {
    const w = new HouseWorld(id), hass = w.hass;
    const plan = buildPlan(hass, { labels: null, energy: null, display: null, degraded: [] }, planCfgOf({}), new Date('2026-11-24T10:00:00Z'));
    const c = mkCtx(hass.language === 'de' ? 'de' : 'en', hass, { plan });
    for (const eid of Object.keys(hass.states)) {
      const cls = classify(eid, hass.entities && hass.entities[eid], hass.states[eid]);
      if (!cls || !['climate', 'water', 'humidifier', 'temp', 'humidity', 'air'].includes(cls.kind)) continue;
      const m = keyModel(c, eid);
      assert.ok(m.name && m.state, `${id} ${eid}`);
      const s = KEY_KINDS[cls.kind].sheet && KEY_KINDS[cls.kind].sheet(c, eid, cls, hass.states[eid]);
      if (['climate', 'water', 'humidifier'].includes(cls.kind)) assert.equal(s.moreInfo, eid);
      seen++;
    }
  }
  assert.ok(seen > 10, `saw ${seen} entities`);
});

test('range mode: heat_cool wins over a single target, heat with a single target stays single', () => {
  const both = state => st('climate.hall', state, { current_temperature: 22, temperature: 21, target_temp_low: 20, target_temp_high: 24, supported_features: 3 });
  assert.equal(modelOf('en', both('heat_cool')).state, '22°\u202f→\u202f20/24° · Heat/Cool');
  assert.equal(modelOf('en', both('heat')).state, '22°\u202f→\u202f21° · Heat');
});
