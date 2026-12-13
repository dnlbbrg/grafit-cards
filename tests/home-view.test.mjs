// The Home view of the strategy (issue #9): Home in the order and hideable (plan), the dashboard
// stubs, the config keys, the blocks, runs, wide sections, flow rule, setup marker, rooms and the automatic floor, the glance pin of the columns.
// The editor and the browser test of the blocks live elsewhere. Run: node --test tests/home-view.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadSrc, stubContext } from './lib/load.mjs';

const HOUSES = ['empty', 'studio', 'flat', 'family', 'estate', 'noareas', 'messy', 'us', 'v1', 'sensors', 'longnames'];
const { GrafitDashboardStrategy: Dash, GrafitViewStrategy: View, vwHomeFloor, GrafitColumns, demoWorld, Shared, buildPlan, normalizeStrategy, normalizeConfig, planCfgOf } = loadSrc(
  ['00-util', '02-config', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`), '11-registry', '12-classify', '13-household', '17-reorder',
    '14-shared', '18-base', '80-strategy', '40-key', '15b-battery', '15c-people', '81-view-strategy', '88-columns'],
  ['GrafitDashboardStrategy', 'GrafitViewStrategy', 'vwHomeFloor', 'GrafitColumns', 'demoWorld', 'Shared', 'buildPlan', 'normalizeStrategy', 'normalizeConfig', 'planCfgOf'],
  stubContext({ GBase: class {} }));

const js = v => JSON.parse(JSON.stringify(v));
const NOW = new Date('2026-11-24T10:00:00Z');
const NOEXTRAS = { labels: null, energy: null, display: null, degraded: [] };
const hassOf = house => ({ ...demoWorld(house, { user: 'admin', now: NOW }).hass, locale: { language: 'en' } });
beforeEach(() => Shared._reset());

// the Home view and the dashboard stubs of a demo house under strategy options
async function home(house, options = {}) {
  Shared._reset();
  const hass = hassOf(house), dash = await Dash.generate({ type: 'custom:grafit', ...options }, hass);
  const stub = dash.views.find(v => v.path === 'home');
  return { dash, view: js(await View.generate(stub.strategy, hass)), hass };
}
const boxes = view => view.sections.map(s => s.cards).flat().filter(c => c.type === 'custom:grafit-columns');
const all = view => view.sections.flatMap(s => s.cards).flatMap(c => (c.type === 'custom:grafit-columns' ? c.cards : [c]));
const tag = c => (c.type === 'custom:grafit-glance' ? `glance:${c.topic}` : c.type === 'custom:grafit-card' ? `card:${c.view}` : c.type.replace('custom:grafit-', ''));
const planOf = (house, cfg) => js(buildPlan(hassOf(house), NOEXTRAS, cfg, NOW));
const ids = (p, key = 'views') => p[key].map(v => v.id);

// ---------- the contract: no new keys, Home as today ----------
test('contract: without home keys the Home view of every house equals the stored snapshot of the former output, rooms aside', async () => {
  const snap = JSON.parse(readFileSync(new URL('./fixtures/home-view-base.json', import.meta.url), 'utf8'));
  const stripRooms = v => ({ ...v, sections: v.sections.map(s => ({ ...s, cards: s.cards.map(c => ({ ...c, cards: c.cards.filter(x => x.type !== 'custom:grafit-room') })) })) });
  for (const house of HOUSES) {
    const { view } = await home(house);
    assert.deepEqual(stripRooms(view), stripRooms(snap[house]), `${house}: the cards besides the rooms`);
    // the rooms: the former lowest floor, except where a house has a basement (estate), whose Home shows level 0 now
    if (house !== 'estate') assert.deepEqual(view, snap[house], `${house}: whole view`);
  }
});

test('contract: the estate Home shows the rooms of level 0, not the basement', async () => {
  const { view, hass } = await home('estate');
  const plan = Shared.plan(hass, planCfgOf(normalizeStrategy({})), NOEXTRAS);
  const level0 = plan.floors.find(f => f.level === 0);
  assert.ok(plan.floors.some(f => f.level < 0 && f.level < 0), 'the house has a basement');
  assert.deepEqual(js(all(view).filter(c => c.type === 'custom:grafit-room').map(c => c.area)), js(level0.rooms.filter(id => plan.rooms[id].keys.length)));
});

// ---------- plan: Home in the order, hidden Home, fold ----------
test('plan: Home in views.order takes its place, the landing page is the first view', () => {
  // a stored order is read anchored: the editor writes the whole list
  const p = planOf('family', { views: { hide: [], order: ['rooms', 'lights', 'home', 'climate', 'security', 'media', 'weather', 'agenda'] } });
  assert.deepEqual(ids(p).slice(0, 4), ['rooms', 'lights', 'home', 'climate']);
  assert.equal(p.views[0].subview, false);
});

test('plan: views.hide with home makes Home a hidden subview after the last tab and before the wall', () => {
  const p = planOf('family', { views: { hide: ['home'], order: [] } });
  const tabs = p.views.filter(v => !v.subview);
  assert.equal(tabs.some(v => v.id === 'home'), false);
  assert.deepEqual(ids(p).slice(-2), ['home', 'wall']);
  const h = p.views.find(v => v.id === 'home');
  assert.deepEqual([h.subview, h.hidden, h.folded, h.path], [true, true, false, 'home']);
  assert.equal(p.views.indexOf(h), tabs.length, 'right after the last tab');
});

test('plan: hiding every view keeps Home a tab', () => {
  const every = ['rooms', 'lights', 'climate', 'security', 'media', 'energy', 'weather', 'agenda', 'system', 'home'];
  const p = planOf('family', { views: { hide: every, order: [] } });
  const tabs = p.views.filter(v => !v.subview);
  assert.deepEqual(tabs.map(v => v.id), ['home']);
  assert.equal(p.views.some(v => v.hidden), false);
});

test('plan: a tiny house ignores views.hide and views.order', () => {
  const p = planOf('studio', { views: { hide: ['home'], order: ['home'] } });
  assert.deepEqual(ids(p), ['home', 'wall']);
  assert.equal(p.views[0].subview, false);
  // a weather entity makes a view, a tiny house still has only Home
  const hass = hassOf('studio');
  hass.states['weather.w'] = { entity_id: 'weather.w', state: 'sunny', attributes: { friendly_name: 'W' }, last_changed: '2026-11-24T08:00:00Z' };
  assert.deepEqual(ids(js(buildPlan(hass, NOEXTRAS, { views: { hide: [], order: [] } }, NOW))), ['home', 'wall']);
});

test('plan: folding with Home last never folds Home and keeps 7 tabs; fold false folds nothing', () => {
  const order = ['rooms', 'lights', 'climate', 'security', 'media', 'weather', 'agenda', 'home'];   // no energy view without prefs
  const p = planOf('family', { views: { hide: [], order, fold: true } });
  assert.deepEqual(p.views.filter(v => v.folded).map(v => v.id), ['agenda'], '6 other tabs plus Home');
  assert.equal(p.views.find(v => v.id === 'home').folded, false);
  assert.equal(p.views.filter(v => !v.subview && !v.folded).length, 7);
  const q = planOf('family', { views: { hide: [], order, fold: false } });
  assert.equal(q.views.some(v => v.folded), false);
  assert.equal(planOf('family', { views: { hide: [], order } }).views.filter(v => v.folded).length, 1, 'fold defaults to true');
});

test('plan: a hidden Home does not fold the others (the links have no place to live)', () => {
  const p = planOf('family', { views: { hide: ['home'], order: [], fold: true } });
  assert.equal(p.views.some(v => v.folded), false);
});

// ---------- dashboard strategy: the stubs ----------
test('dashboard: a reordered Home is a stub in its place, a hidden one a subview stub after the tabs', async () => {
  Shared._reset();
  const d1 = await Dash.generate({ type: 'custom:grafit', room_views: false, views: { order: ['weather', 'home', 'rooms', 'lights', 'climate', 'security', 'media', 'energy', 'agenda'] } }, hassOf('family'));
  assert.deepEqual(js(d1.views.slice(0, 3).map(v => v.path)), ['weather', 'home', 'rooms']);
  assert.equal(d1.views[1].subview, undefined);
  const d2 = await Dash.generate({ type: 'custom:grafit', room_views: false, views: { hide: ['home'] } }, hassOf('family'));
  assert.deepEqual(js(d2.views.map(v => v.path).slice(-2)), ['home', 'wand']);
  const stub = d2.views.find(v => v.path === 'home');
  assert.equal(stub.subview, true);
  assert.equal(stub.strategy.view, 'home');
  assert.equal(d2.views.filter(v => !v.subview).some(v => v.path === 'home'), false);
});

// ---------- config ----------
test('config: home.blocks, wide, parts and rooms are normalised into homeView and never reach cfg.home', () => {
  const s = normalizeStrategy({ home: { blocks: ['weather', 'main', 'weather', 'nope', 3], wide: ['weather', 'x'], parts: ['keys', 'foo'], rooms: ['a', 'b', ''], weather: 'weather.w' } });
  assert.deepEqual(js(s.homeView), { blocks: ['weather', 'main'], wide: ['weather'], rooms: ['a', 'b'], parts: ['keys'], set: true });
  assert.deepEqual(js(s.home), { weather: 'weather.w' });
  assert.deepEqual([...s.unknown].sort(), ['home.blocks[2]', 'home.blocks[3]', 'home.blocks[4]', 'home.parts[1]', 'home.rooms[2]', 'home.wide[1]']);
});

test('config: absent keys are the default Home; a value that is no list or an empty block list falls back and is listed', () => {
  const d = normalizeStrategy({});
  assert.deepEqual(js(d.homeView), { blocks: ['main', 'now', 'rooms'], wide: [], rooms: null, parts: ['masthead', 'attention', 'lead', 'keys'], set: false });
  const s = normalizeStrategy({ home: { blocks: 'main', wide: { a: 1 }, parts: 3, rooms: 'x' } });
  assert.deepEqual(js(s.homeView), js(d.homeView));
  assert.deepEqual([...s.unknown].sort(), ['home.blocks', 'home.parts', 'home.rooms', 'home.wide']);
  const e = normalizeStrategy({ home: { blocks: [], parts: [] } });
  assert.deepEqual([js(e.homeView.blocks), js(e.homeView.parts), e.homeView.set], [['main', 'now', 'rooms'], [], false]);
});

test('config: views.fold is true only while Home is a tab with the main card and its keys part', () => {
  const fold = o => normalizeStrategy(o).views.fold;
  assert.equal(fold({}), true);
  assert.equal(fold({ views: { hide: ['home'] } }), false);
  assert.equal(fold({ home: { blocks: ['now', 'rooms'] } }), false);
  assert.equal(fold({ home: { parts: ['masthead', 'lead'] } }), false);
  assert.equal(fold({ home: { parts: ['keys'], blocks: ['weather', 'main'] } }), true);
});

test('config: plan_views of a card config reaches planCfgOf, a card views list stays the wall tabs', () => {
  const c = normalizeConfig({ plan_views: { hide: ['energy'], order: ['weather'], fold: false }, views: ['rooms'] });
  assert.deepEqual(js(c.unknown), []);
  assert.deepEqual(js(planCfgOf(c).views), { hide: ['energy'], order: ['weather'], fold: false });
  assert.deepEqual(js(c.views), ['rooms']);
  assert.deepEqual(js(planCfgOf(normalizeConfig({ views: ['rooms'] })).views), { hide: [], order: [], fold: true });
});

// ---------- view strategy: blocks, runs, wide, flow ----------
test('blocks: each block is present where the house has what it shows and absent where not', async () => {
  const blocks = ['main', 'now', 'weather', 'energy', 'agenda', 'media', 'rooms'];
  // [house, blocks shown]: weather entity, energy dashboard (not words), calendar or to-do, media player, a room with content
  const want = [['family', blocks], ['flat', ['main', 'now', 'weather', 'agenda', 'media', 'rooms']], ['estate', ['main', 'now', 'energy', 'rooms']],
    ['noareas', ['main', 'now', 'weather', 'media']], ['studio', ['main', 'now']], ['sensors', ['main', 'now', 'energy', 'rooms']]];
  for (const [house, shown] of want) {
    const { view } = await home(house, { home: { blocks } });
    const got = all(view).map(tag), has = { main: 'card:now', now: 'glance:now', weather: 'card:weather', energy: 'glance:energy', agenda: 'glance:agenda', media: 'media', rooms: 'room' };
    for (const b of blocks) assert.equal(got.includes(has[b]), shown.includes(b), `${house}: ${b}`);
  }
});

test('blocks: the cards come in the order of home.blocks; the weather card is the card display of the weather view', async () => {
  const { view } = await home('family', { home: { blocks: ['weather', 'agenda', 'main'] } });
  assert.deepEqual(all(view).map(tag), ['card:weather', 'glance:agenda', 'card:now']);
  const w = all(view)[0];
  assert.deepEqual([w.display, w.view, w._grafit_origin], ['card', 'weather', 'home']);
});

test('runs: consecutive column blocks share one container, a wide block is a full-width section of its own', async () => {
  const { view } = await home('family', { home: { blocks: ['main', 'now', 'weather', 'energy', 'agenda', 'rooms'], wide: ['weather', 'agenda'] } });
  const shape = view.sections.map(s => s.cards.map(c => (c.type === 'custom:grafit-columns' ? `[${c.cards.map(tag).filter((t, i, a) => a.indexOf(t) === i).join(',')}]` : tag(c))).join());
  assert.deepEqual(shape, ['[card:now,glance:now]', 'card:weather', '[glance:energy]', 'glance:agenda', '[room]']);
  assert.ok(view.sections.every(s => s.column_span === 4), 'every section is full width');
  assert.equal(view.sections[1].cards.length, 1);
  assert.deepEqual(js(view.sections[1].cards[0].grid_options), { columns: 'full' }, 'a wide card fills the section');
});

test('runs: a wide rooms block is a container of room cards of its own, as on the Rooms view', async () => {
  const { view } = await home('family', { home: { blocks: ['main', 'rooms'], wide: ['rooms'] } });
  assert.equal(view.sections.length, 2);
  assert.deepEqual(boxes(view).map(b => b.cards.every(c => c.type === 'custom:grafit-room')), [false, true]);
});

test('runs: a block that cannot show leaves no empty container', async () => {
  const { view } = await home('studio', { home: { blocks: ['main', 'rooms', 'weather'], wide: ['weather'] } });
  assert.deepEqual(view.sections.length, 1);
  assert.deepEqual(boxes(view)[0].cards.map(tag), ['card:now']);
});

test('flow: the container follows the list order only with home.blocks or layout.flow', async () => {
  const flow = async o => boxes((await home('family', o)).view)[0].flow;
  assert.equal(await flow({}), undefined, 'default stays balanced');
  assert.equal(await flow({ home: { wide: ['rooms'] } }), undefined, 'wide alone is no order');
  assert.equal(await flow({ home: { blocks: ['main', 'now', 'rooms'] } }), true);
  assert.equal(await flow({ layout: { flow: true } }), true);
});

test('Home is never empty: with no block left the main card shows with its default parts', async () => {
  const { view } = await home('studio', { home: { blocks: ['weather', 'energy'] } });
  const c = all(view);
  assert.deepEqual(c.map(tag), ['card:now']);
  assert.deepEqual(js(c[0].parts), ['masthead', 'attention', 'lead', 'keys']);
});

// ---------- the main card's parts ----------
test('parts: home.parts reaches the main card; no part left removes the block; energy needs an energy plan', async () => {
  const main = async (house, parts) => all((await home(house, { home: { parts } })).view).find(c => c.view === 'now' && c.type === 'custom:grafit-card');
  assert.deepEqual(js((await main('family', ['masthead', 'lead'])).parts), ['masthead', 'lead']);
  assert.deepEqual(js((await main('family', ['keys', 'energy'])).parts), ['keys', 'energy']);
  assert.deepEqual(js((await main('flat', ['masthead', 'energy'])).parts), ['masthead'], 'no energy in the plan, no energy part');
  assert.equal(await main('flat', ['energy']), undefined, 'the block goes when no part is left');
  assert.equal(await main('family', []), undefined, 'an empty list removes the main card');
  const { view } = await home('family', { home: { parts: [] } });
  assert.deepEqual(all(view).map(tag).slice(0, 2), ['glance:now', 'room'], 'the glance stays');
});

test('parts: user overrides in home still reach the main card but never parts, blocks, wide or rooms as card keys', async () => {
  const { view } = await home('family', { home: { weather: 'weather.x', blocks: ['main'], wide: [], rooms: ['living'], parts: ['masthead'] } });
  const c = all(view)[0];
  assert.equal(c.weather, 'weather.x');
  for (const k of ['blocks', 'wide', 'rooms']) assert.equal(k in c, false, k);
  assert.deepEqual(js(c.parts), ['masthead']);
});

// ---------- the setup marker ----------
test('setup marker: on the main card; without it on the first card or glance; never when setup is stored', async () => {
  const marked = async o => all((await home('family', o)).view).filter(c => c._grafit_setup).map(tag);
  assert.deepEqual(await marked({}), ['card:now']);
  assert.deepEqual(await marked({ home: { blocks: ['now', 'main'] } }), ['card:now'], 'main wins over an earlier glance');
  assert.deepEqual(await marked({ home: { blocks: ['rooms', 'energy', 'now'] } }), ['glance:energy'], 'the rooms are neither card nor glance');
  assert.deepEqual(await marked({ home: { blocks: ['weather', 'now'] } }), ['card:weather']);
  assert.deepEqual(await marked({ home: { parts: [] } }), ['glance:now'], 'the main block is gone');
  assert.deepEqual(await marked({ setup: 1 }), []);
});

// ---------- home.rooms ----------
test('rooms: an explicit list follows the dashboard room order; merged ids count for the target, hidden and unknown ones are ignored', async () => {
  const rooms = async o => all((await home('family', o)).view).filter(c => c.type === 'custom:grafit-room').map(c => c.area);
  assert.deepEqual(await rooms({ home: { rooms: ['hall', 'living'] } }), ['living', 'hall'], 'room order, not list order');
  assert.deepEqual(await rooms({ home: { rooms: ['bedroom', 'kitchen'] } }), ['kitchen', 'bedroom'], 'rooms of other floors too');
  assert.deepEqual(await rooms({ areas: { merge: [{ into: 'living', from: ['kitchen'] }] }, home: { rooms: ['kitchen', 'hall'] } }), ['living', 'hall'], 'merged counts for its target');
  assert.deepEqual(await rooms({ areas: { hide: ['hall'] }, home: { rooms: ['hall', 'living'] } }), ['living'], 'hidden');
  assert.deepEqual(await rooms({ home: { rooms: ['living', 'no_such_area'] } }), ['living'], 'unknown');
  assert.deepEqual(await rooms({ home: { rooms: [] } }), [], 'an explicit empty list shows none');
  assert.deepEqual(await rooms({ home: { rooms: ['no_such_area'] } }), [], 'nothing valid left shows none, not the automatic floor');
  assert.equal(normalizeStrategy({ home: { rooms: ['no_such_area'] } }).unknown.length, 0, 'unknown areas are not listed');
});

// ---------- plan_views reaches the cards ----------
test('plan_views: every grafit card of Home carries the strategy views when they are not the default, so the plan is one', async () => {
  const { view } = await home('family', { views: { hide: ['energy'], order: ['weather'] }, home: { blocks: ['main', 'now', 'weather', 'rooms'] } });
  const cards = all(view);
  assert.ok(cards.length > 3);
  for (const c of cards) assert.deepEqual(js(c.plan_views), { hide: ['energy'], order: ['weather'], fold: true }, tag(c));
  for (const c of all((await home('family')).view)) assert.equal('plan_views' in c, false, 'the default adds no key');
  const f = await home('family', { home: { blocks: ['now', 'rooms'] } });
  assert.equal(all(f.view)[0].plan_views.fold, false, 'fold false is not the default');
});

test('plan_views: a card with them computes the same tabs as the strategy', async () => {
  const opts = { views: { hide: ['energy', 'lights'], order: ['weather'] } };
  const { view, dash } = await home('family', opts);
  const card = normalizeConfig(all(view).find(c => c.type === 'custom:grafit-card'));
  const own = planOf('family', planCfgOf(normalizeStrategy(opts)));
  const viaCard = js(buildPlan(hassOf('family'), NOEXTRAS, planCfgOf(card), NOW));
  assert.deepEqual(viaCard.views, own.views);
  assert.equal(viaCard.views.some(v => v.id === 'energy'), false);
  assert.ok(dash.views.every(v => v.path !== 'energy'));
});

// ---------- the automatic floor ----------
const fl = (floor_id, level, rooms) => ({ floor_id, name: floor_id, level, rooms });
// a synthetic plan: every listed room has a key, '_e' ones none
const synth = (floors, wallArea = null) => {
  const rooms = {};
  for (const f of floors) for (const r of f.rooms) rooms[r] = { name: r, keys: r.endsWith('_e') ? [] : ['light.x'], temp: null, humidity: null, contacts: [], air: [], presence: [], merged: [] };
  return { floors, rooms, roomOrder: floors.flatMap(f => f.rooms), home: { wallArea } };
};
const pick = (floors, wall) => { const f = vwHomeFloor(synth(floors, wall)); return f && f.floor_id; };

test('floor: level 0 wins over a basement and an upper floor (the estate)', () => {
  assert.equal(pick([fl('up', 1, ['a']), fl('ground', 0, ['b']), fl('base', -1, ['c'])]), 'ground');
});
test('floor: the wall tablet room floor wins when it has rooms with content', () => {
  const floors = [fl('base', -1, ['c']), fl('ground', 0, ['b']), fl('up', 1, ['a', 'd'])];
  assert.equal(pick(floors, 'd'), 'up');
  assert.equal(pick([...floors.slice(0, 2), fl('up', 1, ['a_e', 'd_e'])], 'd_e'), 'ground', 'a floor without content rooms is not picked');
  assert.equal(pick(floors, 'unknown_area'), 'ground');
});
test('floor: without level 0 the lowest level above it, then a floor without a level, then the highest below 0', () => {
  assert.equal(pick([fl('up2', 2, ['a']), fl('up1', 1, ['b']), fl('base', -1, ['c'])]), 'up1');
  assert.equal(pick([fl('nolevel', null, ['a']), fl('base', -1, ['c'])]), 'nolevel');
  assert.equal(pick([fl('base2', -2, ['a']), fl('base1', -1, ['b'])]), 'base1');
  assert.equal(pick([fl('base2', -2, ['a']), fl('base1', -1, ['b']), fl('n2', null, ['x']), fl('n1', null, ['y'])]), 'n2', 'registry order among floors without a level');
});
test('floor: empty floors are skipped, no floor gives null (every room shows)', () => {
  assert.equal(pick([fl('ground', 0, ['a_e']), fl('up', 1, ['b'])]), 'up');
  assert.equal(pick([fl('ground', 0, ['a_e'])]), null);
  assert.equal(pick([fl(null, null, ['a'])]), null);
  assert.equal(pick([]), null);
});

// ---------- columns: the glance pin ----------
test('columns: the glance is pinned under item 0 only for topic now', () => {
  const pin = cards => GrafitColumns.prototype._glance.call({ _cards: cards, _items: cards.map(() => 1) });
  const card = { type: 'custom:grafit-card' }, g = topic => ({ type: 'custom:grafit-glance', topic }), room = { type: 'custom:grafit-room' };
  assert.equal(pin([card, g('now'), room]), 1);
  assert.equal(pin([card, g('energy'), room]), -1);
  assert.equal(pin([card, g('agenda')]), -1);
  assert.equal(pin([card, room, g('now')]), -1);
  assert.equal(pin([g('now'), card]), -1);
  assert.equal(pin([card]), -1);
});
