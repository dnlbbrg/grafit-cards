// Low batteries: one list for the attention line, the sheet, the house glance and the System view.
// Run: node --test tests/battery.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const HOUSES = ['sensors', 'family'];
const S = loadSrc(['00-util', '02-config', '03-i18n', '06-glyphs', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`), '11-registry', '12-classify',
  '13-household', '17-reorder', '40-key', '15-attention', '15b-battery', '16-sentence'],
['HouseWorld', 'buildPlan', 'planCfgOf', 'lowBatteries', 'batteryIds', 'batteryName', 'batterySkip', 'batteryType', 'batteryListHtml', 'batteryValue', 'batteryLevel', 'BATTERY_LOW_PCT', 'attentionItems', 'attentionLine', 't', 'plural'],
stubContext());
const NOW = new Date('2026-11-24T10:00:00Z');
const NOEXTRAS = { labels: null, energy: null, display: null, degraded: [] };
const js = v => JSON.parse(JSON.stringify(v));
const nb = s => s.replace(/[  ]/g, ' ');

// a small world: [id, state, attributes, registry fields]
function mk(states, { devices = [], areas = [{ id: 'a1', name: 'Keller' }, { id: 'a2', name: 'Flur' }] } = {}) {
  const hass = { states: {}, entities: {}, devices: {}, areas: {}, config: {} };
  for (const [id, state, attributes = {}, reg = {}] of states) {
    hass.states[id] = { entity_id: id, state, attributes, last_changed: '2026-11-24T08:00:00Z' };
    hass.entities[id] = { entity_id: id, device_id: reg.device_id ?? null, area_id: reg.area_id ?? null, labels: reg.labels || [], hidden: !!reg.hidden,
      entity_category: null, name: reg.name ?? null, icon: null, platform: reg.platform || 'test' };
  }
  for (const d of devices) hass.devices[d.id] = { id: d.id, area_id: d.area_id ?? null, name: d.name, name_by_user: d.name_by_user ?? null, labels: [] };
  for (const a of areas) hass.areas[a.id] = { area_id: a.id, name: a.name, floor_id: null, icon: null, labels: [] };
  return hass;
}
const lamp = (n, area) => [`light.l${n}`, 'off', { friendly_name: `l${n}`, supported_color_modes: ['brightness'] }, { area_id: area }];
const base = () => [lamp(1, 'a1'), lamp(2, 'a1'), lamp(3, 'a1'), lamp(4, 'a2'), lamp(5, 'a2'), lamp(6, 'a2')];
const bat = (id, state, name, reg = {}, extra = {}) => [id, state, { device_class: 'battery', friendly_name: name, unit_of_measurement: '%', ...extra }, { area_id: 'a1', ...reg }];
const planOf = (hass, cfg = {}, extras = NOEXTRAS) => S.buildPlan(hass, extras, cfg, NOW);
const listOf = (states, opt, cfg) => { const hass = mk([...base(), ...states], opt); return S.lowBatteries(planOf(hass, cfg), hass, 'de'); };
const idsOf = (states, opt, cfg) => js(listOf(states, opt, cfg).map(b => b.id));

const sensors = () => { const hass = new S.HouseWorld('sensors', { now: NOW }).hass; return { hass, plan: planOf(hass, {}, { ...NOEXTRAS, energy: null }) }; };

test('sensors world: weakest first with readable names, rooms and values', () => {
  const { hass, plan } = sensors(), list = S.lowBatteries(plan, hass, 'de');
  assert.deepEqual(js(list.map(b => b.id)), ['binary_sensor.living_smoke_battery', 'sensor.pusher_battery', 'sensor.office_motion_battery', 'sensor.cellar_battery', 'sensor.cellar_window_battery']);
  assert.deepEqual(js(list.map(b => b.name)), ['Rauchmelder', 'Tastendrücker', 'Bewegungsmelder', 'Sensorbox', 'Fensterkontakt']);
  assert.deepEqual(js(list.map(b => b.area)), ['Wohnzimmer', 'Arbeitszimmer', 'Arbeitszimmer', 'Keller', 'Keller']);
  assert.deepEqual(js(list.map(b => nb(S.batteryValue(b, 'de')))), ['schwach', '3 %', '6 %', '8 %', '12 %']);
  assert.deepEqual(js(list.map(b => b.type)), ['', 'CR2', '', 'CR2032', '']);
  assert.equal(S.batteryValue(list[0], 'en'), 'low');
  assert.ok(!list.some(b => b.id === 'sensor.office_door_battery'), 'exactly 15 is not low');
});

test('threshold: strictly below 15, numeric 0..100 only', () => {
  const low = v => idsOf([bat('sensor.b1', v, 'B')]).length === 1;
  for (const v of ['14.9', '0', '9']) assert.ok(low(v), v);
  for (const v of ['15', '15.0', '-1', '101', 'unavailable', 'unknown', '', 'abc']) assert.ok(!low(v), v);
  assert.equal(S.BATTERY_LOW_PCT, 15);
  assert.deepEqual(idsOf([bat('binary_sensor.b2', 'off', 'B')]), []);
  assert.deepEqual(idsOf([bat('binary_sensor.b2', 'unavailable', 'B')]), []);
  assert.deepEqual(idsOf([['sensor.temp5', '5', { friendly_name: 'T', device_class: 'temperature' }, { area_id: 'a1' }]]), [], 'only battery readings');
  assert.deepEqual(idsOf([bat('binary_sensor.b2', 'on', 'B')]), ['binary_sensor.b2']);
});

test('order: weakest first, equal levels by name, a binary one counts as 0', () => {
  assert.deepEqual(idsOf([bat('sensor.b_a', '14', 'A'), bat('sensor.b_b', '9', 'B'), bat('binary_sensor.b_c', 'on', 'C'), bat('sensor.b_d', '3', 'D'), bat('sensor.b_e', '9', 'A2')]),
    ['binary_sensor.b_c', 'sensor.b_d', 'sensor.b_e', 'sensor.b_b', 'sensor.b_a']);
});

test('names: battery words of both languages and the area word go, a configured name stays, the id words are the last resort', () => {
  const name = (friendly, opt = {}, id = 'sensor.b1', cfg, reg) => {
    const hass = mk([...base(), bat(id, '5', friendly, reg)], opt);
    const plan = planOf(hass, cfg);
    return S.lowBatteries(plan, hass, 'de')[0].name;
  };
  assert.equal(name('Haustür Batterie'), 'Haustür');
  assert.equal(name('Batterie Fensterkontakt Keller'), 'Fensterkontakt');
  assert.equal(name('Front door battery level'), 'Front door');
  assert.equal(name('Smoke detector Flur battery low', {}, 'sensor.b1', undefined, { area_id: 'a2' }), 'Smoke detector');
  assert.equal(name('Batterie', { devices: [{ id: 'd1', area_id: 'a1', name: 'Fernbedienung' }] }, 'sensor.b1', undefined, { device_id: 'd1' }), 'Fernbedienung');
  assert.equal(name('Batterie', {}, 'sensor.battery'), 'Batterie');
  assert.equal(name('Batterie+', {}, 'sensor.battery_plus'), 'Batterie');
  assert.equal(name(undefined, {}, 'sensor.kitchen_door_battery'), 'Kitchen door');
  assert.equal(name('Batteriespeicher Garage'), 'Batteriespeicher Garage');
  for (const b of listOf([bat('sensor.b1', '5', undefined), bat('binary_sensor.b2', 'on', undefined)])) assert.ok(!/sensor\./.test(b.name), b.name);
});

test('names: a configured name is kept verbatim', () => {
  const hass = mk([...base(), bat('sensor.b1', '5', 'Haustür Batterie')]);
  const plan = planOf(hass);
  plan.entities['sensor.b1'].cfg = { name: 'Batterie Keller' };
  assert.equal(S.lowBatteries(plan, hass, 'de')[0].name, 'Batterie Keller');
});

test('area: a merged area gets the room name, no area gives an empty room', () => {
  const hass = mk([...base(), bat('sensor.b1', '5', 'X', { area_id: 'a2' }), bat('sensor.b2', '6', 'Y', { area_id: null })]);
  const plan = planOf(hass);
  assert.equal(S.lowBatteries(plan, hass, 'de').find(b => b.id === 'sensor.b2').area, '');
  assert.equal(S.lowBatteries(plan, hass, 'de').find(b => b.id === 'sensor.b1').area, 'Flur');
  const merged = js(plan);
  merged.rooms = { a1: { name: 'Untergeschoss', merged: ['a1', 'a2'] } };
  merged.entities['sensor.b1'].area_id = 'a2';
  assert.equal(S.lowBatteries(merged, hass, 'de').find(b => b.id === 'sensor.b1').area, 'Untergeschoss');
});

test('exclusions: house storage gauge, mobile_app and hidden entities are no battery to change', () => {
  const states = [bat('sensor.house_soc', '10', 'Soc'), bat('sensor.pixel', '5', 'Pixel', { platform: 'mobile_app' }), bat('sensor.hidden_b', '5', 'Hid', { labels: ['grafit_hide'] }), bat('sensor.real', '7', 'Real')];
  const energy = { home: null, grid: null, invGrid: false, solar: [], solarTotal: null, battery: null, invBatt: false, soc: 'sensor.house_soc', batteries: [] };
  assert.deepEqual(idsOf(states, undefined, { energy }), ['sensor.real']);
  const gauge = { ...energy, soc: null, batteries: [{ id: 'sensor.house_soc' }] };
  assert.deepEqual(idsOf(states, undefined, { energy: gauge }), ['sensor.real']);
  assert.equal(S.batteryIds(null, null).length, 0);
});

test('list html: names are escaped, every row is a button that opens more-info, empty says so', () => {
  const ctx = { lng: 'de', t: (k, v) => S.t(k, v, 'de') };
  const html = S.batteryListHtml(ctx, [{ id: 'sensor.x', name: '<b>Tür</b>', area: 'Flur', level: 5, binary: false }]);
  assert.ok(!html.includes('<b>'));
  assert.match(html, /<button type="button" class="bt-row" data-a="sheet-more" data-p="sensor\.x"/);
  assert.match(html, /aria-label="&lt;b&gt;Tür&lt;\/b&gt;, Flur, 5 %"/);
  assert.equal(S.batteryListHtml(ctx, []), '<p class="bt-empty">Keine Batterie ist schwach.</p>');
});

test('agreement: the line, the plan and the list count the same; a binary battery raises the line', () => {
  const { hass, plan } = sensors();
  const items = S.attentionItems(plan, hass, NOW, { phase: 'day', screen: 'ha' }).filter(i => i.kind === 'battery_low');
  assert.equal(items.length, 1);
  assert.equal(items[0].n, 5);
  assert.equal(items[0].n, S.lowBatteries(plan, hass, 'de').length);
  for (const b of S.lowBatteries(plan, hass, 'de')) assert.ok(plan.system.lowBattery.includes(b.id), b.id);
  assert.equal(nb(S.attentionLine('de', js(items)).text), '5 Batterien schwach.');
  const one = mk([...base(), bat('binary_sensor.smoke', 'on', 'Rauchmelder Batterie')]);
  const p1 = planOf(one);
  const line = S.attentionLine('de', S.attentionItems(p1, one, NOW, { phase: 'day', screen: 'ha' }));
  assert.equal(line.text, 'Batterie schwach: Rauchmelder.');
  assert.equal(S.attentionLine('en', S.attentionItems(p1, one, NOW, { phase: 'day', screen: 'ha' })).text, 'Battery low: Rauchmelder.');
});

test('live: a replaced battery leaves the list while the cached plan still holds it', () => {
  const { hass, plan } = sensors();
  const next = { ...hass, states: { ...hass.states, 'sensor.office_motion_battery': { ...hass.states['sensor.office_motion_battery'], state: '80' } } };
  assert.ok(plan.system.lowBattery.includes('sensor.office_motion_battery'));
  assert.deepEqual(js(S.lowBatteries(plan, next, 'de').map(b => b.id)), ['binary_sensor.living_smoke_battery', 'sensor.pusher_battery', 'sensor.cellar_battery', 'sensor.cellar_window_battery']);
});

// ---- round 2: one row per device, battery type, storage excluded, clean names ----
const dev = (id, name, extra = {}) => ({ id, area_id: 'a1', name, ...extra });
const notes = (type, extra = {}) => ({ battery_type: type, battery_quantity: 1, battery_type_and_quantity: type, ...extra });
const idsAt = (states, opt) => idsOf(states, opt);

test('one row per device: own sensor, Battery Notes sensor and low binary make one row', () => {
  const list = listOf([bat('sensor.x_battery', '0', 'X Batterie', { device_id: 'd1', platform: 'switchbot' }),
    bat('sensor.x_battery_plus', '0', 'X Batterie+', { device_id: 'd1', platform: 'battery_notes' }, notes('CR2')),
    bat('binary_sensor.x_battery_plus_low', 'on', 'X fast leer', { device_id: 'd1', platform: 'battery_notes' })], { devices: [dev('d1', 'Bot')] });
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'sensor.x_battery');
  assert.equal(list[0].ids.length, 3);
  assert.equal(list[0].level, 0);
  assert.equal(list[0].binary, false);
  assert.equal(list[0].name, 'Bot');
  assert.equal(list[0].type, 'CR2');
});

test('grouping without a registry device: a known attribute device_id joins, an unknown one stays alone', () => {
  const own = bat('sensor.x_battery', '4', 'X', { device_id: 'd1' });
  const opt = { devices: [dev('d1', 'Bot')] };
  assert.equal(listOf([own, bat('sensor.x_plus', '4', 'X+', { platform: 'battery_notes' }, { device_id: 'd1' })], opt).length, 1);
  assert.equal(listOf([own, bat('sensor.x_plus', '4', 'X+', { platform: 'battery_notes' }, { device_id: 'nope' })], opt).length, 2);
});

test('source_entity_id grouping: a twin of an entity without a device is one row', () => {
  const list = listOf([bat('sensor.remote_battery', '5', 'Remote'), bat('sensor.remote_battery_plus', '5', 'Remote+', { platform: 'battery_notes' }, { source_entity_id: 'sensor.remote_battery' })]);
  assert.equal(list.length, 1);
});

test('only Battery Notes has a reading: its sensor opens', () => {
  const list = listOf([bat('sensor.x_battery', 'unavailable', 'X', { device_id: 'd1' }), bat('sensor.x_battery_plus', '5', 'X+', { device_id: 'd1', platform: 'battery_notes' })], { devices: [dev('d1', 'Bot')] });
  assert.deepEqual(js(list.map(b => b.id)), ['sensor.x_battery_plus']);
});

test('numeric decides over a binary; the weakest numeric opens', () => {
  const opt = { devices: [dev('d1', 'Bot')] }, d = { device_id: 'd1' };
  assert.equal(listOf([bat('sensor.a', '80', 'A', d), bat('binary_sensor.a_low', 'on', 'A', d)], opt).length, 0);
  const only = listOf([bat('binary_sensor.a_low', 'on', 'A', d)], opt);
  assert.equal(only.length, 1);
  assert.equal(only[0].binary, true);
  assert.equal(S.batteryValue(only[0], 'de'), 'schwach');
  assert.equal(S.batteryValue(only[0], 'en'), 'low');
  const two = listOf([bat('sensor.a', '12', 'A', d), bat('sensor.b', '9', 'B', d)], opt);
  assert.equal(two[0].level, 9);
  assert.equal(two[0].id, 'sensor.b');
});

test('batteryType: quantity text, normalised multiplier, length limit', () => {
  const ty = a => S.batteryType({ states: { x: { attributes: a } } }, ['x']);
  assert.equal(ty({ battery_type_and_quantity: 'CR2032', battery_type: 'AAA', battery_quantity: 2 }), 'CR2032');
  assert.equal(ty({ battery_type: 'AAA', battery_quantity: 2 }), '2× AAA');
  assert.equal(ty({ battery_type_and_quantity: '2x AAA' }), '2× AAA');
  assert.equal(ty({ battery_type: 'AAA', battery_quantity: 1 }), 'AAA');
  assert.equal(ty({}), '');
  assert.equal(ty({ battery_type: 'x'.repeat(25) }), '');
});

// each storage shape in its own world: [id, friendly, registry, extra states]
const STORE = [
  ['sensor.station_soc', 'Station', {}],
  ['sensor.x_soc_evcc', 'X', {}],
  ['sensor.s1', 'Speicher Ladezustand', {}],
  ['sensor.s2', 'Akku Energiezustand', {}],
  ['sensor.s3', 'Pack state of charge', {}],
  ['sensor.speicher_summe', 'Speicher Summe SoC', {}],
  ['sensor.evcc_battery_soc', '[evcc] Batterie Ladezustand', { platform: 'evcc_intg' }],
  ['sensor.s4', 'Batterie', { platform: 'evcc_intg' }],
  ['sensor.s5', 'Batterie', { device_id: 'd1' }, [['sensor.p', '0', { device_class: 'power', unit_of_measurement: 'W' }, { device_id: 'd1' }]]],
  ['sensor.s6', 'Batterie', { device_id: 'd1' }, [['sensor.p', '0', { unit_of_measurement: 'kWh' }, { device_id: 'd1' }]]],
  ['sensor.s7', 'Batterie', { device_id: 'd1' }, [bat('sensor.s7_soc', '5', 'Plain', { device_id: 'd1' })]],
];
test('storage excluded: state of charge words, evcc and devices that also report power or energy', () => {
  for (const [id, name, reg, more = []] of STORE) {
    const hass = mk([...base(), bat(id, '5', name, reg), ...more], { devices: [dev('d1', 'Gerät')] });
    assert.ok([id, ...more.map(m => m[0])].some(x => S.batterySkip(hass, x, null)), id);
    assert.deepEqual(js(S.lowBatteries(planOf(hass), hass, 'de')), [], id);
  }
});

test('never excluded: plain sensors named battery, also with voltage and no storage word', () => {
  const d = { device_id: 'd1' };
  const world = [
    ['sensor.t', '21', { device_class: 'temperature', unit_of_measurement: '°C' }, d], ['sensor.h', '40', { device_class: 'humidity', unit_of_measurement: '%' }, d],
    ['sensor.v', '3', { device_class: 'voltage', unit_of_measurement: 'V' }, d], bat('sensor.t_battery', '5', 'Klimafühler Batterie', d)];
  for (const [states, id] of [[world, 'sensor.t_battery'], [[bat('sensor.sockel_battery', '5', 'Sockel Batterie')], 'sensor.sockel_battery'],
    [[bat('sensor.remote', '5', 'Fernbedienung Akku')], 'sensor.remote'], [[bat('sensor.garage', '5', 'Batteriespeicher Garage')], 'sensor.garage']]) {
    const hass = mk([...base(), ...states], { devices: [dev('d1', 'Gerät')] });
    assert.ok(!S.batterySkip(hass, id, null), id);
    assert.deepEqual(js(S.lowBatteries(planOf(hass), hass, 'de').map(b => b.id)), [id], id);
  }
});

test('names: plus, status words, tags and serials go; a device name beats the friendly name', () => {
  const nm = (friendly, o = {}, id = 'sensor.b1', reg = {}) => listOf([bat(id, '5', friendly, reg)], o)[0].name;
  assert.equal(nm('Bot +'), 'Bot');
  assert.equal(nm('Bot fast leer'), 'Bot');
  assert.equal(nm('Gerät Batterie+'), 'Gerät');
  assert.equal(nm('Turmlüfter mit Fernbedienung 3C'), 'Turmlüfter mit Fernbedienung 3C');
  assert.equal(nm('Kinderzimmer2 Batterie'), 'Kinderzimmer2');
  assert.equal(nm('[tag] Haustür'), 'Haustür');
  assert.equal(nm('Front door battery low'), 'Front door');
  assert.equal(nm('Speicher K7Q20250001XY Batterie'), 'Speicher');
  const withDev = (d, reg = { device_id: 'd1' }) => nm('Friendly Batterie', { devices: [d] }, 'sensor.b1', reg);
  assert.equal(withDev({ ...dev('d1', 'Gerätename'), name_by_user: 'Mein Name' }), 'Mein Name');
  assert.equal(withDev(dev('d1', 'Speicher K7Q20250001XY')), 'Speicher');
  const hass = mk([...base(), bat('sensor.b1', '5', 'X', { device_id: 'd1', platform: 'battery_notes' })], { devices: [dev('d1', 'Gerät')] });
  const plan = planOf(hass);
  plan.entities['sensor.b1'].cfg = { name: 'Eigener Name' };
  assert.equal(S.lowBatteries(plan, hass, 'de')[0].name, 'Eigener Name');
  for (const b of listOf([bat('sensor.battery_plus', '5', 'Batterie+'), bat('sensor.c', '4', '[evcc] Batterie'), bat('sensor.d', '3', 'Bot fast leer')]))
    assert.ok(b.name && !/[+[]|fast leer|sensor\./.test(b.name), b.name);
});

test('real house shapes with invented names: four devices, no twins, no storage', () => {
  const D = id => ({ device_id: id }), n = 'battery_notes';
  const states = [
    bat('sensor.schalterbot_batterie', '0', 'Schalterbot', { ...D('d1'), platform: 'switchbot' }),
    bat('sensor.schalterbot_battery_plus', '0', 'Schalterbot +', { ...D('d1'), platform: n }, notes('CR2')),
    bat('binary_sensor.schalterbot_battery_plus_low', 'on', 'Schalterbot fast leer', { ...D('d1'), platform: n }),
    bat('sensor.funktaster_batterie', '0', 'Funktaster', D('d2')),
    bat('sensor.turmluefter_3c_batterie', '0', 'Turmlüfter mit Fernbedienung 3C', D('d3')),
    ['sensor.temp', '20', { device_class: 'temperature', unit_of_measurement: '°C' }, D('d4')], ['sensor.volt', '3', { device_class: 'voltage', unit_of_measurement: 'V' }, D('d4')],
    bat('sensor.klimafuehler_battery', '0', 'Klimafühler', D('d4')),
    bat('sensor.klimafuehler_battery_plus', '0', 'Klimafühler +', { ...D('d4'), platform: n }, notes('CR2032', { battery_low: true })),
    bat('binary_sensor.klimafuehler_battery_plus_low', 'on', 'Klimafühler fast leer', { ...D('d4'), platform: n }),
    bat('sensor.gartenkraftwerk_soc_evcc', '4', 'Gartenkraftwerk SoC EVCC', D('d5')),
    bat('sensor.speicher_average_soc', '5', 'Speicher Average SOC', D('d6')), ['sensor.speicher_out', '0', { device_class: 'power', unit_of_measurement: 'W' }, D('d6')],
    bat('sensor.speicher_pro_master_soc', '9', 'Speicher Pro Pack SoC', D('d7')), bat('sensor.speicher_pro_battery', '6', 'Speicher Pro Batterie', D('d7')),
    ['sensor.speicher_in', '0', { device_class: 'power', unit_of_measurement: 'W' }, D('d7')],
    bat('sensor.taster_2_battery', '16', 'Taster 2', D('d8')), bat('sensor.taster_2_battery_plus', '16', 'Taster 2 +', { ...D('d8'), platform: n }),
    bat('sensor.evcc_battery_soc', '7.06', '[evcc] Batterie Ladezustand', { platform: 'evcc_intg' }),
    bat('sensor.speicher_summe_soc', '7.1', 'Speicher Summe SoC', { platform: 'template' }),
    bat('sensor.phone', '5', 'Telefon', { platform: 'mobile_app' }),
  ];
  const names = ['Schalterbot', 'Funktaster', 'Turmlüfter mit Fernbedienung 3C', 'Klimafühler', 'Gartenkraftwerk', 'Speicher K7Q20250001XY', 'Speicher Pro', 'Taster 2'];
  const hass = mk([...base(), ...states], { devices: names.map((x, i) => dev(`d${i + 1}`, x)) });
  const plan = planOf(hass), list = S.lowBatteries(plan, hass, 'de');
  assert.deepEqual(js(list.map(b => b.name)), ['Funktaster', 'Klimafühler', 'Schalterbot', 'Turmlüfter mit Fernbedienung 3C']);
  assert.deepEqual(js(list.map(b => b.id)), ['sensor.funktaster_batterie', 'sensor.klimafuehler_battery', 'sensor.schalterbot_batterie', 'sensor.turmluefter_3c_batterie']);
  assert.deepEqual(js(list.map(b => b.type)), ['', 'CR2032', 'CR2', '']);
  const items = S.attentionItems(plan, hass, NOW, { phase: 'day', screen: 'ha' });
  assert.equal(nb(S.attentionLine('de', items).text), '4 Batterien schwach.');
});

test('list html: the type renders quiet, escaped and spoken; no area and no type means no second line', () => {
  const ctx = { lng: 'de', t: (k, v) => S.t(k, v, 'de') };
  const html = S.batteryListHtml(ctx, [{ id: 'sensor.x', name: 'Tür', area: 'Flur', level: 5, binary: false, type: 'CR2032<' }]);
  assert.match(html, /<span class="bt-ty">CR2032&lt;<\/span>/);
  assert.match(nb(html), /aria-label="Tür, Flur, 5 %, Batterie: CR2032&lt;"/);
  assert.ok(!S.batteryListHtml(ctx, [{ id: 'sensor.x', name: 'Tür', area: '', level: 5, binary: false, type: '' }]).includes('bt-s'));
});
