// Jetzt at night: the night view rests until a tap on its free space, the full controls return to it after IDLE_MS.
// Run: node --test tests/nacht.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { stringsFiles, loadSrc, stubContext } from './lib/load.mjs';

const src = ['00-util', '02-config', '03-migrate', '03-i18n', ...stringsFiles('de'), '50-nacht'].map(n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8')).join('\n');
const api = vm.runInNewContext(`const IDLE_MS = 180000;\n${src}\n({ Nacht, normalizeConfig })`,
  { document: {}, window: {}, console, setTimeout: () => 0, clearTimeout: () => {} });

const card = (ph = 'nacht', view = 'jetzt') => Object.assign(Object.create(null), api.Nacht, { view, phase: () => ph, _lastTouch: Date.now() });
const free = { closest: () => null }, action = { closest: () => ({}) };

test('at night Jetzt rests on the night view, by day it never does', () => {
  assert.equal(card('nacht').nightRests(), true);
  assert.equal(card('abend').nightRests(), false);
  assert.equal(card('nacht', 'musik').nightRests(), false);
});

test('a tap on free space wakes the controls, a tap on an action does not', () => {
  const c = card();
  assert.equal(c.nightTap(action), false);
  assert.equal(c.nightRests(), true);
  assert.equal(c.nightTap(free), true);
  assert.equal(c.nightRests(), false);
});

test('an open overlay keeps the tap for itself', () => {
  const c = card(); c._overlay = { title: 'x' };
  assert.equal(c.nightTap(free), false);
  assert.equal(c.nightRests(), true);
});

test('untouched for IDLE_MS the night view comes back', () => {
  const c = card();
  c.nightTap(free);
  assert.equal(c.nightRests(c._lastTouch + 179000), false);
  assert.equal(c.nightRests(c._lastTouch + 181000), true);
  assert.equal(c._nightAwake, false);
});

test('a dialog that opens while awake keeps the controls past IDLE_MS, they rest once it closes', () => {
  const c = card();
  c.nightTap(free);
  c._overlay = { title: 'x' };
  assert.equal(c.nightRests(c._lastTouch + 600000), false);
  c._overlay = null;
  assert.equal(c.nightRests(c._lastTouch + 600000), true);
});

// the ruler scale is wall-clock hours, so events must be placed in wall-clock hours on the days clocks change
process.env.TZ = 'Europe/Berlin';
const rulerApi = vm.runInNewContext(`const IDLE_MS = 180000, mark = () => '';\n${src}\n({ Nacht, normalizeConfig })`,
  { document: { createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 0 }) }) }) }, window: {}, console, setTimeout: () => 0, clearTimeout: () => {} });
// a card with one calendar from the demo ids, enough for the ruler's caption
const ctx = a => ({ hass: { config: {} }, _cfg: a.normalizeConfig({ calendars: ['calendar.demo_familie'] }), nameOf: (id, n) => n || id });
const rulerFor = day => events => rulerApi.Nacht.ruler.call(ctx(rulerApi), day, 'Heute', events, null, null);
const at = (day, h, m = 0) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
const ev = (day, h, title, point) => ({ title, src: 'privat', point, start: at(day, h), end: at(day, h, point ? 0 : 30) });

for (const [label, day] of [['autumn', new Date(2026, 9, 25)], ['spring', new Date(2026, 2, 29)]]) {
  test(`ruler places events at their wall-clock hour on the ${label} DST change day`, () => {
    const html = rulerFor(day)([ev(day, 19, 'Gelber Sack raus', true), ev(day, 9, 'Elternabend', false)]);
    assert.match(html, /class="rev a[^"]*" style="--t:19\.000"/);
    assert.match(html, /class="pt" style="--t:19\.000"/);
    assert.match(html, /class="rev [ab][^"]*" style="--t:9\.000"/);
  });
}

// real text widths (10 px a letter, a 26 letter title is as wide as the label gets) so labels fill the track up to the ruler end
const wideApi = vm.runInNewContext(`const IDLE_MS = 180000, mark = () => '';\n${src}\n({ Nacht, normalizeConfig })`,
  { document: { createElement: () => ({ getContext: () => ({ measureText: t => ({ width: t.length * 10 }) }) }) }, window: {}, console, setTimeout: () => 0, clearTimeout: () => {} });
const TITLE = 'A'.repeat(26);
const crowd = day => [{ ...ev(day, 18, TITLE, false), start: at(day, 18, 0), end: at(day, 18, 30) }, { ...ev(day, 18, TITLE + 'B', false), start: at(day, 18, 1), end: at(day, 18, 30) }];

// the count of the events that did not fit is a part of the caption line (never a loose mark in the ruler)
test('the +n count sits in the caption, not in the ruler', () => {
  const day = new Date(2026, 5, 10);
  const three = [...crowd(day), { ...ev(day, 18, TITLE + 'C', false), start: at(day, 18, 0), end: at(day, 18, 30) }];
  const html = wideApi.Nacht.ruler.call(ctx(wideApi), day, 'Heute', three, null, null);
  const [caption, ruler] = html.split('<div class="ruler">');
  assert.match(caption, /<\/span><span class="cap plus">[^<]+<\/span><span class="cap">/);
  assert.doesNotMatch(ruler, /class="plus/);
  const few = wideApi.Nacht.ruler.call(ctx(wideApi), day, 'Heute', [ev(day, 9, 'Elternabend', false)], null, null);
  assert.doesNotMatch(few, /class="plus/);
});

test('a label never sits across the alarm line', () => {
  const day = new Date(2026, 5, 10);
  const html = wideApi.Nacht.ruler.call(ctx(wideApi), day, 'Heute', [ev(day, 9, 'Elternabend', false)], null, { t: at(day, 9, 30) });
  // 09:00 stands left of an alarm at 09:30, a label to its right would be cut by the line
  assert.match(html, /class="rev [ab] right"/);
});

// the ruler is as wide as the box (layout content width minus 100): a wider box lets a label stand right of its stem
test('the ruler width follows the box: a 23 letter label at 19:00 flips left in 1280 px and stays right in 1524 px', () => {
  const day = new Date(2026, 5, 10), title = 'A'.repeat(23);
  const html = w => wideApi.Nacht.ruler.call({ ...ctx(wideApi), size: { contentW: w } }, day, 'Heute', [{ ...ev(day, 19, title, false), start: at(day, 19), end: at(day, 19, 30) }], null, null);
  assert.match(html(1280), /class="rev [ab] right"/);
  assert.doesNotMatch(html(1524), /class="rev [ab] right"/);
});

test('without a layout size the ruler takes the measured screen box, never a canvas', () => {
  const day = new Date(2026, 5, 10), title = 'A'.repeat(23);
  const html = c => wideApi.Nacht.ruler.call({ ...ctx(wideApi), ...c }, day, 'Heute', [{ ...ev(day, 19, title, false), start: at(day, 19), end: at(day, 19, 30) }], null, null);
  assert.match(html({ screenEl: { clientWidth: 1280 }, canvas: { w: 1700 } }), /class="rev [ab] right"/);
  assert.doesNotMatch(html({ screenEl: { clientWidth: 1524 }, canvas: { w: 1000 } }), /class="rev [ab] right"/);
});

test('a title reserves a capped width but takes the free room up to the next label, the alarm line or the ruler end', () => {
  const day = new Date(2026, 5, 10);
  const lone = w => wideApi.Nacht.ruler.call({ ...ctx(wideApi), size: { contentW: w } }, day, 'Heute', [{ ...ev(day, 12, 'Elternabend Schule', false), start: at(day, 12), end: at(day, 12, 30) }], null, null);
  // narrow: 420 px box, ruler 384, stem at 7/17 of it (158): the title may use the rest of the ruler, 384 - 158 - 16
  assert.match(lone(420), /<b style="max-width:210px">Elternabend Schule<\/b>/);
  // wide: the same event is not held to the 260 px of the reservation
  assert.match(lone(1280), /<b style="max-width:(\d{3,4})px">/);
  assert.ok(Number(lone(1280).match(/max-width:(\d+)px/)[1]) > 260);
  // two labels in one track: the first one stops 18 px before the second
  const two = wideApi.Nacht.ruler.call(ctx(wideApi), day, 'Heute', [{ ...ev(day, 8, 'Kurz', false), start: at(day, 8), end: at(day, 8, 30) }, { ...ev(day, 12, TITLE, false), start: at(day, 12), end: at(day, 12, 30) }], null, null);
  const widths = [...two.matchAll(/max-width:(\d+)px/g)].map(x => Number(x[1]));
  assert.equal(widths[0], Math.round(7 / 17 * 1180 - 18 - 3 / 17 * 1180 - 16)); // 08:00 at 3/17 of the ruler, 12:00 at 7/17
});

test('the hour numbers stand every four hours on a ruler under 380 px, the sun labels get a row of their own when they would touch', () => {
  const day = new Date(2026, 10, 26);
  const withSun = w => wideApi.Nacht.ruler.call({ ...ctx(wideApi), hass: { config: { latitude: 52.5, longitude: 13.4 } }, size: { contentW: w } }, day, 'Heute', [], null, null);
  const nums = h => [...h.matchAll(/class="hnum[^"]*"/g)].length;
  assert.equal(nums(withSun(400)), 5);
  assert.equal(nums(withSun(1280)), 9);
  assert.match(withSun(400), /<section class="day stack">/);
  assert.doesNotMatch(withSun(1280), /class="day stack"/);
});

// ---------- night from the plan, labels and the inline summary ----------
const nv = loadSrc(['02-config', '12-classify', '16-sentence', '50-nacht'], ['NightView', 'Nacht', 'normalizeConfig'], stubContext({ IDLE_MS: 180000 }));
const st = (id, state, attributes = {}) => ({ entity_id: id, state, attributes: { friendly_name: id.split('.')[1], ...attributes }, last_changed: '2026-11-24T20:00:00Z' });
const now = new Date(2026, 10, 24, 22, 30);
function night({ plan, cfg = {}, states = [], wake = null, lng = 'de' }) {
  const hass = { states: Object.fromEntries(states.map(s => [s.entity_id, s])), locale: { language: lng }, config: {} };
  const calls = [];
  return Object.assign(Object.create(null), nv.NightView, {
    hass, plan, _cfg: nv.normalizeConfig(cfg), calls,
    st: id => hass.states[id], nameOf: (id, n) => n || (hass.states[id] && hass.states[id].attributes.friendly_name) || id,
    wake: () => wake, targetDay: () => now, call: (...a) => calls.push(a), toast() {}, confirm: o => o.run(),
  });
}
const home = (checks, scene = null, night_entity = null) => ({ home: { night: { checks, scene }, phases: { night_entity } } });

test('Nacht stays an alias of NightView for the element mixin list', () => {
  assert.equal(nv.Nacht, nv.NightView);
});

test('without configured checks the rows come from the plan, a configured list wins', () => {
  const states = [st('lock.front', 'unlocked'), st('cover.garage', 'closed')];
  const c = night({ plan: home(['lock.front', 'cover.garage']), states });
  assert.deepEqual(JSON.parse(JSON.stringify(c.houseRows().map(r => [r.name, r.open, r.a]))), [['front', true, 'house'], ['garage', false, '']]);
  const own = night({ plan: home(['lock.front', 'cover.garage']), states, cfg: { night: { checks: ['cover.garage'] } } });
  assert.deepEqual(JSON.parse(JSON.stringify(own.houseRows().map(r => r.name))), ['garage']);
});

test('planned checks show at most four rows, open ones first, in list order; configured checks all show', () => {
  const ids = ['light.a', 'light.b', 'light.c', 'light.d', 'light.e', 'lock.f'];
  const states = ids.map(id => st(id, id === 'lock.f' ? 'unlocked' : id === 'light.d' ? 'on' : id.startsWith('light') ? 'off' : 'locked'));
  const c = night({ plan: home(ids), states });
  const shown = c.nightShown(c.houseRows());
  assert.equal(shown.length, 4);
  assert.deepEqual(JSON.parse(JSON.stringify(shown.map(r => r.name))), ['a', 'b', 'd', 'f']);
  assert.ok(shown.filter(r => r.open).length === 2);
  const own = night({ plan: home([]), states, cfg: { night: { checks: ids.slice(0, 4) } } }), rows = own.houseRows();
  assert.equal(own.nightShown(rows), rows);
});

test('the Gute-Nacht scene and the night entity come from the plan when the config has none', () => {
  const c = night({ plan: home([], 'script.good_night', 'input_boolean.night') });
  assert.deepEqual(JSON.parse(JSON.stringify(c.nightScene())), { id: 'script.good_night', domain: 'script' });
  assert.equal(c.nightEntity(), 'input_boolean.night');
  nvActions['gute-nacht'].call(c);
  assert.deepEqual(JSON.parse(JSON.stringify(c.calls[0])), ['script', 'turn_on', { entity_id: 'script.good_night' }]);
  const own = night({ plan: home([], 'script.good_night'), cfg: { night: { scene: 'scene.own' } } });
  assert.equal(own.nightScene().id, 'scene.own');
  assert.equal(night({ plan: home([]) }).nightScene(), null);
});
const nvActions = loadSrc(['02-config', '12-classify', '16-sentence', '50-nacht'], ['NACHT_ACTIONS'], stubContext({ IDLE_MS: 180000 })).NACHT_ACTIONS;

test('the inline night summary reads "Alles zu. Wecker 6:45." from the plan and the alarm, in both languages', () => {
  const states = [st('lock.front', 'locked'), st('cover.garage', 'closed')];
  const w = { t: new Date(2026, 10, 25, 6, 45), src: 'alarm' };
  const de = night({ plan: home(['lock.front', 'cover.garage']), states, wake: w }).nightSummary(now);
  assert.match(de, /^Alles zu\. Wecker 6[:.]45/);
  const en = night({ plan: home(['lock.front', 'cover.garage']), states, wake: w, lng: 'en' }).nightSummary(now);
  assert.match(en, /^Everything is closed\. Alarm /);
  assert.doesNotMatch(en, /Alles|Wecker/);
});

test('the inline night summary names what is open and stays empty with nothing to say', () => {
  const open = night({ plan: home(['lock.front']), states: [st('lock.front', 'unlocked')] }).nightSummary(now);
  assert.match(open, /front/);
  assert.doesNotMatch(open, /Alles zu/);
  assert.equal(night({ plan: home([]) }).nightSummary(now), '');
});
