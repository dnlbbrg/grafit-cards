// Misc kinds (contracts 10.1, spec 5): robot, todo, timer, value, choice, press, measure, appliance, plant, person, generic.
// Run: node --test tests/kind-misc.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const HOUSES = ['empty', 'estate', 'family', 'flat', 'messy', 'noareas', 'sensors', 'studio', 'us', 'v1'];
class FakeEl {}
FakeEl.prototype.actions = {};
const todoSubs = [];
const Shared = { todo: (hass, id, cb) => { todoSubs.push([id, cb]); return () => {}; } };
const ctx = stubContext({ GrafitElement: FakeEl, Shared });
const K = loadSrc(['00-util', '02-config', '05-motion', '06-glyphs', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`),
  '12-classify', '40-key', '41-rail', '42-sheet', '43-kind-light', '44-kind-cover', '48-kind-misc'],
['sheetGlyph', 'Sheet', 'SHEET_NOW', 'KEY_KINDS', 'keyModel', 'keyHtml', 'classify', 'KIND_SPEC', 'HouseWorld', 'STRINGS', 'missingKeys', 't', 'plural', 'MISC_TODO', 'miscSetSpec', 'miscFromInput'], ctx);
const { sheetGlyph, Sheet, SHEET_NOW, KEY_KINDS, keyModel, keyHtml, classify, KIND_SPEC, HouseWorld, STRINGS, missingKeys } = K;
const js = v => JSON.parse(JSON.stringify(v));

const st = (id, state, attributes = {}) => ({ entity_id: id, state, attributes });
const hassOf = (states, extra = {}) => ({ states: Object.fromEntries(states.map(s => [s.entity_id, s])), entities: {}, ...extra });
const NOW = new Date('2026-11-24T12:00:00Z');
const mkCtx = (lng, hass, extra = {}) => ({ hass, plan: null, lng, t: (k, v) => K.t(k, v, lng), plural: (k, n, v) => K.plural(k, n, v, lng), fmt: null, now: NOW,
  size: { w: 'm' }, waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true, ...extra });
const model = (states, id, lng = 'en', extra = {}) => js(keyModel(mkCtx(lng, hassOf(states), extra), id));
const sheetOf = (states, id, lng = 'en') => {
  const h = hassOf(states), s = h.states[id], cls = classify(id, undefined, s);
  return js(KEY_KINDS[cls.kind].sheet(mkCtx(lng, h), id, cls, s));
};
const click = (name, p, dataset, owner) => {
  const calls = [], self = Object.assign(Object.create(null), { call: (d, s, data) => calls.push([d, s, data]), _hass: owner || { states: {} }, _later: () => {} });
  FakeEl.prototype.actions[name].call(self, p, { dataset, parentElement: dataset.parent });
  return calls;
};

test('strings: de and en have the same kind keys, German uses umlauts', () => {
  assert.deepEqual(js(missingKeys('de')), []);
  for (const k of ['kind.robot.start', 'kind.todo.open', 'kind.timer.min', 'kind.plant.thirsty', 'kind.person.home']) assert.ok(STRINGS.de[k] && STRINGS.en[k], k);
  assert.equal(STRINGS.de['kind.robot.mowing'], 'Mäht');
});

test('robot: state word, battery and room, start and pause taps, confirm when nobody is home', () => {
  const v = st('vacuum.bot', 'cleaning', { friendly_name: 'Bot', battery_level: 60, current_room: 'Hall', supported_features: 8764 });
  let m = model([v], 'vacuum.bot');
  assert.equal(m.kind, 'robot');
  assert.equal(m.state, 'Cleaning · 60 % · Hall');
  assert.equal(m.led, true);
  assert.equal(m.tap.service, 'pause');
  m = model([st('lawn_mower.m', 'docked', { supported_features: 7 })], 'lawn_mower.m', 'de');
  assert.equal(m.state, 'Dock');
  assert.equal(m.tap.service, 'start_mowing');
  const idle = st('vacuum.bot', 'docked', { supported_features: 8764 });
  assert.equal(model([idle], 'vacuum.bot', 'en', { anyoneHome: false }).confirm, 'kind.robot.start');
  assert.equal(model([idle], 'vacuum.bot').confirm, null);
  // HA's formatter wins for the word
  const h = hassOf([v], { formatEntityState: () => 'Reinigt' });
  assert.equal(js(keyModel(mkCtx('de', h), 'vacuum.bot')).state, 'Reinigt · 60 % · Hall');
});

test('robot sheet: commands by capability, fan speed with the current one marked, more-info line', () => {
  const s = sheetOf([st('vacuum.bot', 'docked', { battery_level: 80, fan_speed: 'quiet', fan_speed_list: ['quiet', 'strong'], supported_features: 8764 })], 'vacuum.bot');
  assert.equal(s.moreInfo, 'vacuum.bot');
  assert.deepEqual(s.words[0].options.map(o => o.text), ['Start', 'Return to dock', 'Locate']);
  assert.deepEqual(js(JSON.parse(s.words[0].options[1].value)), { s: 'vacuum.return_to_base', d: {} });
  assert.deepEqual(s.words[1].options.map(o => [o.text, o.on]), [['quiet', true], ['strong', false]]);
  assert.equal(s.words[1].action, 'misc-call');
  assert.equal(s.rows[1].fig, '80 %');
  const run = sheetOf([st('vacuum.bot', 'cleaning', { supported_features: 8764 })], 'vacuum.bot');
  assert.equal(run.words[0].options[0].text, 'Pause');
});

test('robot sheet: never calls callWS and never offers vacuum.clean_area', async () => {
  const calls = [];
  const h = hassOf([st('vacuum.seg', 'docked', { supported_features: 16384 | 8192 })], { areas: { kitchen: { name: 'Kitchen' } },
    callWS: msg => { calls.push(msg); return Promise.resolve({ options: { vacuum: { area_mapping: { kitchen: [1] } } } }); } });
  const build = () => js(KEY_KINDS.robot.sheet(mkCtx('en', h), 'vacuum.seg', classify('vacuum.seg', undefined, h.states['vacuum.seg']), h.states['vacuum.seg']));
  build();
  await new Promise(r => setTimeout(r, 0));
  const s = build();
  assert.equal(calls.length, 0);
  assert.equal(s.words.length, 1);
  assert.doesNotMatch(JSON.stringify(s), /clean_area/);
});

test('todo: key shows the open count, sheet lists open items, completed ones with undo, add field by feature', () => {
  const l = st('todo.shop', '3', { friendly_name: 'Shopping', supported_features: 5 });
  assert.equal(model([l], 'todo.shop').state, '3 open');   // items not yet delivered
  assert.equal(model([st('todo.shop', '0', {})], 'todo.shop', 'de').state, 'Alles erledigt');
  assert.equal(model([l], 'todo.shop').led, null);
  assert.equal(model([l], 'todo.shop').tap.type, 'sheet');
  MISC_ITEMS('todo.shop', [{ uid: 'a', summary: 'Milk', status: 'needs_action' }, { uid: 'b', summary: 'Bread', status: 'completed' }, { uid: 'c', summary: 'Old', status: 'completed' }]);
  K.MISC_TODO.undo['todo.shop|b'] = Date.now() + 3000;
  MISC_ITEMS('todo.shop', [{ uid: 'a', summary: 'Milk', status: 'needs_action' }, { uid: 'd', summary: 'Eggs', status: 'needs_action' }, { uid: 'e', summary: 'Jam', status: 'needs_action' }, { uid: 'b', summary: 'Bread', status: 'completed' }]);
  assert.equal(model([l], 'todo.shop').state, '3 open · Milk, Eggs');   // first 2 open items on the key
  MISC_ITEMS('todo.shop', [{ uid: 'a', summary: 'Milk', status: 'needs_action' }, { uid: 'b', summary: 'Bread', status: 'completed' }, { uid: 'c', summary: 'Old', status: 'completed' }]);
  const s = sheetOf([l], 'todo.shop');
  assert.match(s.html, /data-p="a"[^>]*data-s="completed">Milk</);
  assert.match(s.html, /data-p="b"[^>]*data-s="needs_action">Bread · Undo</);
  assert.doesNotMatch(s.html, /Old/);
  assert.match(s.html, /data-a="misc-todo-add"/);
  const ro = sheetOf([st('todo.shop', '3', { supported_features: 0 })], 'todo.shop');
  assert.doesNotMatch(ro.html, /data-a=|<input/);
  assert.equal(todoSubs.length, 1);   // one subscription per list
});
function MISC_ITEMS(id, items) { K.MISC_TODO.items[id] = items; }

test('todo actions: complete with undo window, undo, add item', () => {
  const calls = click('misc-todo', 'a', { e: 'todo.shop', s: 'completed' });
  assert.deepEqual(js(calls), [['todo', 'update_item', { entity_id: 'todo.shop', item: 'a', status: 'completed' }]]);
  assert.ok(K.MISC_TODO.undo['todo.shop|a'] > Date.now());
  click('misc-todo', 'a', { e: 'todo.shop', s: 'needs_action' });
  assert.equal(K.MISC_TODO.undo['todo.shop|a'], undefined);
  assert.deepEqual(click('misc-todo', 'a', { e: 'todo.shop', s: 'bogus' }), []);
  const input = { value: ' Eggs ' };
  const add = click('misc-todo-add', null, { e: 'todo.shop', parent: { querySelector: () => input } });
  assert.deepEqual(js(add), [['todo', 'add_item', { entity_id: 'todo.shop', item: 'Eggs' }]]);
  assert.equal(input.value, '');
  assert.deepEqual(click('misc-todo-add', null, { e: 'todo.shop', parent: { querySelector: () => ({ value: '  ' }) } }), []);
});

test('timer: remaining ticks from finishes_at, paused and idle words, pause or start taps, sheet words', () => {
  const a = st('timer.egg', 'active', { friendly_name: 'Egg', duration: '0:30:00', remaining: '0:25:00', finishes_at: '2026-11-24T12:25:00Z' });
  let m = model([a], 'timer.egg');
  assert.equal(m.state, '25 min');
  assert.equal(m.on, true);
  assert.equal(m.tap.service, 'pause');
  assert.equal(model([st('timer.egg', 'active', { finishes_at: '2026-11-24T12:00:20Z' })], 'timer.egg').state, '< 1 min');
  m = model([st('timer.egg', 'paused', { remaining: '0:10:00' })], 'timer.egg', 'de');
  assert.equal(m.state, 'Pausiert · 10 Min.');
  assert.equal(m.tap.service, 'start');
  assert.equal(model([st('timer.egg', 'idle', { duration: '0:30:00' })], 'timer.egg').state, 'Idle');
  const s = sheetOf([a], 'timer.egg');
  assert.deepEqual(s.words[0].options.map(o => o.text), ['+1 min', 'Cancel']);
  assert.deepEqual(js(JSON.parse(s.words[0].options[0].value)), { s: 'timer.change', d: { duration: '00:01:00' } });
  assert.equal(s.rows[1].fig, '30 min');
  assert.equal(sheetOf([st('timer.egg', 'idle', { duration: '0:30:00' })], 'timer.egg').words, undefined);
});

test('value: counter increments, sheet has minus, plus, reset', () => {
  const c = st('counter.cups', '4', { friendly_name: 'Cups' });
  const m = model([c], 'counter.cups');
  assert.equal(m.kind, 'value');
  assert.equal(m.state, '4');
  assert.equal(m.tap.service, 'increment');
  assert.equal(m.led, null);
  const s = sheetOf([c], 'counter.cups');
  assert.deepEqual(s.words[0].options.map(o => JSON.parse(o.value).s), ['counter.decrement', 'counter.increment', 'counter.reset']);
});

test('value: number slider is a rail, box and text get an input, date and time map to their services', () => {
  const slider = sheetOf([st('input_number.vol', '30', { min: 0, max: 100, step: 5, unit_of_measurement: '%', mode: 'slider' })], 'input_number.vol');
  assert.deepEqual(slider.rails[0].call, { domain: 'input_number', service: 'set_value', field: 'value' });
  assert.equal(slider.rails[0].max, 100);
  assert.equal(slider.rails[0].text, '30\u202f%');
  const box = sheetOf([st('number.t', '21', { min: 5, max: 30, step: 0.5, mode: 'box' })], 'number.t');
  assert.match(box.html, /type="number" value="21" min="5" max="30" step="0.5"/);
  assert.match(box.html, /data-a="misc-set" data-e="number.t"/);
  assert.match(sheetOf([st('input_text.note', 'hi')], 'input_text.note').html, /type="text" value="hi"/);
  assert.match(sheetOf([st('input_datetime.at', '2026-11-24 08:30:00', { has_date: true, has_time: true })], 'input_datetime.at').html, /type="datetime-local" value="2026-11-24T08:30"/);
  assert.deepEqual(js(K.miscSetSpec('time', null)), ['set_value', 'time', 'time']);
  assert.equal(K.miscSetSpec('sensor', null), null);
  assert.equal(K.miscFromInput('datetime-local', '2026-11-24T08:30'), '2026-11-24 08:30:00');
  assert.equal(K.miscFromInput('number', '2.5'), 2.5);
  assert.equal(model([st('input_datetime.at', '2026-11-24 08:30:00', { has_date: true, has_time: true })], 'input_datetime.at').state, '2026-11-24 08:30');
  assert.equal(model([st('time.alarm', '07:15:00')], 'time.alarm').state, '07:15');
  assert.equal(model([st('input_number.vol', '30', { unit_of_measurement: '%' })], 'input_number.vol').tap.type, 'sheet');
});

test('misc-set sends the entity domain service with the typed value, nothing for an empty box', () => {
  const owner = { states: { 'input_datetime.at': st('input_datetime.at', '2026-11-24 08:30:00', { has_date: true, has_time: true }), 'number.t': st('number.t', '1') } };
  const input = v => ({ querySelector: () => ({ value: v }) });
  assert.deepEqual(js(click('misc-set', null, { e: 'input_datetime.at', parent: input('2026-11-25T09:00') }, owner)),
    [['input_datetime', 'set_datetime', { entity_id: 'input_datetime.at', datetime: '2026-11-25 09:00:00' }]]);
  assert.deepEqual(js(click('misc-set', null, { e: 'number.t', parent: input('22') }, owner)), [['number', 'set_value', { entity_id: 'number.t', value: 22 }]]);
  assert.deepEqual(click('misc-set', null, { e: 'number.t', parent: input('') }, owner), []);
});

test('misc-call runs only a service of the entity domain', () => {
  const p = JSON.stringify({ s: 'select.select_option', d: { option: 'eco' } });
  assert.deepEqual(js(click('misc-call', p, { e: 'select.mode' })), [['select', 'select_option', { option: 'eco', entity_id: 'select.mode' }]]);
  assert.deepEqual(click('misc-call', JSON.stringify({ s: 'homeassistant.restart' }), { e: 'select.mode' }), []);
  assert.deepEqual(click('misc-call', 'not json', { e: 'select.mode' }), []);
  assert.deepEqual(click('misc-call', p, {}), []);
});

test('choice: current option on the key, option list with the current one marked', () => {
  const s = st('select.mode', 'eco', { friendly_name: 'Mode', options: ['comfort', 'eco'] });
  const m = model([s], 'select.mode');
  assert.equal(m.kind, 'choice');
  assert.equal(m.state, 'eco');
  assert.equal(m.tap.type, 'sheet');
  const sh = sheetOf([s], 'select.mode');
  assert.deepEqual(sh.words[0].options.map(o => [o.text, o.on]), [['comfort', false], ['eco', true]]);
  assert.deepEqual(JSON.parse(sh.words[0].options[0].value), { s: 'select.select_option', d: { option: 'comfort' } });
  assert.equal(sheetOf([st('input_select.m', 'a', { options: ['a'] })], 'input_select.m').words[0].options[0].value.includes('input_select.select_option'), true);
});

test('press: presses on tap, shows Pressed for 1.2 s, never shows Unknown for a button never pressed', () => {
  const recent = st('button.bell', new Date(NOW.getTime() - 500).toISOString(), { friendly_name: 'Bell' });
  let m = model([recent], 'button.bell');
  assert.equal(m.state, 'Pressed');
  assert.equal(m.tap.service, 'press');
  assert.equal(m.led, null);
  assert.equal(model([st('button.bell', new Date(NOW.getTime() - 5000).toISOString())], 'button.bell', 'de').state, 'Drücken');
  m = model([st('button.bell', 'unknown')], 'button.bell');
  assert.equal(m.state, 'Press');
  assert.equal(m.unknown, false);
  assert.equal(model([st('button.bell', 'unavailable')], 'button.bell').state, 'Offline');
  assert.equal(sheetOf([recent], 'button.bell').words[0].options[0].value, JSON.stringify({ s: 'button.press', d: {} }));
});

test('measure and generic: formatted state, more-info tap, no LED, sheet with more-info line', () => {
  let m = model([st('sensor.mode_text', 'sunny', { friendly_name: 'Mode' })], 'sensor.mode_text');
  assert.equal(m.kind, 'measure');
  assert.equal(m.state, 'sunny');
  assert.equal(m.tap.type, 'more-info');
  assert.equal(m.led, null);
  m = model([st('binary_sensor.x', 'on', { device_class: 'vibration' })], 'binary_sensor.x');
  assert.equal(m.kind, 'measure');
  assert.equal(m.state, 'On');
  const h = hassOf([st('sensor.mode_text', 'sunny')], { formatEntityState: () => 'Sonnig' });
  assert.equal(js(keyModel(mkCtx('de', h), 'sensor.mode_text')).state, 'Sonnig');
  assert.equal(sheetOf([st('sensor.mode_text', 'sunny')], 'sensor.mode_text').moreInfo, 'sensor.mode_text');
});

test('unknown domain becomes generic with a more-info tap and a sheet', () => {
  const e = st('fancy_gadget.thing', 'blinking', { friendly_name: 'Thing' });
  const cls = classify('fancy_gadget.thing', undefined, e);
  assert.equal(cls.kind, 'generic');
  assert.equal(js(KIND_SPEC.generic.tap(cls, e)).type, 'more-info');
  const m = model([e], 'fancy_gadget.thing');
  assert.deepEqual([m.kind, m.state, m.tap.type, m.led], ['generic', 'blinking', 'more-info', null]);
  const s = sheetOf([e], 'fancy_gadget.thing');
  assert.equal(s.moreInfo, 'fancy_gadget.thing');
  assert.deepEqual(s.rows, [{ fig: 'blinking', text: 'State' }]);
});

test('appliance: running or off, plant: good, thirsty, problem and its readings', () => {
  const a = st('binary_sensor.wash', 'on', { device_class: 'running', friendly_name: 'Washer' });
  let m = model([a], 'binary_sensor.wash', 'de');
  assert.deepEqual([m.kind, m.state, m.on, m.led], ['appliance', 'Läuft', true, null]);
  assert.equal(model([st('binary_sensor.wash', 'off', { device_class: 'running' })], 'binary_sensor.wash').state, 'Off');
  assert.equal(model([st('plant.fern', 'ok', { moisture: 40 })], 'plant.fern', 'de').state, 'Gut');
  assert.equal(model([st('plant.fern', 'problem', { problem: 'moisture low' })], 'plant.fern', 'de').state, 'Durstig');
  assert.equal(model([st('plant.fern', 'problem', { problem: 'brightness low' })], 'plant.fern').state, 'Needs care');
  assert.equal(model([st('plant.fern', 'ok')], 'plant.fern').tap.type, 'more-info');
  const s = sheetOf([st('plant.fern', 'ok', { moisture: 42, temperature: 21.5 })], 'plant.fern');
  assert.deepEqual(s.rows.slice(1).map(r => [r.fig, r.text]), [['42%', 'Moisture'], ['21.5°C', 'Temperature']]);
});

test('person: initial or picture, Home, Away and the zone name, more-info tap', () => {
  const p = st('person.lena', 'home', { friendly_name: 'Lena' });
  let m = model([p], 'person.lena', 'de');
  assert.deepEqual([m.kind, m.state, m.on, m.tap.type, m.led], ['person', 'Zu Hause', true, 'more-info', null]);
  assert.match(m.glyph, /^<svg/);
  assert.match(m.glyph, />L<\/text>/);
  assert.equal(model([st('person.lena', 'not_home', { friendly_name: 'Lena' })], 'person.lena').state, 'Away');
  m = model([st('person.lena', 'work', { friendly_name: 'Lena' }), st('zone.work', 'zoning', { friendly_name: 'Office' })], 'person.lena');
  assert.equal(m.state, 'Office');
  assert.equal(model([st('person.lena', 'cinema', {})], 'person.lena').state, 'cinema');
  m = model([st('person.lena', 'home', { friendly_name: 'Lena', entity_picture: '/api/image/serve/x/512x512' })], 'person.lena');
  assert.match(m.glyph, /<image href="\/api\/image\/serve\/x\/512x512"/);
  m = model([st('person.lena', 'home', { friendly_name: 'Lena', entity_picture: 'javascript:alert(1)' })], 'person.lena');
  assert.doesNotMatch(m.glyph, /javascript|<image/);
  assert.doesNotMatch(keyHtml(m), /aria-label/);
  assert.match(keyHtml(m), /<span class="kn">Lena<\/span> <span class="ks">.*Home/);
});

test('unavailable and unknown keep the generic words and no tap, for every misc kind', () => {
  for (const [id, a] of [['vacuum.bot'], ['todo.shop'], ['timer.egg'], ['counter.cups'], ['select.mode'], ['person.lena'], ['plant.fern'], ['binary_sensor.wash', { device_class: 'running' }]]) {
    const m = model([st(id, 'unavailable', a || {})], id);
    assert.equal(m.state, 'Offline', id);
    assert.equal(m.tap.type, 'none', id);
    assert.equal(m.hold.type, 'sheet', id);
  }
  assert.equal(model([st('select.mode', 'unknown', {})], 'select.mode').state, 'Unknown');
});

test('demo households: every misc entity builds a model and a sheet without throwing', () => {
  const MISC = new Set(['robot', 'todo', 'timer', 'value', 'choice', 'press', 'measure', 'appliance', 'plant', 'person', 'generic']);
  let n = 0;
  for (const id of HOUSES) {
    const hass = new HouseWorld(id).hass, kc = mkCtx('en', hass);
    for (const e of Object.keys(hass.states)) {
      const cls = classify(e, hass.entities && hass.entities[e], hass.states[e]);
      if (!cls || !MISC.has(cls.kind)) continue;
      const m = js(keyModel(kc, e));
      assert.equal(typeof m.state, 'string', e);
      assert.ok(m.state !== '' || m.offline, `${id} ${e}`);
      assert.match(keyHtml(m), /^<button|^<div/);
      const sh = KEY_KINDS[cls.kind].sheet(kc, e, cls, hass.states[e]);
      assert.equal(sh.moreInfo === e || sh.moreInfo === null, true);
      n++;
    }
  }
  assert.ok(n > 20, `only ${n} misc entities in the demo houses`);
});

test('script: name only, "Running" while on, no state word otherwise; scene has none', () => {
  assert.equal(model([st('script.night', 'off', { friendly_name: 'Night' })], 'script.night').state, '');
  assert.equal(model([st('script.night', 'on', { friendly_name: 'Night' })], 'script.night').state, 'Running');
  assert.equal(model([st('script.night', 'on', { friendly_name: 'Night' })], 'script.night', 'de').state, 'Läuft');
  assert.equal(model([st('script.night', 'unknown', { friendly_name: 'Night' })], 'script.night').state, '');
  assert.equal(model([st('scene.cosy', '2026-11-24T08:00:00+00:00', { friendly_name: 'Cosy' })], 'scene.cosy').state, '');
  assert.equal(model([st('script.night', 'unavailable')], 'script.night').state, 'Offline');
});

// Equal member names are told apart by the area, else the device
test('scene members with equal names get the area or the device name', () => {
  const states = [st('scene.cosy', '2026-11-24T08:00:00+00:00', { friendly_name: 'Cosy', entity_id: ['cover.a', 'cover.b', 'cover.c', 'cover.d'] }),
    st('cover.a', 'closed', { friendly_name: 'Shutter' }), st('cover.b', 'closed', { friendly_name: 'Shutter' }),
    st('cover.c', 'closed', { friendly_name: 'Left' }), st('cover.d', 'closed', { friendly_name: 'Left' })];
  const h = hassOf(states, { entities: { 'cover.c': { entity_id: 'cover.c', device_id: 'dv' } }, devices: { dv: { name: 'Hall motor' } } });
  const plan = { entities: { 'cover.a': { area_id: 'ar1' }, 'cover.b': { area_id: 'ar2' } }, rooms: { ar1: { name: 'Office' }, ar2: { name: 'Guest room' } } };
  const cls = classify('scene.cosy', undefined, h.states['scene.cosy']);
  const rows = js(KEY_KINDS[cls.kind].sheet(mkCtx('en', h, { plan }), 'scene.cosy', cls, h.states['scene.cosy'])).rows;
  assert.deepEqual(rows.map(r => r.text), ['Shutter · Office', 'Shutter · Guest room', 'Left · Hall motor', 'Left']);
});

test('scene members say what they set in words with a leading glyph, never a bare percentage', () => {
  const states = [st('scene.cosy', '2026-11-24T08:00:00+00:00', { friendly_name: 'Cosy', entity_id: ['cover.a', 'cover.b', 'cover.c', 'light.l', 'light.m'] }),
    st('cover.a', 'open', { friendly_name: 'Shutter A', current_position: 100, device_class: 'shutter' }),
    st('cover.b', 'closed', { friendly_name: 'Shutter B', current_position: 0 }),
    st('cover.c', 'open', { friendly_name: 'Shutter C', current_position: 50 }),
    st('light.l', 'on', { friendly_name: 'Lamp', brightness: 204, supported_color_modes: ['brightness'] }),
    st('light.m', 'off', { friendly_name: 'Lamp M', supported_color_modes: ['brightness'] })];
  const rows = sheetOf(states, 'scene.cosy').rows;
  assert.deepEqual(rows.map(r => r.fig), ['Open', 'Closed', 'At 50 %', 'On, 80 %', 'Off']);
  assert.ok(rows.every(r => /^<svg/.test(r.glyph)), 'every row leads with a glyph');
  assert.deepEqual(sheetOf(states, 'scene.cosy', 'de').rows.map(r => r.fig), ['Offen', 'Zu', 'Auf 50 %', 'An, 80 %', 'Aus']);
  assert.deepEqual(js(missingKeys('de')), []);
});

test('sheet head glyph is the one the key shows: the configured icon, else the kind glyph', () => {
  const states = [st('scene.cosy', '2026-11-24T08:00:00+00:00', { friendly_name: 'Cosy' })];
  const owner = cfg => ({ ctx: { kctx: mkCtx('en', hassOf(states)) }, plan: { entities: { 'scene.cosy': { cfg } } } });
  assert.match(sheetGlyph(owner({ icon: 'mdi:blinds' }), { id: 'scene.cosy' }), /<ha-icon icon="mdi:blinds"/);
  assert.match(sheetGlyph(owner(null), { id: 'scene.cosy' }), /^<svg/);
});
