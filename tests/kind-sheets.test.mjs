// Kind sheets: power group first, colour temperature from mireds, formatted numbers, water heater content,
// one state line for an unavailable entity, media icon buttons and deduplicated group.
// Run: node --test tests/kind-sheets.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

class FakeBase {}
FakeBase.prototype.actions = {};
const ctx = stubContext({ moreInfo() {}, GrafitElement: FakeBase });
const K = loadSrc(['00-util', '02-config', '03-i18n', '06-glyphs', '11-registry', '12-classify', '40-key', '41-rail', '42-sheet', '43-kind-light', '44-kind-cover',
  '45-kind-climate', '46-kind-security', '48-kind-misc', '49-kind-media'],
  ['KEY_KINDS', 'keyModel', 'keyFigure', 'classify', 'missingKeys', 't', 'sheetHtml', 'wordRowHtml'], ctx);
const { KEY_KINDS, classify } = K;
const js = v => JSON.parse(JSON.stringify(v));

const st = (id, state, attributes = {}, last_changed = '2026-11-24T10:00:00Z') => ({ entity_id: id, state, attributes, last_changed });
const hassOf = (states, entities = {}) => ({ states: Object.fromEntries(states.map(s => [s.entity_id, s])), entities });
const mkCtx = (lng, hass) => ({ hass, plan: null, lng, t: (k, v) => K.t(k, v, lng), plural: () => '', fmt: null, now: new Date('2026-11-24T12:00:00Z'),
  size: { w: 'm' }, waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true });
const sheetOf = (c, id) => { const s = c.hass.states[id], cls = classify(id, c.hass.entities[id], s); return KEY_KINDS[cls.kind].sheet(c, id, cls, s); };

test('colour temperature: mireds only, or a nonsense kelvin limit, never shows 15 K', () => {
  const base = { supported_color_modes: ['color_temp'], brightness: 100, min_mireds: 153, max_mireds: 500 };
  const rail = a => js(sheetOf(mkCtx('en', hassOf([st('light.a', 'on', { ...base, ...a })])), 'light.a').rails.find(r => r.attr === 'color_temp'));
  const mireds = rail({ color_temp: 250 });
  assert.deepEqual([mireds.value, mireds.min, mireds.max, mireds.text], [4000, 2000, 6536, '4000 K']);
  const junk = rail({ color_temp_kelvin: 15, max_color_temp_kelvin: 15, min_color_temp_kelvin: 2000, color_temp: 250 });
  assert.deepEqual([junk.value, junk.min, junk.max], [4000, 2000, 6536]);
  const none = rail({});
  assert.ok(none.value >= none.min && none.min >= 1000, 'no reading at all stays inside a plausible range');
});

test('the power group leads the sheet of light, fan, switch and outlet and calls turn_on or turn_off', () => {
  const h = hassOf([st('light.a', 'off', { supported_color_modes: ['brightness'] }), st('fan.a', 'on', { supported_features: 1 }), st('switch.s', 'on'),
    st('switch.o', 'on', { device_class: 'outlet' })]);
  const c = mkCtx('de', h);
  for (const id of ['light.a', 'fan.a', 'switch.s', 'switch.o']) {
    const lead = js(sheetOf(c, id).lead[0]);
    assert.deepEqual([lead.action, lead.label, lead.options.map(o => o.text)], ['kind-power', 'Schalter', ['An', 'Aus']], id);
    assert.deepEqual(lead.options.map(o => o.on), [h.states[id].state === 'on', h.states[id].state !== 'on'], id);
  }
  const html = K.sheetHtml({ lng: 'de', t: k => k }, { ...sheetOf(c, 'light.a'), rows: [{ fig: 'x', text: 'y' }] });
  assert.ok(html.indexOf('data-a="kind-power"') < html.indexOf('sh-rows'), 'the power group is above the rows');
  const calls = [], self = { call: (...a) => calls.push(a) };
  const act = FakeBase.prototype.actions['kind-power'];
  act.call(self, 'off', { dataset: { e: 'switch.s' } });
  act.call(self, 'on', { dataset: { e: 'light.a' } });
  act.call(self, 'on', { dataset: { e: 'lock.door' } });
  act.call(self, 'toggle', { dataset: { e: 'light.a' } });
  assert.deepEqual(js(calls), [['switch', 'turn_off', { entity_id: 'switch.s' }], ['light', 'turn_on', { entity_id: 'light.a' }]]);
});

test('outlet and sensor numbers are formatted without a formatter: 182,2 kWh, whole watts, unit never apart', () => {
  const ents = { 'switch.o': { device_id: 'd1' }, 'sensor.o_energy': { device_id: 'd1' } };
  const h = hassOf([st('switch.o', 'on', { device_class: 'outlet' }), st('sensor.o_energy', '182.198168', { device_class: 'energy', unit_of_measurement: 'kWh' })], ents);
  assert.equal(sheetOf(mkCtx('de', h), 'switch.o').rows[0].fig, '182,2 kWh');
  assert.equal(sheetOf(mkCtx('en', h), 'switch.o').rows[0].fig, '182.2 kWh');
  const fig = (v, u, lng = 'de') => K.keyFigure(st('sensor.x', v, { unit_of_measurement: u }), { lng, fmt: null });
  assert.equal(fig('182.211064', 'kWh'), '182,2 kWh');
  assert.equal(fig('163.6', 'W'), '164 W');
  assert.equal(fig('21.5', '°C'), '21,5 °C');
  assert.equal(fig('20.123456', 'm'), '20,12 m');
});

test('light effects and fan presets: readable names, the option list above six', () => {
  const effects = ['off', 'candle', 'cosmos', 'enchant', 'fire', 'glisten', 'opal', 'prism', 'sparkle', 'sunbeam', 'sunrise', 'sunset', 'underwater'];
  const h = hassOf([st('light.a', 'on', { supported_color_modes: ['brightness'], effect_list: effects, effect: 'fire' }),
    st('fan.a', 'on', { supported_features: 8, preset_modes: ['direct', 'natural', 'sleep', 'baby'], preset_mode: 'sleep' })]);
  const c = mkCtx('en', h);
  const eff = K.wordRowHtml(sheetOf(c, 'light.a').words[0]);
  assert.equal((eff.match(/class="opt( on)?"/g) || []).length, 13);
  assert.ok(eff.includes('opt on') && eff.includes('Underwater') && eff.includes('data-p="fire"'));
  const pre = K.wordRowHtml(sheetOf(c, 'fan.a').words[0]);
  assert.ok(!pre.includes('opt-list'));
  assert.deepEqual([...pre.matchAll(/class="word( on)?"[^>]*>([^<]+)</g)].map(m => [m[2], !!m[1]]), [['Direct', false], ['Natural', false], ['Sleep', true], ['Baby', false]]);
});

test('fan presets read German in a German sheet, an unknown preset is made readable', () => {
  const h = hassOf([st('fan.a', 'on', { supported_features: 8, preset_modes: ['Direct', 'Natural', 'Sleep', 'Baby', 'turbo_plus'], preset_mode: 'Sleep' })]);
  const pre = K.wordRowHtml(sheetOf(mkCtx('de', h), 'fan.a').words[0]);
  assert.deepEqual([...pre.matchAll(/class="word( on)?"[^>]*>([^<]+)</g)].map(m => m[2]), ['Direkt', 'Natürlich', 'Schlafen', 'Baby', 'Turbo plus']);
  assert.ok(pre.includes('data-p="Direct"'), 'the value sent to the fan stays the raw preset');
});

test('water heater: current temperature row, target rail and operation modes; never an empty sheet', () => {
  const full = st('water_heater.w', 'eco', { friendly_name: 'Boiler', current_temperature: 48.4, temperature: 55, supported_features: 1, min_temp: 30, max_temp: 65, operation_list: ['eco', 'electric', 'off'] });
  const s = js(sheetOf(mkCtx('de', hassOf([full])), 'water_heater.w'));
  assert.deepEqual(s.rows, []);   // the head already says 48,4°
  assert.equal(s.rails[0].value, 55);
  assert.deepEqual(s.words[0].options.map(o => [o.value, o.on]), [['eco', true], ['electric', false], ['off', false]]);
  const bare = js(sheetOf(mkCtx('de', hassOf([st('water_heater.w', 'unknown', { friendly_name: 'Boiler' })])), 'water_heater.w'));
  assert.deepEqual([bare.cap, bare.rows.length, bare.moreInfo], ['Unbekannt', 1, 'water_heater.w']);
});

test('water heater with only a current temperature: no body row repeats the head value', () => {
  const only = js(sheetOf(mkCtx('de', hassOf([st('water_heater.w', 'heat_pump', { friendly_name: 'Boiler', current_temperature: 49.1 })])), 'water_heater.w'));
  assert.equal(only.cap, '49,1° · Wärmepumpe');
  assert.deepEqual(only.rows, []);
  assert.equal(only.moreInfo, 'water_heater.w');
});

test('an unavailable entity gets one state line and the HA row, no dial, rails or controls, in every kind', () => {
  const ids = ['climate.c', 'water_heater.w', 'humidifier.h', 'light.l', 'fan.f', 'switch.s', 'cover.c', 'lock.l', 'media_player.p', 'vacuum.v', 'timer.t', 'sensor.m'];
  const h = hassOf(ids.map(id => st(id, 'unavailable', { friendly_name: 'Thing' }, '2026-11-24T09:00:00Z')));
  for (const lng of ['de', 'en']) {
    const c = mkCtx(lng, h);
    for (const id of ids) {
      const s = js(sheetOf(c, id));
      assert.equal(s.cap, 'Offline', id); // the tile's word (state.offline), one word in both languages
      assert.match(s.since, lng === 'de' ? /^seit 3\sStd\.$/ : /3/, id);
      assert.equal(s.moreInfo, id);
      for (const k of ['dial', 'rails', 'words', 'lead', 'rows', 'html']) assert.equal(s[k], undefined, `${id} ${k}`);
    }
  }
});

test('media: transport and modes are icon buttons with state, group members are listed once, state line is state then title', () => {
  const FULL = 4 + 8 + 16 + 32 + 16384 + 32768 + 262144 + 524288;
  const p = (id, name, state, a = {}) => st(id, state, { friendly_name: name, supported_features: FULL, volume_level: 0.2, ...a });
  const h = hassOf([p('media_player.a', 'Living', 'paused', { media_title: 'Song', shuffle: true, group_members: ['media_player.a', 'media_player.k2'] }),
    p('media_player.k1', 'Kitchen', 'idle'), p('media_player.k2', 'Kitchen', 'idle'), p('media_player.b', 'Bath', 'idle')]);
  const s = js(sheetOf(mkCtx('de', h), 'media_player.a'));
  assert.deepEqual([s.cap, s.since], ['Pausiert', 'Song']);
  assert.deepEqual(s.lead[0].options.map(o => o.value), ['previous', 'play_pause', 'next']);
  const html = K.wordRowHtml(s.lead[0]);
  assert.deepEqual(s.lead[0].options.map(o => o.on), [false, true, false], 'play is the primary key while paused, prev and next stay plain');
  assert.equal((html.match(/class="word ic"/g) || []).length, 2);
  assert.ok(/aria-label="Abspielen"[^>]*><svg/.test(html), 'play button: svg, named by its text');
  assert.ok(/class="word on wi"[^>]*data-p="shuffle"[^>]*><svg[\s\S]*?<span>Zufall<\/span>/.test(K.wordRowHtml(s.words[0])), 'shuffle is on and labelled');
  const group = s.words.find(w => w.action === 'media-join').options;
  assert.deepEqual(group.map(o => [o.text, o.value]), [['Kitchen', 'media_player.k2'], ['Bath', 'media_player.b']], 'one Kitchen, the current member');
});

test('strings of the kind sheets are complete in both languages', () => {
  assert.deepEqual(js(K.missingKeys('de')), []);
  assert.deepEqual(js(K.missingKeys('en')), []);
});

test('one word for an unavailable device on tile and sheet, and the power buttons use the words of the state line', () => {
  for (const lng of ['de', 'en']) {
    const h = hassOf([st('switch.o', 'unavailable', { device_class: 'outlet' }, '2026-11-24T09:00:00Z')]);
    const c = mkCtx(lng, h);
    assert.equal(js(sheetOf(c, 'switch.o')).cap, K.keyModel(c, 'switch.o').state, lng);
  }
  const HA = { on: 'Ein', off: 'Aus' };
  const h = hassOf([st('switch.o', 'on', { device_class: 'outlet', friendly_name: 'Desk' })]);
  h.formatEntityState = s => HA[s.state] || s.state;
  const s = js(sheetOf(mkCtx('de', h), 'switch.o'));
  assert.equal(s.cap, 'Ein');
  assert.deepEqual(s.lead[0].options.map(o => o.text), ['Ein', 'Aus']);
  const own = js(sheetOf(mkCtx('en', hassOf([st('switch.o', 'on', { device_class: 'outlet' })])), 'switch.o'));
  assert.deepEqual(own.lead[0].options.map(o => o.text), ['On', 'Off']);
});
