// Arrange mode, controller and config writer (arrange spec 4.4, 5, plan 4.3, 4.6, 4.8): arrangeApply as a pure function, then the Arrange
// singleton against a hass stand-in with a recording websocket and a fake clock. The real plan builds the orders (nothing is copied).
// Run: node --test tests/arrange-apply.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const clock = { now: 0, q: [], id: 0 };
const loc = { pathname: '/lovelace/home', reloads: 0, reload() { loc.reloads++; } };
const props = new Map();
const ctx = stubContext({
  location: loc,
  setTimeout: (fn, ms) => { const id = ++clock.id; clock.q.push({ id, at: clock.now + ms, fn }); return id; },
  clearTimeout: id => { clock.q = clock.q.filter(x => x.id !== id); },
  window: { addEventListener() {}, removeEventListener() {} },
  document: { body: { appendChild() {} }, documentElement: { style: { setProperty: (k, v) => props.set(k, v), removeProperty: k => props.delete(k) } },
    createElement: () => ({ remove() {} }) },
});
const S = loadSrc(['00-util', '02-config', '11-registry', '12-classify', '13-household', '14-shared', '17-reorder', '82a-editor-ui', '87b-arrange'],
  ['Arrange', 'arrangeApply', 'arrangeOrders', 'arrangeCloseDialog', 'arrangeDialogOf', 'GrafitArrangeBar'], ctx);
const { Arrange, arrangeApply, arrangeOrders, arrangeCloseDialog } = S;
const js = v => JSON.parse(JSON.stringify(v));   // the vm context has other prototypes

const flush = async () => { for (let i = 0; i < 12; i++) await new Promise(r => setImmediate(r)); };
const advance = async ms => {
  const end = clock.now + ms;
  for (;;) {
    await flush();
    const next = clock.q.filter(x => x.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
    if (!next) break;
    clock.q = clock.q.filter(x => x !== next);
    clock.now = next.at;
    next.fn();
  }
  clock.now = end;
  await flush();
};

// ---------- the pure writer ----------
const AUTO = { rooms: ['a', 'b', 'c'], keys: { a: ['l1', 'l2', 'l3'], b: ['m1', 'm2'] }, favorites: ['scene.x', 'scene.y', 'scene.z'] };
const BASE = { type: 'custom:grafit', views: { order: ['rooms', 'lights'], hide: ['energy'] }, areas: { hide: ['g'], merge: [{ into: 'a', from: ['d'] }] }, demo: false,
  palette: 'dark', font: 'ha', language: 'de', switches: 'outlets', setup: 2, favorites_auto: false,
  favorites: [{ id: 'scene.x', name: 'Morgen', icon: 'sun' }, 'scene.z', { id: 'scene.q', name: 'Frei' }] };
const pend = o => ({ rooms: null, keys: {}, favorites: null, ...o });
const apply = (strategy, p, auto = AUTO) => js(arrangeApply(strategy, p, { auto }));

test('arrangeApply keeps every unrelated key byte for byte and never mutates its input', () => {
  const before = JSON.stringify(BASE);
  const out = apply(BASE, pend({ rooms: ['c', 'a', 'b'], keys: { a: ['l3', 'l1', 'l2'] }, favorites: ['scene.z', 'scene.y', 'scene.x'] }));
  assert.equal(JSON.stringify(BASE), before);
  for (const k of ['type', 'views', 'demo', 'palette', 'font', 'language', 'switches', 'setup', 'favorites_auto']) assert.equal(JSON.stringify(out[k]), JSON.stringify(BASE[k]), k);
  assert.deepEqual(out.areas.hide, ['g']);
  assert.deepEqual(out.areas.merge, BASE.areas.merge);
});

test('a rooms order that differs is written, with layout.flow true', () => {
  const out = apply({ type: 'custom:grafit' }, pend({ rooms: ['c', 'a', 'b'] }));
  assert.deepEqual(out.areas.order, ['c', 'a', 'b']);
  assert.equal(out.layout.flow, true);
});

test('a rooms order equal to the automatic one deletes areas.order and keeps layout.flow', () => {
  const out = apply({ type: 'custom:grafit', areas: { order: ['c', 'b', 'a'], hide: ['g'] }, layout: { flow: true } }, pend({ rooms: ['a', 'b', 'c'] }));
  assert.deepEqual(out.areas, { hide: ['g'] });
  assert.equal(out.layout.flow, true);
  const bare = apply({ type: 'custom:grafit', areas: { order: ['c', 'b', 'a'] } }, pend({ rooms: ['a', 'b', 'c'] }));
  assert.ok(!('areas' in bare), 'an empty areas block is deleted');
  assert.deepEqual(bare.layout, { flow: true });
});

test('layout.keys follow the diff only rule per room and an empty layout is deleted', () => {
  const set = apply({ type: 'custom:grafit' }, pend({ keys: { a: ['l3', 'l1', 'l2'], b: ['m1', 'm2'] } }));
  assert.deepEqual(set.layout, { keys: { a: ['l3', 'l1', 'l2'] } }, 'b equals the automatic order and leaves no trace');
  const back = apply({ type: 'custom:grafit', layout: { keys: { a: ['l3', 'l1', 'l2'] } } }, pend({ keys: { a: ['l1', 'l2', 'l3'] } }));
  assert.ok(!('layout' in back), 'arranging back to automatic leaves no layout');
  assert.ok(!('areas' in back));
});

test('the Home key row writes layout.favorites and keeps the explicit favourites in step', () => {
  const out = apply(BASE, pend({ favorites: ['scene.z', 'scene.y', 'scene.x'] }));
  assert.deepEqual(out.layout.favorites, ['scene.z', 'scene.y', 'scene.x']);
  assert.deepEqual(out.favorites, ['scene.z', BASE.favorites[0], BASE.favorites[2]], 'z and x swap slots, q stays, names and icons stay');
  const auto = apply(BASE, pend({ favorites: ['scene.x', 'scene.y', 'scene.z'] }));
  assert.ok(!('layout' in auto), 'equal to the automatic row leaves no layout.favorites');
});

test('caps cut long lists from the end and the number of areas', () => {
  const ids = Array.from({ length: 130 }, (_, i) => `a${i}`);
  const out = apply({ type: 'custom:grafit' }, pend({ rooms: ids, favorites: ids }), { rooms: [], keys: {}, favorites: [] });
  assert.equal(out.areas.order.length, 120);
  assert.equal(out.areas.order[119], 'a119');
  assert.equal(out.layout.favorites.length, 120);
  const keys = Object.fromEntries(Array.from({ length: 210 }, (_, i) => [`r${i}`, ['x', 'y']]));
  assert.equal(Object.keys(apply({ type: 'custom:grafit' }, pend({ keys }), { rooms: [], keys: {}, favorites: [] }).layout.keys).length, 200);
});

test('a stored list is replaced as a whole, stale ids go with it', () => {
  const out = apply({ type: 'custom:grafit', layout: { keys: { a: ['gone', 'l1', 'l2', 'l3'] } } }, pend({ keys: { a: ['l2', 'l1', 'l3'] } }));
  assert.deepEqual(out.layout.keys.a, ['l2', 'l1', 'l3']);
});

// ---------- the controller ----------
const light = (id, area) => [`light.${id}`, 'on', { friendly_name: id, supported_color_modes: ['brightness'] }, { area_id: area }];
function world() {
  const hass = { states: {}, entities: {}, devices: {}, areas: {}, config: {}, panels: { lovelace: { component_name: 'lovelace' }, 'dash-x': { component_name: 'lovelace' }, map: { component_name: 'map' } },
    user: { is_admin: true }, calls: [] };
  const st = [light('l1', 'a1'), light('l2', 'a1'), light('l3', 'a1'), light('m1', 'a2'), light('m2', 'a2'), light('m3', 'a2'), light('n1', 'a3'), light('n2', 'a3'), light('n3', 'a3')];
  for (const [id, state, attributes, reg] of st) {
    hass.states[id] = { entity_id: id, state, attributes, last_changed: '2026-11-24T08:00:00Z' };
    hass.entities[id] = { entity_id: id, device_id: null, area_id: reg.area_id, labels: [], hidden: false, entity_category: null, name: null, icon: null, platform: 'test' };
  }
  for (const id of ['a1', 'a2', 'a3']) hass.areas[id] = { area_id: id, name: id.toUpperCase(), floor_id: null, icon: null, labels: [] };
  hass.stored = { strategy: { type: 'custom:grafit', palette: 'dark', setup: 1 }, extra: 'kept' };
  hass.fail = null;
  hass.callWS = async msg => {
    hass.calls.push(js(msg));
    if (msg.type === 'lovelace/config') return js(hass.stored);
    if (msg.type === 'lovelace/config/save') { if (hass.fail) throw new Error(hass.fail); hass.stored = js(msg.config); return null; }
    return null;
  };
  return hass;
}
const reset = (path = '/lovelace/home') => {
  Arrange.stop();
  clock.q = []; clock.now = 0; loc.reloads = 0; loc.pathname = path; props.clear();
  Arrange.cards = () => [];
};

test('start refuses a non-admin, a foreign panel, a take-over dashboard and demo mode, each with its reason', async () => {
  reset();
  const h = world();
  h.user.is_admin = false;
  let r = js(await Arrange.start({ hass: h }));
  assert.equal(r.ok, false);
  assert.match(r.reason, /administrators/);
  assert.equal(Arrange.on, false);
  h.user.is_admin = true;
  loc.pathname = '/map/home';
  assert.match((await Arrange.start({ hass: h })).reason, /not a Grafit/);
  loc.pathname = '/lovelace/home';
  h.stored = { views: [] };
  assert.match((await Arrange.start({ hass: h })).reason, /not a Grafit/);
  h.stored = { strategy: { type: 'custom:grafit', demo: 'family' } };
  assert.match((await Arrange.start({ hass: h })).reason, /demo mode/);
  h.callWS = async () => { throw new Error('boom'); };
  assert.match((await Arrange.start({ hass: h })).reason, /could not be read/);
  assert.equal(Arrange.on, false);
});

test('start derives url_path (null on /lovelace, the segment elsewhere) and reads the effective orders', async () => {
  reset();
  const h = world();
  assert.deepEqual(js(await Arrange.start({ hass: h })), { ok: true });
  assert.equal(Arrange.urlPath, null);
  assert.deepEqual(h.calls[0], { type: 'lovelace/config', url_path: null, force: false });
  assert.equal(Arrange.on, true);
  assert.equal(Arrange.phase, 'arranging');
  assert.deepEqual(js(Arrange.base.rooms), ['a1', 'a2', 'a3']);
  assert.deepEqual(js(Arrange.base.keys.a1), ['light.l1', 'light.l2', 'light.l3']);
  reset('/dash-x/rooms');
  await Arrange.start({ hass: h });
  assert.equal(Arrange.urlPath, 'dash-x');
  assert.equal(Arrange.seg, 'dash-x');
  assert.equal(Arrange.view, 'rooms');
  reset();
});

test('order, commit and undo: the shown order is the pending one, a commit equal to the start is no change', async () => {
  reset();
  const h = world();
  await Arrange.start({ hass: h });
  const cur = ['a1', 'a2', 'a3'];
  assert.equal(Arrange.order('rooms', null, cur), cur, 'no pending: the very array that was passed');
  Arrange.commit('rooms', null, ['a2', 'a1', 'a3']);
  assert.deepEqual(js(Arrange.order('rooms', null, cur)), ['a2', 'a1', 'a3']);
  assert.equal(Arrange.changed(), 1);
  Arrange.commit('keys', 'a1', ['light.l3', 'light.l1', 'light.l2']);
  assert.equal(Arrange.changed(), 2);
  Arrange.undoLast();
  assert.equal(Arrange.changed(), 1);
  assert.deepEqual(js(Arrange.order('rooms', null, cur)), ['a2', 'a1', 'a3']);
  Arrange.commit('rooms', null, ['a1', 'a2', 'a3']);
  assert.equal(Arrange.changed(), 0, 'back at the start order');
  assert.equal(Arrange.order('rooms', null, cur), cur);
  Arrange.undoLast();
  Arrange.undoLast();
  assert.equal(Arrange.undo.length, 0);
  let n = 0;
  const off = Arrange.subscribe(() => n++);
  Arrange.commit('rooms', null, ['a3', 'a2', 'a1']);
  assert.equal(n, 1);
  off();
  Arrange.commit('rooms', null, ['a1', 'a3', 'a2']);
  assert.equal(n, 1, 'unsubscribed');
  reset();
});

test('save reads the raw config, keeps another admin\'s edits, writes the orders and clears the pending state', async () => {
  reset();
  const h = world();
  await Arrange.start({ hass: h });
  Arrange.commit('rooms', null, ['a3', 'a1', 'a2']);
  Arrange.commit('keys', 'a1', ['light.l2', 'light.l1', 'light.l3']);
  h.stored.strategy.include = ['light.l1'];   // somebody else saved meanwhile
  h.calls.length = 0;
  await Arrange.save();
  await advance(0);
  assert.equal(Arrange.error, '');
  assert.deepEqual(h.calls.map(c => c.type), ['lovelace/config', 'lovelace/config/save']);
  assert.equal(h.calls[1].url_path, null);
  assert.deepEqual(h.stored.strategy, { type: 'custom:grafit', palette: 'dark', setup: 1, include: ['light.l1'], areas: { order: ['a3', 'a1', 'a2'] },
    layout: { flow: true, keys: { a1: ['light.l2', 'light.l1', 'light.l3'] } } });
  assert.equal(h.stored.extra, 'kept', 'keys of the dashboard outside strategy stay');
  assert.equal(Arrange.phase, 'saved');
  assert.equal(Arrange.on, false, 'the cards leave arrange state at once');
  assert.equal(Arrange.changed(), 0);
  assert.equal(Arrange.undo.length, 0);
  reset();
});

test('the post-save undo within 8 s writes the previous strategy back, deep equal', async () => {
  reset();
  const h = world();
  await Arrange.start({ hass: h });
  const before = js(h.stored.strategy);
  Arrange.commit('rooms', null, ['a2', 'a1', 'a3']);
  await Arrange.save();
  await advance(0);
  assert.notDeepEqual(h.stored.strategy, before);
  Arrange.cards = () => [{ _cfg: {} }];
  await Arrange.undoSaved();
  await advance(0);
  assert.deepEqual(h.stored.strategy, before);
  assert.equal(Arrange.prev, null, 'no second undo');
  await advance(8100);
  assert.equal(Arrange.phase, 'idle', 'the bar goes after 8 s');
  reset();
});

test('a rejected save keeps the pending orders and offers another try', async () => {
  reset();
  const h = world();
  await Arrange.start({ hass: h });
  Arrange.commit('rooms', null, ['a2', 'a1', 'a3']);
  h.fail = 'unauthorized';
  await Arrange.save();
  await advance(0);
  assert.equal(Arrange.phase, 'error');
  assert.match(Arrange.error, /unauthorized/);
  assert.equal(Arrange.changed(), 1);
  assert.equal(Arrange.on, true);
  h.fail = null;
  await Arrange.save();
  await advance(0);
  assert.equal(Arrange.phase, 'saved');
  reset();
});

test('a dashboard that is no Grafit strategy any more is not overwritten', async () => {
  reset();
  const h = world();
  await Arrange.start({ hass: h });
  Arrange.commit('rooms', null, ['a2', 'a1', 'a3']);
  h.stored = { views: [{ title: 'Mine' }] };
  h.calls.length = 0;
  await Arrange.save();
  await advance(0);
  assert.equal(Arrange.phase, 'error');
  assert.match(Arrange.error, /not a Grafit/);
  assert.deepEqual(h.calls.map(c => c.type), ['lovelace/config'], 'nothing was written');
  assert.equal(Arrange.changed(), 1);
  reset();
});

test('Abbrechen: without changes it ends at once, with changes it asks, Verwerfen ends, Weiter anordnen keeps them', async () => {
  reset();
  const h = world();
  await Arrange.start({ hass: h });
  Arrange.cancel();
  assert.equal(Arrange.phase, 'idle');
  assert.equal(Arrange.on, false);
  await Arrange.start({ hass: h });
  Arrange.commit('rooms', null, ['a2', 'a1', 'a3']);
  Arrange.cancel();
  assert.equal(Arrange.phase, 'confirm-cancel');
  Arrange.keep();
  assert.equal(Arrange.phase, 'arranging');
  assert.equal(Arrange.changed(), 1);
  Arrange.cancel();
  Arrange.discard();
  assert.equal(Arrange.phase, 'idle');
  assert.equal(Arrange.changed(), 0);
  reset();
});

test('an administrator who loses the role ends arrange mode', async () => {
  reset();
  const h = world();
  await Arrange.start({ hass: h });
  Arrange.update({ ...h, user: { is_admin: false } });
  assert.equal(Arrange.on, false);
  assert.equal(Arrange.phase, 'idle');
  reset();
});

test('a saved dashboard that does not regenerate within 3 s is reloaded once, a regenerated one never', async () => {
  reset();
  const h = world();
  const old = { _cfg: { plan: 1 } };
  Arrange.cards = () => [old];
  await Arrange.start({ hass: h });
  Arrange.commit('rooms', null, ['a2', 'a1', 'a3']);
  await Arrange.save();
  await advance(2900);
  assert.equal(loc.reloads, 0, 'not yet');
  await advance(600);
  assert.equal(loc.reloads, 1);
  await advance(5000);
  assert.equal(loc.reloads, 1, 'only once');
  reset();
  await Arrange.start({ hass: h });
  Arrange.commit('rooms', null, ['a3', 'a2', 'a1']);
  await Arrange.save();
  await advance(1000);
  Arrange.cards = () => [old, { _cfg: { plan: 2 } }];   // the panel built a card with a new config
  await advance(6000);
  assert.equal(loc.reloads, 0);
  reset();
});

test('arrangeCloseDialog closes the strategy editor dialog through closeDialog, never the create dialog', () => {
  const inner = { getRootNode: () => ({ host: null }) };
  const dlg = n => ({ localName: n, closed: 0, closeDialog() { this.closed++; }, getRootNode: () => ({ host: null }) });
  const mk = host => ({ getRootNode() { return { host }; } });
  const ed = dlg('dialog-dashboard-strategy-editor'), cr = dlg('dialog-lovelace-dashboard-configure-strategy');
  assert.equal(arrangeCloseDialog(mk(ed)), true);
  assert.equal(ed.closed, 1);
  assert.equal(arrangeCloseDialog(mk(cr)), false);
  assert.equal(cr.closed, 0);
  assert.equal(arrangeCloseDialog(inner), false);
  assert.equal(arrangeCloseDialog(mk({ localName: 'dialog-dashboard-strategy-editor', getRootNode: () => ({ host: null }) })), false, 'a future HA without closeDialog');
});

test('arrangeOrders with auto ignores the stored orders, without it reads them', () => {
  const h = world();
  const s = { type: 'custom:grafit', areas: { order: ['a3', 'a2', 'a1'] }, layout: { keys: { a1: ['light.l3', 'light.l2', 'light.l1'] }, favorites: [] } };
  assert.deepEqual(js(arrangeOrders(h, s, true).rooms), ['a1', 'a2', 'a3']);
  assert.deepEqual(js(arrangeOrders(h, s, false).rooms), ['a3', 'a2', 'a1']);
  assert.deepEqual(js(arrangeOrders(h, s, false).keys.a1), ['light.l3', 'light.l2', 'light.l1']);
  assert.deepEqual(js(arrangeOrders(h, s, true).keys.a1), ['light.l1', 'light.l2', 'light.l3']);
});

test('arrangeOrders gives the loose devices a key order but never a place among the rooms', () => {
  const h = world();
  for (const id of ['x1', 'x2', 'x3']) {
    const [eid, state, attributes, reg] = light(id, null);
    h.states[eid] = { entity_id: eid, state, attributes, last_changed: '2026-11-24T08:00:00Z' };
    h.entities[eid] = { entity_id: eid, device_id: null, area_id: reg.area_id, labels: [], hidden: false, entity_category: null, name: null, icon: null, platform: 'test' };
  }
  const s = { type: 'custom:grafit', areas: { order: ['a3', 'a2', 'a1'] }, layout: { keys: { _unassigned: ['light.x3', 'light.x1', 'light.x2'] }, favorites: [] } };
  const o = arrangeOrders(h, s, false);
  assert.ok(!o.rooms.includes('_unassigned'), 'not movable among the rooms');
  assert.deepEqual(js(o.keys._unassigned), ['light.x3', 'light.x1', 'light.x2'], 'the stored key order is read');
  assert.deepEqual(js(arrangeOrders(h, s, true).keys._unassigned), ['light.x1', 'light.x2', 'light.x3'], 'auto clears it');
});
