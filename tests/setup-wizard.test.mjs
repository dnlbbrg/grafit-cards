// The first-run wizard without a browser (plan 2026-11-28 §5, wizard spec 10.1): the trigger rules, the write, the save sequence, the rows and the words.
// Run: node --test tests/setup-wizard.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { loadSrc, stubContext } from './lib/load.mjs';

// timers are ours: the save sequence waits 10 s for an answer
const clock = { now: 0, q: [], id: 0 };
const ctx = stubContext({
  setTimeout: (fn, ms) => { const id = ++clock.id; clock.q.push({ id, at: clock.now + ms, fn }); return id; },
  clearTimeout: id => { clock.q = clock.q.filter(x => x.id !== id); },
});
const names = readdirSync(new URL('../card/src/', import.meta.url)).filter(f => f.endsWith('.js') && !/^99-/.test(f)).sort().map(f => f.slice(0, -3));
const S = loadSrc(names, ['setupShouldOpen', 'setupApply', 'setupSave', 'setupRead', 'setupHash', 'setupUrlPath', 'setupRooms', 'setupFavRows', 'setupSummary', 'setupFoundCells', 'setupStepClamp', 'setupInStage',
  'WIZARD_PATHS', 'SETUP_VERSION', 'arrangeApply', 'normalizeStrategy', 'planCfgOf', 'buildPlan', 'HouseWorld', 'STRINGS'], ctx);
const { setupShouldOpen, setupApply, setupSave, setupRead, setupHash, setupUrlPath, setupRooms, setupFavRows, setupSummary, setupFoundCells, setupStepClamp, WIZARD_PATHS, arrangeApply, normalizeStrategy, planCfgOf, buildPlan, HouseWorld, STRINGS } = S;
const js = v => JSON.parse(JSON.stringify(v));
const NOW = new Date('2026-11-24T10:00:00Z');
const NOEXTRAS = { labels: null, energy: null, display: null, degraded: [] };
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise(r => setImmediate(r)); };
const advance = async ms => {
  const end = clock.now + ms;
  for (;;) {
    await flush();
    const next = clock.q.filter(x => x.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
    if (!next) break;
    clock.q = clock.q.filter(x => x.id !== next.id); clock.now = next.at; next.fn();
  }
  clock.now = end; await flush();
};
const deepFreeze = o => { if (o && typeof o === 'object') { Object.values(o).forEach(deepFreeze); Object.freeze(o); } return o; };

// ---- the trigger ------------------------------------------------------------------------------------------------------

const OK = () => ({ config: { _grafit_setup: 1, _grafit_origin: 'home' }, hass: { user: { is_admin: true } }, search: '', storage: { getItem: () => null }, urlPath: 'dash', opened: {}, entities: 12, inStage: false });
const open = over => setupShouldOpen({ ...OK(), ...over });

test('setupShouldOpen: the base case opens, and each rule closes it when only its input flips', () => {
  assert.equal(open(), true);
  const cases = {
    'not admin': { hass: { user: { is_admin: false } } },
    'is_admin missing': { hass: { user: {} } },
    'no user': { hass: {} },
    'wall screen': { config: { ...OK().config, screen: 'wall' } },
    'tv screen': { config: { ...OK().config, screen: 'tv' } },
    'eink screen': { config: { ...OK().config, screen: 'eink' } },
    'wall view': { config: { ...OK().config, _grafit_origin: 'wall' } },
    'grafit-screen parameter': { search: '?grafit-screen=wall' },
    'kiosk parameter': { search: '?kiosk' },
    'demo': { config: { ...OK().config, demo: 'family' } },
    'two entities': { entities: 2 },
    'no plan': { entities: undefined },
    'setup already stored (no marker)': { config: { _grafit_origin: 'home' } },
    'later flag': { storage: { getItem: k => (k === 'grafit-setup-later:dash' ? '1' : null) } },
    'opened already': { opened: { dash: true } },
    'no url path': { urlPath: null },
    'preview marker': { config: { ...OK().config, _grafit_preview: 1 } },
    'inside a preview stage': { inStage: true },
  };
  for (const [name, over] of Object.entries(cases)) assert.equal(open(over), false, name);
});

test('setupShouldOpen: a throwing storage counts as no later flag', () => {
  assert.equal(open({ storage: { getItem() { throw new Error('denied'); } } }), true);
  assert.equal(open({ storage: null }), true);
});

test('setupShouldOpen: ?grafit-setup opens a dashboard that has its setup, ignores the later flag and needs the home view', () => {
  const later = { getItem: () => '1' };
  assert.equal(open({ config: { _grafit_origin: 'home' }, search: '?grafit-setup', storage: later }), true);
  assert.equal(open({ config: { _grafit_origin: 'rooms' }, search: '?grafit-setup' }), false, 'another view ignores the parameter');
  assert.equal(open({ config: { _grafit_origin: 'home', _grafit_preview: 1 }, search: '?grafit-setup' }), false, 'a preview card never opens it');
  assert.equal(open({ config: { _grafit_origin: 'home' }, search: '?grafit-setup', opened: { dash: true } }), false);
  assert.equal(open({ config: { _grafit_origin: 'home' }, search: '?grafit-setup', hass: { user: { is_admin: false } } }), false);
});

test('setupUrlPath: the first path segment, null on none or /config', () => {
  assert.equal(setupUrlPath('/grafit-show/home'), 'grafit-show');
  assert.equal(setupUrlPath('/lovelace/home'), 'lovelace');
  assert.equal(setupUrlPath('/config/areas'), null);
  assert.equal(setupUrlPath('/'), null);
  assert.equal(setupUrlPath(undefined), null);
});

test('setupInStage: a data-pv ancestor through shadow hosts', () => {
  const el = (attrs, parent, host) => ({ nodeType: 1, hasAttribute: k => !!attrs[k], parentNode: parent || null, host });
  const stage = el({ 'data-pv': 1 });
  const card = el({}, { nodeType: 11, parentNode: null, host: stage });
  assert.equal(S.setupInStage(card), true);
  assert.equal(S.setupInStage(el({}, el({}))), false);
});

test('setupHash: stable over key order, different for different values', () => {
  assert.equal(setupHash({ a: 1, b: { c: [1, 2], d: 'x' } }), setupHash({ b: { d: 'x', c: [1, 2] }, a: 1 }));
  assert.notEqual(setupHash({ a: 1 }), setupHash({ a: 2 }));
  assert.notEqual(setupHash({ a: [1, 2] }), setupHash({ a: [2, 1] }));
});

// ---- the write ----------------------------------------------------------------------------------------------------------

const OPENED = { type: 'custom:grafit', palette: 'ha', areas: { hide: ['kitchen'] }, eink: { refresh: 15 } };

test('setupApply: an untouched draft writes only setup', () => {
  const out = setupApply(OPENED, OPENED, JSON.parse(JSON.stringify(OPENED)), 'finish');
  assert.deepEqual(js(out), { ...OPENED, setup: 1 });
});

test('setupApply: a changed path replaces only that path; what changed elsewhere after the open survives', () => {
  const fresh = { ...OPENED, layout: { keys: { a: ['light.x'] }, flow: true }, areas: { hide: ['kitchen'], order: ['b', 'a'] }, mystery: { keep: 1 } };
  const draft = { ...OPENED, areas: { hide: ['kitchen', 'attic'] } };
  const out = setupApply(fresh, OPENED, draft, 'finish');
  assert.deepEqual(js(out), { ...fresh, areas: { hide: ['kitchen', 'attic'], order: ['b', 'a'] }, setup: 1 });
});

test('setupApply: values equal to the defaults are deleted, nothing of the inputs is mutated or shared', () => {
  const opened = deepFreeze({ type: 'custom:grafit', palette: 'ha', wall: { view: false } });
  const draft = deepFreeze({ type: 'custom:grafit', wall: { view: false }, favorites: ['scene.a', { id: 'scene.b', name: 'B' }], favorites_auto: false });
  const fresh = deepFreeze({ ...js(opened) });
  const out = setupApply(fresh, opened, draft, 'finish');
  assert.ok(!('palette' in out), 'palette back to automatic is no key');
  assert.deepEqual(js(out.favorites), ['scene.a', { id: 'scene.b', name: 'B' }]);
  assert.equal(out.favorites_auto, false);
  assert.notEqual(out.favorites, draft.favorites, 'the output shares no array with the draft');
  assert.equal(out.setup, 1);
});

test('setupApply: skip writes only setup', () => {
  const draft = { ...OPENED, areas: { hide: [] }, palette: 'grafit' };
  assert.deepEqual(js(setupApply(OPENED, OPENED, draft, 'skip')), { ...OPENED, setup: 1 });
});

test('C2: a config written by setupApply after an arrange save keeps every layout and areas.order key byte for byte, and the reverse keeps setup and favorites_auto', () => {
  const arranged = js(arrangeApply({ type: 'custom:grafit', favorites: [{ id: 'scene.a' }, { id: 'scene.b' }] },
    { rooms: ['b', 'a', 'c'], keys: { a: ['light.2', 'light.1'] }, favorites: ['scene.b', 'scene.a'] }, { auto: { rooms: ['a', 'b', 'c'], keys: { a: ['light.1', 'light.2'] }, favorites: ['scene.a', 'scene.b'] } }));
  assert.ok(arranged.layout && arranged.areas.order, 'the arrange save wrote order keys');
  const draft = { ...js(arranged), areas: { ...arranged.areas, hide: ['c'] } };
  const out = setupApply(arranged, arranged, draft, 'finish');
  assert.equal(JSON.stringify(out.layout), JSON.stringify(arranged.layout));
  assert.equal(JSON.stringify(out.areas.order), JSON.stringify(arranged.areas.order));
  assert.deepEqual(js(out.areas.hide), ['c']);
  const back = js(arrangeApply(out, { rooms: ['a', 'b', 'c'], keys: {}, favorites: null }, { auto: { rooms: ['c', 'b', 'a'], keys: {}, favorites: [] } }));
  assert.equal(back.setup, 1);
  const own = setupApply({ type: 'custom:grafit' }, { type: 'custom:grafit' }, { type: 'custom:grafit', favorites_auto: false, favorites: ['scene.a'] }, 'finish');
  assert.equal(js(arrangeApply(own, { rooms: null, keys: {}, favorites: ['scene.a'] }, { auto: { favorites: [] } })).favorites_auto, false);
});

test('WIZARD_PATHS names the paths of the four steps, and a config with them normalises without unknown keys', () => {
  assert.deepEqual([...WIZARD_PATHS].sort(), ['areas.hide', 'favorites', 'favorites_auto', 'layout.favorites', 'palette', 'font', 'wall.area', 'wall.view'].sort());
  const out = setupApply({ type: 'custom:grafit' }, { type: 'custom:grafit' }, { type: 'custom:grafit', areas: { hide: ['a'] }, favorites: ['scene.a'], favorites_auto: false, wall: { view: false, area: 'a' }, palette: 'ha', font: 'ha' }, 'finish');
  assert.deepEqual(js(normalizeStrategy(out).unknown), []);
});

// ---- the save sequence ----------------------------------------------------------------------------------------------------

function fakeHass({ stored, fail, hang } = {}) {
  const calls = [];
  return {
    calls, stored: stored || { strategy: { type: 'custom:grafit', palette: 'ha' }, title: 'Mine' },
    callWS(msg) {
      calls.push(js(msg));
      if (msg.type === 'lovelace/config') return Promise.resolve(js(this.stored));
      if (hang) return new Promise(() => {});
      if (fail) return Promise.reject(fail);
      this.stored = js(msg.config);
      return Promise.resolve(null);
    },
  };
}

test('the read asks lovelace/config with force and gives the strategy, null for a strategy of another kind', async () => {
  const h = fakeHass();
  assert.deepEqual(js(await setupRead(h, 'dash')), { type: 'custom:grafit', palette: 'ha' });
  assert.deepEqual(h.calls, [{ type: 'lovelace/config', url_path: 'dash', force: true }]);
  assert.equal(await setupRead(fakeHass({ stored: { strategy: { type: 'custom:other' } } }), 'dash'), null);
  assert.equal(await setupRead(fakeHass({ stored: {} }), 'dash'), null);
  assert.deepEqual(fakeHass().calls, []);
  const d = fakeHass();
  await setupRead(d, 'lovelace');
  assert.equal(d.calls[0].url_path, null, 'the default dashboard has no url_path');
});

test('Fertig reads again, then saves with the same url_path and keeps the other top level keys', async () => {
  const h = fakeHass({ stored: { strategy: { type: 'custom:grafit', palette: 'ha', layout: { flow: true } }, title: 'Mine' } });
  const opened = { type: 'custom:grafit', palette: 'ha' };
  const r = await setupSave(h, 'dash', opened, { type: 'custom:grafit', palette: 'ha', areas: { hide: ['a'] } }, 'finish', 'de');
  assert.deepEqual(js(r), { ok: true });
  assert.deepEqual(js(h.calls.map(c => c.type)), ['lovelace/config', 'lovelace/config/save']);
  assert.ok(h.calls.every(c => c.url_path === 'dash'));
  assert.deepEqual(js(h.stored), { strategy: { type: 'custom:grafit', palette: 'ha', layout: { flow: true }, areas: { hide: ['a'] }, setup: 1 }, title: 'Mine' });
});

test('a dashboard that is no Grafit dashboard any more is not saved', async () => {
  const h = fakeHass({ stored: { strategy: { type: 'custom:other' } } });
  assert.deepEqual(js(await setupSave(h, 'dash', {}, {}, 'finish', 'de')), { ok: false, gone: true });
  assert.deepEqual(js(h.calls.map(c => c.type)), ['lovelace/config']);
});

test('a rejected save gives its message as the reason', async () => {
  const r = await setupSave(fakeHass({ fail: { code: 'unauthorized', message: 'Unauthorized' } }), 'dash', {}, {}, 'finish', 'de');
  assert.deepEqual(js(r), { ok: false, reason: 'Unauthorized' });
  assert.deepEqual(js(await setupSave(fakeHass({ fail: { code: 'connection_lost' } }), 'dash', {}, {}, 'skip', 'de')), { ok: false, reason: 'connection_lost' });
});

test('a save that never answers ends after 10 s with the timeout words', async () => {
  const p = setupSave(fakeHass({ hang: true }), 'dash', {}, {}, 'finish', 'de');
  let done = null;
  p.then(r => { done = r; });
  await advance(9999);
  assert.equal(done, null);
  await advance(2);
  assert.deepEqual(js(done), { ok: false, reason: STRINGS.de['setup.err_timeout'] });
});

// ---- the rows -------------------------------------------------------------------------------------------------------------

const planOf = (house, cfg = {}) => {
  const hass = new HouseWorld(house, { now: NOW }).hass, pc = planCfgOf(normalizeStrategy(cfg));
  return { hass, plan: buildPlan(hass, NOEXTRAS, pc, NOW), full: buildPlan(hass, NOEXTRAS, { ...pc, areas: { ...pc.areas, hide: [] } }, NOW) };
};

test('setupRooms: floors with their rooms, hidden rooms off, rooms without devices counted not listed', () => {
  const { full } = planOf('family');
  const all = setupRooms(full, []);
  assert.ok(all.floors.length >= 2 && all.all >= 6);
  assert.equal(all.shown, all.all);
  const first = all.floors[0].rows[0].id;
  const less = setupRooms(full, [first]);
  assert.equal(less.shown, all.all - 1);
  assert.equal(less.floors[0].rows[0].on, false);
  assert.ok(all.floors.every(f => f.rows.every(r => r.name && r.n > 0)));
});

test('setupFavRows: the Home keys with a plain reason each, the configured name first', () => {
  const { hass, plan } = planOf('family');
  const rows = setupFavRows(plan, {}, hass, 'de');
  assert.equal(rows.length, plan.home.keys.length);
  assert.ok(rows.length > 2);
  for (const r of rows) assert.ok(r.title && r.sub && !/Entit/.test(r.title + r.sub), `${r.id}: ${r.sub}`);
  const own = planOf('family', { favorites: [{ id: rows[1].id, name: 'Mein Name' }], favorites_auto: false });
  const o = setupFavRows(own.plan, { favorites: [{ id: rows[1].id, name: 'Mein Name' }], favorites_auto: false }, hass, 'de');
  assert.deepEqual(js(o.map(r => [r.id, r.title, r.sub])), [[rows[1].id, 'Mein Name', STRINGS.de['setup.src_favorite']]]);
});

test('setupSummary: rooms, keys, wall tablet and look, in the words of the language', () => {
  const { plan, full } = planOf('family', { areas: { hide: [] } });
  const sum = (draft, lng) => setupSummary({ plan, full }, draft, lng);
  const rows = sum({ type: 'custom:grafit', wall: { view: false }, palette: 'phases' }, 'de');
  // the look is two rows now (spec 5.6): colours and type
  assert.deepEqual(js(rows.map(r => r.label)), ['Räume', 'Tasten oben', 'Wandtablet', 'Farben', 'Schrift']);
  assert.match(rows[0].value, /^\d+ von \d+ sichtbar$/);
  assert.match(rows[1].value, /von Grafit gewählt$/);
  assert.equal(rows[2].value, 'Nein');
  assert.equal(rows[3].value, 'Nach Tageszeit');
  assert.equal(rows[4].value, 'Archivo');
  assert.match(sum({ type: 'custom:grafit', favorites_auto: false }, 'en')[1].value, /picked by you$/);
  assert.equal(sum({ type: 'custom:grafit' }, 'en')[2].value, 'Yes');
});

test('setupFoundCells: counts of the whole house in reading order, floors only above one, the weather is a "ja", nothing for a house without areas', () => {
  const { plan } = planOf('family', { areas: { hide: [] } });
  const cells = setupFoundCells(plan, 'de');
  assert.equal(cells[0].key, 'rooms');
  assert.ok(cells.every(c => c.n && c.label), 'every cell has a count and a label');
  assert.ok(!cells.some(c => c.key === 'floors') || plan.counts.floors > 1);
  const w = cells.find(c => c.key === 'weather');
  if (w) assert.equal(w.n, 'ja');
  assert.deepEqual(js(setupFoundCells({ synthetic: true, counts: { rooms: 3 } }, 'de')), []);
  assert.deepEqual(js(setupFoundCells({ counts: { rooms: 0 } }, 'de')), []);
  assert.equal(setupFoundCells(plan, 'en')[0].label, 'Rooms');
});

test('setupStepClamp: a stored step is 0 to 4, a stored 5 resumes at 4, junk at 0', () => {
  assert.deepEqual([0, 1, 4, 5, 9, -2, 2.7, 'x', null, undefined].map(setupStepClamp), [0, 1, 4, 4, 4, 0, 2, 0, 0, 0]);
});
