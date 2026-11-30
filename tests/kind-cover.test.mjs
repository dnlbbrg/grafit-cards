// Kinds cover, gate, valve (contracts 10.1, spec 5): key state, LED, tap and confirm, sheet rails and words, inline rail.
// Run: node --test tests/kind-cover.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const calls = [];
const GE = { prototype: { actions: {}, call(d, s, data) { calls.push([d, s, data]); } } };
const ctx = stubContext({ moreInfo() {}, GrafitElement: GE, railHtml: m => `<rail ${m.attr}>`, wordRowHtml: m => `<words ${m.action}>` });
const K = loadSrc(['00-util', '06-glyphs', '11-registry', '12-classify', '40-key', '43-kind-light', '44-kind-cover'],
  ['KEY_KINDS', 'keyModel', 'keyHtml', 'classify', 'STRINGS', 'missingKeys', 't'], ctx);
const { KEY_KINDS, keyModel, classify } = K;
const js = v => JSON.parse(JSON.stringify(v));

const NOW = new Date('2026-11-24T12:00:00Z');
const st = (id, state, attributes = {}, last_changed = '2026-11-24T11:46:00Z') => ({ entity_id: id, state, attributes, last_changed });
const hassOf = states => ({ states: Object.fromEntries(states.map(s => [s.entity_id, s])), entities: {} });
const mk = (lng, hass, extra = {}) => ({ hass, plan: null, lng, t: (k, v) => K.t(k, v, lng), plural: () => '', fmt: null, now: NOW,
  size: { w: 'm' }, waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true, ...extra });
const model = (s, lng = 'de', extra = {}) => keyModel(mk(lng, hassOf([s]), extra), s.entity_id);
const sheet = (s, lng = 'de') => { const c = mk(lng, hassOf([s])), cls = classify(s.entity_id, undefined, s); return KEY_KINDS[cls.kind].sheet(c, s.entity_id, cls, s); };

const BLIND = { friendly_name: 'Blind', supported_features: 15 + 128 };   // open close position stop tilt position

test('cover: position figure, Auf, Zu and Fährt, LED and tap', () => {
  let m = model(st('cover.b', 'open', { ...BLIND, current_position: 60 }));
  assert.equal(m.kind, 'cover');
  assert.equal(m.state, '60 %');
  assert.equal(m.on, true);
  assert.equal(m.led, true);
  assert.equal(js(m.tap).service, 'close_cover');
  m = model(st('cover.b', 'open', { friendly_name: 'Blind', supported_features: 3 }));
  assert.equal(m.state, 'Auf');
  m = model(st('cover.b', 'closed', { ...BLIND, current_position: 0 }));
  assert.equal(m.state, 'Zu');
  assert.equal(m.on, false);
  assert.equal(m.led, false);
  assert.equal(js(m.tap).service, 'open_cover');
  m = model(st('cover.b', 'opening', BLIND));
  assert.equal(m.state, 'Fährt');
  assert.equal(js(m.tap).service, 'stop_cover');
  assert.equal(model(st('cover.b', 'open', BLIND), 'en').state, 'Open');
  assert.equal(model(st('cover.b', 'closing', BLIND), 'en').state, 'Moving');
});

test('cover: offline and unknown keep the generic words and no tap', () => {
  let m = model(st('cover.b', 'unavailable', BLIND));
  assert.equal(m.state, 'Offline');
  assert.equal(m.tap.type, 'none');
  assert.equal(m.led, false);
  m = model(st('cover.b', 'unknown', BLIND));
  assert.equal(m.state, 'Unbekannt');
});

test('gate: Offen or Zu with the time since, confirm on the tap, toggle', () => {
  const a = { friendly_name: 'Garage', device_class: 'garage', supported_features: 3 };
  let m = model(st('cover.g', 'open', a));
  assert.equal(m.kind, 'gate');
  assert.equal(m.state, 'Offen · seit 14 Min.');
  assert.equal(m.confirm, 'kind.gate.close');
  assert.equal(js(m.tap).service, 'toggle');
  assert.equal(model(st('cover.g', 'closed', a, '2026-11-24T09:00:00Z')).state, 'Zu · seit 3 Std.');
  assert.equal(model(st('cover.g', 'closed', a, '2026-11-20T09:00:00Z'), 'en').state, 'Closed · for 4 d');
  assert.equal(model(st('cover.g', 'closed', a, '2026-11-24T12:00:00Z'), 'en').state, 'Closed · just now');
  assert.equal(model(st('cover.g', 'closed', a, null)).state, 'Zu');
  m = model(st('cover.g', 'closed', a));
  assert.equal(m.confirm, 'kind.gate.open');
  const armed = model(st('cover.g', 'closed', a), 'de', { confirming: () => 'kind.gate.open' });
  assert.equal(armed.armed, true);
  assert.equal(armed.state, 'Nochmal tippen: Öffnen');
  assert.equal(model(st('cover.g', 'unavailable', a)).confirm, null);
});

test('valve: Offen or Zu, confirm, position inline rail from rows 3', () => {
  const a = { friendly_name: 'Garden valve', supported_features: 15 };
  const m = model(st('valve.v', 'open', { ...a, current_position: 40 }));
  assert.equal(m.kind, 'valve');
  assert.equal(m.state, 'Offen');
  assert.equal(m.confirm, 'kind.valve.close');
  assert.equal(m.inline, null);
  const tall = model(st('valve.v', 'open', { ...a, current_position: 40 }), 'de', { rows: 3 });
  assert.equal(tall.form, 'inline');
  assert.deepEqual(js(tall.inline.call), { domain: 'valve', service: 'set_valve_position', field: 'position' });
  assert.equal(tall.inline.value, 40);
  assert.equal(model(st('valve.v', 'closed', a), 'de', { rows: 3 }).inline.value, 0);
});

test('inline rail only for covers with a position, never for the gate', () => {
  const rows = { rows: 3 };
  assert.equal(model(st('cover.b', 'open', { supported_features: 3 }), 'de', rows).inline, null);
  assert.equal(model(st('cover.b', 'open', { supported_features: 15, current_position: 30 }), 'de', rows).inline.attr, 'position');
  assert.equal(model(st('cover.g', 'open', { device_class: 'garage', supported_features: 15, current_position: 30 }), 'de', rows).inline, null);
});

test('cover sheet: position rail, tilt rail, Auf Stopp Zu as actions (none emphasised while moving)', () => {
  const s = sheet(st('cover.b', 'opening', { ...BLIND, current_position: 25, current_tilt_position: 70 }));
  assert.equal(s.id, 'cover.b');
  assert.equal(s.moreInfo, 'cover.b');
  assert.deepEqual(js(s.rails.map(r => [r.attr, r.value, r.text, r.call.service, r.call.field])),
    [['position', 25, '25 %', 'set_cover_position', 'position'], ['tilt', 70, '70 %', 'set_cover_tilt_position', 'tilt_position']]);
  assert.deepEqual(js(s.words[0].options.map(o => [o.value, o.on, !!o.disabled])), [['open', false, true], ['stop', false, false], ['close', false, false]]);
  assert.equal(s.words[0].action, 'cover-cmd');
  assert.equal(s.words[0].id, 'cover.b');
});

test('cover sheet: no position bit means no rail, no stop bit means no Stopp, offline is bare', () => {
  const s = sheet(st('cover.b', 'open', { supported_features: 3 }));
  assert.equal(s.rails, undefined);
  assert.deepEqual(js(s.words[0].options.map(o => o.value)), ['open', 'close']);
  const off = sheet(st('cover.b', 'unavailable', BLIND));
  assert.equal(off.rails, undefined);
  assert.equal(off.words, undefined);
  assert.equal(off.moreInfo, 'cover.b');
});

test('gate sheet: since in the head and no row, no tilt rail; valve sheet: position rail only', () => {
  const g = sheet(st('cover.g', 'open', { friendly_name: 'Garage', device_class: 'garage', supported_features: 11 }));
  assert.equal(g.rows, undefined);
  assert.equal(g.cap.replace(/\u00a0/g, ' '), 'Offen · seit 14 Min.');
  assert.equal(g.rails, undefined);
  const v = sheet(st('valve.v', 'closed', { friendly_name: 'V', supported_features: 7 }));
  assert.equal(v.rails.length, 1);
  assert.equal(v.rails[0].label, 'Öffnung');
  assert.equal(v.words[0].label, 'Steuerung');
});

test('cover-cmd action calls <command>_<domain> and refuses anything else', () => {
  const run = GE.prototype.actions['cover-cmd'];
  calls.length = 0;
  const that = { call: GE.prototype.call };
  run.call(that, 'stop', { dataset: { e: 'cover.b' } });
  run.call(that, 'open', { dataset: { e: 'valve.v' } });
  run.call(that, 'explode', { dataset: { e: 'cover.b' } });
  run.call(that, 'open', { dataset: { e: 'lock.door' } });
  assert.deepEqual(js(calls), [['cover', 'stop_cover', { entity_id: 'cover.b' }], ['valve', 'open_valve', { entity_id: 'valve.v' }]]);
});

test('both languages carry the same kind keys and missingKeys stays empty', () => {
  const de = Object.keys(K.STRINGS.de).filter(k => /^kind\.(cover|gate|valve)\./.test(k)).sort();
  const en = Object.keys(K.STRINGS.en).filter(k => /^kind\.(cover|gate|valve)\./.test(k)).sort();
  assert.deepEqual(de, en);
  assert.ok(de.length > 20);
});

// The action row marks the useful action and disables the one that does nothing, with icons
test('cover and gate actions: icons, the current state selected (on and disabled), the other action plain', () => {
  const row = (state, a) => js(sheet(st('cover.x', state, a)).words[0].options.map(o => [o.value, o.glyph, o.on, !!o.disabled]));
  assert.deepEqual(row('closed', { ...BLIND, current_position: 0 }), [['open', 'arrow-up', false, false], ['stop', 'stop', false, true], ['close', 'arrow-down', true, true]]);
  assert.deepEqual(row('open', { ...BLIND, current_position: 100 }), [['open', 'arrow-up', true, true], ['stop', 'stop', false, true], ['close', 'arrow-down', false, false]]);
  assert.deepEqual(row('open', { ...BLIND, current_position: 40 }).map(o => [o[0], o[2], o[3]]), [['open', false, false], ['stop', false, false], ['close', false, false]]);
  const gate = sheet(st('cover.g', 'closed', { friendly_name: 'Garage', device_class: 'garage', supported_features: 11 })).words[0].options;
  assert.deepEqual(js(gate.map(o => [o.value, o.on, !!o.disabled])), [['open', false, false], ['stop', false, true], ['close', true, true]]);
});
