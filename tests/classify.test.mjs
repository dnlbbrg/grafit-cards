// Classify (contracts section 6, spec section 5): one case per row of the kinds table.
// Run: node --test tests/classify.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc } from './lib/load.mjs';

const { KINDS, NEVER_DOMAINS, classify, kindRank, KIND_SPEC } = loadSrc(['12-classify'], ['KINDS', 'NEVER_DOMAINS', 'classify', 'kindRank', 'KIND_SPEC']);

// objects built inside the vm context have another prototype: compare through JSON
const js = v => JSON.parse(JSON.stringify(v));
const st = (id, state = 'on', attributes = {}) => ({ entity_id: id, state, attributes });
const cl = (id, state, attributes, reg) => classify(id, reg, st(id, state, attributes));

// [row, entity id, state, attributes, kind, auto]
const ROWS = [
  ['light', 'light.desk', 'on', {}, 'light', 'yes'],
  ['light group', 'light.hall_group', 'on', { entity_id: ['light.a', 'light.b'] }, 'light', 'yes'],
  ['switch outlet', 'switch.plug', 'on', { device_class: 'outlet' }, 'outlet', 'yes'],
  ['switch other', 'switch.relay', 'on', {}, 'switch', 'label'],
  ['switch switch class', 'switch.relay2', 'on', { device_class: 'switch' }, 'switch', 'label'],
  ['input_boolean', 'input_boolean.guest', 'on', {}, 'flag', 'label'],
  ['fan', 'fan.window', 'on', {}, 'fan', 'yes'],
  ['cover blind', 'cover.a', 'open', { device_class: 'blind' }, 'cover', 'yes'],
  ['cover shade', 'cover.b', 'open', { device_class: 'shade' }, 'cover', 'yes'],
  ['cover shutter', 'cover.c', 'open', { device_class: 'shutter' }, 'cover', 'yes'],
  ['cover curtain', 'cover.d', 'open', { device_class: 'curtain' }, 'cover', 'yes'],
  ['cover awning', 'cover.e', 'open', { device_class: 'awning' }, 'cover', 'yes'],
  ['cover window', 'cover.f', 'open', { device_class: 'window' }, 'cover', 'yes'],
  ['cover none', 'cover.g', 'open', {}, 'cover', 'yes'],
  ['cover garage', 'cover.h', 'closed', { device_class: 'garage' }, 'gate', 'yes'],
  ['cover gate', 'cover.i', 'closed', { device_class: 'gate' }, 'gate', 'yes'],
  ['cover door', 'cover.j', 'closed', { device_class: 'door' }, 'gate', 'yes'],
  ['valve', 'valve.garden', 'closed', {}, 'valve', 'yes'],
  ['climate', 'climate.living', 'heat', {}, 'climate', 'yes'],
  ['water_heater', 'water_heater.boiler', 'eco', {}, 'water', 'view'],
  ['humidifier', 'humidifier.bedroom', 'on', {}, 'humidifier', 'yes'],
  ['lock', 'lock.front', 'locked', {}, 'lock', 'yes'],
  ['alarm_control_panel', 'alarm_control_panel.house', 'disarmed', {}, 'alarm', 'view'],
  ['vacuum', 'vacuum.sweeper', 'docked', {}, 'robot', 'yes'],
  ['lawn_mower', 'lawn_mower.lawn', 'docked', {}, 'robot', 'yes'],
  ['media_player', 'media_player.kitchen', 'playing', {}, 'player', 'yes'],
  ['media_player tv', 'media_player.lounge_tv', 'on', { device_class: 'tv' }, 'tv', 'yes'],
  ['scene', 'scene.evening', 'scening', {}, 'scene', 'label'],
  ['script', 'script.goodnight', 'off', {}, 'scene', 'label'],
  ['automation', 'automation.porch', 'on', {}, 'automation', 'sub'],
  ['button', 'button.ping', 'unknown', {}, 'press', 'label'],
  ['input_button', 'input_button.ping', 'unknown', {}, 'press', 'label'],
  ['number', 'number.level', '3', {}, 'value', 'label'],
  ['input_number', 'input_number.level', '3', {}, 'value', 'label'],
  ['select', 'select.mode', 'a', {}, 'choice', 'label'],
  ['input_select', 'input_select.mode', 'a', {}, 'choice', 'label'],
  ['input_datetime', 'input_datetime.wake', '07:00:00', {}, 'value', 'label'],
  ['time', 'time.wake', '07:00:00', {}, 'value', 'label'],
  ['date', 'date.start', '2026-11-24', {}, 'value', 'label'],
  ['datetime', 'datetime.start', '2026-11-24T07:00:00', {}, 'value', 'label'],
  ['input_text', 'input_text.note', 'hi', {}, 'value', 'label'],
  ['text', 'text.note', 'hi', {}, 'value', 'label'],
  ['counter', 'counter.cups', '2', {}, 'value', 'label'],
  ['sensor temperature', 'sensor.t', '21', { device_class: 'temperature' }, 'temp', 'room'],
  ['sensor humidity', 'sensor.h', '48', { device_class: 'humidity' }, 'humidity', 'room'],
  ['sensor co2', 'sensor.a1', '600', { device_class: 'carbon_dioxide' }, 'air', 'sub'],
  ['sensor pm25', 'sensor.a2', '5', { device_class: 'pm25' }, 'air', 'sub'],
  ['sensor pm10', 'sensor.a3', '5', { device_class: 'pm10' }, 'air', 'sub'],
  ['sensor voc', 'sensor.a4', '5', { device_class: 'volatile_organic_compounds' }, 'air', 'sub'],
  ['sensor aqi', 'sensor.a5', '5', { device_class: 'aqi' }, 'air', 'sub'],
  ['sensor power', 'sensor.p', '40', { device_class: 'power' }, 'power', 'view'],
  ['sensor energy', 'sensor.e', '4', { device_class: 'energy' }, 'meter', 'view'],
  ['sensor gas', 'sensor.g', '4', { device_class: 'gas' }, 'meter', 'view'],
  ['sensor water', 'sensor.w', '4', { device_class: 'water' }, 'meter', 'view'],
  ['sensor battery', 'sensor.b', '80', { device_class: 'battery' }, 'battery', 'view'],
  ['sensor timestamp', 'sensor.ts', '2026-11-25T06:30:00+01:00', { device_class: 'timestamp' }, 'when', 'view'],
  ['sensor other', 'sensor.x', '5', {}, 'measure', 'sub'],
  ['sensor enum', 'sensor.en', 'a', { device_class: 'enum' }, 'measure', 'sub'],
  ['binary door', 'binary_sensor.b1', 'off', { device_class: 'door' }, 'contact', 'view'],
  ['binary garage_door', 'binary_sensor.b2', 'off', { device_class: 'garage_door' }, 'contact', 'view'],
  ['binary opening', 'binary_sensor.b3', 'off', { device_class: 'opening' }, 'contact', 'view'],
  ['binary window', 'binary_sensor.b4', 'off', { device_class: 'window' }, 'contact', 'view'],
  ['binary motion', 'binary_sensor.m1', 'off', { device_class: 'motion' }, 'presence', 'room'],
  ['binary occupancy', 'binary_sensor.m2', 'off', { device_class: 'occupancy' }, 'presence', 'room'],
  ['binary presence', 'binary_sensor.m3', 'off', { device_class: 'presence' }, 'presence', 'room'],
  ['binary smoke', 'binary_sensor.s1', 'off', { device_class: 'smoke' }, 'alarm-sensor', 'view'],
  ['binary gas', 'binary_sensor.s2', 'off', { device_class: 'gas' }, 'alarm-sensor', 'view'],
  ['binary moisture', 'binary_sensor.s3', 'off', { device_class: 'moisture' }, 'alarm-sensor', 'view'],
  ['binary co', 'binary_sensor.s4', 'off', { device_class: 'carbon_monoxide' }, 'alarm-sensor', 'view'],
  ['binary safety', 'binary_sensor.s5', 'off', { device_class: 'safety' }, 'alarm-sensor', 'view'],
  ['binary problem', 'binary_sensor.s6', 'off', { device_class: 'problem' }, 'alarm-sensor', 'view'],
  ['binary running', 'binary_sensor.r', 'off', { device_class: 'running' }, 'appliance', 'view'],
  ['binary other', 'binary_sensor.o', 'off', { device_class: 'plug' }, 'measure', 'sub'],
  ['person', 'person.sam', 'home', {}, 'person', 'view'],
  ['weather', 'weather.home', 'sunny', {}, 'weather', 'yes'],
  ['calendar', 'calendar.family', 'off', {}, 'calendar', 'yes'],
  ['todo', 'todo.shopping', '3', {}, 'todo', 'view'],
  ['timer', 'timer.tea', 'idle', {}, 'timer', 'view'],
  ['plant', 'plant.fern', 'ok', {}, 'plant', 'view'],
  ['event doorbell', 'event.bell', '2026-11-24T10:00:00+00:00', { device_class: 'doorbell' }, 'doorbell', 'view'],
  ['camera', 'camera.porch', 'idle', {}, 'camera', 'view'],
  ['image', 'image.snapshot', '2026-11-24T10:00:00+00:00', {}, 'camera', 'view'],
  ['siren', 'siren.hall', 'off', {}, 'siren', 'view'],
  ['anything else', 'vacuum_zone.thing', 'x', {}, 'generic', 'sub'],
  ['event other', 'event.other', 'x', {}, 'generic', 'sub'],
];

// expected tap per row ('domain.service', 'sheet', 'more-info', 'none', 'navigate'), same order as ROWS
const ROW_TAP = [
  'light.toggle', 'light.toggle', 'switch.toggle', 'switch.toggle', 'switch.toggle', 'input_boolean.toggle', 'fan.toggle',
  'cover.close_cover', 'cover.close_cover', 'cover.close_cover', 'cover.close_cover', 'cover.close_cover', 'cover.close_cover', 'cover.close_cover',
  'cover.toggle', 'cover.toggle', 'cover.toggle', 'valve.toggle', 'sheet', 'sheet', 'humidifier.toggle', 'lock.unlock', 'sheet',
  'vacuum.start', 'lawn_mower.start_mowing', 'sheet', 'media_player.toggle', 'scene.turn_on', 'script.turn_on', 'automation.toggle',
  'button.press', 'input_button.press', 'sheet', 'sheet', 'sheet', 'sheet', 'sheet', 'sheet', 'sheet', 'sheet', 'sheet', 'sheet', 'counter.increment',
  ...Array(15).fill('more-info'), // sensors
  ...Array(4).fill('more-info'), ...Array(3).fill('none'), ...Array(8).fill('more-info'), // binary: contact, presence, alarm-sensor + running + other
  'more-info', 'navigate', 'sheet', 'sheet', 'timer.start', 'more-info', 'none',
  'more-info', 'more-info', 'siren.toggle', 'more-info', 'more-info',
];
// expected room fact per kind (null: the kind contributes none)
const KIND_FACT = {
  light: 'lights_on', outlet: 'outlet_on', fan: 'fan_on', cover: 'covers_open', gate: 'door_open', lock: 'door_open',
  climate: 'climate_heating', humidifier: 'humidity', humidity: 'humidity', air: 'air_bad', player: 'media_playing',
  tv: 'media_playing', robot: 'robot_running', contact: 'window_open',
};
// sheet capability keys each kind with a sheet exposes (booleans, armModes is a list)
const KIND_SHEET_CAPS = {
  light: ['brightness', 'colorTemp', 'color', 'effect'], fan: ['speed', 'oscillate', 'direction', 'preset'],
  cover: ['open', 'close', 'position', 'stop', 'tilt'], gate: ['open', 'close', 'stop'], valve: ['open', 'close', 'position', 'stop'],
  climate: ['targetTemp', 'targetRange', 'hvacModes', 'presets', 'fanModes'], water: ['targetTemp', 'hvacModes'],
  humidifier: ['targetHumidity', 'presets'], lock: ['openLock', 'code'], alarm: ['armModes'],
  robot: ['pause', 'returnHome'], player: ['playPause', 'volume', 'mute', 'source', 'shuffle', 'repeat', 'join', 'next'],
  todo: ['todoAdd', 'todoUpdate'],
};

test('ROW_TAP has one entry per row', () => assert.equal(ROW_TAP.length, ROWS.length));

ROWS.forEach(([row, id, state, attributes, kind, auto], i) => {
  test(`row: ${row}`, () => {
    // covers get open/close/stop features so the tap direction is decided by state alone
    const attrs = id.startsWith('cover.') ? { supported_features: 3, ...attributes } : attributes;
    const c = cl(id, state, attrs);
    assert.equal(c.kind, kind);
    assert.equal(c.auto, auto);
    assert.ok(KINDS.includes(c.kind));
    assert.equal(c.domain, id.split('.')[0]);
    assert.equal(c.provisional, false);
    const t = js(KIND_SPEC[kind].tap(c, st(id, state, attrs)));
    assert.equal(t.type === 'service' ? `${t.domain}.${t.service}` : t.type, ROW_TAP[i]);
    assert.equal(KIND_SPEC[kind].fact, KIND_FACT[kind] || null);
    for (const k of KIND_SHEET_CAPS[kind] || []) {
      assert.ok(k in c.caps, k);
      assert.equal(k === 'armModes' ? Array.isArray(c.caps[k]) : typeof c.caps[k], k === 'armModes' ? true : 'boolean', k);
    }
  });
});

test('row: never-shown domains give null', () => {
  for (const d of ['sun', 'zone', 'conversation', 'tts', 'stt', 'notify', 'ai_task', 'assist_satellite', 'tag',
    'wake_word', 'persistent_notification', 'device_tracker', 'update', 'remote', 'saver']) {
    assert.ok(NEVER_DOMAINS.has(d), d);
    assert.equal(cl(`${d}.x`, 'on', {}), null, d);
  }
});

test('unknown integration domains classify as generic (D11)', () => {
  const c = cl('fancy_integration.x', 'on', {});
  assert.equal(c.kind, 'generic');
  assert.equal(c.domain, 'fancy_integration');
});

test('humidifier targetHumidity comes from attribute presence only', () => {
  assert.equal(cl('humidifier.h', 'on', {}).caps.targetHumidity, false);
  assert.equal(cl('humidifier.h', 'on', { min_humidity: 30, max_humidity: 70 }).caps.targetHumidity, true);
  assert.equal(cl('humidifier.h', 'on', { humidity: 45 }).caps.targetHumidity, true);
});

test('outlets are the only switches shown automatically', () => {
  for (const [id, attributes] of [['switch.a', {}], ['switch.b', { device_class: 'switch' }], ['switch.c', { device_class: 'outlet' }]]) {
    const c = cl(id, 'on', attributes);
    assert.equal(c.auto, c.kind === 'outlet' ? 'yes' : 'label');
  }
});

test('every kind has a behaviour entry and the table covers each kind once', () => {
  assert.equal(new Set(KINDS).size, KINDS.length);
  for (const k of KINDS) {
    assert.equal(KIND_SPEC[k].offlineControl, false, k);
    assert.equal(typeof KIND_SPEC[k].tap, 'function', k);
  }
});

test('rank table', () => {
  assert.equal(cl('light.g', 'on', { entity_id: ['light.a'] }).rank, 1);
  assert.equal(cl('light.x', 'on', {}).rank, 2);
  const r = (id, a) => cl(id, 'on', a).rank;
  assert.deepEqual([r('cover.x', {}), r('climate.x', {}), r('media_player.x', {}), r('media_player.t', { device_class: 'tv' }),
    r('fan.x', {}), r('switch.x', { device_class: 'outlet' }), r('lock.x', {}), r('vacuum.x', {}), r('cover.g', { device_class: 'garage' }), r('sensor.x', {})],
  [3, 4, 5, 5, 6, 6, 7, 8, 9, 10]);
  assert.equal(kindRank('scene'), 10);
});

test('primary and controllable', () => {
  assert.equal(cl('light.x', 'on', {}).primary, true);
  assert.equal(cl('cover.x', 'open', {}).primary, true);
  assert.equal(cl('cover.g', 'open', { device_class: 'garage' }).primary, false);
  assert.equal(cl('climate.x', 'heat', {}).primary, true);
  assert.equal(cl('fan.x', 'on', {}).primary, false);
  assert.equal(cl('light.x', 'on', {}).controllable, true);
  assert.equal(cl('sensor.t', '1', { device_class: 'temperature' }).controllable, false);
});

test('groups: members of light and switch groups, else null', () => {
  assert.deepEqual(js(cl('light.g', 'on', { entity_id: ['light.a', 'light.b'] }).group), ['light.a', 'light.b']);
  assert.deepEqual(js(cl('switch.g', 'on', { entity_id: ['switch.a'] }).group), ['switch.a']);
  assert.equal(cl('light.x', 'on', {}).group, null);
  assert.equal(cl('light.x', 'on', { entity_id: [] }).group, null);
  assert.equal(cl('sensor.x', '1', { entity_id: ['a'] }).group, null);
});

test('capabilities from feature bits and attributes only', () => {
  const light = cl('light.x', 'on', { supported_color_modes: ['color_temp', 'xy'], supported_features: 4 }).caps;
  assert.deepEqual([light.brightness, light.colorTemp, light.color, light.effect], [true, true, true, true]);
  const flat = cl('light.y', 'on', { supported_color_modes: ['onoff'] }).caps;
  assert.deepEqual([flat.brightness, flat.colorTemp, flat.color, flat.effect], [false, false, false, false]);
  const cover = cl('cover.x', 'open', { supported_features: 1 | 2 | 4 | 8 | 128 }).caps;
  assert.deepEqual([cover.open, cover.close, cover.position, cover.stop, cover.tilt], [true, true, true, true, true]);
  const bare = cl('cover.y', 'open', {}).caps;
  assert.deepEqual([bare.open, bare.close, bare.position, bare.stop, bare.tilt], [false, false, false, false, false]);
  const fan = cl('fan.x', 'on', { supported_features: 1 | 2 | 4 | 8 }).caps;
  assert.deepEqual([fan.speed, fan.oscillate, fan.direction, fan.preset], [true, true, true, true]);
  const climate = cl('climate.x', 'heat', { supported_features: 1 | 2 | 8 | 16, hvac_modes: ['heat', 'off'] }).caps;
  assert.deepEqual([climate.targetTemp, climate.targetRange, climate.fanModes, climate.presets, climate.hvacModes], [true, true, true, true, true]);
  const lock = cl('lock.x', 'locked', { supported_features: 1, code_format: '^\\d+$' }).caps;
  assert.deepEqual([lock.openLock, lock.code], [true, true]);
  assert.deepEqual(js(cl('alarm_control_panel.x', 'disarmed', { supported_features: 1 | 2 | 8 }).caps.armModes), ['home', 'away']);
  assert.deepEqual(js(cl('alarm_control_panel.y', 'disarmed', {}).caps.armModes), []);
  const vac = cl('vacuum.x', 'docked', { supported_features: 4 | 16 | 32 | 512 | 16384 }).caps;
  assert.deepEqual([vac.pause, vac.returnHome, vac.fanSpeed, vac.locate, vac.segments], [true, true, true, true, true]);
  const mower = cl('lawn_mower.x', 'docked', { supported_features: 2 | 4 }).caps;
  assert.deepEqual([mower.pause, mower.returnHome], [true, true]);
  const mp = cl('media_player.x', 'playing', { supported_features: 1 | 4 | 8 | 32 | 2048 | 32768 | 262144 | 524288 }).caps;
  assert.deepEqual([mp.playPause, mp.volume, mp.mute, mp.next, mp.source, mp.shuffle, mp.repeat, mp.join], Array(8).fill(true));
  const todo = cl('todo.x', '1', { supported_features: 1 | 4 }).caps;
  assert.deepEqual([todo.todoAdd, todo.todoUpdate], [true, true]);
});

test('missing state and registry entry never throw', () => {
  const c = classify('sensor.x', undefined, undefined);
  assert.equal(c.kind, 'measure');
  assert.equal(c.caps.armModes.length, 0);
  assert.equal(classify('light.x', { entity_id: 'light.x' }, undefined).kind, 'light');
});

test('provisional: unavailable or unknown without a device class, only where the class decides the kind', () => {
  assert.equal(cl('sensor.x', 'unavailable', {}).provisional, true);
  assert.equal(cl('binary_sensor.x', 'unknown', {}).provisional, true);
  assert.equal(classify('cover.x', undefined, undefined).provisional, true);
  assert.equal(cl('sensor.x', 'unavailable', { device_class: 'temperature' }).provisional, false);
  assert.equal(cl('light.x', 'unavailable', {}).provisional, false);
  assert.equal(cl('sensor.x', '5', {}).provisional, false);
});

test('glyph names', () => {
  assert.equal(cl('cover.h', 'closed', { device_class: 'garage' }).glyph, 'cover-garage');
  assert.equal(cl('binary_sensor.w', 'off', { device_class: 'window' }).glyph, 'contact-window');
  assert.equal(cl('light.x', 'on', {}).glyph, 'light');
});

// ---------- KIND_SPEC ----------
const svc = (domain, service, id, data = {}) => ({ type: 'service', domain, service, data: { entity_id: id, ...data } });
const run = (fn, id, state, attributes, ...rest) => { const s = st(id, state, attributes); const c = classify(id, undefined, s); return KIND_SPEC[c.kind][fn](c, s, ...rest); };
const tap = (id, state, attributes) => js(run('tap', id, state, attributes));
const conf = (id, state, attributes, ctx) => run('confirm', id, state, attributes, ctx);

test('tap: toggles and safe actions', () => {
  assert.deepEqual(tap('light.a', 'on', {}), svc('light', 'toggle', 'light.a'));
  assert.deepEqual(tap('switch.p', 'on', { device_class: 'outlet' }), svc('switch', 'toggle', 'switch.p'));
  assert.deepEqual(tap('input_boolean.f', 'on', {}), svc('input_boolean', 'toggle', 'input_boolean.f'));
  assert.deepEqual(tap('fan.f', 'on', {}), svc('fan', 'toggle', 'fan.f'));
  assert.deepEqual(tap('humidifier.h', 'on', {}), svc('humidifier', 'toggle', 'humidifier.h'));
  assert.deepEqual(tap('valve.v', 'closed', {}), svc('valve', 'toggle', 'valve.v'));
  assert.deepEqual(tap('cover.g', 'closed', { device_class: 'garage' }), svc('cover', 'toggle', 'cover.g'));
  assert.deepEqual(tap('automation.a', 'on', {}), svc('automation', 'toggle', 'automation.a'));
  assert.deepEqual(tap('scene.s', 'scening', {}), svc('scene', 'turn_on', 'scene.s'));
  assert.deepEqual(tap('script.s', 'off', {}), svc('script', 'turn_on', 'script.s'));
  assert.deepEqual(tap('script.s', 'on', {}), svc('script', 'turn_off', 'script.s'));
  assert.deepEqual(tap('button.b', 'unknown', {}), svc('button', 'press', 'button.b'));
  assert.deepEqual(tap('counter.c', '1', {}), svc('counter', 'increment', 'counter.c'));
  assert.deepEqual(tap('timer.t', 'active', {}), svc('timer', 'pause', 'timer.t'));
  assert.deepEqual(tap('timer.t', 'paused', {}), svc('timer', 'start', 'timer.t'));
  assert.deepEqual(tap('media_player.m', 'playing', { supported_features: 1 }), svc('media_player', 'media_play_pause', 'media_player.m'));
  assert.deepEqual(tap('media_player.m', 'playing', {}), { type: 'sheet' });
  assert.deepEqual(tap('media_player.t', 'on', { device_class: 'tv' }), svc('media_player', 'toggle', 'media_player.t'));
});

test('tap: cover opens when closed or under 50, closes when open, stops while moving', () => {
  const f = { supported_features: 1 | 2 | 8 };
  assert.deepEqual(tap('cover.b', 'closed', f), svc('cover', 'open_cover', 'cover.b'));
  assert.deepEqual(tap('cover.b', 'open', { ...f, current_position: 30 }), svc('cover', 'open_cover', 'cover.b'));
  assert.deepEqual(tap('cover.b', 'open', { ...f, current_position: 80 }), svc('cover', 'close_cover', 'cover.b'));
  assert.deepEqual(tap('cover.b', 'opening', f), svc('cover', 'stop_cover', 'cover.b'));
  assert.deepEqual(tap('cover.b', 'opening', { supported_features: 3 }), { type: 'sheet' });
  assert.deepEqual(tap('cover.b', 'closed', {}), { type: 'sheet' });
});

test('tap: lock, robot, sheet kinds, sensors', () => {
  assert.deepEqual(tap('lock.l', 'locked', {}), svc('lock', 'unlock', 'lock.l'));
  assert.deepEqual(tap('lock.l', 'unlocked', {}), svc('lock', 'lock', 'lock.l'));
  assert.deepEqual(tap('lock.l', 'jammed', {}), { type: 'sheet' });
  assert.deepEqual(tap('vacuum.v', 'docked', {}), svc('vacuum', 'start', 'vacuum.v'));
  assert.deepEqual(tap('vacuum.v', 'cleaning', { supported_features: 4 }), svc('vacuum', 'pause', 'vacuum.v'));
  assert.deepEqual(tap('lawn_mower.m', 'docked', {}), svc('lawn_mower', 'start_mowing', 'lawn_mower.m'));
  assert.deepEqual(tap('lawn_mower.m', 'mowing', { supported_features: 2 }), svc('lawn_mower', 'pause', 'lawn_mower.m'));
  for (const [id, s] of [['climate.c', 'heat'], ['water_heater.w', 'eco'], ['alarm_control_panel.a', 'disarmed'], ['select.s', 'a'], ['number.n', '1'], ['calendar.c', 'off'], ['todo.t', '1']]) {
    assert.deepEqual(tap(id, s, {}), { type: 'sheet' }, id);
  }
  assert.deepEqual(tap('sensor.t', '1', { device_class: 'temperature' }), { type: 'more-info' });
  assert.deepEqual(tap('camera.c', 'idle', {}), { type: 'more-info' });
  assert.deepEqual(tap('binary_sensor.m', 'off', { device_class: 'motion' }), { type: 'none' });
  assert.deepEqual(tap('weather.w', 'sunny', {}), { type: 'navigate', path: 'weather' });
});

test('unavailable: no tap, no confirm', () => {
  assert.deepEqual(tap('light.a', 'unavailable', {}), { type: 'none' });
  assert.equal(conf('lock.l', 'unavailable', {}), null);
  assert.deepEqual(js(KIND_SPEC.light.tap(cl('light.a', 'on', {}), undefined)), { type: 'none' });
});

test('confirm: unlock, garage, gate, valve, siren, disarm, running script, robot with nobody home', () => {
  assert.equal(conf('lock.l', 'locked', {}), 'kind.lock.unlock');
  assert.equal(conf('lock.l', 'unlocked', {}), null);
  assert.equal(conf('cover.g', 'closed', { device_class: 'garage' }), 'kind.gate.open');
  assert.equal(conf('cover.g', 'open', { device_class: 'gate' }), 'kind.gate.close');
  assert.equal(conf('valve.v', 'closed', {}), 'kind.valve.open');
  assert.equal(conf('valve.v', 'open', {}), 'kind.valve.close');
  assert.equal(conf('siren.s', 'off', {}), 'kind.siren.toggle');
  assert.equal(conf('alarm_control_panel.a', 'armed_away', {}), 'kind.alarm.disarm');
  assert.equal(conf('alarm_control_panel.a', 'disarmed', {}), null);
  assert.equal(conf('script.s', 'on', {}), 'kind.script.stop');
  assert.equal(conf('script.s', 'off', {}), null);
  assert.equal(conf('automation.a', 'on', {}), 'kind.automation.turn_off');
  assert.equal(conf('vacuum.v', 'docked', {}, { anyoneHome: false }), 'kind.robot.start');
  assert.equal(conf('vacuum.v', 'docked', {}, { anyoneHome: true }), null);
  assert.equal(conf('vacuum.v', 'cleaning', {}, { anyoneHome: false }), null);
  assert.equal(conf('light.a', 'on', {}), null);
});

test('room fact keys', () => {
  assert.equal(KIND_SPEC.light.fact, 'lights_on');
  assert.equal(KIND_SPEC.outlet.fact, 'outlet_on');
  assert.equal(KIND_SPEC.contact.fact, 'window_open');
  assert.equal(KIND_SPEC.switch.fact, null);
});

test('rain is no hazard: a moisture sensor about rain is a measure, a leak word wins', () => {
  const kind = (id, name) => classify(id, null, { state: 'on', attributes: { device_class: 'moisture', ...(name ? { friendly_name: name } : {}) } }).kind;
  for (const [id, name] of [['binary_sensor.pool_weather_raining', 'Pool Wetter Regen'], ['binary_sensor.regensensor', 'Regensensor'], ['binary_sensor.s', 'Niederschlag Garten'], ['binary_sensor.rain_sensor']])
    assert.equal(kind(id, name), 'measure', id);
  for (const [id, name] of [['binary_sensor.cellar_leak', 'Wassermelder Keller'], ['binary_sensor.kitchen_moisture', 'Küche Wasser'], ['binary_sensor.s', 'Rain shower leak'], ['binary_sensor.s', 'Regenwassertank']])
    assert.equal(kind(id, name), 'alarm-sensor', name);
  assert.equal(classify('binary_sensor.s', null, { state: 'on', attributes: { device_class: 'smoke', friendly_name: 'Regal' } }).kind, 'alarm-sensor');
});
