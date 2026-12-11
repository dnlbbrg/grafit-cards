// Registry read: model, labels, cache key, eligibility reasons (contract §5, spec §8).
// Run: node --test tests/registry.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc } from './lib/load.mjs';

const NAMES = ['readRegistry', 'registryKey', 'registryCached', 'registryCacheReset', 'stableKey', 'eligibility',
  'grafitLabel', 'entityCategory', 'orderedFloors', 'orderedAreas', 'GRAFIT_LABELS'];
const load = ctx => loadSrc(['11-registry'], NAMES, ctx, []);
const R = load({});
const plain = x => JSON.parse(JSON.stringify(x));   // vm arrays are another realm

const ent = (id, o = {}) => ({ entity_id: id, device_id: null, area_id: null, labels: [], hidden: false, entity_category: null,
  name: null, icon: null, platform: 'demo', ...o });
const world = () => ({
  states: { 'light.a': { state: 'on', attributes: {} }, 'light.b': { state: 'on', attributes: {} }, 'sensor.s': { state: '1', attributes: {} } },
  entities: { 'light.a': ent('light.a', { device_id: 'd1', labels: ['grafit_main'] }), 'light.b': ent('light.b', { area_id: 'kitchen' }) },
  devices: { d1: { id: 'd1', area_id: 'hall', name: 'Lamp', name_by_user: null, labels: ['grafit_hide'] } },
  areas: { hall: { area_id: 'hall', name: 'Hall', floor_id: 'f0', icon: null, labels: [] },
    kitchen: { area_id: 'kitchen', name: 'Kitchen', floor_id: 'f0', icon: null, labels: ['grafit_night'] } },
  floors: { f0: { floor_id: 'f0', name: 'Ground', level: 0 } },
});
const cfg = (o = {}) => ({ include: { ids: [], areas: [], labels: [] }, exclude: { ids: [], areas: [], labels: [] }, areas: { hide: [] }, ...o });

test('model: area from device, labels merged from entity, device and area, state-only entities', () => {
  const reg = R.readRegistry(world(), null);
  const a = reg.entities.get('light.a');
  assert.equal(a.area_id, 'hall');
  assert.equal(a.floor_id, 'f0');
  assert.deepEqual([...a.labels].sort(), ['grafit_hide', 'grafit_main']);
  assert.deepEqual([...reg.entities.get('light.b').labels], ['grafit_night']);
  const s = reg.entities.get('sensor.s');
  assert.equal(s.hasEntry, false);
  assert.equal(s.domain, 'sensor');
  assert.equal(s.object_id, 's');
  assert.equal(reg.devices.get('d1').name, 'Lamp');
  assert.equal(reg.areas.get('kitchen').order, 1);
  assert.equal(reg.hasFloors, true);
  assert.equal(reg.labelNames, null);
});

test('no floors: hasFloors false, empty floor map', () => {
  const w = world(); delete w.floors;
  const reg = R.readRegistry(w, null);
  assert.equal(reg.hasFloors, false);
  assert.equal(reg.entities.get('light.b').floor_id, 'f0');   // the area's floor id stays, the floor map is empty
  assert.equal(reg.floors.size, 0);
});

test('labels: by id and alias always, by name only with the registry', () => {
  assert.equal(R.grafitLabel('grafit_hide', null), 'grafit_hide');
  assert.equal(R.grafitLabel('no_dboard', null), 'grafit_hide');
  assert.equal(R.grafitLabel('hide_me', null), null);
  const names = new Map([['hide_me', ' Grafit-Hide '], ['x', 'Other'], ['y', 'Grafit Favorite']]);
  assert.equal(R.grafitLabel('hide_me', names), 'grafit_hide');
  assert.equal(R.grafitLabel('y', names), 'grafit_favorite');
  assert.equal(R.grafitLabel('x', names), null);
  const L = load({ LEX: { de: { labels: { grafit_scene: 'Grafit Szene' } }, en: {} } });
  assert.equal(L.grafitLabel('q', new Map([['q', 'grafit szene']])), 'grafit_scene');
});

test('label registry present or failed changes name matching only', () => {
  const w = world();
  w.entities['light.b'].labels = ['hide_me'];
  const ok = R.readRegistry(w, { labels: [{ label_id: 'hide_me', name: 'Grafit hide' }], degraded: [] });
  assert.ok(ok.entities.get('light.b').labels.has('grafit_hide'));
  const bad = R.readRegistry(w, { labels: null, degraded: ['labels'] });
  assert.ok(!bad.entities.get('light.b').labels.has('grafit_hide'));
  assert.equal(bad.labelNames, null);
  assert.deepEqual(plain(bad.degraded), ['labels']);
});

test('list_for_display fills entries without labels', () => {
  const w = world();
  delete w.entities['light.b'].labels;
  const display = { entity_categories: { 0: 'config' }, entities: [{ ei: 'light.b', ai: 'hall', lb: ['grafit_hide'], ec: 0, hb: true }, { ei: 'switch.z', lb: [] }] };
  const reg = R.readRegistry(w, { display, degraded: [] });
  const b = reg.entities.get('light.b');
  assert.ok(b.labels.has('grafit_hide'));
  assert.equal(b.area_id, 'hall');
  assert.equal(b.entity_category, 'config');
  assert.equal(b.hidden, true);
  assert.ok(reg.entities.has('switch.z'));
});

test('entityCategory accepts string and number', () => {
  assert.equal(R.entityCategory({ entity_category: 0 }), 'config');
  assert.equal(R.entityCategory({ entity_category: 1 }), 'diagnostic');
  assert.equal(R.entityCategory({ entity_category: 'config' }), 'config');
  assert.equal(R.entityCategory({ entity_category: null }), null);
  assert.equal(R.entityCategory(undefined), null);
});

test('stableKey sorts keys', () => {
  assert.equal(R.stableKey({ b: 1, a: { d: 2, c: [{ y: 1, x: 2 }] } }), R.stableKey({ a: { c: [{ x: 2, y: 1 }], d: 2 }, b: 1 }));
  assert.notEqual(R.stableKey({ a: 1 }), R.stableKey({ a: 2 }));
});

test('G3 ordering: floors 0, positive, negative; areas by HA order', () => {
  const reg = R.readRegistry({ states: {}, entities: {}, devices: {}, floors: {
    m2: { floor_id: 'm2', name: 'B2', level: -2 }, p2: { floor_id: 'p2', name: 'Two', level: 2 },
    z: { floor_id: 'z', name: 'Zero', level: 0 }, m1: { floor_id: 'm1', name: 'B1', level: -1 }, p1: { floor_id: 'p1', name: 'One', level: 1 } },
  areas: { b: { area_id: 'b', name: 'B' }, a: { area_id: 'a', name: 'A' } } }, null);
  assert.deepEqual(plain(R.orderedFloors(reg).map(f => f.floor_id)), ['z', 'p1', 'p2', 'm1', 'm2']);
  assert.deepEqual(plain(R.orderedAreas(reg).map(a => a.area_id)), ['b', 'a']);
});

test('readRegistry carries the area sensor settings, and reads anything but a non-empty string as not set', () => {
  const w = world();
  w.areas.hall.temperature_entity_id = 'sensor.t'; w.areas.hall.humidity_entity_id = 'sensor.h';
  w.areas.kitchen.temperature_entity_id = null; w.areas.kitchen.humidity_entity_id = 42;
  const reg = R.readRegistry(w, null);
  assert.deepEqual([reg.areas.get('hall').temperature_entity_id, reg.areas.get('hall').humidity_entity_id], ['sensor.t', 'sensor.h']);
  assert.deepEqual([reg.areas.get('kitchen').temperature_entity_id, reg.areas.get('kitchen').humidity_entity_id], [null, null]);
  w.areas.kitchen.temperature_entity_id = '';
  assert.equal(R.readRegistry(w, null).areas.get('kitchen').temperature_entity_id, null);
  assert.equal(R.readRegistry(world(), null).areas.get('hall').temperature_entity_id, null, 'an older HA without the field');
});

test('key: stable for state changes, changes on every registry field it names', () => {
  const k = w => R.registryKey(w, 3, 'c');
  const base = k(world());
  const w = world(); w.states['light.a'].state = 'off'; w.states = { ...w.states };
  assert.equal(k(w), base);
  const mut = [
    w => { w.entities['light.a'].area_id = 'hall'; },
    w => { w.entities['light.a'].labels = ['x']; },
    w => { w.entities['light.a'].hidden = true; },
    w => { w.entities['light.a'].entity_category = 'config'; },
    w => { w.entities['light.a'].device_id = null; },
    w => { w.devices.d1.area_id = 'kitchen'; },
    w => { w.areas.hall.name = 'Hall2'; },
    w => { w.areas.hall.floor_id = null; },
    w => { w.floors.f0.level = 1; },
    w => { w.floors.f0.name = 'Base'; },
    w => { w.entities['light.a'].name = 'N'; },
    w => { w.entities['light.a'].icon = 'mdi:x'; },
    w => { w.entities['light.a'].platform = 'hue'; },
    w => { w.devices.d1.name = 'Lamp2'; },
    w => { w.devices.d1.name_by_user = 'Mine'; },
    w => { w.devices.d1.labels = []; },
    w => { w.areas.hall.icon = 'mdi:y'; },
    w => { w.areas.kitchen.labels = []; },
    w => { w.areas.hall.temperature_entity_id = 'sensor.t'; },
    w => { w.areas.hall.humidity_entity_id = 'sensor.h'; },
    w => { w.states['sensor.new'] = { state: '1', attributes: {} }; },
  ];
  for (const [i, m] of mut.entries()) { const x = world(); m(x); assert.notEqual(k(x), base, `mutation ${i}`); }
  const unset = world(); for (const a of Object.values(unset.areas)) { a.temperature_entity_id = null; a.humidity_entity_id = null; }
  assert.equal(k(unset), base, 'areas without a sensor setting keep their old key');
  assert.notEqual(R.registryKey(world(), 4, 'c'), base);
  assert.notEqual(R.registryKey(world(), 3, 'd'), base);
  const lab = world(); lab.entities['light.a'].labels = ['b', 'a'];
  const lab2 = world(); lab2.entities['light.a'].labels = ['a', 'b'];
  assert.equal(k(lab), k(lab2));
});

test('cache with stable identity: an in-place mutation of the same objects rebuilds, state churn does not', () => {
  R.registryCacheReset();
  const w = world();
  let n = 0;
  const build = () => ({ n: ++n });
  const v1 = R.registryCached(w, 0, 'c', build);
  assert.equal(R.registryCached(w, 0, 'c', build), v1);
  w.states = { ...w.states }; w.states['light.a'] = { ...w.states['light.a'], state: 'off' };
  assert.equal(R.registryCached(w, 0, 'c', build), v1);
  assert.equal(n, 1);
  w.entities['light.a'].hidden = true;          // same hass and entities object, mutated in place
  const v2 = R.registryCached(w, 0, 'c', build);
  assert.notEqual(v2, v1);
  assert.equal(n, 2);
});

test('cache: an in-place change of only a device label or only an area label rebuilds the model', () => {
  for (const m of [w => { w.devices.d1.labels = []; }, w => { w.areas.kitchen.labels = []; }]) {
    R.registryCacheReset();
    const w = world();
    let n = 0;
    const build = () => ({ n: ++n });
    R.registryCached(w, 0, 'c', build);
    m(w);
    assert.equal(R.registryCached(w, 0, 'c', build).n, 2);
  }
});

test('cache with replaced identity: equal content reuses, changed content rebuilds', () => {
  R.registryCacheReset();
  const clone = w => ({ ...w, entities: JSON.parse(JSON.stringify(w.entities)), devices: { ...w.devices }, areas: { ...w.areas }, floors: { ...w.floors } });
  let n = 0;
  const build = () => ({ n: ++n });
  const w = world();
  const v1 = R.registryCached(w, 0, 'c', build);
  const same = clone(w);
  assert.equal(R.registryCached(same, 0, 'c', build), v1);
  assert.equal(n, 1);
  assert.equal(R.registryCached(same, 0, 'c', build), v1);   // refreshed identity entry
  const changed = clone(w); changed.entities['light.b'].area_id = 'hall';
  assert.notEqual(R.registryCached(changed, 0, 'c', build), v1);
  assert.equal(n, 2);
  assert.notEqual(R.registryCached(changed, 0, 'other', build), v1);   // other config: own entry
  assert.equal(n, 3);
  R.registryCached(changed, 0, 'c', build);
  assert.equal(n, 3);
});

test('cache: a state-only entity appearing with all registry objects identical rebuilds', () => {
  R.registryCacheReset();
  const w = world();
  let n = 0;
  const build = () => ({ n: ++n });
  R.registryCached(w, 0, 'c', build);
  w.states['sensor.fresh'] = { state: '1', attributes: {} };   // no registry object changes
  const again = R.registryCached(w, 0, 'c', build);
  assert.equal(n, 2);
  assert.equal(again.n, 2);
});

test('G1 reasons in order, include beats all but disabled and restored, infrastructure unlisted', () => {
  const w = world();
  w.states['light.r'] = { state: 'on', attributes: { restored: true } };
  w.states['sun.sun'] = { state: 'x', attributes: {} };
  w.states['sensor.batt'] = { state: '5', attributes: { device_class: 'battery' } };
  w.states['sensor.cfg'] = { state: '5', attributes: {} };
  w.states['light.off'] = { state: 'on', attributes: {} };
  w.states['light.hid'] = { state: 'on', attributes: {} };
  w.states['light.ex'] = { state: 'on', attributes: {} };
  w.states['light.ah'] = { state: 'on', attributes: {} };
  w.entities['sensor.batt'] = ent('sensor.batt', { entity_category: 'diagnostic' });
  w.entities['sensor.cfg'] = ent('sensor.cfg', { entity_category: 'config', hidden: true });
  w.entities['light.hid'] = ent('light.hid', { hidden: true });
  w.entities['light.ah'] = ent('light.ah', { area_id: 'kitchen' });
  const reg = R.readRegistry(w, { display: { entities: [{ ei: 'light.off', disabled: true }] } });
  const c = cfg({ exclude: { ids: ['light.ex'], areas: [], labels: [] }, areas: { hide: ['kitchen'] } });
  const out = R.eligibility(reg, w, c);
  const why = Object.fromEntries(out.hidden.map(h => [h.entity_id, h.reason]));
  assert.deepEqual(plain(why), { 'light.a': 'label', 'light.b': 'area_hidden', 'sensor.cfg': 'ha_hidden', 'light.r': 'restored',
    'light.off': 'disabled', 'light.hid': 'ha_hidden', 'light.ex': 'exclude', 'light.ah': 'area_hidden' });
  assert.ok(out.eligible.includes('sensor.batt'));
  assert.ok(out.eligible.includes('sensor.s'));
  assert.ok(!out.eligible.includes('sun.sun') && !why['sun.sun']);
  assert.equal(out.hidden.length, new Set(out.hidden.map(h => h.entity_id)).size);
  // include
  const inc = R.eligibility(reg, w, cfg({ include: { ids: ['light.a', 'light.hid', 'light.r', 'light.off'], areas: ['kitchen'], labels: [] },
    areas: { hide: ['kitchen'] } }));
  const why2 = Object.fromEntries(inc.hidden.map(h => [h.entity_id, h.reason]));
  assert.deepEqual(plain(why2), { 'light.r': 'restored', 'light.off': 'disabled', 'sensor.cfg': 'ha_hidden' });
  assert.ok(inc.eligible.includes('light.a') && inc.eligible.includes('light.hid') && inc.eligible.includes('light.b'));
});

test('category and domain reasons; label selectors use raw labels', () => {
  const N = load({ NEVER_DOMAINS: new Set(['camera']) });
  const w = { states: { 'camera.c': { state: 'idle', attributes: {} }, 'sensor.d': { state: '1', attributes: {} }, 'light.l': { state: 'on', attributes: {} } },
    entities: { 'sensor.d': ent('sensor.d', { entity_category: 'diagnostic' }), 'light.l': ent('light.l', { labels: ['mine'] }) }, devices: {}, areas: {}, floors: {} };
  const reg = N.readRegistry(w, null);
  const o = N.eligibility(reg, w, cfg({ exclude: { ids: [], areas: [], labels: ['mine'] } }));
  assert.deepEqual(plain(o.hidden), [{ entity_id: 'camera.c', reason: 'domain' }, { entity_id: 'sensor.d', reason: 'category' },
    { entity_id: 'light.l', reason: 'exclude' }]);
  assert.equal(o.eligible.length, 0);
});

test('only the probed fields are read', () => {
  const allowed = {
    entities: ['entity_id', 'device_id', 'area_id', 'labels', 'hidden', 'entity_category', 'name', 'icon', 'platform'],
    devices: ['id', 'area_id', 'name', 'name_by_user', 'labels'],
    areas: ['area_id', 'name', 'floor_id', 'icon', 'labels', 'temperature_entity_id', 'humidity_entity_id'],
    floors: ['floor_id', 'name', 'level'],
  };
  const w = world();
  const seen = { entities: new Set(), devices: new Set(), areas: new Set(), floors: new Set() };
  for (const group of Object.keys(seen)) for (const k of Object.keys(w[group])) {
    w[group][k] = new Proxy({ ...w[group][k], extra: 1, manufacturer: 'x' }, { get(t, p) { if (typeof p === 'string') seen[group].add(p); return t[p]; } });
  }
  const reg = R.readRegistry(w, null);
  R.eligibility(reg, w, cfg());
  R.registryKey(w, 0, 'c');
  for (const g of Object.keys(seen)) for (const p of seen[g]) assert.ok(allowed[g].includes(p), `${g}.${p} is not a probed field`);
});

test('cache: every call hashes, so a changed device, label count or config rebuilds even with the same entities object', () => {
  R.registryCacheReset();
  const w = world();
  let n = 0;
  const build = () => ({ n: ++n });
  R.registryCached(w, 0, 'c', build);
  const dev = { ...w, devices: { d1: { ...w.devices.d1, area_id: 'kitchen' } } };
  assert.equal(R.registryCached(dev, 0, 'c', build).n, 2);
  assert.equal(R.registryCached(dev, 1, 'c', build).n, 3);
});
