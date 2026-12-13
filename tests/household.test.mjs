// Household plan (contracts §7, spec §8 G1 to G17): rules on small worlds, a snapshot per demo household, speed on estate.
// Run: node --test tests/household.test.mjs   (UPDATE_SNAPSHOTS=1 rewrites tests/fixtures/household/*.json)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { loadSrc, stubContext } from './lib/load.mjs';

const HOUSES = ['empty', 'studio', 'flat', 'family', 'estate', 'noareas', 'messy', 'us', 'v1', 'sensors'];
const { HouseWorld, buildPlan, planCfgOf, registryKey, stableKey, missingKeys } = loadSrc(
  ['00-util', '02-config', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`), '11-registry', '12-classify', '13-household', '17-reorder'],
  ['HouseWorld', 'buildPlan', 'planCfgOf', 'registryKey', 'stableKey', 'missingKeys'], stubContext());

const NOW = new Date('2026-11-24T10:00:00Z');
const NOEXTRAS = { labels: null, energy: null, display: null, degraded: [] };
// anything built in the vm context has another realm's prototypes: compare through JSON
const js = v => JSON.parse(JSON.stringify(v));
const sorted = v => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v);
const plan = (hass, cfg = {}, extras = NOEXTRAS) => js(buildPlan(hass, extras, cfg, NOW));

// a small world: states [id, state, attributes, regFields], registries as the short form of contract 5.1
function mk({ states = [], devices = [], areas = [], floors = null, config = {} } = {}) {
  const hass = { states: {}, entities: {}, devices: {}, areas: {}, config };
  for (const [id, state, attributes = {}, reg = {}] of states) {
    hass.states[id] = { entity_id: id, state, attributes, last_changed: reg.last_changed || '2026-11-24T08:00:00Z' };
    hass.entities[id] = { entity_id: id, device_id: reg.device_id ?? null, area_id: reg.area_id ?? null, labels: reg.labels || [], hidden: !!reg.hidden,
      entity_category: reg.entity_category ?? null, name: reg.name ?? null, icon: null, platform: reg.platform || 'test' };
  }
  for (const d of devices) hass.devices[d.id] = { id: d.id, area_id: d.area_id ?? null, name: d.name, name_by_user: null, labels: [] };
  for (const a of areas) hass.areas[a.id] = { area_id: a.id, name: a.name, floor_id: a.floor ?? null, icon: null, labels: [],
    ...(a.temp !== undefined && { temperature_entity_id: a.temp }), ...(a.hum !== undefined && { humidity_entity_id: a.hum }) };
  if (floors) { hass.floors = {}; for (const f of floors) hass.floors[f.id] = { floor_id: f.id, name: f.name, level: f.level }; }
  return hass;
}
const L = (id, state = 'on', area = 'a1', extra = {}) => [id, state, { friendly_name: id.split('.')[1], supported_color_modes: ['brightness'], ...extra.attrs }, { area_id: area, ...extra }];
const A = (...ids) => ids.map(id => ({ id, name: id.toUpperCase() }));
// two rooms of lights so the world is not synthetic; `more` adds lights so the world is no longer tier tiny (which has only Home)
const more = () => [4, 5, 6, 7, 8, 9].map(i => L(`light.n${i}`, 'off', 'a1'));
const base = () => [L('light.l1', 'on', 'a1'), L('light.l2', 'off', 'a1'), L('light.l3', 'off', 'a1'), L('light.m1', 'on', 'a2'), L('light.m2', 'on', 'a2'), L('light.m3', 'on', 'a2')];

// ---------- planCfgOf ----------
test('planCfgOf: empty and odd input give the auto config', () => {
  const auto = js(planCfgOf({}));
  assert.deepEqual(auto, { include: { ids: [], areas: [], labels: [] }, exclude: { ids: [], areas: [], labels: [] }, favorites: [], switches: 'auto', cameras: false,
    areas: { order: [], hide: [], merge: [] }, night: { scene: null, checks: 'auto' }, phases: { entity: null, night_entity: null, times: { morning: null, day: null, evening: null, night: null } },
    wall: { view: true, area: null }, views: { hide: [], order: [], fold: true }, layout: { keys: {}, favorites: [], flow: false }, favoritesAuto: true, energyKeys: null });
  assert.deepEqual(js(planCfgOf(null)), auto);
  assert.deepEqual(js(planCfgOf('x')), auto);
});

test('planCfgOf: strategy config parts, idempotent', () => {
  const cfg = planCfgOf({ include: { ids: ['light.a'], areas: ['x'], labels: [] }, favorites: [{ id: 'scene.s', name: 'S', icon: null, tap: null, hold: null, confirm: null }, 'script.t'],
    switches: 'outlets', cameras: false, areas: { order: ['b', 'a'], hide: ['c'], merge: [{ into: 'a', from: ['d'] }] },
    night: { scene: 'script.night', checks: ['lock.front'] }, phases: { entity: 'sensor.p', times: { morning: '06:30', night: '22:15:00' }, night_entity: 'input_boolean.n' },
    wall: { view: false, area: 'a' }, views: { hide: ['energy'], order: ['media'] } });
  const c = js(cfg);
  assert.deepEqual(c.favorites.map(f => f.id), ['scene.s', 'script.t']);
  assert.equal(c.switches, 'outlets'); assert.equal(c.cameras, false);
  assert.deepEqual(c.night, { scene: 'script.night', checks: ['lock.front'] });
  assert.deepEqual(c.phases.times, { morning: 390, day: null, evening: null, night: 1335 });
  assert.deepEqual(c.wall, { view: false, area: 'a' });
  assert.deepEqual(js(planCfgOf(c)), c);
});

test('planCfgOf: a v1 card config (phase times in minutes, media favourites, scene object) maps', () => {
  const c = js(planCfgOf({ phaseEntity: 'sensor.p', phaseTimes: { morgen: 330, tag: 600, abend: 1020, nacht: 1380 }, nightEntity: 'binary_sensor.n',
    favorites: [{ i: 0, name: 'Radio', meta: '', kind: 'radio' }], night: { scene: { id: 'script.gn', domain: 'script' }, checks: [] },
    energy: { home: 'sensor.h', grid: null, invGrid: false, solar: [], solarTotal: null, battery: null, invBatt: false, soc: null, batteries: [] },
    views: ['rooms'] }));
  assert.deepEqual(c.phases, { entity: 'sensor.p', night_entity: 'binary_sensor.n', times: { morning: 330, day: 600, evening: 1020, night: 1380 } });
  assert.deepEqual(c.favorites, []);
  assert.deepEqual(c.night, { scene: 'script.gn', checks: 'auto' });
  assert.equal(c.energyKeys.home, 'sensor.h');
  assert.deepEqual(c.views, { hide: [], order: [], fold: true }, 'a card views list is the wall tabs, not the plan views');
});

// ---------- the households ----------
const snapshotPath = id => new URL(`./fixtures/household/${id}.json`, import.meta.url);
const digest = p => {
  const text = JSON.stringify(sorted(p));
  return { sha256: createHash('sha256').update(text).digest('hex'), bytes: text.length, tier: p.tier, synthetic: p.synthetic, controllable: p.controllable,
    counts: p.counts, roomOrder: p.roomOrder, views: p.views.map(v => v.id), home: p.home, hiddenByReason: p.hidden.reduce((m, h) => ({ ...m, [h.reason]: (m[h.reason] || 0) + 1 }), {}), system: p.system };
};
for (const id of HOUSES) {
  test(`snapshot: ${id}`, async () => {
    const world = new HouseWorld(id, { now: NOW });
    const extras = { labels: await world.hass.callWS({ type: 'config/label_registry/list' }), degraded: [],
      energy: await world.hass.callWS({ type: 'energy/get_prefs' }).catch(() => null), display: null };
    const p = js(buildPlan(world.hass, extras, {}, NOW));
    // estate has thousands of entities: its snapshot is the digest of the whole plan plus the parts a person reads
    const snap = JSON.stringify(sorted(id === 'estate' ? digest(p) : p), null, 1) + '\n';
    if (process.env.UPDATE_SNAPSHOTS) writeFileSync(snapshotPath(id), snap);
    assert.equal(snap, readFileSync(snapshotPath(id), 'utf8'), `plan of ${id} changed (UPDATE_SNAPSHOTS=1 to accept)`);
  });
}

test('every household plan: arrays only, plain data, one reason per dropped entity, hidden sorted, key is the registry key', () => {
  const plain = (v, path) => {
    assert.ok(!(v instanceof Set) && !(v instanceof Map), `no Set or Map at ${path}`);
    if (Array.isArray(v)) v.forEach((x, i) => plain(x, `${path}[${i}]`));
    else if (v && typeof v === 'object') for (const k of Object.keys(v)) plain(v[k], `${path}.${k}`);
  };
  for (const id of HOUSES) {
    const hass = new HouseWorld(id, { now: NOW }).hass;
    const p = buildPlan(hass, NOEXTRAS, {}, NOW);
    plain(p, id);
    assert.equal(p.v, 2);
    assert.equal(p.key, registryKey(hass, 0, stableKey({})), id);
    const seen = new Set();
    for (const h of p.hidden) { assert.ok(!seen.has(h.entity_id), `${id}: ${h.entity_id} twice`); seen.add(h.entity_id); assert.ok(!(h.entity_id in p.entities), `${id}: ${h.entity_id} hidden and shown`); }
    const order = p.hidden.map(h => `${h.reason}|${h.entity_id}`);
    assert.deepEqual(order, order.slice().sort(), `${id}: hidden sorted by reason then id`);
    for (const r of Object.values(p.rooms)) for (const e of r.keys) assert.ok(p.entities[e], `${id}: room key ${e} is a plan entity`);
    for (const k of p.home.keys) assert.ok(p.entities[k.entity], `${id}: home key ${k.entity} is a plan entity`);
  }
});

test('buildPlan is pure: same plan twice, hass untouched', () => {
  const hass = new HouseWorld('family', { now: NOW }).hass;
  const before = JSON.stringify(hass.states) + JSON.stringify(hass.entities);
  const a = JSON.stringify(buildPlan(hass, NOEXTRAS, {}, NOW)), b = JSON.stringify(buildPlan(hass, NOEXTRAS, {}, NOW));
  assert.equal(a, b);
  assert.equal(JSON.stringify(hass.states) + JSON.stringify(hass.entities), before);
});

test('tiers: studio tiny, flat small, family and estate house', () => {
  const tier = id => buildPlan(new HouseWorld(id, { now: NOW }).hass, NOEXTRAS, {}, NOW).tier;
  assert.deepEqual(['studio', 'flat', 'family', 'estate'].map(tier), ['tiny', 'small', 'house', 'house']);
});

test('tiny has only Home (and the wall subview); small and house add the topic views', () => {
  const ids = id => js(buildPlan(new HouseWorld(id, { now: NOW }).hass, NOEXTRAS, {}, NOW).views.map(v => v.id));
  assert.deepEqual(ids('studio'), ['home', 'wall']);
  assert.ok(ids('flat').includes('rooms') && ids('flat').includes('climate') && ids('flat').includes('agenda'));
});

test('estate: config, diagnostic and hidden entities carry their reasons; 25 rooms in floor order; plan is small', () => {
  const p = buildPlan(new HouseWorld('estate', { now: NOW }).hass, NOEXTRAS, {}, NOW);
  const by = r => p.hidden.filter(h => h.reason === r).length;
  assert.ok(by('category') > 500 && by('ha_hidden') > 0 && by('switch_rule') > 200, JSON.stringify(Object.keys(p.hidden).length));
  assert.equal(p.counts.never, 240);       // 120 device_tracker + 120 update
  assert.equal(p.system.updates.length, 12);
  assert.equal(p.roomOrder.filter(r => r !== '_unassigned').length, 25);
  assert.deepEqual(js(p.floors.map(f => f.floor_id)).slice(0, 3), ['floor_1', 'floor_2', 'floor_0']);   // level 0, then positive, then negative
});

// ---------- G7 ----------
test('G7 sensors: nothing controllable, reading rooms, reading keys', () => {
  const hass = new HouseWorld('sensors', { now: NOW }).hass;
  const p = plan(hass, {}, { labels: [], degraded: [], display: null,
    energy: { energy_sources: [{ type: 'grid', flow_from: [{ stat_energy_from: 'sensor.grid_import' }] }, { type: 'solar', stat_energy_from: 'sensor.solar_yield' }], device_consumption: [] } });
  assert.equal(p.controllable, false);
  assert.ok(p.home.keys.length > 0 && p.home.keys.every(k => k.src === 'reading'));
  const rooms = Object.values(p.rooms);
  assert.ok(rooms.length >= 3 && rooms.every(r => r.reading && r.keys.length === 0));
  assert.deepEqual(p.rooms.living.temp, { entity: 'sensor.living_temperature', attr: null });
  assert.deepEqual(p.rooms.living.humidity, { entity: 'sensor.living_humidity', attr: null });
  assert.deepEqual(p.rooms.living.air, ['sensor.living_co2']);
  assert.deepEqual(p.home.persons.sort(), ['person.jonas', 'person.mia']);
  assert.ok(p.views.some(v => v.id === 'energy') && p.views.some(v => v.id === 'system'), 'Energie and Haus are generated as usual');
  assert.deepEqual([...p.system.lowBattery].sort(), ['binary_sensor.living_smoke_battery', 'binary_sensor.pusher_battery_plus_low', 'sensor.cellar_battery', 'sensor.cellar_battery_plus', 'sensor.cellar_window_battery', 'sensor.office_motion_battery', 'sensor.pusher_battery', 'sensor.pusher_battery_plus']);
  assert.equal(p.system.updates.length, 4);
  assert.equal(p.home.energy.src, 'prefs');
});

test('G7: areas with 2 or fewer entities and none controllable are no rooms, unless the whole house has none', () => {
  const states = [...base(), ['sensor.wc_t', '19', { device_class: 'temperature' }, { area_id: 'wc' }], ['sensor.wc_h', '50', { device_class: 'humidity' }, { area_id: 'wc' }]];
  const p = plan(mk({ states, areas: A('a1', 'a2', 'wc') }));
  assert.deepEqual(p.roomOrder, ['a1', 'a2']);
  const q = plan(mk({ states: [['sensor.t1', '19', { device_class: 'temperature' }, { area_id: 'x' }], ['sensor.t2', '19', { device_class: 'temperature' }, { area_id: 'y' }]], areas: A('x', 'y') }));
  assert.deepEqual(q.roomOrder, ['x', 'y']);
  assert.equal(q.controllable, false);
});

test('G7 synthetic: fewer than 2 rooms gives one room "home"; area-less entities join it', () => {
  const p = plan(new HouseWorld('noareas', { now: NOW }).hass);
  assert.equal(p.synthetic, true);
  assert.deepEqual(p.roomOrder, ['home']);
  assert.ok(p.rooms.home.keys.length > 10);
  assert.equal(p.views.some(v => v.id === 'rooms'), false);
  const s = plan(new HouseWorld('studio', { now: NOW }).hass);
  assert.equal(s.synthetic, true);
  assert.deepEqual(s.home.keys.map(k => k.src), ['lights_fallback', 'lights_fallback', 'lights_fallback']);
});

test('a house with several rooms puts area-less entities into _unassigned, last', () => {
  const p = plan(mk({ states: [...base(), L('light.loose', 'on', null)], areas: A('a1', 'a2') }));
  assert.deepEqual(p.roomOrder, ['a1', 'a2', '_unassigned']);
  assert.deepEqual(p.rooms._unassigned.keys, ['light.loose']);
  assert.equal(p.synthetic, false);
});

// ---------- D9, D10, G4 ----------
const sw = (id, area = 'a1', dc) => [id, 'on', { friendly_name: id.split('.')[1], ...(dc ? { device_class: dc } : {}) }, { area_id: area }];
test('D9 switches: auto shows outlets and switches in switch-only areas; all shows every switch; outlets only outlets', () => {
  const states = [...base(), sw('switch.relay1', 'a1'), sw('switch.plug1', 'a1', 'outlet'), sw('switch.pump', 'a3')];
  const hass = mk({ states, areas: A('a1', 'a2', 'a3') });
  const shown = cfg => Object.keys(plan(hass, cfg).entities).filter(id => id.startsWith('switch.')).sort();
  assert.deepEqual(shown({}), ['switch.plug1', 'switch.pump']);
  assert.deepEqual(shown({ switches: 'all' }), ['switch.plug1', 'switch.pump', 'switch.relay1']);
  assert.deepEqual(shown({ switches: 'outlets' }), ['switch.plug1']);
  const hidden = plan(hass, {}).hidden;
  assert.deepEqual(hidden, [{ entity_id: 'switch.relay1', reason: 'switch_rule' }]);
  assert.deepEqual(plan(hass, { include: { ids: ['switch.relay1'], areas: [], labels: [] } }).hidden, []);
});

test('D10 cameras: cameras false hides them with camera_rule, include beats it', () => {
  const hass = mk({ states: [...base(), ...more(), ['camera.door', 'idle', {}, { area_id: 'a1' }]], areas: A('a1', 'a2') });
  assert.equal(plan(hass).entities['camera.door'], undefined);   // D2: off by default
  assert.deepEqual(plan(hass).hidden, [{ entity_id: 'camera.door', reason: 'camera_rule' }]);
  assert.ok(plan(hass, { cameras: true }).entities['camera.door']);
  assert.ok(plan(hass, { cameras: false, include: { ids: ['camera.door'], areas: [], labels: [] } }).entities['camera.door']);
  assert.ok(plan(hass, { cameras: true }).views.some(v => v.id === 'security'));
  assert.equal(plan(hass, { cameras: false }).views.some(v => v.id === 'security'), false);
});

test('G4 groups replace their members in the same area only', () => {
  const states = [...base(), L('light.grp', 'on', 'a1', { attrs: { entity_id: ['light.l1', 'light.l2', 'light.m1'] } })];
  const p = plan(mk({ states, areas: A('a1', 'a2') }));
  assert.deepEqual(p.hidden.filter(h => h.reason === 'group_member').map(h => h.entity_id), ['light.l1', 'light.l2']);
  assert.ok(p.entities['light.m1'], 'a member in another room stays');
  assert.equal(p.entities['light.grp'].rank, 1);
  assert.equal(p.rooms.a1.keys[0], 'light.grp');
  assert.deepEqual(plan(mk({ states, areas: A('a1', 'a2') }), { include: { ids: ['light.l1'], areas: [], labels: [] } }).hidden.map(h => h.entity_id), ['light.l2']);
});

test('G4 nested groups hide the members of the inner group too', () => {
  const states = [...base(), L('light.inner', 'on', 'a1', { attrs: { entity_id: ['light.l1'] } }), L('light.outer', 'on', 'a1', { attrs: { entity_id: ['light.inner', 'light.l2'] } })];
  const p = plan(mk({ states, areas: A('a1', 'a2') }));
  assert.deepEqual(p.hidden.map(h => h.entity_id).sort(), ['light.inner', 'light.l1', 'light.l2']);
});

test('G4 device dup: a switch named like the light of its device is dropped; other switches are not', () => {
  const states = [...base(), ['light.hall', 'on', { friendly_name: 'Hall lamp' }, { area_id: 'a1', device_id: 'd1' }], ['switch.hall_relay', 'on', { friendly_name: 'Hall lamp' }, { area_id: 'a1', device_id: 'd1' }]];
  const p = plan(mk({ states, areas: A('a1', 'a2'), devices: [{ id: 'd1', area_id: 'a1', name: 'Hall lamp' }] }), { switches: 'all' });
  assert.deepEqual(p.hidden, [{ entity_id: 'switch.hall_relay', reason: 'device_dup' }]);
});

test('G4 primary per device: the best kind wins, the other goes to its sheet', () => {
  const states = [...base(), ['light.fan_light', 'on', { friendly_name: 'Ceiling', supported_color_modes: ['onoff'] }, { area_id: 'a1', device_id: 'd2' }],
    ['fan.ceiling_fan', 'off', { friendly_name: 'Fan' }, { area_id: 'a1', device_id: 'd2' }]];
  const p = plan(mk({ states, areas: A('a1', 'a2'), devices: [{ id: 'd2', area_id: 'a1', name: 'Ceiling set' }] }));
  assert.equal(p.entities['light.fan_light'].secondaryOf, null);
  assert.equal(p.entities['fan.ceiling_fan'].secondaryOf, 'light.fan_light');
  assert.equal(p.rooms.a1.keys.includes('fan.ceiling_fan'), false);
  const named = plan(mk({ states, areas: A('a1', 'a2'), devices: [{ id: 'd2', area_id: 'a1', name: 'Fan' }] }));
  assert.equal(named.entities['light.fan_light'].secondaryOf, 'fan.ceiling_fan', 'name match with the device beats the kind order');
});

// ---------- G1 reasons ----------
test('hidden reasons: one each, first in the order of the contract, include beats all but restored', () => {
  const states = [...base(), L('light.h', 'on', 'a1', { hidden: true }), L('light.e', 'on', 'a1', { entity_category: 'config' }), L('light.x', 'on', 'a1', { labels: ['grafit_hide'] }),
    L('light.r', 'on', 'a1', { attrs: { restored: true } }), L('light.z', 'on', 'a3'), L('light.y', 'on', 'a1'), L('light.both', 'on', 'a1', { hidden: true, labels: ['grafit-hide'] })];
  const hass = mk({ states, areas: A('a1', 'a2', 'a3') });
  const p = plan(hass, { exclude: { ids: ['light.y'], areas: [], labels: [] }, areas: { hide: ['a3'], order: [], merge: [] } });
  const r = Object.fromEntries(p.hidden.map(h => [h.entity_id, h.reason]));
  assert.deepEqual(r, { 'light.h': 'ha_hidden', 'light.e': 'category', 'light.x': 'label', 'light.r': 'restored', 'light.z': 'area_hidden', 'light.y': 'exclude', 'light.both': 'ha_hidden' });
  assert.deepEqual(p.system.restored, ['light.r']);
  const inc = plan(hass, { include: { ids: ['light.h', 'light.r'], areas: [], labels: [] } });
  assert.ok(inc.entities['light.h']);
  assert.equal(inc.hidden.find(h => h.entity_id === 'light.r').reason, 'restored');
});

test('degraded passes through, unknown sources are dropped', () => {
  const p = plan(mk({ states: base(), areas: A('a1', 'a2') }), {}, { labels: null, energy: null, display: null, degraded: ['labels', 'energy', 'bogus'] });
  assert.deepEqual(p.degraded, ['labels', 'energy']);
  assert.deepEqual(plan(mk({ states: base(), areas: A('a1', 'a2') })).degraded, []);
});

test('provisional: classified while unavailable without a device class', () => {
  const p = plan(mk({ states: [...base(), ['sensor.s', 'unavailable', {}, { area_id: 'a1' }], ['cover.c', 'unavailable', {}, { area_id: 'a1' }]], areas: A('a1', 'a2') }));
  assert.deepEqual(p.provisional, ['sensor.s', 'cover.c']);
  assert.deepEqual(p.system.unavailableByIntegration, { test: 2 });
});

// ---------- G3, G5, G6 ----------
test('G3 order: floors by level (0, positive, negative), areas in HA order; areas.order overrides; merge folds small areas in', () => {
  const states = [L('light.a', 'on', 'cellar'), L('light.b', 'on', 'attic'), L('light.c', 'on', 'hall'), L('light.d', 'on', 'kitchen'), L('light.e', 'on', 'wc')];
  const hass = mk({ states, areas: [{ id: 'cellar', name: 'Cellar', floor: 'b' }, { id: 'attic', name: 'Attic', floor: 'u' }, { id: 'hall', name: 'Hall', floor: 'g' }, { id: 'kitchen', name: 'Kitchen', floor: 'g' }, { id: 'wc', name: 'WC', floor: 'g' }],
    floors: [{ id: 'b', name: 'Basement', level: -1 }, { id: 'u', name: 'Upper', level: 1 }, { id: 'g', name: 'Ground', level: 0 }] });
  const p = plan(hass);
  assert.deepEqual(p.roomOrder, ['hall', 'kitchen', 'wc', 'attic', 'cellar']);
  assert.deepEqual(p.floors.map(f => [f.floor_id, f.rooms]), [['g', ['hall', 'kitchen', 'wc']], ['u', ['attic']], ['b', ['cellar']]]);
  // a partial areas.order is read anchored (arrange spec 4.2): unlisted rooms keep their place next to their plan neighbour
  assert.deepEqual(plan(hass, { areas: { order: ['cellar', 'wc'], hide: [], merge: [] } }).roomOrder, ['hall', 'kitchen', 'cellar', 'wc', 'attic']);
  assert.deepEqual(plan(hass, { areas: { order: ['cellar', 'wc', 'hall', 'kitchen', 'attic'], hide: [], merge: [] } }).roomOrder, ['cellar', 'wc', 'hall', 'kitchen', 'attic']);
  const m = plan(hass, { areas: { order: [], hide: [], merge: [{ into: 'hall', from: ['wc'] }] } });
  assert.deepEqual(m.roomOrder, ['hall', 'kitchen', 'attic', 'cellar']);
  assert.deepEqual(m.rooms.hall.merged, ['wc']);
  assert.deepEqual(m.rooms.hall.keys, ['light.c', 'light.e']);
});

test('a house without floors has one floor with floor_id null', () => {
  const p = plan(mk({ states: base(), areas: A('a1', 'a2') }));
  assert.deepEqual(p.floors, [{ floor_id: null, name: '', level: null, rooms: ['a1', 'a2'] }]);
});

test('G5 key order: attention label, grafit_main, light groups, lights, covers, climate; primary and secondary split', () => {
  const states = [L('light.z', 'on', 'a1'), L('light.main', 'on', 'a1', { labels: ['grafit_main'] }), L('light.grp', 'on', 'a1', { attrs: { entity_id: ['light.q'] } }),
    ['cover.c', 'open', { device_class: 'blind' }, { area_id: 'a1' }], ['climate.t', 'heat', { current_temperature: 21 }, { area_id: 'a1' }],
    ['lock.door', 'locked', {}, { area_id: 'a1', labels: ['grafit_attention'] }], ['media_player.m', 'off', {}, { area_id: 'a1' }], ['fan.f', 'off', {}, { area_id: 'a1' }],
    L('light.o', 'on', 'a2'), L('light.o2', 'on', 'a2'), L('light.o3', 'on', 'a2')];
  const p = plan(mk({ states, areas: A('a1', 'a2') }));
  assert.deepEqual(p.rooms.a1.keys, ['lock.door', 'light.main', 'light.grp', 'light.z', 'cover.c', 'climate.t', 'media_player.m', 'fan.f']);
  assert.deepEqual(p.rooms.a1.primary, ['light.main', 'light.grp', 'light.z', 'cover.c', 'climate.t']);
  assert.deepEqual(p.rooms.a1.secondary, ['lock.door', 'media_player.m', 'fan.f']);
  assert.deepEqual(p.rooms.a1.attention, ['lock.door']);
  assert.deepEqual([p.entities['lock.door'].rank, p.entities['light.main'].rank], [-1, 0]);
});

test('G6 room temperature: a live room sensor beats the thermostat, a sensor that is no reading only comes after it, then any', () => {
  const t = (id, v, area, extra = {}) => [id, v, { device_class: 'temperature', friendly_name: extra.name || id }, { area_id: area, device_id: extra.device }];
  const states = [...base(), t('sensor.cpu_temp', '55', 'a1', { name: 'CPU temperature' }), t('sensor.air_t', '21', 'a1', { name: 'Air' }), t('sensor.on_stat', '20', 'a1', { device: 'dt' }),
    ['climate.a2', 'heat', { current_temperature: 19.5, current_humidity: 44 }, { area_id: 'a2', device_id: 'dt2' }], t('sensor.a2_t', '30', 'a2'),
    t('sensor.only_out', '9', 'a3', { name: 'Outside' }), ...[1, 2, 3].map(i => L(`light.x${i}`, 'on', 'a3'))];
  const p = plan(mk({ states, areas: A('a1', 'a2', 'a3'), devices: [{ id: 'dt', area_id: 'a1', name: 'Stat' }, { id: 'dt2', area_id: 'a2', name: 'Thermo' }] }));
  assert.deepEqual(p.rooms.a1.temp, { entity: 'sensor.air_t', attr: null });
  // issue #8: a live room sensor now beats the thermostat (the thermostat read first before)
  assert.deepEqual(p.rooms.a2.temp, { entity: 'sensor.a2_t', attr: null });
  assert.deepEqual(p.rooms.a2.humidity, { entity: 'climate.a2', attr: 'current_humidity' }, 'no humidity sensor: the thermostat');
  assert.deepEqual(p.rooms.a3.temp, { entity: 'sensor.only_out', attr: null }, 'any sensor beats none');
  assert.deepEqual(p.home.indoor, { entity: 'sensor.air_t', attr: null }, 'median of 21, 30 and 9');
});

// issue #8: the order of a room's reading. Worlds of rooms a1 and a2 (two rooms, so no synthetic Home); a2 carries the reading under test.
const roomsWith = (extra, area = {}, cfg = {}, areaList = null) => plan(mk({
  states: [...base(), ...extra], areas: areaList || [{ id: 'a1', name: 'A1' }, { id: 'a2', name: 'A2', ...area }],
  devices: [{ id: 'dt', area_id: 'a2', name: 'Thermo' }] }), cfg);
const TS = (id, v, area, extra = {}) => [id, v, { device_class: 'temperature', friendly_name: extra.name || id }, { area_id: area, ...extra.reg }];
const HS = (id, v, area, extra = {}) => [id, v, { device_class: 'humidity', friendly_name: id }, { area_id: area, ...extra.reg }];
const CL = (extra = {}) => ['climate.a2', 'heat', { current_temperature: 19.5, current_humidity: 44, ...extra }, { area_id: 'a2', device_id: 'dt' }];

test('G6 #8 tier 1: the area setting wins, even hidden, in another area, unassigned or excluded', () => {
  const extra = [CL(), TS('sensor.a2_t', '21', 'a2'), HS('sensor.a2_h', '50', 'a2'), TS('sensor.set_t', '22.5', 'a1', { reg: { hidden: true } }), HS('sensor.set_h', '48', null, { reg: { hidden: true } })];
  const area = { temp: 'sensor.set_t', hum: 'sensor.set_h' };
  const p = roomsWith(extra, area);
  assert.deepEqual(p.rooms.a2.temp, { entity: 'sensor.set_t', attr: null });
  assert.deepEqual(p.rooms.a2.humidity, { entity: 'sensor.set_h', attr: null });
  assert.ok(!('sensor.set_t' in p.entities), 'the hidden sensor is no entity of the plan');
  assert.equal(p.hidden.find(h => h.entity_id === 'sensor.set_t').reason, 'ha_hidden');
  const ex = roomsWith(extra, area, { exclude: { ids: ['sensor.set_t'] } });
  assert.deepEqual(ex.rooms.a2.temp, { entity: 'sensor.set_t', attr: null }, 'excluded keys still feed the setting');
});

test('G6 #8 tier 1 is skipped when the setting names nothing usable', () => {
  const bad = [[null, 'missing'], ['unavailable', 'sensor.set_t'], ['unknown', 'sensor.set_t'], ['abc', 'sensor.set_t'], ['21', 42]];
  for (const [state, id] of bad) {
    const set = state === null ? [] : [TS('sensor.set_t', state, null)];
    const withSensor = roomsWith([CL(), TS('sensor.a2_t', '21', 'a2'), ...set], { temp: id });
    assert.deepEqual(withSensor.rooms.a2.temp, { entity: 'sensor.a2_t', attr: null }, `${state}/${id}: falls to the room sensor`);
    const only = roomsWith([CL(), ...set], { temp: id });
    assert.deepEqual(only.rooms.a2.temp, { entity: 'climate.a2', attr: 'current_temperature' }, `${state}/${id}: falls to the thermostat`);
  }
});

test('G6 #8 tier 2 beats the thermostat, a sensor that is no reading does not', () => {
  const both = roomsWith([CL(), TS('sensor.a2_t', '21', 'a2'), HS('sensor.a2_h', '50', 'a2')]);
  assert.deepEqual(both.rooms.a2.temp, { entity: 'sensor.a2_t', attr: null });
  assert.deepEqual(both.rooms.a2.humidity, { entity: 'sensor.a2_h', attr: null });
  const climate = { entity: 'climate.a2', attr: 'current_temperature' };
  for (const [what, sensor] of [['hardware', TS('sensor.cpu', '55', 'a2', { name: 'CPU temperature' })], ['outdoor', TS('sensor.out', '9', 'a2', { name: 'Outside' })],
    ['the thermostat own sensor', TS('sensor.on_stat', '20', 'a2', { reg: { device_id: 'dt' } })], ['an unavailable sensor', TS('sensor.dead', 'unavailable', 'a2')]]) {
    assert.deepEqual(roomsWith([CL(), sensor]).rooms.a2.temp, climate, `${what} alone never beats the thermostat`);
  }
});

test('G6 #8 regression: a thermostat alone keeps its reading; without a thermostat the old rule holds', () => {
  const only = roomsWith([CL({ current_temperature: 20, current_humidity: 50 })]);
  assert.deepEqual(only.rooms.a2.temp, { entity: 'climate.a2', attr: 'current_temperature' });
  assert.deepEqual(only.rooms.a2.humidity, { entity: 'climate.a2', attr: 'current_humidity' });
  const nonGood = roomsWith([TS('sensor.out', '9', 'a2', { name: 'Outside' }), TS('sensor.cpu', '55', 'a2', { name: 'CPU temperature' })]);
  assert.deepEqual(nonGood.rooms.a2.temp, { entity: 'sensor.out', attr: null }, 'any sensor beats none, the first by order');
  const dead = roomsWith([TS('sensor.dead', 'unavailable', 'a2'), TS('sensor.cpu', '55', 'a2', { name: 'CPU temperature' })]);
  assert.deepEqual(dead.rooms.a2.temp, { entity: 'sensor.dead', attr: null }, 'the old find(good) picked the good one even when it was down');
});

test('G6 #8 merged rooms: the target setting first, then the merged areas in config order, then the merged sensors', () => {
  const areas = (set = {}) => ['a1', 'a2', 'a3', 'a4'].map(id => ({ id, name: id.toUpperCase(), ...set[id] }));   // a4 stays a room of its own, so Home is not synthetic
  const merge = { areas: { merge: [{ into: 'a1', from: ['a2', 'a3'] }] } };
  const T = (id, v = '20') => TS(id, v, null, { reg: { hidden: true } });
  const run = (set, extra, cfg = merge) => plan(mk({ states: [...base(), L('light.k1', 'on', 'a3'), L('light.k2', 'on', 'a3'), L('light.k3', 'on', 'a3'), ...[1, 2, 3].map(i => L(`light.q${i}`, 'on', 'a4')), ...extra], areas: areas(set) }), cfg).rooms.a1.temp;
  const t = (e) => ({ entity: e, attr: null });
  assert.deepEqual(run({ a2: { temp: 'sensor.t2' }, a3: { temp: 'sensor.t3' } }, [T('sensor.t2'), T('sensor.t3')]), t('sensor.t2'));
  assert.deepEqual(run({ a1: { temp: 'sensor.t1' }, a2: { temp: 'sensor.t2' } }, [T('sensor.t1'), T('sensor.t2')]), t('sensor.t1'));
  assert.deepEqual(run({ a2: { temp: 'sensor.t2' }, a3: { temp: 'sensor.t3' } }, [T('sensor.t2', 'unavailable'), T('sensor.t3')]), t('sensor.t3'));
  const mixed = [['climate.a1', 'heat', { current_temperature: 19 }, { area_id: 'a1' }], TS('sensor.m2', '22', 'a2')];
  assert.deepEqual(run({}, mixed), t('sensor.m2'), 'no settings: the sensor of the merged area beats the thermostat');
  const byName = { areas: { merge: [{ into: 'A1', from: ['a2', 'A3'] }] } };
  assert.deepEqual(run({ a2: { temp: 'sensor.t2' } }, [T('sensor.t2')], byName), t('sensor.t2'), 'merge named by area name');
});

test('G6 #8 synthetic Home room uses the setting of its only room area', () => {
  const p = plan(mk({ states: [L('light.l1', 'on', 'a1'), TS('sensor.set_t', '21', null, { reg: { hidden: true } })], areas: [{ id: 'a1', name: 'A1', temp: 'sensor.set_t' }] }));
  assert.deepEqual(p.roomOrder, ['home']);
  assert.deepEqual(p.rooms.home.temp, { entity: 'sensor.set_t', attr: null });
});

test('G10 #8 indoor median counts a hidden area setting sensor', () => {
  const lights = ['a1', 'a2', 'a3'].flatMap(a => [1, 2, 3].map(i => L(`light.${a}${i}`, 'on', a)));
  const states = [...lights, TS('sensor.a1_t', '20', 'a1'), TS('sensor.set_t', '21', null, { reg: { hidden: true } }), TS('sensor.a3_t', '22', 'a3')];
  const areas = [{ id: 'a1', name: 'A1' }, { id: 'a2', name: 'A2', temp: 'sensor.set_t' }, { id: 'a3', name: 'A3' }];
  assert.deepEqual(plan(mk({ states, areas })).home.indoor, { entity: 'sensor.set_t', attr: null });
});

test('G10 indoor: outdoor floors and rooms, and readings outside 5 to 35 degrees, never count; the median room speaks', () => {
  const t = (id, v, area) => [id, v, { device_class: 'temperature', friendly_name: id }, { area_id: area }];
  const lights = ['g', 'a1', 'a2', 'a3', 'a4'].flatMap(a => [1, 2, 3].map(i => L(`light.${a}${i}`, 'on', a)));
  const states = [...lights, t('sensor.g_t', '-4', 'g'), t('sensor.a1_t', '30', 'a1'), t('sensor.a2_t', '20', 'a2'), t('sensor.a3_t', '22', 'a3'), t('sensor.a4_t', '60', 'a4')];
  const areas = [{ id: 'g', name: 'Beet', floor: 'fo' }, { id: 'a1', name: 'A1', floor: 'fi' }, { id: 'a2', name: 'A2', floor: 'fi' }, { id: 'a3', name: 'A3', floor: 'fi' }, { id: 'a4', name: 'A4', floor: 'fi' }];
  const floors = [{ id: 'fo', name: 'Garten', level: 0 }, { id: 'fi', name: 'Ground', level: 1 }];
  const p = plan(mk({ states, areas, floors }));
  assert.equal(p.roomOrder[0], 'g', 'the cold outdoor room comes first in room order');
  assert.deepEqual(p.home.indoor, { entity: 'sensor.a3_t', attr: null }, 'median of 30, 20 and 22');
  const named = plan(mk({ states, areas: areas.map(a => a.id === 'g' ? { ...a, name: 'Terrace', floor: 'fi' } : a), floors }));
  assert.notEqual(named.home.indoor.entity, 'sensor.g_t', 'an area named like the outdoors is skipped');
  const none = plan(mk({ states: [...lights, t('sensor.g_t', '-4', 'g')], areas, floors }));
  assert.equal(none.home.indoor, null, 'only cold or outdoor readings: no indoor temperature');
});

test('G10 indoor on estate: the cold terrace is the only room with a temperature and is no indoor', () => {
  const p = plan(new HouseWorld('estate', { now: NOW }).hass);
  assert.deepEqual(p.rooms.area_16.temp, { entity: 'sensor.terrace_cold', attr: null }, 'the terrace is the only room with a temperature');
  assert.equal(p.home.indoor, null);
});

test('room facts: presence, contacts, air and automations are listed, not keys', () => {
  const states = [...base(), ['binary_sensor.m', 'off', { device_class: 'motion' }, { area_id: 'a1' }], ['binary_sensor.w', 'on', { device_class: 'window' }, { area_id: 'a1' }],
    ['sensor.co2', '900', { device_class: 'carbon_dioxide' }, { area_id: 'a1' }], ['automation.night', 'on', {}, { area_id: 'a1' }]];
  const r = plan(mk({ states, areas: A('a1', 'a2') })).rooms.a1;
  assert.deepEqual([r.presence, r.contacts, r.air, r.automations], [['binary_sensor.m'], ['binary_sensor.w'], ['sensor.co2'], ['automation.night']]);
  assert.deepEqual(r.attention, ['binary_sensor.w']);
  assert.equal(r.keys.some(k => !k.startsWith('light.')), false);
});

// ---------- G9 ----------
test('G9 Home keys in order: favourites, favourite label, scene label, house scenes, phase scripts, recent scenes', () => {
  const sc = (id, name, extra = {}) => [id, 'unknown', { friendly_name: name }, extra];
  const states = [...base(), sc('scene.lab', 'Lab', { labels: ['grafit_favorite', 'grafit_evening'] }), sc('script.fav', 'Fav'), sc('scene.tagged', 'Tagged', { labels: ['grafit_scene'] }),
    sc('scene.all', 'All lights', { area_id: null }), sc('scene.house', 'Home', { area_id: null }),
    sc('script.morning_routine', 'Morning routine', { area_id: 'a1' }), sc('script.away_mode', 'Away mode', { area_id: 'a2' }),
    sc('scene.old', 'Old', { area_id: 'a1', last_changed: '2026-01-01T00:00:00Z' }), sc('scene.new', 'New', { area_id: 'a1', last_changed: '2026-11-01T00:00:00Z' }),
    sc('scene.mid', 'Mid', { area_id: 'a2', last_changed: '2026-06-01T00:00:00Z' }), sc('scene.oldest', 'Oldest', { area_id: 'a2', last_changed: '2025-01-01T00:00:00Z' })];
  const areas = [{ id: 'a1', name: 'A1' }, { id: 'a2', name: 'A2' }];
  const p = plan(mk({ states, areas }), { favorites: [{ id: 'script.fav', name: 'Mine', icon: 'sun', tap: null, hold: null, confirm: null }] });
  assert.deepEqual(p.home.keys.map(k => [k.entity, k.src]), [['script.fav', 'favorite'], ['scene.lab', 'favorite_label'], ['scene.tagged', 'scene_label'],
    ['scene.all', 'house_scene'], ['scene.house', 'house_scene'], ['script.morning_routine', 'phase_script']]);  // capped at 6: away mode and the recent scenes would follow
  const k = e => p.home.keys.find(x => x.entity === e);
  assert.deepEqual(k('scene.lab').phases, ['evening']);
  assert.equal(k('script.fav').icon, 'sun');
  assert.deepEqual([k('script.morning_routine').phases, k('script.morning_routine').icon], [['morning'], 'morning']);
  assert.equal(p.entities['script.fav'].cfg.name, 'Mine');
  assert.equal(k('script.away_mode'), undefined);
  assert.equal(p.entities['scene.oldest'], undefined, 'a scene that is no key stays out of the plan');
});

test('G9 without scenes: the lights of the area with most lights; with nothing: no keys', () => {
  const p = plan(mk({ states: [...base(), L('light.m4', 'on', 'a2')], areas: A('a1', 'a2') }));
  assert.deepEqual(p.home.keys.map(k => k.entity), ['light.m1', 'light.m2', 'light.m3', 'light.m4']);
  assert.deepEqual(plan(new HouseWorld('empty', { now: NOW }).hass).home.keys, []);
});

// ---------- G10 to G15 ----------
const wx = (id, extra = {}, state = 'sunny') => [id, state, { temperature: 8, supported_features: 3, friendly_name: id, ...extra }, {}];
test('G14 weather: forecast support first; the house duplicate only when it alone has hourly', () => {
  const pick = states => plan(mk({ states: [...base(), ...states], areas: A('a1', 'a2') })).home.weather;
  assert.equal(pick([wx('weather.home'), wx('weather.meteo')]), 'weather.meteo');
  assert.equal(pick([wx('weather.home'), wx('weather.meteo', { supported_features: 1 })]), 'weather.home');
  assert.equal(pick([wx('weather.nofc', { supported_features: 0 })]), 'weather.nofc');
  assert.equal(pick([]), null);
});

test('G10 outdoor: the weather temperature, else sensors named or placed outdoors', () => {
  const t = (id, name, area) => [id, '7', { device_class: 'temperature', friendly_name: name }, { area_id: area }];
  const states = [...base(), t('sensor.o1', 'Garden temperature', 'a1'), t('sensor.o2', 'Roof', 'garden'), t('sensor.in', 'Desk', 'a1')];
  const areas = [...A('a1', 'a2'), { id: 'garden', name: 'Garten' }];
  assert.deepEqual(plan(mk({ states, areas })).home.outdoor, [{ entity: 'sensor.o1', attr: null }, { entity: 'sensor.o2', attr: null }]);
  assert.deepEqual(plan(mk({ states: [...states, wx('weather.w')], areas })).home.outdoor, [{ entity: 'weather.w', attr: 'temperature' }]);
  assert.deepEqual(plan(mk({ states: base(), areas })).home.outdoor, []);
});

test('G11 calendars: holiday split off, waste and birthday marked, marks by position', () => {
  const c = (id, name) => [id, 'off', { friendly_name: name }, {}];
  const p = plan(mk({ states: [...base(), ...more(), c('calendar.fam', 'Family'), c('calendar.fei', 'Feiertage'), c('calendar.waste', 'Müllabfuhr'), c('calendar.bday', 'Birthdays'), c('calendar.work', 'Work'), c('calendar.more', 'More')], areas: A('a1', 'a2') }));
  assert.equal(p.home.holiday, 'calendar.fei');
  assert.deepEqual(p.home.calendars.map(x => [x.entity, x.mark, x.waste, x.birthday]), [['calendar.fam', 'accent', false, false],
    ['calendar.waste', 'filled', true, false], ['calendar.bday', 'outline', false, true], ['calendar.work', 'outline', false, false], ['calendar.more', 'filled', false, false]]);
  assert.equal(p.counts.calendars, 6);
  assert.ok(p.views.some(v => v.id === 'agenda'));
});

test('G12 media: playing main first, followers and unavailable players out, TVs are keys not players', () => {
  const mp = (id, state, extra = {}, reg = {}) => [id, state, { friendly_name: id, ...extra }, { area_id: 'a1', ...reg }];
  const p = plan(mk({ states: [...base(), mp('media_player.a', 'paused'), mp('media_player.b', 'playing'), mp('media_player.c', 'off', { group_members: ['media_player.b', 'media_player.c'] }),
    mp('media_player.d', 'unavailable'), mp('media_player.tv', 'on', { device_class: 'tv' })], areas: A('a1', 'a2') }));
  assert.deepEqual(p.home.media, { main: 'media_player.b', players: ['media_player.b', 'media_player.a'] });
  assert.ok(p.rooms.a1.keys.includes('media_player.tv'));
  const idle = plan(mk({ states: [...base(), mp('media_player.a', 'off', {}, { last_changed: '2026-11-01T00:00:00Z' }), mp('media_player.b', 'idle', {}, { last_changed: '2026-11-20T00:00:00Z' })], areas: A('a1', 'a2') }));
  assert.equal(idle.home.media.main, 'media_player.b');
});

test('G13 energy: prefs, then words, v1 keys override, none gives null', () => {
  const pw = (id, name) => [id, '100', { device_class: 'power', unit_of_measurement: 'W', friendly_name: name }, {}];
  const states = [...base(), pw('sensor.p1', 'Solar roof'), pw('sensor.p2', 'Grid meter'), pw('sensor.p3', 'House total'), pw('sensor.p4', 'Akku power'), ['sensor.dev', '5', { friendly_name: 'Dryer' }, {}]];
  const hass = mk({ states: [...states, ...more()], areas: A('a1', 'a2') });
  const words = plan(hass).home.energy;
  assert.deepEqual([words.src, words.home, words.grid, words.solar.map(s => s.id), words.battery], ['words', 'sensor.p3', 'sensor.p2', ['sensor.p1'], 'sensor.p4']);
  assert.equal(plan(hass).views.some(v => v.id === 'energy'), false, 'no prefs, no Energie view');
  const prefs = { energy_sources: [{ type: 'grid', flow_from: [{ stat_energy_from: 'sensor.p2' }] }, { type: 'solar', stat_energy_from: 'sensor.p1' }, { type: 'battery', stat_energy_from: 'sensor.p4', stat_energy_to: 'sensor.p4' }],
    device_consumption: [{ stat_consumption: 'sensor.dev' }, { stat_consumption: 'sensor.gone' }] };
  const e = plan(hass, {}, { ...NOEXTRAS, energy: prefs }).home.energy;
  assert.deepEqual([e.src, e.grid, e.solar, e.battery, e.consumers], ['prefs', 'sensor.p2', [{ id: 'sensor.p1', name: 'Solar roof' }], 'sensor.p4', ['sensor.dev']]);
  assert.ok(plan(hass, {}, { ...NOEXTRAS, energy: prefs }).views.some(v => v.id === 'energy'));
  const keyed = plan(hass, { energy: { home: 'sensor.p3', grid: 'sensor.p2', invGrid: true, solar: [{ id: 'sensor.p1', name: 'Roof' }], solarTotal: null, battery: null, invBatt: false, soc: null, batteries: [] } }, { ...NOEXTRAS, energy: prefs }).home.energy;
  assert.deepEqual([keyed.src, keyed.home, keyed.invGrid, keyed.solar, keyed.consumers], ['config', 'sensor.p3', true, [{ id: 'sensor.p1', name: 'Roof' }], ['sensor.dev']]);
  assert.equal(plan(mk({ states: base(), areas: A('a1', 'a2') })).home.energy, null);
});

test('G15 phases: v1 defaults, sun.sun clamped, config overrides', () => {
  const sun = (rise, set) => ['sun.sun', 'above_horizon', { next_rising: rise, next_setting: set }, {}];
  const times = (extra, cfg) => plan(mk({ states: [...base(), ...extra], areas: A('a1', 'a2'), config: { time_zone: 'Europe/Berlin' } }), cfg).home.phases.times;
  assert.deepEqual(times([]), { morning: 300, day: 600, evening: 1020, night: 1380 });
  assert.deepEqual(times([sun('2026-11-25T05:45:00Z', '2026-11-24T15:20:00Z')]), { morning: 375, day: 600, evening: 980, night: 1380 });   // sunrise 06:45 minus 30 min, sunset 16:20 local
  assert.deepEqual(times([sun('2026-06-25T02:00:00Z', '2026-06-24T21:30:00Z')]), { morning: 300, day: 600, evening: 1200, night: 1380 }, 'clamped');
  assert.deepEqual(times([sun('2026-11-25T05:45:00Z', '2026-11-24T15:20:00Z')], { phases: { entity: 'sensor.p', night_entity: 'input_boolean.n', times: { evening: '18:30' } } }),
    { morning: 375, day: 600, evening: 1110, night: 1380 });
  assert.equal(plan(mk({ states: base(), areas: A('a1', 'a2') }), { phases: { entity: 'sensor.p', night_entity: 'input_boolean.n', times: {} } }).home.phases.night_entity, 'input_boolean.n');
});

test('night: scene by config or by night words; checks auto = labelled, locks, gates, exterior openings, covers, lights', () => {
  const states = [...base(), ['script.good_night', 'off', { friendly_name: 'Good night' }, {}], ['scene.nightlight', 'off', { friendly_name: 'Night light' }, {}],
    ['lock.front', 'locked', {}, { area_id: 'a1' }], ['binary_sensor.win', 'off', { device_class: 'window' }, { area_id: 'a1' }], ['binary_sensor.up', 'off', { device_class: 'window' }, { area_id: 'a2' }],
    ['cover.c', 'open', {}, { area_id: 'a1' }], L('light.lab', 'on', 'a2', { labels: ['grafit_night_check'] })];
  const hass = mk({ states, areas: [{ id: 'a1', name: 'A1', floor: 'g' }, { id: 'a2', name: 'A2', floor: 'u' }], floors: [{ id: 'g', name: 'G', level: 0 }, { id: 'u', name: 'U', level: 1 }] });
  const p = plan(hass);
  assert.equal(p.home.night.scene, 'script.good_night');
  assert.deepEqual(p.home.night.checks.slice(0, 4), ['light.lab', 'lock.front', 'binary_sensor.win', 'cover.c']);
  assert.equal(p.home.night.checks.includes('binary_sensor.up'), false, 'only the lowest floor counts as exterior');
  assert.equal(plan(hass, { night: { scene: 'scene.nightlight', checks: ['lock.front'] } }).home.night.scene, 'scene.nightlight');
  assert.deepEqual(plan(hass, { night: { scene: null, checks: ['lock.front'] } }).home.night.checks, ['lock.front']);
});

// ---------- views, system, wall, labels ----------
test('views: table order, R1 folds beyond 7 tabs, hide and order apply, wall is a subview', () => {
  const p = plan(new HouseWorld('family', { now: NOW }).hass, {}, { labels: [], degraded: [], display: null, energy: { energy_sources: [{ type: 'solar', stat_energy_from: 'sensor.solar_yield' }], device_consumption: [] } });
  assert.deepEqual(p.views.map(v => v.id), ['home', 'rooms', 'lights', 'climate', 'security', 'media', 'energy', 'weather', 'agenda', 'wall']);
  assert.deepEqual(p.views.filter(v => v.folded).map(v => v.id), ['weather', 'agenda']);
  const w = p.views.find(v => v.id === 'wall');
  assert.deepEqual([w.path, w.subview, w.type], ['wand', true, 'panel']);
  assert.equal(p.views.find(v => v.id === 'weather').type, 'panel');
  assert.equal(p.views.find(v => v.id === 'home').title, 'view.home');
  const q = plan(new HouseWorld('family', { now: NOW }).hass, { views: { hide: ['lights', 'home'], order: ['media', 'rooms'] }, wall: { view: false, area: 'hall' } });
  // partial views.order, anchored (arrange spec 4.2): weather and agenda follow their table predecessor media; a hidden Home (issue #9) is a subview after the tabs
  assert.deepEqual(q.views.map(v => v.id), ['media', 'weather', 'agenda', 'rooms', 'climate', 'security', 'home']);
  assert.deepEqual([q.views[6].subview, q.views[6].hidden, q.views[6].folded], [true, true, false]);
  assert.equal(q.home.wallArea, 'hall');
  assert.equal(plan(new HouseWorld('family', { now: NOW }).hass, { wall: { view: true, area: 'nowhere' } }).home.wallArea, null);
});

test('system: updates with security notes, unavailable per integration, low batteries, system view is admin only', () => {
  const states = [...base(), ...more(), ['update.a', 'on', { release_summary: 'Security fix for X' }, { entity_category: 'diagnostic' }], ['update.b', 'on', {}, {}], ['update.c', 'off', {}, {}],
    ['sensor.bat1', '9', { device_class: 'battery' }, { area_id: 'a1', entity_category: 'diagnostic', platform: 'zigbee' }], ['sensor.bat2', '80', { device_class: 'battery' }, { area_id: 'a1' }],
    ['binary_sensor.bat3', 'on', { device_class: 'battery' }, { area_id: 'a1' }], ['sensor.off1', 'unavailable', { device_class: 'power' }, { platform: 'zigbee' }]];
  const p = plan(mk({ states, areas: A('a1', 'a2') }));
  assert.deepEqual(p.system.updates, ['update.a', 'update.b']);
  assert.deepEqual(p.system.securityUpdates, ['update.a']);
  assert.deepEqual(p.system.lowBattery, ['sensor.bat1', 'binary_sensor.bat3']);
  assert.deepEqual(p.system.unavailableByIntegration, { zigbee: 1 });
  assert.equal(p.views.find(v => v.id === 'system').adminOnly, true);
  assert.equal(p.counts.never, 3);
});

test('system: the house storage gauge, a mobile_app battery and out of range readings are no low battery', () => {
  const states = [...base(), ['sensor.house_soc', '10', { device_class: 'battery' }, { area_id: 'a1' }], ['sensor.pixel_battery', '5', { device_class: 'battery' }, { area_id: 'a1', platform: 'mobile_app' }],
    ['sensor.neg_battery', '-3', { device_class: 'battery' }, { area_id: 'a1' }], ['sensor.door_battery', '14.9', { device_class: 'battery' }, { area_id: 'a1' }],
    ['sensor.edge_battery', '15', { device_class: 'battery' }, { area_id: 'a1' }]];
  const energy = { home: null, grid: null, invGrid: false, solar: [], solarTotal: null, battery: null, invBatt: false, soc: 'sensor.house_soc', batteries: [] };
  const p = plan(mk({ states, areas: A('a1', 'a2') }), { energy });
  assert.equal(p.home.energy && p.home.energy.soc, 'sensor.house_soc', 'the gauge is the configured SoC');
  assert.deepEqual(p.system.lowBattery, ['sensor.door_battery']);
});

test('labels: phase labels become phases, label names map when the label registry is known, wall and favourites', () => {
  const states = [...base(), L('light.ph', 'on', 'a1', { labels: ['lbl_x', 'grafit_evening', 'grafit_night'] })];
  const hass = mk({ states, areas: A('a1', 'a2') });
  const p = plan(hass, {}, { ...NOEXTRAS, labels: [{ label_id: 'lbl_x', name: 'Grafit Main' }] });
  assert.deepEqual(p.entities['light.ph'].phases, ['evening', 'night']);
  assert.deepEqual(p.entities['light.ph'].labels, ['grafit_evening', 'grafit_main', 'grafit_night']);
  assert.equal(p.entities['light.ph'].rank, 0);
  assert.equal(p.entities['light.l1'].phases, null);
});

test('counts', () => {
  const p = plan(new HouseWorld('family', { now: NOW }).hass);
  assert.equal(p.counts.rooms, 12);
  assert.equal(p.counts.floors, 2);
  assert.equal(p.counts.weather, 1);
  assert.equal(p.counts.calendars, 2);
  assert.equal(p.counts.byKind.light, 40);
  assert.equal(p.counts.hidden, p.hidden.length);
});

test('the household word lists exist in both languages and no strings key is missing', () => {
  assert.deepEqual([...missingKeys('de')], []);
  assert.deepEqual([...missingKeys('en')], []);
});

// ---------- speed (G16) ----------
// The 30 ms budget is the real gate. tests/perf.mjs enforces it strictly in isolation. Inside the parallel unit
// suite other files compete for the CPU, so this test allows 3x unless GRAFIT_PERF_STRICT=1.
test('buildPlan on estate: median of 9 under the 30 ms budget (3x in the parallel unit suite)', () => {
  const hass = new HouseWorld('estate', { now: NOW }).hass;
  for (let i = 0; i < 3; i++) buildPlan(hass, NOEXTRAS, {}, NOW);   // warm-up: the first calls pay for the JIT, a page builds its plan once and then reuses it
  const ms = [];
  for (let i = 0; i < 9; i++) { const t = performance.now(); buildPlan(hass, NOEXTRAS, {}, NOW); ms.push(performance.now() - t); }
  ms.sort((a, b) => a - b);
  const limit = process.env.GRAFIT_PERF_STRICT === '1' ? 30 : 30 * 3;
  assert.ok(ms[4] < limit, `median ${ms[4].toFixed(1)} ms (limit ${limit}) of ${ms.map(m => m.toFixed(1)).join(', ')}`);
});

test('areas.hide names an area by id or by name in any case, merge and order too', () => {
  const hass = mk({ states: [...base(), L('light.v1', 'on', 'virt'), L('light.v2', 'on', 'virt'), L('light.v3', 'on', 'virt'), L('light.k1', 'on', 'ank'), L('light.k2', 'on', 'ank')],
    areas: [{ id: 'a1', name: 'A1' }, { id: 'a2', name: 'A2' }, { id: 'virt', name: 'Virtuell' }, { id: 'ank', name: 'Ankleide' }] });
  const hiddenBy = hide => plan(hass, { areas: { hide, order: [], merge: [] } }).hidden.filter(h => h.reason === 'area_hidden').map(h => h.entity_id).sort();
  const all = ['light.v1', 'light.v2', 'light.v3'];
  assert.deepEqual(hiddenBy(['virt']), all);
  assert.deepEqual(hiddenBy(['virtuell']), all);
  assert.deepEqual(hiddenBy(['VIRTUELL ']), all);
  assert.deepEqual(hiddenBy(['nowhere']), []);
  assert.equal(plan(hass, { areas: { hide: ['virtuell'], order: [], merge: [] } }).rooms.virt, undefined);
  const merged = plan(hass, { areas: { hide: [], order: ['A2', 'a1'], merge: [{ into: 'a1', from: ['ankleide'] }] } });   // a partial list would anchor (arrange spec 4.2)
  assert.equal(merged.rooms.ank, undefined);
  assert.ok(merged.rooms.a1.keys.includes('light.k1'));
  assert.equal(merged.roomOrder[0], 'a2');
});

test('cameras false drops every camera domain, snapshot image and unassigned camera from the plan', () => {
  const hass = mk({ states: [...base(), ['camera.door', 'idle', {}, { area_id: 'a1' }], ['camera.loose', 'idle', {}], ['image.snap', '2026-11-24T08:00:00Z', {}, { area_id: 'a2' }],
    ['camera.bell', 'streaming', { device_class: 'doorbell' }, { area_id: 'a2' }]], areas: A('a1', 'a2') });
  const on = plan(hass, { cameras: true }), off = plan(hass, {});
  const cams = p => Object.values(p.entities).filter(e => /^(camera|image)\./.test(e.id)).map(e => e.id).sort();
  assert.ok(cams(on).length >= 3);
  assert.deepEqual(cams(off), []);
  for (const r of Object.values(off.rooms)) for (const id of [...r.keys, ...r.attention]) assert.doesNotMatch(id, /^(camera|image)\./);
});

// ---------- D1 Home keys, dedupe, offline order ----------
const S = (id, state = 'off', extra = {}) => [id, state, { friendly_name: id.split('.')[1] }, extra];
const scriptAt = (n, min, extra = {}) => S(`script.s${n}`, 'off', { last_changed: new Date(NOW.getTime() - min * 60e3).toISOString(), ...extra });
const homeKeys = p => p.home.keys.map(k => k.entity);

test('D1: area-less scripts fill Home up to 6 keys, most recently run first, and never push a scene out', () => {
  const scripts = [1, 2, 3, 4, 5, 6, 7, 8].map(n => scriptAt(n, n === 5 ? 1 : n * 10));
  const hass = mk({ states: [...base(), ...scripts, S('scene.a'), S('scene.b')], areas: A('a1', 'a2') });
  assert.deepEqual(homeKeys(plan(hass)), ['scene.a', 'scene.b', 'script.s5', 'script.s1', 'script.s2', 'script.s3']);
  const noScene = mk({ states: [...base(), ...scripts], areas: A('a1', 'a2') });
  assert.deepEqual(homeKeys(plan(noScene)), ['script.s5', 'script.s1', 'script.s2', 'script.s3', 'script.s4', 'script.s6']);
});

test('D1: the Home keys never exceed 6, favourites first', () => {
  const sc = [1, 2, 3, 4, 5, 6, 7, 8].map(n => S(`scene.f${n}`, 'off', {}, { labels: ['grafit_favorite'] }));
  const p = plan(mk({ states: [...base(), ...sc, scriptAt(1, 1)], areas: A('a1', 'a2') }));
  assert.deepEqual(homeKeys(p), ['scene.f1', 'scene.f2', 'scene.f3', 'scene.f4', 'scene.f5', 'scene.f6']);
});

test('D1: a script in an area is not a Home key, a favourite and a grafit label come first', () => {
  const hass = mk({ states: [...base(), scriptAt(1, 1, { area_id: 'a1' }), scriptAt(2, 5), scriptAt(3, 9, { labels: ['grafit_favorite'] }), S('scene.a')], areas: A('a1', 'a2') });
  assert.deepEqual(homeKeys(plan(hass, { favorites: [{ id: 'script.s2' }] })), ['script.s2', 'script.s3', 'scene.a']);
  assert.ok(!homeKeys(plan(hass)).includes('script.s1'));
});

test('D1: a recent scene fills in after the house scenes, scripts only the rest', () => {
  const hass = mk({ states: [...base(), S('scene.here', 'off', { area_id: 'a1' }), scriptAt(1, 5), S('scene.whole')], areas: A('a1', 'a2') });
  assert.deepEqual(homeKeys(plan(hass)), ['scene.whole', 'scene.here', 'script.s1']);
});

test('G4: two entities of one device with the same name and kind in one room are one key, the twin stays in the sheet', () => {
  const dev = [{ id: 'd1', name: 'Frame', area_id: 'a1' }];
  const hass = mk({ states: [...base(), ['media_player.frame', 'idle', { friendly_name: 'Frame' }, { device_id: 'd1', area_id: 'a1' }],
    ['media_player.frame_2', 'idle', { friendly_name: 'Frame' }, { device_id: 'd1', area_id: 'a1' }]], devices: dev, areas: A('a1', 'a2') });
  const p = plan(hass);
  assert.equal(p.rooms.a1.keys.filter(id => id.startsWith('media_player.')).length, 1);
  assert.equal(p.entities['media_player.frame_2'].secondaryOf, 'media_player.frame');
});

test('G3: offline and unknown keys come last in a room', () => {
  const hass = mk({ states: [L('light.a', 'unavailable', 'a1'), L('light.b', 'on', 'a1'), L('light.c', 'unknown', 'a1'), L('light.d', 'off', 'a1'), ...[1, 2, 3].map(i => L(`light.m${i}`, 'on', 'a2'))], areas: A('a1', 'a2') });
  assert.deepEqual(plan(hass).rooms.a1.keys, ['light.b', 'light.d', 'light.a', 'light.c']);
});
