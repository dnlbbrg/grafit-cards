// Security kinds (contracts 10.1, spec 5): lock, alarm, contact, presence, alarm-sensor, siren, doorbell, camera.
// Run: node --test tests/kind-security.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const HOUSES = ['empty', 'estate', 'family', 'flat', 'messy', 'noareas', 'sensors', 'studio', 'us', 'v1'];
const ctx = stubContext({ GrafitElement: { prototype: { actions: {} } }, moreInfo: () => {},
  railHtml: m => `<div data-rail="${m.id}"></div>`, wordRowHtml: m => `<div data-words="${m.label}"></div>` });
const K = loadSrc(['00-util', '02-config', '03-i18n', '06-glyphs', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`),
  '11-registry', '12-classify', '13-household', '17-reorder', '40-key', '43-kind-light', '44-kind-cover', '46-kind-security'],
  ['KEY_KINDS', 'keyModel', 'classify', 'HouseWorld', 'buildPlan', 'STRINGS', 'missingKeys', 't', 'GrafitElement'], ctx);
const { KEY_KINDS, keyModel, classify, HouseWorld, buildPlan, GrafitElement } = K;
const js = v => JSON.parse(JSON.stringify(v));

const NOW = new Date('2026-11-24T10:00:00Z');
const st = (id, state, attributes = {}, last_changed = '2026-11-24T09:55:00Z') => ({ entity_id: id, state, attributes, last_changed });
const hassOf = (...states) => ({ states: Object.fromEntries(states.map(s => [s.entity_id, s])), entities: {} });
const mkCtx = (lng, hass, extra = {}) => ({ hass, plan: null, lng, t: (k, v) => K.t(k, v, lng), plural: () => '', fmt: null, now: NOW,
  size: { w: 'm' }, waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true, ...extra });
const model = (s, lng = 'de') => js(keyModel(mkCtx(lng, hassOf(s)), s.entity_id));
const sheet = (s, lng = 'de') => {
  const c = mkCtx(lng, hassOf(s)), cls = classify(s.entity_id, undefined, s);
  return js(KEY_KINDS[cls.kind].sheet(c, s.entity_id, cls, s));
};

test('every security kind is registered with a model and a sheet', () => {
  for (const k of ['lock', 'alarm', 'contact', 'presence', 'alarm-sensor', 'siren', 'doorbell', 'camera']) {
    assert.equal(typeof KEY_KINDS[k].model, 'function', k);
    assert.equal(typeof KEY_KINDS[k].sheet, 'function', k);
  }
});

test('lock: Zu confirms then unlocks, Offen locks, Blockiert opens the sheet, transit has no tap', () => {
  const locked = model(st('lock.door', 'locked', { friendly_name: 'Door' }));
  assert.equal(locked.state, 'Zu · seit 5 Min.');
  assert.equal(locked.confirm, 'kind.lock.unlock');
  assert.deepEqual(locked.tap, { type: 'service', domain: 'lock', service: 'unlock', data: { entity_id: 'lock.door' } });
  assert.equal(locked.on, false);
  const open = model(st('lock.door', 'unlocked'));
  assert.equal(open.state, 'Offen · seit 5 Min.');
  assert.equal(open.on, true);
  assert.equal(open.confirm, null);
  assert.equal(open.tap.service, 'lock');
  const jam = model(st('lock.door', 'jammed'));
  assert.equal(jam.state, 'Blockiert · seit 5 Min.');
  assert.equal(jam.tap.type, 'sheet');
  assert.equal(model(st('lock.door', 'locked'), 'en').state, 'Closed · for 5 min');
  assert.equal(model(st('lock.door', 'unavailable')).tap.type, 'none');
});

test('lock with a code format goes to more-info in both directions, without confirm', () => {
  for (const state of ['locked', 'unlocked']) {
    const m = model(st('lock.door', state, { code_format: '^\\d{4}$' }));
    assert.deepEqual(m.tap, { type: 'more-info' }, state);
    assert.equal(m.confirm, null, state);
  }
  assert.equal(sheet(st('lock.door', 'locked', { code_format: '^\\d+$' })).words.length, 0);
});

test('lock sheet: only the action that changes the state is offered, no selected button, open only when supported', () => {
  const plain = sheet(st('lock.door', 'locked', { supported_features: 0 })).words[0];
  assert.deepEqual(plain.options.map(o => [o.value, !!o.on, !!o.disabled]), [['unlock', false, false]]);
  assert.equal(plain.action, 'sec-lock');
  assert.equal(plain.id, 'lock.door');
  assert.equal(sheet(st('lock.door', 'locked', {})).warn, undefined);
  const withOpen = sheet(st('lock.door', 'unlocked', { supported_features: 1 }));
  assert.deepEqual(withOpen.words[0].options.map(o => [o.value, !!o.on, !!o.disabled]), [['lock', false, false], ['open', false, false]]);
  assert.equal(withOpen.warn, true, 'an open lock warns in the head tile');
  const moving = sheet(st('lock.door', 'unlocking', {})).words[0];
  assert.deepEqual(moving.options.map(o => [o.value, !!o.on, !!o.disabled]), [['lock', false, false], ['unlock', false, false]]);
  assert.equal(withOpen.moreInfo, 'lock.door');
  assert.equal(withOpen.cap, 'Offen');
});

test('alarm: state words, tap opens the sheet without confirm, code goes to more-info', () => {
  const a = id => st('alarm_control_panel.house', id, { supported_features: 7, code_format: null });
  assert.equal(model(a('disarmed')).state, 'Unscharf');
  assert.equal(model(a('armed_away')).state, 'Scharf · Abwesend');
  assert.equal(model(a('armed_away'), 'en').state, 'Armed · Away');
  assert.equal(model(a('triggered')).state, 'Alarm');
  assert.equal(model(a('arming')).state, 'Wird scharf');
  const armed = model(a('armed_home'));
  assert.equal(armed.on, true);
  assert.equal(armed.confirm, null);
  assert.equal(armed.tap.type, 'sheet');
  assert.equal(model(a('disarmed')).on, false);
  const coded = model(st('alarm_control_panel.house', 'armed_home', { supported_features: 7, code_format: 'number' }));
  assert.deepEqual(coded.tap, { type: 'more-info' });
  assert.equal(coded.confirm, null);
});

test('alarm sheet: disarm plus the arm modes of the features, current one marked, none with a code', () => {
  const s = sheet(st('alarm_control_panel.house', 'armed_night', { supported_features: 7, code_format: null }));
  assert.deepEqual(s.words[0].options.map(o => [o.value, o.text, o.on]),
    [['disarm', 'Unscharf', false], ['home', 'Zuhause', false], ['away', 'Abwesend', false], ['night', 'Nacht', true]]);
  assert.equal(s.words[0].action, 'sec-alarm');
  assert.equal(sheet(st('alarm_control_panel.house', 'disarmed', { supported_features: 7, code_format: 'text' })).words.length, 0);
});

test('contact, alarm-sensor and presence state words', () => {
  const door = st('binary_sensor.door', 'on', { device_class: 'door' });
  assert.equal(model(door).state, 'Offen · seit 5 Min.');
  assert.equal(model(door).on, true);
  assert.equal(model(st('binary_sensor.door', 'off', { device_class: 'door' })).state, 'Zu · seit 5 Min.');
  assert.equal(model(st('binary_sensor.door', 'on', { device_class: 'window' }), 'en').state, 'Open · for 5 min');
  assert.equal(model(st('binary_sensor.smoke', 'on', { device_class: 'smoke' })).state, 'Alarm');
  assert.equal(model(st('binary_sensor.smoke', 'off', { device_class: 'smoke' })).state, 'Ok');
  assert.equal(model(st('binary_sensor.hall_motion', 'on', { device_class: 'motion' })).state, 'Aktiv');
  assert.equal(model(st('binary_sensor.hall_motion', 'off', { device_class: 'motion' })).state, 'Ruhig');
  assert.equal(model(door).tap.type, 'more-info');
  assert.equal(model(st('binary_sensor.hall_motion', 'on', { device_class: 'motion' })).tap.type, 'none');
});

test('siren confirms with the action word that matches its state', () => {
  assert.equal(model(st('siren.hall', 'off')).confirm, 'kind.siren.on');
  assert.equal(model(st('siren.hall', 'on')).confirm, 'kind.siren.off');
  assert.equal(model(st('siren.hall', 'off')).tap.service, 'toggle');
  assert.equal(model(st('siren.hall', 'unavailable')).confirm, null);
});

test('doorbell: last ring relative, never rung is not unknown, no tap', () => {
  const ring = model(st('event.bell', '2026-11-24T09:58:00.000+00:00', { device_class: 'doorbell' }));
  assert.equal(ring.state, 'seit 2 Min.');
  assert.equal(ring.tap.type, 'none');
  const never = model(st('event.bell', 'unknown', { device_class: 'doorbell' }));
  assert.equal(never.state, 'Noch nie');
  assert.equal(never.unknown, false);
  assert.equal(sheet(st('event.bell', '2026-11-24T07:00:00Z', { device_class: 'doorbell' })).rows[0].fig, 'seit 3 Std.');
});

test('camera: more-info tap, state words, still only from a local path, never auto-shown', () => {
  const cam = st('camera.door', 'idle', { entity_picture: '/api/camera_proxy/camera.door?token=a"b' });
  assert.equal(model(cam).state, 'Bereit');
  assert.equal(model(cam).tap.type, 'more-info');
  assert.equal(model(st('camera.door', 'streaming')).state, 'Live');
  const html = sheet(cam).html;
  assert.match(html, /^<img class="sh-still" src="\/api\/camera_proxy\/camera\.door\?token=a&quot;b" alt="">$/);
  assert.equal(sheet(st('camera.door', 'idle', { entity_picture: 'https://evil.test/x.png' })).html, undefined);
  assert.equal(sheet(st('camera.door', 'idle', { entity_picture: '//evil.test/x.png' })).html, undefined);
  assert.equal(classify('camera.door', undefined, cam).auto, 'view');
});

test('cameras flag: the plan drops cameras with cameras false, keeps them with cameras true', () => {
  const hass = { states: { 'camera.door': st('camera.door', 'idle'), 'lock.door': st('lock.door', 'locked') }, entities: {}, devices: {}, areas: {}, config: {} };
  const extras = { labels: null, energy: null, display: null, degraded: [] };
  const off = js(buildPlan(hass, extras, { cameras: false }, NOW));
  assert.deepEqual(off.hidden, [{ entity_id: 'camera.door', reason: 'camera_rule' }]);
  const dflt = js(buildPlan(hass, extras, {}, NOW));
  assert.deepEqual(dflt.hidden, [{ entity_id: 'camera.door', reason: 'camera_rule' }]);
  const on = js(buildPlan(hass, extras, { cameras: true }, NOW));
  assert.equal(on.hidden.length, 0);
  assert.equal(on.entities['camera.door'].room_only !== true, true);
});

test('unavailable security keys keep their place: no tap, hold opens the compact sheet', () => {
  for (const [id, a] of [['lock.door', {}], ['alarm_control_panel.h', {}], ['binary_sensor.d', { device_class: 'door' }], ['siren.s', {}], ['camera.c', {}]]) {
    const m = model(st(id, 'unavailable', a));
    assert.equal(m.tap.type, 'none', id);
    assert.equal(m.hold.type, 'sheet', id);
    assert.equal(m.state, 'Offline', id);
  }
});

test('sheet word actions call only known services of the entity named on the button', () => {
  const calls = [], actions = GrafitElement.prototype.actions, self = { call: (d, s, data) => calls.push([d, s, data.entity_id]) };
  const el = e => ({ dataset: { e } });
  actions['sec-lock'].call(self, 'unlock', el('lock.door'));
  actions['sec-lock'].call(self, 'open', el('lock.door'));
  actions['sec-alarm'].call(self, 'disarm', el('alarm_control_panel.h'));
  actions['sec-alarm'].call(self, 'custom_bypass', el('alarm_control_panel.h'));
  actions['sec-lock'].call(self, 'bogus', el('lock.door'));
  actions['sec-alarm'].call(self, 'alarm_trigger', el('alarm_control_panel.h'));
  actions['sec-lock'].call(self, 'lock', el(undefined));
  assert.deepEqual(calls, [['lock', 'unlock', 'lock.door'], ['lock', 'open', 'lock.door'],
    ['alarm_control_panel', 'alarm_disarm', 'alarm_control_panel.h'], ['alarm_control_panel', 'alarm_arm_custom_bypass', 'alarm_control_panel.h']]);
});

test('demo family: its lock and alarm build keys and sheets in both languages', () => {
  const hass = new HouseWorld('family', { now: NOW }).hass;
  for (const lng of ['de', 'en']) {
    const c = mkCtx(lng, hass);
    for (const id of ['lock.front_door', 'lock.garden_door', 'alarm_control_panel.house']) {
      const m = keyModel(c, id), s = hass.states[id], cls = classify(id, hass.entities[id], s);
      assert.ok(m.state && !/^kind\./.test(m.state), `${id} ${m.state}`);
      assert.ok(KEY_KINDS[cls.kind].sheet(c, id, cls, s).words.length > 0, id);
    }
  }
});

test('strings: both languages complete for the kind keys', () => {
  // keys of other kinds are checked by their own tests
  assert.deepEqual(js(K.missingKeys('de')).filter(k => /^kind\./.test(k)), []);
});

test('lock state words: locking, unlocking, jammed and open in both languages', () => {
  const words = { locking: ['Schließt', 'Locking'], unlocking: ['Öffnet', 'Unlocking'], jammed: ['Blockiert', 'Jammed'],
    unlocked: ['Offen', 'Open'], open: ['Offen', 'Open'] };
  for (const [state, [de, en]] of Object.entries(words)) {
    assert.match(model(st('lock.door', state), 'de').state, new RegExp(`^${de} `), state);
    assert.match(model(st('lock.door', state), 'en').state, new RegExp(`^${en} `), state);
  }
  assert.deepEqual(js(K.missingKeys('de')), []);
  assert.deepEqual(js(K.missingKeys('en')), []);
});

test('one relative-time form for every kind: since 2 h, since yesterday, 2 h in English', () => {
  const at = h => new Date(NOW.getTime() - h * 3600e3).toISOString();
  assert.equal(model(st('lock.door', 'unlocked', {}, at(2))).state, 'Offen · seit 2\u00a0Std.');
  assert.equal(model(st('lock.door', 'unlocked', {}, at(2)), 'en').state, 'Open · for 2\u00a0h');
  assert.equal(model(st('lock.door', 'unlocked', {}, at(30))).state, 'Offen · seit gestern');
  assert.equal(model(st('lock.door', 'unlocked', {}, at(72))).state, 'Offen · seit 3\u00a0T.');
});

test('alarm-sensor: a problem probe reads Störung and carries the error flag, a smoke alarm stays Alarm', () => {
  const probe = st('binary_sensor.probe', 'on', { device_class: 'problem' });
  const c = mkCtx('de', hassOf([probe])), cls = classify('binary_sensor.probe', undefined, probe);
  const m = js(KEY_KINDS[cls.kind].model(c, { tap: { type: 'none' } }, cls, probe));
  assert.deepEqual([cls.kind, m.state, m.error], ['alarm-sensor', 'Störung', true]);
  assert.equal(js(KEY_KINDS['alarm-sensor'].model(mkCtx('en', hassOf([probe])), { tap: { type: 'none' } }, cls, probe)).state, 'Fault');
  assert.equal(model(st('binary_sensor.smoke', 'on', { device_class: 'smoke' })).state, 'Alarm');
});

test('a faulty probe reaches the rendered key as Störung in the error tone, a failed call still reads Fehler', () => {
  const probe = st('binary_sensor.probe', 'on', { device_class: 'problem' });
  const m = model(probe);
  assert.deepEqual([m.state, m.error], ['Störung', true]);
  assert.equal(model(probe, 'en').state, 'Fault');
  const failed = js(keyModel(mkCtx('de', hassOf(probe), { failed: () => true }), probe.entity_id));
  assert.deepEqual([failed.state, failed.error], ['Fehler', true]);
});
