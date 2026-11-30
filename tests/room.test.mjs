// grafit-room (contracts 10.1 and 13, spec 6.6 and 6.8): priority fill, "+N" overflow sheet, grid options, fluid.
// Real DOM through jsdom, real plan and keys on the demo households. Run: node --test tests/room.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const hasJsdom = existsSync(`${root}node_modules/jsdom`);
const { JSDOM } = hasJsdom ? require(require.resolve('jsdom', { paths: [root] })) : {};
const dir = new URL('../card/src/', import.meta.url);
// every source file as the build concatenates them, minus what registers elements or wires v1 views
const names = readdirSync(dir).filter(f => f.endsWith('.js') && !/^(99|92|90)-/.test(f)).sort().map(f => f.slice(0, -3));
const SRC = names.map(f => readFileSync(new URL(`${f}.js`, dir), 'utf8')).join('\n');
const PRELUDE = `
const CSS_TEXT = ''; function injectFont() {}
customElements.define('grafit-room', GrafitRoom);
globalThis.X = { roomNames, GrafitRoom, roomGrid, roomKeys, roomOf, missingKeys, HouseWorld, sizeOf, Sheet, Arrange };
`;

const windows = [];
after(() => windows.forEach(w => w.close()));
const frame = w => new Promise(r => w.requestAnimationFrame(() => setTimeout(r, 0)));
const js = v => JSON.parse(JSON.stringify(v));

function boot() {
  const w = new JSDOM('<!doctype html><body></body>', { url: 'http://x.test/', runScripts: 'outside-only', pretendToBeVisual: true }).window;
  windows.push(w);
  w.Element.prototype.animate = () => ({});
  w.eval(SRC + PRELUDE);
  return w;
}

const worldHass = (w, house, lang = 'en') => {
  const world = new w.X.HouseWorld(house, { now: new Date('2026-11-24T10:00:00Z') });
  return { ...world.api, locale: { language: lang }, themes: { darkMode: false }, callService: async () => {}, callWS: async () => null, connection: {} };
};

// a mounted room card; w and h set the card's own size (the observer is not there in jsdom)
async function card(w, cfg, { house = 'family', lang = 'en', width = 900, height = null, hass = null } = {}) {
  const el = w.document.createElement('grafit-room');
  el.setConfig(cfg);
  el.hass = hass || worldHass(w, house, lang);
  w.document.body.appendChild(el);
  await frame(w);
  if (width) { el._lay({ w: width, h: height }); el.invalidate(); await frame(w); }
  return el;
}
const q = (el, sel) => [...el.shadowRoot.querySelectorAll(sel)];
const keyIds = el => q(el, '.rm-grid .key').map(k => k.dataset.p);
const planOf = el => js(el.plan);

// the demo room with the most keys, so the overflow tests do not depend on a name
function fullest(w, house = 'family') {
  const hass = worldHass(w, house);
  const probe = w.document.createElement('grafit-room');
  probe.setConfig({ area: 'x' });
  probe.hass = hass;
  const plan = probe.plan;
  const id = plan.roomOrder.slice().sort((a, b) => plan.rooms[b].keys.length - plan.rooms[a].keys.length)[0];
  return { id, room: js(plan.rooms[id]), hass };
}

test('roomGrid: columns follow the width and balance the rows, rows follow the height by rank, the first key row always stays', { skip: !hasJsdom }, () => {
  const { roomGrid, sizeOf } = boot().X;
  const g = (wd, h, n = 30, sent = true) => js(roomGrid(sizeOf({ w: wd, h }), n, sent, 0));
  assert.equal(g(300, null).cols, 1);                       // a 332 px card: two keys of 160 px of content do not fit
  assert.equal(g(400, null).cols, 2);
  assert.equal(g(900, null, 7).cols, 4);                    // 7 keys are 4+3, never 5+2 or 6+1
  assert.equal(g(1050, null, 8).cols, 4);                   // 8 keys are 4+4 although six columns fit
  assert.equal(g(500, null, 9).cols, 2);                    // a 532 px card: two keys of 160 px of content fit, three do not
  assert.equal(g(600, null, 9).cols, 3);                    // 9 keys are 3x3
  assert.equal(g(900, null, 5).cols, 3);                    // a card from 600 px keeps 182 px per key (160 px of content): four columns fit, 5 keys are 3+2
  // fewer keys than columns: one column per key, so they spread over the full width
  for (const n of [2, 3, 4]) assert.equal(g(900, null, n).cols, n);
  // two keys grow to the available width (two per row at most); a lone key fills the card's width (no empty half)
  assert.equal(g(1268, null, 1).cols, 1);
  assert.equal(g(900, null, 1).cols, 1);
  assert.equal(g(1268, null, 2).cols, 2);
  assert.equal(g(300, null, 1).cols, 1);
  // a wide card never makes a key narrower than a 160 px tile column of content (182 px of key)
  for (const n of [3, 5, 9, 30]) { const c = g(1268, null, n).cols; assert.equal((1268 - 8 * (c - 1)) / c - 22 >= 160, true, `${n} keys in ${c} columns`); }
  // a mid-width card (260 to 599 px, a section column of a 1440 px desktop) keeps 160 px of content per key too
  for (const wd of [230, 300, 338, 400, 500, 560]) for (const n of [1, 2, 3, 5, 9]) { const c = g(wd, null, n).cols; assert.equal((wd - 8 * (c - 1)) / c - 22 >= 160, true, `${n} keys in ${c} columns of a ${wd} px content`); }
  assert.equal(g(900, null).rows, 4);                       // flow: no height known, four key rows
  assert.equal(g(900, null).cap, g(900, null).cols * 4);
  assert.equal(g(900, 700).rows > g(900, 400).rows, true);  // a taller card shows more rows
  assert.equal(g(900, 120).rows, 1);                        // too short: the first row stays
  assert.equal(g(900, 700, 7).rows, 2);                     // never more rows than the keys need
  const tall = g(900, 400, 30, true), noSent = g(900, 400, 30, false);
  assert.equal(noSent.rows >= tall.rows, true);
  // a fixed box that cannot hold every key leaves a 48 px row for "+N" before it counts the key rows
  assert.equal(g(900, 250, 30, false).rows < g(900, 250, 5, false).rows + 1, true);
});

test('roomGrid: a long name never costs a column, the sentence shows from a 200 px card', { skip: !hasJsdom }, () => {
  const { roomGrid, sizeOf } = boot().X;
  const g = (wd, n = 8) => js(roomGrid(sizeOf({ w: wd, h: null }), n, true, 0));
  assert.equal(g(378).cols, 2);                             // a 410 px card: two keys of 160 px, the names wrap instead
  assert.equal(g(378, 1).cols, 1);                          // one key alone fills the card
  assert.equal(g(175, null).sentOk, false);                 // a 199 px card (24 px padding) says nothing
  assert.equal(g(176, null).sentOk, true);
  assert.equal(g(60, null).sentOk, false);
});

test('a card of about 410 px keeps two columns although every key has a long name', { skip: !hasJsdom }, async () => {
  const w = boot(), { id, hass } = fullest(w);
  const states = {};
  for (const [k, v] of Object.entries(hass.states)) states[k] = { ...v, attributes: { ...v.attributes, friendly_name: 'Ceilingilluminationcontroller rear left' } };
  const el = await card(w, { area: id }, { hass: { ...hass, states }, width: 410 });
  assert.equal(q(el, '.rm-grid')[0].style.getPropertyValue('--cols'), '2');
});

test('renders title, climate reading, sentence and the plan keys in plan order', { skip: !hasJsdom }, async () => {
  const w = boot(), { id, room, hass } = fullest(w);
  const el = await card(w, { area: id }, { hass, width: 2000 });
  assert.equal(q(el, '.rm-title')[0].textContent.replace(/\u00ad/g, ''), room.name);
  assert.match(q(el, '.rm-read')[0].textContent, /^21\.5° · 47%$/);
  assert.equal(q(el, '.rm-sent p')[0].textContent.replace(/\u00ad/g, ''), 'One\u00A0blind open. Playing Abendlied. Two\u00A0lights on.');
  const plain = room.keys.filter(k => !planOf(el).entities[k].secondaryOf);
  assert.deepEqual(keyIds(el).slice().sort(), plain.slice().sort());
  // active keys first, the rest in plan order, offline and unknown last
  const cls = q(el, '.rm-grid .key').map(k => k.classList.contains('on') ? 0 : k.classList.contains('off-line') || k.classList.contains('unk') ? 2 : 1);
  assert.deepEqual(cls, cls.slice().sort((a, b) => a - b));
  assert.equal(cls[0], 0);
  assert.deepEqual(keyIds(el).filter((k, i) => cls[i] === 1), plain.filter(k => keyIds(el).indexOf(k) >= 0 && cls[keyIds(el).indexOf(k)] === 1));
  assert.equal(q(el, '.rm-more').length, 0);
  assert.equal(el.shadowRoot.querySelector('.screen').classList.contains('room'), true);
});

test('names reach the DOM without soft hyphens: a word splits only when it does not fit (fitWords, data-hy)', { skip: !hasJsdom }, async () => {
  const w = boot(), { room, hass } = fullest(w);
  const el = await card(w, { area: room.area_id || room.id }, { hass, width: 2000 });
  const text = el.shadowRoot.querySelector('.screen').textContent;
  assert.ok(text.length > 20);
  assert.ok(!text.includes('\u00ad'), 'no soft hyphen in title, sentence or key names');
});

test('the area is found by name as well, and a missing area says so in the language', { skip: !hasJsdom }, async () => {
  const w = boot(), { room, hass } = fullest(w);
  const byName = await card(w, { area: room.name.toUpperCase() }, { hass, width: 2000 });
  assert.equal(keyIds(byName).length > 0, true);
  const de = await card(w, { area: 'nowhere' }, { lang: 'de' });
  assert.equal(q(de, '.rm-title')[0].textContent, 'Bereich nicht gefunden: nowhere');
  assert.equal(q(de, '.rm-grid').length, 0);
  const en = await card(w, { area: 'nowhere' });
  assert.equal(q(en, '.rm-title')[0].textContent, 'Area not found: nowhere');
});

test('overflow: a "+N more" row under the grid, N counts what is not shown, a tap opens a sheet with every key', { skip: !hasJsdom }, async () => {
  const w = boot(), { id, room, hass } = fullest(w);
  const el = await card(w, { area: id }, { hass, width: 300 });          // one column, four rows
  const more = q(el, '.rm-more')[0];
  assert.ok(room.keys.length > 6, 'the demo room must overflow: ' + room.keys.length);
  assert.ok(more, 'a +N row');
  assert.equal(more.parentNode.classList.contains('rm-grid'), false, 'the row sits under the grid, not in it');
  assert.equal(more.previousElementSibling.classList.contains('rm-grid'), true);
  assert.equal(keyIds(el).length, 4);
  assert.equal(more.textContent, '+' + (room.keys.length - 4) + ' more');
  assert.match(more.getAttribute('aria-label'), new RegExp(`^\\+${room.keys.length - 4} more in `));
  assert.ok(more.getAttribute('aria-label').startsWith(more.textContent), 'the name starts with the visible text (WCAG 2.5.3)');
  assert.equal(w.X.Sheet.isOpen(), false);
  more.click();
  assert.equal(w.X.Sheet.isOpen(), true);
  const sheet = el.shadowRoot.querySelector('.sheet');
  assert.equal(sheet.querySelector('h2').textContent, room.name);
  assert.deepEqual([...sheet.querySelectorAll('.sh-keys .key')].map(k => k.dataset.p), room.keys);
  el.closeSheet();
});

test('an open sheet follows the state of its keys', { skip: !hasJsdom }, async () => {
  const w = boot(), { id, room, hass } = fullest(w);
  const el = await card(w, { area: id }, { hass, width: 300 });
  q(el, '.rm-more')[0].click();
  const first = room.keys[0], read = () => el.shadowRoot.querySelector(`.sheet .key[data-p="${first}"]`).textContent;
  const before = read();
  const st = hass.states[first];
  el.hass = { ...hass, states: { ...hass.states, [first]: { ...st, state: st.state === 'on' ? 'off' : 'on' } } };
  await frame(w);
  assert.notEqual(read(), before);
  el.closeSheet();
});

test('a short card with a known height drops key rows by rank, a tall one keeps them', { skip: !hasJsdom }, async () => {
  const w = boot(), { id, hass } = fullest(w);
  const fixed = { grid_options: { rows: 2 } };
  const short = await card(w, { area: id, ...fixed }, { hass, width: 900, height: 150 });
  const tall = await card(w, { area: id, ...fixed }, { hass, width: 900, height: 900 });
  assert.equal(keyIds(short).length + 1 <= 6, true);                    // one row of six cells, the last one is "+N"
  assert.equal(q(short, '.rm-more').length, 1);
  assert.equal(keyIds(tall).length > keyIds(short).length, true);
  assert.equal(short.hasAttribute('data-fixed'), true);
});

test('a card without numeric rows takes no row count from its own height (the height is its content then)', { skip: !hasJsdom }, async () => {
  const w = boot(), { id, hass } = fullest(w);
  const flow = await card(w, { area: id }, { hass, width: 900, height: 150 });
  const auto = await card(w, { area: id, grid_options: { rows: 'auto' } }, { hass, width: 900, height: 150 });
  assert.equal(keyIds(flow).length > 6, true);                          // more than the one row a 150 px height would leave
  assert.deepEqual(keyIds(auto), keyIds(flow));
  assert.equal(flow.hasAttribute('data-fixed'), false);
});

test('roomGrid: a fixed box holds its estimate, the padding, gaps and the 48 px "+N" row counted', { skip: !hasJsdom }, () => {
  const { roomGrid, sizeOf } = boot().X;
  const g = (wd, cut = 0) => js(roomGrid(sizeOf({ w: wd, h: 480 }), 30, true, cut));
  const rows = g(900).rows, rowH = Math.max(48, sizeOf({ w: 900, h: 480 }).key) + 8;
  assert.equal(rows > 1, true);
  assert.equal(24 + 32 + 8 + 48 + 8 + rows * rowH - 8 + 8 + 48 <= 480, true);   // padding, head, sentence, key rows, "+N"
  assert.equal(g(900, 1).rows, rows - 1);                               // the measured cut takes a row off
  assert.equal(g(900, -1).rows, rows + 1);                              // a measured free row puts one back
  assert.equal(g(900, 99).rows, 1);                                     // and never the first one
  assert.equal(g(900, 1).base, rows);                                   // the size change test compares the uncut count
});

test('config: hide, kinds, show list order, sentence and climate switches', { skip: !hasJsdom }, async () => {
  const w = boot(), { id, room, hass } = fullest(w);
  const all = keyIds(await card(w, { area: id }, { hass, width: 2000 }));
  const hidden = keyIds(await card(w, { area: id, hide: [all[0]] }, { hass, width: 2000 }));
  assert.deepEqual(hidden, all.slice(1));
  const kind = planOf(await card(w, { area: id }, { hass })).entities[all[0]].kind;
  const only = keyIds(await card(w, { area: id, kinds: [kind] }, { hass, width: 2000 }));
  assert.equal(only.length > 0 && only.every(k => k.startsWith(kind === 'light' ? 'light.' : '')), true);
  const order = [all[2], all[0]];
  assert.deepEqual(keyIds(await card(w, { area: id, show: order }, { hass, width: 2000 })), order);
  const quiet = await card(w, { area: id, sentence: false, climate: false }, { hass, width: 2000 });
  assert.equal(q(quiet, '.rm-sent p').length, 0);
  assert.equal(q(quiet, '.rm-read').length, 0);
  assert.equal(room.keys.length > 0, true);
});

test('German: reading and sentence follow the language', { skip: !hasJsdom }, async () => {
  const w = boot(), { id, hass } = fullest(w);
  const de = await card(w, { area: id }, { hass: { ...hass, locale: { language: 'de' } }, width: 2000 });
  assert.equal(q(de, '.rm-read')[0].textContent, '21,5° · 47\u202F%');
  assert.match(q(de, '.rm-sent p')[0].textContent, /Lichter an/);
  assert.match(q(await card(w, { area: id }, { hass: { ...hass, locale: { language: 'de' } }, width: 300 }), '.rm-more')[0].getAttribute('aria-label'), /weitere in Wohnzimmer zeigen$/);
});

test('grid options, card size, stub config, strings', { skip: !hasJsdom }, async () => {
  const w = boot(), { id, hass } = fullest(w);
  const el = await card(w, { area: id }, { hass });
  assert.deepEqual(js(el.getGridOptions()), { columns: 12, min_columns: 6, max_columns: 12, rows: 'auto', min_rows: 2, max_rows: 12 });
  el.getGridOptions().columns = 1;
  assert.equal(el.getGridOptions().columns, 12, 'a room fills the section width on a phone unless the user set columns');
  const n = el.getCardSize();
  assert.equal(n >= 3 && n <= 7 && n % 2 === 1, true);
  assert.equal(el.getCardSize(), n);                                     // stable: from the plan, not the rendering
  assert.equal(w.X.GrafitRoom.getStubConfig(hass).area, id);
  assert.deepEqual(js(w.X.missingKeys('de')), []);
  assert.deepEqual(js(w.X.missingKeys('en')), []);
});

test('room.css: the title keeps its words and takes its width first, the reading wraps under it; a fixed host fills its box', () => {
  const css = readFileSync(new URL('../card/room.css', import.meta.url), 'utf8');
  const title = css.match(/\.room \.rm-title\{[^}]*\}/)[0];
  assert.match(title, /flex:1 1 auto/);
  assert.doesNotMatch(title, /anywhere/);
  assert.match(css, /\.room \.rm-head\{[^}]*flex-wrap:wrap/);
  assert.match(css, /\.room \.rm-read\{[^}]*flex:none/);
  assert.doesNotMatch(css, /\.rm-sent p\{[^}]*anywhere/);
  assert.match(css, /:host\(\[data-fixed\]\) \.screen\.room\{[^}]*height:100%/);
  assert.match(css, /\.screen\.room > \*\{flex:none\}/);
});

test('micro room (84 to 140 px): title, reading without humidity, the first active key, then the +N row', { skip: !hasJsdom }, async () => {
  const w = boot(), { id, room, hass } = fullest(w);
  const g = wd => js(w.X.roomGrid(w.X.sizeOf({ w: wd, h: null }), 30, true));
  assert.deepEqual([g(124).compact, g(125).compact, g(68).compact], [true, false, true]);
  const tiny = await card(w, { area: id }, { hass, width: 68 });
  assert.equal(tiny.screenEl.classList.contains('rm-compact'), true);
  assert.equal(q(tiny, '.rm-grid .key').length, 1, 'one micro key');
  assert.equal(q(tiny, '.rm-grid .key')[0].classList.contains('on'), true, 'the first active key');
  const more = q(tiny, '.rm-more');
  assert.equal(more.length, 1);
  const shown = keyIds(tiny).length;
  assert.equal(more[0].textContent, `+${room.keys.length - shown} more`, 'the plus figure counts every key not shown');
  assert.equal(q(tiny, '.rm-title')[0].textContent.replace(/\u00ad/g, ''), room.name);
  assert.equal(q(tiny, '.rm-sent p').length, 0, 'no sentence in the micro form');
  assert.match(more[0].getAttribute('aria-label'), new RegExp(`^${more[0].textContent.replace('+', '\\+')}: open ${room.name}`), 'the plus row reads as open room and starts with its visible text');
  assert.equal(q(tiny, '.rm-read .rm-hum').length, 1, 'the humidity is in the markup, room.css hides it in the micro form');
  const wide = await card(w, { area: id }, { hass, width: 900 });
  assert.equal(wide.screenEl.classList.contains('rm-compact'), false);
});

test('a card under 200 px says no sentence, from 200 px it does; one column below the width of two keys', { skip: !hasJsdom }, async () => {
  const w = boot(), { id, hass } = fullest(w);
  const narrow = await card(w, { area: id }, { hass, width: 150 });
  assert.equal(q(narrow, '.rm-sent p').length, 0);
  assert.equal(narrow.shadowRoot.querySelector('.rm-grid').style.getPropertyValue('--cols'), '1');
  assert.equal((await card(w, { area: id }, { hass, width: 176 })).shadowRoot.querySelectorAll('.rm-sent p').length, 1);
});

test('a room of nothing but a reading is one row: title and reading, no grid, no sentence, no +N', { skip: !hasJsdom }, async () => {
  const w = boot(), { id, hass } = fullest(w);
  const el = await card(w, { area: id, show: [], sentence: false }, { hass, width: 330 });
  assert.equal(q(el, '.rm-title').length, 1);
  assert.equal(q(el, '.rm-read').length, 1);
  assert.equal(q(el, '.rm-grid').length + q(el, '.rm-more').length + q(el, '.rm-sent p').length, 0);
  assert.equal(el.shadowRoot.querySelector('.rm-keys').children.length, 0);
});

test('the keys in view are the active ones: many sockets on and lights off, the sockets lead and the offline key is last', { skip: !hasJsdom }, async () => {
  const w = boot(), { id, room, hass } = fullest(w);
  const plan = planOf(await card(w, { area: id }, { hass }));
  const keys = room.keys.filter(k => !plan.entities[k].secondaryOf);
  const states = { ...hass.states };
  keys.forEach((k, i) => { states[k] = { ...states[k], state: k.startsWith('light.') ? 'off' : k.startsWith('switch.') ? 'on' : states[k].state }; });
  const last = keys[0];
  states[last] = { ...states[last], state: 'unavailable' };
  const el = await card(w, { area: id }, { hass: { ...hass, states }, width: 300 });   // one column, four rows
  const ids = keyIds(el);
  assert.equal(ids.length, 4);
  assert.equal(ids.indexOf(last), -1, 'the offline key is behind +N');
  const cls = q(el, '.rm-grid .key').map(k => k.classList.contains('on'));
  assert.equal(cls[0], true, 'an active key leads');
  assert.deepEqual(cls, cls.slice().sort((a, b) => b - a), 'active keys before the rest');
  assert.equal(keys.filter(k => k.startsWith('switch.')).length === 0 || ids.some(k => k.startsWith('switch.')), true, 'a socket is in view although its light neighbours are off');
});

// arrange mode shows the order of the normal view (offline last, active first), a drag result is what is shown after saving, and a saved order shows the same
test('arrange mode keeps the shown key order, and a saved arrange order shows the same in the normal view', { skip: !hasJsdom }, async () => {
  const w = boot(), { id, room, hass } = fullest(w);
  const states = { ...hass.states };
  // the first key of the plan goes offline and the second is off, so the live order differs from the plan order
  const first = room.keys[0];
  states[first] = { ...states[first], state: 'unavailable' };
  states[room.keys[1]] = { ...states[room.keys[1]], state: 'off' };
  const writes = [];
  let stored = { strategy: { type: 'custom:grafit' } };
  const live = { ...hass, states, user: { is_admin: true }, panels: { lovelace: { component_name: 'lovelace' } },
    callWS: async m => { if (m.type === 'lovelace/config') return JSON.parse(JSON.stringify(stored)); if (m.type === 'lovelace/config/save') { writes.push(m.config); stored = m.config; } return null; } };
  const cfg = { area: id, _grafit_origin: 'section', sentence: false };
  const plain0 = await card(w, cfg, { hass: live, width: 1200 }), normal = keyIds(plain0), plan = planOf(plain0).rooms[id].keys;
  assert.notDeepEqual(normal, plan, 'the shown order differs from the plan order');
  assert.equal(normal.indexOf(first), normal.length - 1, 'offline last in the normal view');
  const A = w.X.Arrange;
  w.history.pushState({}, '', '/lovelace/home');
  assert.deepEqual(js(await A.start({ hass: live })), { ok: true });
  const el = await card(w, cfg, { hass: live, width: 1200 });
  assert.equal(el._arr, true);
  assert.deepEqual(keyIds(el), normal, 'entering arrange mode moves nothing');
  assert.deepEqual(js(A.base.keys[id]), normal, 'the start of the arrangement is the shown order');
  // a state change while arranging does not move the start
  const later = { ...live, states: { ...states, [room.keys[2]]: { ...states[room.keys[2]], state: 'unavailable' } } };
  el.hass = later; el.invalidate(); await frame(w);
  assert.deepEqual(js(A.base.keys[id]), normal, 'the start stays');
  // a drag back to the plan order is a change, is shown, and is what the normal view shows after the save
  A.commit('keys', id, plan.slice());
  assert.equal(A.changed(), 1);
  el.invalidate(); await frame(w);
  assert.deepEqual(keyIds(el), plan);
  await A.save();
  assert.equal(A.phase, 'saved');
  assert.deepEqual(js(writes[0].strategy.layout.keys[id]), plan, 'the plan order is saved, not dropped');
  A.stop();
  const after = keyIds(await card(w, { area: id, sentence: false, layout: { keys: writes[0].strategy.layout.keys } }, { hass: live, width: 1200 }));
  assert.deepEqual(after, plan);
  // any other saved order shows the same way in the normal view, offline key included
  const saved = normal.slice().reverse();
  const plain = keyIds(await card(w, { area: id, sentence: false, layout: { keys: { [id]: saved } } }, { hass: live, width: 1200 }));
  assert.deepEqual(plain, saved);
});

test('keys drop the words every key of the room shares; two keys keep their names', { skip: !hasJsdom }, () => {
  const { roomNames } = boot().X;
  const m = n => ({ name: n });
  assert.deepEqual(js(roomNames([m('Wallbox Garage'), m('Wallbox Carport'), m('Wallbox Auto')])).map(x => x.name), ['Garage', 'Carport', 'Auto']);
  assert.deepEqual(js(roomNames([m('Lampe Wallbox'), m('Heizung Wallbox'), m('Tür Wallbox')])).map(x => x.name), ['Lampe', 'Heizung', 'Tür']);
  assert.deepEqual(js(roomNames([m('Wallbox Garage'), m('Wallbox Carport')])).map(x => x.name), ['Wallbox Garage', 'Wallbox Carport']);
  assert.deepEqual(js(roomNames([m('Wallbox'), m('Wallbox Auto'), m('Wallbox Bike')])).map(x => x.name), ['Wallbox', 'Wallbox Auto', 'Wallbox Bike']);
});

test('the reading: short temperature, a narrow no-break space before % in German, the real minus', { skip: !hasJsdom }, async () => {
  const w = boot(), { id, room, hass } = fullest(w);
  const t = hass.states[room.temp.entity], cold = { ...hass.states, [room.temp.entity]: room.temp.attr ? { ...t, attributes: { ...t.attributes, [room.temp.attr]: -3.2 } } : { ...t, state: '-3.2' } };
  const el = await card(w, { area: id }, { hass: { ...hass, states: cold, locale: { language: 'de' } }, width: 900 });
  assert.equal(q(el, '.rm-read')[0].textContent, '\u22123,2° · 47\u202F%');
  assert.equal(q(el, '.rm-read > span').length, 3, 'temperature, separator and humidity are separate nowrap spans');
});

test('a card of rows auto shows four key rows before +N, a fixed card keeps its height estimate', { skip: !hasJsdom }, async () => {
  const w = boot(), { id, room, hass } = fullest(w);
  const auto = await card(w, { area: id, grid_options: { rows: 'auto' } }, { hass, width: 300 });
  assert.equal(keyIds(auto).length, 4);
  assert.equal(q(auto, '.rm-more').length, room.keys.length > 4 ? 1 : 0);
});

test('room.css: container on the host, shared padding steps, +N row without a box, sentence clamped, keys fill the content width', () => {
  const css = readFileSync(new URL('../card/room.css', import.meta.url), 'utf8');
  assert.match(css, /:host\(grafit-room\)\{container:groom\/inline-size\}/);
  assert.match(css, /\.screen\.room\{[^}]*padding:16px/);
  assert.match(css, /@container groom \(max-width:299\.98px\)\{\.screen\.room\{padding:12px\}\}/);
  assert.match(css, /@container groom \(max-width:140px\)\{\.screen\.room\{padding:8px\}\}/);
  assert.match(css, /\.rm-more\{[^}]*min-block-size:48px[^}]*background:var\(--cap\)[^}]*border:1px solid var\(--line\)/);
  assert.match(css, /\.rm-sent p\{[^}]*text-wrap:pretty[^}]*-webkit-line-clamp:2/);
  assert.match(css, /\.rm-grid\{[^}]*minmax\(0,1fr\)/);
  assert.doesNotMatch(css, /--rm-w|260px|justify-content:start/);
  assert.match(css, /\.rm-read\{[^}]*flex:none[^}]*white-space:nowrap/);
  assert.doesNotMatch(css.replace(/@container groom \(min-width:1px\) and \(max-width:110px\)\{[^\n]*/, ''), /overflow-wrap:(anywhere|break-word)|dashed/);   // whole words, except the micro form's title
});

test('room.css: the grid keeps its keys at the top and adds no height of its own (align-content start)', () => {
  const css = readFileSync(new URL('../card/room.css', import.meta.url), 'utf8');
  assert.match(css, /\.room \.rm-grid\{[^}]*align-content:start/);
});

test('a flow card the grid stretches puts hidden keys back into the free height instead of an empty block under "+N"', { skip: !hasJsdom }, async () => {
  const w = boot(), { id, hass } = fullest(w);
  const el = await card(w, { area: id }, { hass, width: 400 });
  const before = keyIds(el).length, hidden = el._grid.hidden;
  assert.equal(hidden > 0, true);
  const rowH = 60;
  // fake layout: the host is 3 key rows taller than the content, the screen grows by one row height per added row
  const content = () => 300 + (keyIds(el).length - before) / el._grid.cols * (rowH + 8);
  el.getBoundingClientRect = () => ({ top: 0, bottom: 300 + 3 * (rowH + 8), height: 300 + 3 * (rowH + 8) });
  el.screenEl.getBoundingClientRect = () => ({ top: 0, bottom: content(), height: content() });
  const last = { getBoundingClientRect: () => ({ bottom: content() }) };
  Object.defineProperty(el.screenEl, 'lastElementChild', { get: () => last, configurable: true });
  q(el, '.rm-grid .key')[0].getBoundingClientRect = () => ({ height: rowH });
  el.screenEl.querySelector('.rm-grid .key').getBoundingClientRect = () => ({ height: rowH });
  el._settle();
  assert.equal(keyIds(el).length > before, true);
});

test('the room title falls back to Home / Zuhause when the room has no name (synthetic room)', { skip: !hasJsdom }, async () => {
  for (const [lang, want] of [['en', 'Home'], ['de', 'Zuhause']]) {
    const w = boot(), hass = worldHass(w, 'noareas', lang);
    const el = await card(w, { area: 'home' }, { hass, lang, width: 900 });
    assert.equal(planOf(el).rooms.home.name, '', 'the synthetic room carries no name');
    assert.equal(q(el, '.rm-title')[0].textContent, want);
  }
});

test('the sentence never counts a light the tiles do not show (hide list), the tiles and the sentence agree', { skip: !hasJsdom }, async () => {
  const w = boot(), { id, room, hass } = fullest(w);
  const lights = room.keys.filter(k => k.startsWith('light.') && hass.states[k] && hass.states[k].state === 'on');
  assert.ok(lights.length > 0, 'the demo room has lights on');
  const sentence = async cfg => (q(await card(w, { area: id, ...cfg }, { hass, width: 2000 }), '.rm-sent p')[0] || { textContent: '' }).textContent;
  assert.match(await sentence({}), /light/i);
  const hidden = await sentence({ hide: lights });
  assert.doesNotMatch(hidden, /light/i);
});

test('room.css: a flow card is as tall as its content, the key name never steps down in size', () => {
  const css = readFileSync(new URL('../card/room.css', import.meta.url), 'utf8');
  assert.match(css, /:host\(grafit-room:not\(\[data-fixed\]\)\)\{align-self:start\}/);
  assert.match(css, /\.screen\.room\{[^}]*min-height:0;/);
  const keys = readFileSync(new URL('../card/keys.css', import.meta.url), 'utf8');
  assert.doesNotMatch(keys, /\.kn\[data-sm\]/);
});

test('a "+1 more" row never hides a single key: the key shows instead, two hidden keys keep the row', { skip: !hasJsdom }, async () => {
  const w = boot(), { id, room, hass } = fullest(w);
  const n = room.keys.length;
  assert.ok(n > 6);
  const keys = h => keyIds(h).length;
  // 5 keys (the rest hidden) in a one column card with four rows: one key over the cap
  const five = await card(w, { area: id, hide: room.keys.slice(5) }, { hass, width: 300 });
  assert.equal(keys(five), 5);
  assert.equal(q(five, '.rm-more').length, 0);
  const six = await card(w, { area: id, hide: room.keys.slice(6) }, { hass, width: 300 });
  assert.equal(keys(six), 4);
  assert.equal(q(six, '.rm-more')[0].textContent, '+2 more');
});

test('the loose devices card is titled "No room", says why and links to the area page; "Ohne Raum" in German', { skip: !hasJsdom }, async () => {
  const w = boot();
  for (const [lang, title, link] of [['en', 'No room', 'Assign rooms'], ['de', 'Ohne Raum', 'Räume zuweisen']]) {
    const hass = worldHass(w, 'longnames', lang);
    const el = await card(w, { area: '_unassigned' }, { hass, lang });
    assert.equal(q(el, '.rm-title')[0].textContent, title);
    const b = q(el, '.rm-sent [data-a="nav"]')[0];
    assert.equal(b.dataset.p, '/config/areas');
    assert.equal(b.textContent, link);
    assert.ok(q(el, '.rm-sent p')[0].textContent.length > 20);
    assert.ok(keyIds(el).length > 0);
  }
});
