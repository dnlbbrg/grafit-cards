// View strategy (contracts §16, spec §4.2, §6.8): the cards of every view per household, the room sub-views, the
// "+N" key of grafit-room that opens a sub-view. Run: node --test tests/view-strategy.test.mjs
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadSrc, stubContext } from './lib/load.mjs';

const HOUSES = ['empty', 'studio', 'flat', 'family', 'estate', 'noareas', 'messy', 'us', 'v1', 'sensors', 'longnames'];
const { GrafitDashboardStrategy: Dash, GrafitViewStrategy: View, VW_COLUMNS, demoWorld, Shared, missingKeys, normalizeStrategy, planCfgOf } = loadSrc(
  ['00-util', '02-config', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`), '11-registry', '12-classify', '13-household', '17-reorder',
    '14-shared', '18-base', '80-strategy', '40-key', '15b-battery', '15c-people', '81-view-strategy'],
  ['GrafitDashboardStrategy', 'GrafitViewStrategy', 'VW_COLUMNS', 'demoWorld', 'Shared', 'missingKeys', 'normalizeStrategy', 'planCfgOf'], stubContext());

const js = v => JSON.parse(JSON.stringify(v));
const NOW = new Date('2026-11-24T10:00:00Z');
const hassOf = (house, user = 'admin', lang = 'en') => ({ ...demoWorld(house, { user, now: NOW }).hass, locale: { language: lang } });
beforeEach(() => Shared._reset());

// the cards of a view; the cards inside a grafit-columns container count as cards of the view (the container is layout only)
const cardsOf = view => (view.sections ? view.sections.flatMap(s => s.cards) : view.cards).flatMap(c => (c.type === 'custom:grafit-columns' ? c.cards : [c]));
const containers = view => view.sections.flatMap(s => s.cards).filter(c => c.type === 'custom:grafit-columns');
const grafit = view => cardsOf(view).filter(c => c.type.startsWith('custom:grafit-'));

// every stub of the dashboard strategy, built into its view
async function build(house, options = {}, user = 'admin', lang = 'en') {
  Shared._reset();
  const hass = hassOf(house, user, lang);
  const dash = await Dash.generate({ type: 'custom:grafit', ...options }, hass);
  const out = [];
  for (const v of dash.views) out.push({ stub: v, view: js(await View.generate(v.strategy, hass)) });
  return { hass, dash, out, plan: Shared.plan(hass, planCfgOf(normalizeStrategy(options)), dash.views[0].strategy.extras) };
}

function assertView(stub, view, plan) {
  assert.equal(view.type, stub.type, `${stub.path}: the stub type`);
  assert.ok(view.type === 'panel' ? view.cards.length === 1 : view.sections.length >= 1 && view.sections.every(s => s.type === 'grid' && s.cards.length >= 1));
  for (const c of cardsOf(view)) {
    assert.ok(['heading', 'markdown', 'entities'].includes(c.type) || /^custom:grafit-(card|room|glance|media|cameras)$/.test(c.type), c.type);
    if (c.type.startsWith('custom:')) assert.equal(c._grafit_origin, stub.strategy.view, `${stub.path}: origin on ${c.type}`);
    if (c.type === 'custom:grafit-room') assert.ok(plan.rooms[c.area], `${stub.path}: area ${c.area} is in the plan`);
    if (c.type === 'custom:grafit-glance') assert.ok(c.topic);
  }
}

for (const house of HOUSES) {
  test(`every view of ${house} builds valid cards, room sub-views included`, async () => {
    const { dash, out, plan } = await build(house);
    assert.equal(out.length, dash.views.length);
    for (const { stub, view } of out) assertView(stub, view, plan);
    const home = out.find(o => o.stub.path === 'home').view;
    assert.equal(home.max_columns, 4);
    assert.ok(grafit(home).some(c => c.type === 'custom:grafit-card'));
    assert.ok(grafit(home).some(c => c.type === 'custom:grafit-glance' && c.topic === 'now'));
  });
}

test('rooms: a heading per floor and one grafit-room per room with keys', async () => {
  const { out, plan } = await build('family');
  const rooms = out.find(o => o.stub.path === 'rooms').view;
  const headings = cardsOf(rooms).filter(c => c.type === 'heading').map(c => c.heading);
  assert.deepEqual(js(headings), js(plan.floors.map(f => f.name)));
  const want = js(plan.roomOrder.filter(id => plan.rooms[id].keys.length));
  assert.deepEqual(js(grafit(rooms).map(c => c.area).sort()), want.sort());
});

test('lights, climate, security, media, energy, agenda: glance plus the rooms that have the kind', async () => {
  const { out, plan } = await build('family');
  const by = p => out.find(o => o.stub.path === p).view;
  const lightRooms = plan.roomOrder.filter(id => plan.rooms[id].keys.some(k => plan.entities[k].kind === 'light'));
  assert.deepEqual(js(grafit(by('lights')).filter(c => c.type === 'custom:grafit-room').map(c => c.area).sort()), js([...lightRooms].sort()));
  assert.ok(grafit(by('lights')).filter(c => c.type === 'custom:grafit-room').every(c => c.kinds[0] === 'light'));
  for (const topic of ['lights', 'climate', 'security', 'agenda']) assert.equal(grafit(by(topic)).find(c => c.type === 'custom:grafit-glance').topic, topic);
  assert.ok(grafit(by('media')).some(c => c.type === 'custom:grafit-media'));
});

test('weather is a panel with the weather card, wall a panel with the wall card', async () => {
  const { out } = await build('family');
  const wx = out.find(o => o.stub.path === 'weather').view, wall = out.find(o => o.stub.path === 'wand').view;
  assert.equal(wx.type, 'panel');
  assert.deepEqual([wx.cards[0].type, wx.cards[0].view, wx.cards[0].display], ['custom:grafit-card', 'weather', 'card']);
  assert.deepEqual([wall.type, wall.cards[0].display], ['panel', 'wall']);
});

test('home: the folded views are linked once, by the card own "Auch:" line, never by a second markdown card', async () => {
  const { out, plan } = await build('family');
  assert.ok(plan.views.some(v => v.folded), 'the family house has more than seven views');
  assert.equal(cardsOf(out[0].view).some(c => c.type === 'markdown'), false);
  const card = cardsOf(out[0].view).find(c => c.type === 'custom:grafit-card');
  assert.ok(card.parts.includes('keys'), 'the keys part carries the also line');
});

test('the room sub-view groups the keys by kind and lists the automations', async () => {
  const { out, plan } = await build('family');
  const rv = out.find(o => o.stub.path === 'room-living').view;
  const room = plan.rooms.living;
  assert.equal(cardsOf(rv)[0].heading, room.name);
  const rooms = grafit(rv).filter(c => c.type === 'custom:grafit-room');
  assert.deepEqual(js(rooms.map(c => c.kinds[0]).slice(0, 3)), ['light', 'cover', 'climate']);
  assert.ok(rooms.every(c => c.area === 'living' && c.sentence === false));
  const covered = new Set(rooms.flatMap(c => c.kinds));
  for (const k of room.keys) assert.ok(covered.has(plan.entities[k].kind), `${k} is in a group`);
  // a room with automations lists them under "Automations"
  let found = null;
  for (const house of HOUSES) {
    const b = await build(house);
    const id = Object.keys(b.plan.rooms).find(r => b.plan.rooms[r].automations.length && r !== '_unassigned');
    if (id) { found = { b, id }; break; }
  }
  if (found) {
    const view = found.b.out.find(o => o.stub.path === `room-${found.id}`);
    const ent = view && cardsOf(view.view).find(c => c.type === 'entities');
    if (ent) { assert.equal(ent.title, 'Automations'); assert.deepEqual(ent.entities, found.b.plan.rooms[found.id].automations); }
  }
});

test('system: links to updates, unavailable entities per integration and batteries', async () => {
  const { out, plan } = await build('messy');
  const sys = out.find(o => o.stub.path === 'system');
  assert.ok(sys, 'messy has a system view');
  const md = cardsOf(sys.view)[0].content;
  if (plan.system.updates.length) assert.match(md, /\]\(\/config\/updates\)/);
  for (const p of Object.keys(plan.system.unavailableByIntegration)) assert.ok(md.includes(`/config/integrations/integration/${p}`), p);
  const de = await build('messy', {}, 'admin', 'de');
  assert.ok(cardsOf(de.out.find(o => o.stub.path === 'system').view)[0].content.includes('nicht verfügbar'));
});

test('system: low batteries are an entities card of HA on a real house, a markdown list in the demo, never the unfiltered entity link', async () => {
  const sysOf = b => b.out.find(o => o.stub.path === 'system').view;
  const real = await build('sensors');
  const view = sysOf(real), cards = cardsOf(view);
  assert.ok(!JSON.stringify(view).includes('/config/entities'));
  const ent = cards.find(c => c.type === 'entities');
  assert.equal(ent.title, 'Low batteries');
  assert.deepEqual(ent.entities.map(e => e.entity), ['binary_sensor.living_smoke_battery', 'sensor.pusher_battery', 'sensor.office_motion_battery', 'sensor.cellar_battery', 'sensor.cellar_window_battery']);
  assert.match(ent.entities[0].name, /^Rauchmelder · /);
  assert.equal(ent.entities[1].name, 'Tastendrücker · Arbeitszimmer · CR2');
  const demo = await build('sensors', { demo: 'sensors' });
  const dcards = cardsOf(sysOf(demo));
  assert.ok(!dcards.some(c => c.type === 'entities'));
  const list = dcards.find(c => c.type === 'markdown' && c.content.startsWith('**Schwache Batterien**'));   // the demo speaks the language of its world
  assert.equal(list.content.split('\n').filter(l => l.startsWith('- ')).length, 5);
  assert.ok(list.content.replace(/[\u202f\u00a0]/g, ' ').includes('- Sensorbox · Keller · CR2032: 8 %'));
});

test('system: a snapshot that says low while the live states are fine gives one calm line, never an empty section', async () => {
  Shared._reset();
  const hass = hassOf('sensors'), dash = await Dash.generate({ type: 'custom:grafit' }, hass);
  const fixed = { ...hass, states: { ...hass.states } };
  for (const [id, st] of Object.entries(hass.states)) if (st.attributes.device_class === 'battery') fixed.states[id] = { ...st, state: id.startsWith('binary_sensor.') ? 'off' : '80' };
  const stub = dash.views.find(v => v.path === 'system');
  const view = js(await View.generate(stub.strategy, fixed));
  assertView(stub, view, Shared.plan(hass, planCfgOf(normalizeStrategy({})), dash.views[0].strategy.extras));
  const sec = cardsOf(view).filter(c => c.type === 'markdown');
  assert.ok(sec.some(c => c.content === 'No battery is low.') || sec.some(c => c.content.includes('/config/updates')));
  assert.ok(!cardsOf(view).some(c => c.type === 'entities'));
});

test('look and demo options reach every card, language picks the group titles', async () => {
  const { out } = await build('flat', { palette: 'grafit', font: 'ha', demo: 'flat' });
  for (const { view } of out) for (const c of grafit(view)) assert.deepEqual([c.palette, c.font, c.demo], ['grafit', 'ha', 'flat']);
  const de = await build('family', {}, 'admin', 'de');
  const rv = cardsOf(de.out.find(o => o.stub.path === 'room-living').view);
  assert.deepEqual(js(rv.filter(c => c.type === 'heading').slice(1, 4).map(c => c.heading)), ['Licht', 'Beschattung', 'Klima']);
});

test('never throws: broken stubs give a view with one grafit-card, strings are complete', async () => {
  const hass = hassOf('family');
  for (const bad of [null, undefined, 5, {}, { view: 'nowhere' }, { view: 'room-nowhere' }, { view: 'room-_unassigned' }, { view: 'home', options: 5 },
    { view: 'home', options: { views: 5 } }]) {
    const view = js(await View.generate(bad, hass));
    assert.ok(view.type === 'sections' || view.type === 'panel');
    assert.ok(cardsOf(view).length >= 1);
  }
  const noHass = js(await View.generate({ view: 'home' }, undefined));
  assert.equal(cardsOf(noHass)[0].type, 'custom:grafit-card');
  assert.deepEqual(js(missingKeys('de')), []);
  assert.deepEqual(js(missingKeys('en')), []);
});

// ---------- grafit-room "+N" (spec 6.8): sub-view in a strategy dashboard, sheet elsewhere ----------
const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const hasJsdom = existsSync(`${root}node_modules/jsdom`);
const { JSDOM } = hasJsdom ? require(require.resolve('jsdom', { paths: [root] })) : {};
const dir = new URL('../card/src/', import.meta.url);
const names = readdirSync(dir).filter(f => f.endsWith('.js') && !/^(99|92|90)-/.test(f)).sort().map(f => f.slice(0, -3));
const SRC = names.map(f => readFileSync(new URL(`${f}.js`, dir), 'utf8')).join('\n');
const PRELUDE = `
const CSS_TEXT = ''; function injectFont() {}
customElements.define('grafit-room', GrafitRoom);
globalThis.X = { roomViewPath, HouseWorld, Sheet };
`;
const windows = [];
after(() => windows.forEach(w => w.close()));
const frame = w => new Promise(r => w.requestAnimationFrame(() => setTimeout(r, 0)));

function boot(url) {
  const w = new JSDOM('<!doctype html><body></body>', { url, runScripts: 'outside-only', pretendToBeVisual: true }).window;
  windows.push(w);
  w.Element.prototype.animate = () => ({});
  w.eval(SRC + PRELUDE);
  return w;
}

async function overflowCard(w, extra, { preview = false } = {}) {
  const world = new w.X.HouseWorld('family', { now: NOW });
  const hass = { ...world.api, locale: { language: 'en' }, themes: { darkMode: false }, callService: async () => {}, callWS: async () => null, connection: {} };
  const probe = w.document.createElement('grafit-room');
  probe.setConfig({ area: 'x' });
  probe.hass = hass;
  const plan = probe.plan, id = plan.roomOrder.slice().sort((a, b) => plan.rooms[b].keys.length - plan.rooms[a].keys.length)[0];
  const el = w.document.createElement('grafit-room');
  el.setConfig({ area: id, ...extra });
  if (preview) el.preview = true;
  el.hass = hass;
  w.document.body.appendChild(el);
  await frame(w);
  el._lay({ w: 300, h: null });
  el.invalidate();
  await frame(w);
  return { el, id };
}

test('+N in a strategy dashboard navigates to the room sub-view', { skip: !hasJsdom }, async () => {
  const w = boot('http://x.test/grafit/rooms');
  const { el, id } = await overflowCard(w, { _grafit_origin: 'rooms' });
  const seen = [];
  w.addEventListener('location-changed', e => seen.push(e.detail));
  el.shadowRoot.querySelector('.rm-more').click();
  assert.equal(w.location.pathname, `/grafit/room-${id}`);
  assert.deepEqual(js(seen), [{ replace: false }]);
  assert.equal(w.X.Sheet.isOpen(), false);
});

test('every generated card carries exactly its view id as origin, with room_views on and off', async () => {
  for (const options of [{}, { room_views: false }]) {
    const { out } = await build('family', options);
    const cards = out.flatMap(o => cardsOf(o.view).map(c => [o.stub.strategy.view, c])).filter(([, c]) => c.type.startsWith('custom:'));
    assert.ok(cards.length);
    for (const [view, c] of cards) assert.equal(c._grafit_origin, view);
  }
});

test('+N on a dashboard without a view segment still lands next to its views', { skip: !hasJsdom }, async () => {
  const w = boot('http://x.test/grafit');
  const { el, id } = await overflowCard(w, { _grafit_origin: 'home' });
  el.shadowRoot.querySelector('.rm-more').click();
  assert.equal(w.location.pathname, `/grafit/room-${id}`);
});

for (const [name, extra, opts] of [['a hand-built card without origin', {}, {}], ['a card inside a room sub-view', { _grafit_origin: 'room-x' }, {}],
  ['the editor preview', { _grafit_origin: 'rooms' }, { preview: true }], ['a card of a dashboard without room views', { _grafit_origin: 'rooms', more: 'sheet' }, {}],
  ['a card of the section strategy', { _grafit_origin: 'section' }, {}]]) {
  test(`+N falls back to the sheet for ${name}`, { skip: !hasJsdom }, async () => {
    const w = boot('http://x.test/grafit/rooms');
    const { el } = await overflowCard(w, extra, opts);
    el.shadowRoot.querySelector('.rm-more').click();
    assert.equal(w.location.pathname, '/grafit/rooms');
    assert.equal(w.X.Sheet.isOpen(), true);
    el.closeSheet();
  });
}

test('roomViewPath: no sub-view for tiny or synthetic plans, the unassigned room or an empty path', { skip: !hasJsdom }, () => {
  const { roomViewPath } = boot('http://x.test/').X;
  const room = { area_id: 'kitchen' }, plan = { tier: 'small', synthetic: false };
  assert.equal(roomViewPath(plan, room, 'rooms', '/d/rooms'), '/d/room-kitchen');
  assert.equal(roomViewPath({ ...plan, tier: 'tiny' }, room, 'rooms', '/d/rooms'), null);
  assert.equal(roomViewPath({ ...plan, synthetic: true }, room, 'rooms', '/d/rooms'), null);
  assert.equal(roomViewPath(plan, { area_id: '_unassigned' }, 'rooms', '/d/rooms'), null);
  assert.equal(roomViewPath(plan, room, 'rooms', '/'), null);
  assert.equal(roomViewPath(plan, room, 'section', '/lovelace/0'), null);
  assert.equal(roomViewPath(plan, room, null, '/d/rooms'), null);
  assert.equal(roomViewPath(null, room, 'rooms', '/d/rooms'), null);
});

test('room cards get more: sheet only when the dashboard has no room sub-views', async () => {
  for (const [options, want] of [[{}, undefined], [{ room_views: false }, 'sheet']]) {
    const { out } = await build('family', options);
    const rooms = out.flatMap(o => cardsOf(o.view)).filter(c => c.type === 'custom:grafit-room');
    assert.ok(rooms.length);
    for (const c of rooms) assert.equal(c.more, want);
  }
});

test('plan options reach every room and glance card, so cards read the plan of the strategy', async () => {
  const options = { cameras: false, areas: { hide: ['virtuell'], merge: [{ into: 'a', from: ['b'] }] }, switches: 'outlets' };
  const { out } = await build('family', options);
  const cards = out.flatMap(o => grafit(o.view)).filter(c => /grafit-(room|glance)$/.test(c.type));
  assert.ok(cards.length > 5);
  for (const c of cards) {
    assert.equal(c.cameras, false, c.type);
    assert.equal(c.switches, 'outlets', c.type);
    assert.deepEqual(js(c.areas), options.areas, c.type);
  }
});

for (const house of HOUSES) {
  test(`no room card of ${house} is untitled in any view`, async () => {
    const { out, plan } = await build(house);
    for (const { stub, view } of out) for (const c of grafit(view).filter(c => c.type === 'custom:grafit-room')) {
      // the loose devices ('_unassigned') have no name in the plan: the card titles itself 'Ohne Raum' (room.unassigned_title)
      assert.ok(plan.rooms[c.area] && (plan.rooms[c.area].name || c.area === '_unassigned'), `${stub.path}: room ${c.area} has a title`);
    }
  });
}

test('summary views put the glance on a full-width row, rooms in one container, the media player takes the width', async () => {
  const { out } = await build('family');
  const by = p => out.find(o => o.stub.path === p).view;
  for (const p of ['lights', 'climate', 'security', 'energy', 'agenda']) {
    const v = by(p);
    assert.equal(v.max_columns, 4, p);
    assert.equal(v.sections[0].column_span, 4, `${p}: header row spans every column`);
    assert.equal(v.sections[0].cards[0].type, 'custom:grafit-glance');
    assert.ok(v.sections.slice(1).every(s => (s.column_span || 1) <= 4), `${p}: the sections fit the row`);
  }
  // the rooms of lights, climate and security are one container in one full-width section: the container places them by height
  for (const p of ['lights', 'climate', 'security']) {
    const v = by(p), n = rooms(v).length, rest = v.sections.slice(1);
    assert.equal(rest.length, n ? 1 : 0, `${p}: one section for ${n} rooms`);
    if (n) {
      assert.equal(rest[0].column_span, 4);
      assert.deepEqual(js(rest[0].cards.map(c => c.type)), ['custom:grafit-columns']);
      assert.equal(containers(v)[0].cards.length, n);
    }
    for (const c of cardsOf(v)) assert.deepEqual(c.grid_options, { columns: 'full' }, `${p}: ${c.type} fills its section`);
  }
  const media = by('media');
  assert.ok(media.sections[0].cards[0].type === 'custom:grafit-media' && media.sections[0].cards[0].grid_options.columns === 'full');
  const tvs = media.sections.length - 1;
  assert.equal(media.sections[0].column_span, tvs ? 3 : 4, 'the player leaves one column to the TV rooms, or takes the row');
});

test('media view: a TV room goes beside the player, without one the player takes the whole row', async () => {
  const mediaView = async tv => {
    Shared._reset();
    const hass = hassOf('family');
    if (tv) for (const st of Object.values(hass.states)) if (st.entity_id.startsWith('media_player.')) st.attributes = { ...st.attributes, device_class: 'tv' };
    const dash = await Dash.generate({ type: 'custom:grafit' }, hass);
    return js(await View.generate(dash.views.find(v => v.path === 'media').strategy, hass));
  };
  const plain = await mediaView(false), withTv = await mediaView(true);
  assert.equal(plain.sections.length, 1);
  assert.equal(plain.sections[0].column_span, 4);
  assert.equal(withTv.sections.length, 2, 'all TV rooms share one section beside the player');
  const tvRooms = withTv.sections[1].cards.filter(c => c.type === 'custom:grafit-room' && c.kinds[0] === 'tv');
  assert.ok(withTv.sections.reduce((n, s) => n + (s.column_span || 1), 0) <= withTv.max_columns, 'the row fits max_columns');
  assert.equal(withTv.sections[0].column_span, 3);
  assert.ok(cardsOf(withTv).some(c => c.type === 'custom:grafit-room' && c.kinds[0] === 'tv'));
});

const rooms = v => cardsOf(v).filter(c => c.type === 'custom:grafit-room');
const kindsOf = (plan, id, kinds) => plan.rooms[id].keys.filter(k => kinds.includes(plan.entities[k].kind));
const CLIMATE = ['climate', 'water', 'humidifier', 'fan'], SECURITY = ['lock', 'alarm', 'gate', 'contact', 'alarm-sensor', 'camera'];

for (const house of ['family', 'estate', 'longnames']) {
  test(`${house}: the climate view has room cards only for rooms with a climate key, without reading or sentence`, async () => {
    const { out, plan } = await build(house);
    const stub = out.find(o => o.stub.path === 'climate');
    const cards = stub ? rooms(stub.view) : [];   // a house without climate has no climate view
    for (const c of cards) {
      assert.ok(kindsOf(plan, c.area, CLIMATE).length, `${c.area} has a climate key`);
      assert.equal(c.climate, false, `${c.area}: the glance lists the reading`);
      assert.equal(c.sentence, false);
    }
    const want = plan.roomOrder.filter(id => plan.rooms[id].name && kindsOf(plan, id, CLIMATE).length);
    assert.deepEqual(js(cards.map(c => c.area).sort()), js(want.sort()));
  });
  test(`${house}: the security view has room cards only for rooms with a security key, without sentence`, async () => {
    const { out, plan } = await build(house);
    const stub = out.find(o => o.stub.path === 'security');
    const cards = stub ? rooms(stub.view) : [];
    for (const c of cards) {
      assert.ok(kindsOf(plan, c.area, SECURITY).length, `${c.area} has a security key`);
      assert.equal(c.sentence, false);
    }
  });
}

test('lights keep the room sentence', async () => {
  const { out } = await build('family');
  assert.ok(rooms(out.find(o => o.stub.path === 'lights').view).every(c => c.sentence === undefined));
});

test('every generated sections view asks HA for dense section placement', async () => {
  const { out } = await build('family');
  const sections = out.map(o => o.view).filter(v => v.type === 'sections');
  assert.ok(sections.length >= 4);
  for (const v of sections) assert.equal(v.dense_section_placement, true);
});

test('rooms view: a full-width heading row per floor, then one container with that floor rooms in floor order', async () => {
  const { out, plan } = await build('estate');
  const view = out.find(o => o.stub.path === 'rooms').view;
  const got = [];
  for (const s of view.sections) {
    assert.equal(s.column_span, VW_COLUMNS, 'every section is a full row');
    if (s.cards[0].type === 'heading') { assert.equal(s.cards.length, 1); got.push({ name: s.cards[0].heading, areas: [] }); } else {
      assert.equal(s.cards.length, 1);
      assert.equal(s.cards[0].type, 'custom:grafit-columns');
      got[got.length - 1].areas.push(...s.cards[0].cards.map(c => c.area));
    }
  }
  const want = plan.floors.map(f => ({ name: f.name, areas: f.rooms.filter(id => cardsOf(view).some(c => c.area === id)) })).filter(f => f.areas.length);
  assert.deepEqual(js(got), js(want));
});

test('home: one section with one container: the Home card, the now glance, then the ground floor rooms in floor order, each once', async () => {
  for (const house of ['estate', 'studio', 'family']) {
    const { out, plan } = await build(house);
    const home = out.find(o => o.stub.path === 'home').view;
    assert.equal(home.sections.length, 1, house);
    assert.equal(home.sections[0].column_span, VW_COLUMNS);
    assert.equal(home.sections[0].cards.length, 1);
    const [box] = containers(home), cards = box.cards;
    assert.deepEqual(js(box.grid_options), { columns: 'full' });
    assert.equal(cards[0].type, 'custom:grafit-card');
    assert.ok(cards[1].type === 'custom:grafit-glance' && cards[1].topic === 'now');
    const rooms = cards.slice(2);
    assert.ok(rooms.every(c => c.type === 'custom:grafit-room' && c.sentence === false));
    assert.equal(new Set(rooms.map(c => c.area)).size, rooms.length, `${house}: a room appears once`);
    const floor = plan.floors.filter(f => f.floor_id !== null).sort((a, b) => a.level - b.level)[0];
    assert.deepEqual(js(rooms.map(c => c.area)), js((floor ? floor.rooms : plan.roomOrder).filter(id => id !== '_unassigned' && plan.rooms[id].name && plan.rooms[id].keys.length)));
  }
});

test('no view of any house has a row_span, a column_span above the row or a section per room', async () => {
  for (const house of HOUSES) {
    const { out } = await build(house);
    for (const { stub, view } of out) {
      assert.ok(!JSON.stringify(view).includes('row_span'), `${house} ${stub.path}`);
      for (const s of view.sections || []) assert.ok((s.column_span || 1) <= VW_COLUMNS);
    }
  }
});

test('headings: floors and the room title are titles, groups inside a room view are subtitles', async () => {
  const { out } = await build('family');
  const floors = cardsOf(out.find(o => o.stub.path === 'rooms').view).filter(c => c.type === 'heading');
  assert.ok(floors.length && floors.every(c => c.heading_style === 'title'));
  const sub = cardsOf(out.find(o => o.stub.path.startsWith('room-')).view).filter(c => c.type === 'heading');
  assert.equal(sub[0].heading_style, 'title');
  assert.ok(sub.length > 1 && sub.slice(1).every(c => c.heading_style === 'subtitle'));
});

// the views that flow no rooms stay as they were: captured from the family and estate houses before the container (tests/fixtures/views-flow.json)
const FIXED = JSON.parse(readFileSync(new URL('./fixtures/views-flow.json', import.meta.url), 'utf8'));
for (const house of ['family', 'estate']) {
  test(`${house}: the views without a room flow are the config they were before the container`, async () => {
    const { out } = await build(house);
    for (const path of Object.keys(FIXED[house])) {
      const o = out.find(x => x.stub.path === path);
      assert.deepEqual(js(o.view), FIXED[house][path], `${house} ${path}`);
    }
  });
  test(`${house}: rooms, lights, climate and security list the same cards as before, floor by floor, now inside containers`, async () => {
    const { out } = await build(house);
    // the old order was tallest first within a block; the new one is reading order, so a block (the cards up to the next heading) compares as a set
    const blocks = cards => {
      const res = [[]];
      for (const c of cards) { if (c.type === 'heading') res.push([]); res[res.length - 1].push(c.type + (c.heading || c.area || c.topic || '')); }
      return res.map((b, i) => (i ? [b[0], ...b.slice(1).sort()] : b.sort()));
    };
    for (const path of Object.keys(FIXED[house + '-flow'])) {
      const o = out.find(x => x.stub.path === path);
      assert.deepEqual(blocks(js(cardsOf(o.view))), blocks(FIXED[house + '-flow'][path]), `${house} ${path}`);
    }
  });
}
