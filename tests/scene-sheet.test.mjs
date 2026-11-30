// Effect list only while on, whole option rows with a fade, scene sheet with its primary key.
// Run: node --test tests/scene-sheet.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadSrc, stubContext } from './lib/load.mjs';

const HOUSES = ['empty', 'estate', 'family', 'flat', 'messy', 'noareas', 'sensors', 'studio', 'us', 'v1'];
class FakeEl {}
FakeEl.prototype.actions = {};
const ctx = stubContext({ GrafitElement: FakeEl, Shared: { todo: () => () => {} } });
const K = loadSrc(['00-util', '02-config', '05-motion', '06-glyphs', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`),
  '12-classify', '40-key', '41-rail', '42-sheet', '43-kind-light', '44-kind-cover', '45-kind-climate', '48-kind-misc'],
['KEY_KINDS', 'classify', 'wordRowHtml', 'missingKeys', 't', 'sheetHtml'], ctx);
const js = v => JSON.parse(JSON.stringify(v));
const st = (id, state, attributes = {}) => ({ entity_id: id, state, attributes });
const mkCtx = (lng, states) => ({ hass: { states: Object.fromEntries(states.map(s => [s.entity_id, s])), entities: {} }, plan: null, lng, t: (k, v) => K.t(k, v, lng),
  plural: () => '', fmt: null, now: new Date('2026-11-24T12:00:00Z'), size: { w: 'm' }, waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true });
const sheetOf = (states, id, lng = 'en') => {
  const c = mkCtx(lng, states), s = c.hass.states[id], cls = K.classify(id, undefined, s);
  return js(K.KEY_KINDS[cls.kind].sheet(c, id, cls, s));
};
const css = f => readFileSync(new URL(`../card/${f}.css`, import.meta.url), 'utf8');

test('light effects are listed only while the light is on', () => {
  const attrs = { supported_color_modes: ['brightness'], brightness: 100, effect_list: ['a', 'b'], effect: 'a' };
  assert.equal(sheetOf([st('light.x', 'on', attrs)], 'light.x').words.length, 1);
  assert.deepEqual(sheetOf([st('light.x', 'off', attrs)], 'light.x').words || [], []);
});

test('the option list shows whole rows and a fade that is gone at the end', () => {
  const c = css('sheet');
  assert.match(c, /\.sheet \.opt-list\{max-height:calc\(5 \* 49px - 1px\);grid-auto-rows:max-content;scroll-snap-type:y mandatory\}/);
  assert.match(c, /\.sheet \.opt-list::after\{[^}]*position:sticky;bottom:0[^}]*animation-timeline:scroll\(nearest block\)/);
  assert.match(c, /@keyframes opt-more\{from\{opacity:1\}to\{opacity:0\}\}/);
});

test('scene sheet starts with a primary Activate key calling scene.turn_on, a script gets Run', () => {
  const states = [st('scene.cosy', 'unknown', { friendly_name: 'Cosy', entity_id: ['light.l'] }), st('light.l', 'on', { friendly_name: 'Lamp' }),
    st('script.go', 'off', { friendly_name: 'Go' })];
  const s = sheetOf(states, 'scene.cosy');
  assert.deepEqual([s.lead.length, s.lead[0].options[0].text, s.lead[0].options[0].on], [1, 'Activate', true]);
  assert.deepEqual(JSON.parse(s.lead[0].options[0].value), { s: 'scene.turn_on', d: {} });
  assert.equal(s.rows.length, 1);
  assert.equal(sheetOf(states, 'scene.cosy', 'de').lead[0].options[0].text, 'Aktivieren');
  const r = sheetOf(states, 'script.go');
  assert.equal(r.lead[0].options[0].text, 'Run');
  assert.equal(JSON.parse(r.lead[0].options[0].value).s, 'script.turn_on');
  assert.equal(sheetOf(states, 'script.go', 'de').lead[0].options[0].text, 'Ausführen');
  assert.ok(!/aria-pressed/.test(K.wordRowHtml(s.lead[0])));
  assert.deepEqual(js(K.missingKeys('de')), []);
});

const owner = (states, lng = 'en') => ({ lng, t: k => k, ctx: { kctx: mkCtx(lng, states) } });
const htmlOf = (states, id, lng = 'en') => {
  const c = mkCtx(lng, states), s = c.hass.states[id], cls = K.classify(id, undefined, s);
  return K.sheetHtml({ lng, t: k => k, ctx: { kctx: c } }, K.KEY_KINDS[cls.kind].sheet(c, id, cls, s));
};

test('a scene says when it was last activated, nothing when unknown, and never repeats its title', () => {
  const at = iso => [st('scene.cosy', iso, { friendly_name: 'Cosy', entity_id: [] })];
  assert.equal(sheetOf(at('2026-11-24T11:55:00Z'), 'scene.cosy').cap, 'Last activated 5 min ago');
  assert.equal(sheetOf(at('2026-11-24T11:55:00Z'), 'scene.cosy', 'de').cap, 'Zuletzt aktiviert vor 5 Min.');
  assert.equal(sheetOf(at('unknown'), 'scene.cosy').cap, '');
  // under 7 days the relative form (never the cryptic "T."), from 7 days the date, the year only when it is not this one
  assert.equal(sheetOf(at('2026-11-20T10:00:00Z'), 'scene.cosy', 'de').cap, 'Zuletzt aktiviert vor 4 Tagen');
  assert.equal(sheetOf(at('2026-11-20T10:00:00Z'), 'scene.cosy').cap, 'Last activated 4 days ago');
  assert.equal(sheetOf(at('2026-03-03T10:00:00Z'), 'scene.cosy', 'de').cap, 'Zuletzt aktiviert am 3. März');
  assert.equal(sheetOf(at('2026-03-03T10:00:00Z'), 'scene.cosy').cap, 'Last activated on March 3');
  assert.equal(sheetOf(at('2024-03-03T10:00:00Z'), 'scene.cosy', 'de').cap, 'Zuletzt aktiviert am 3. März 2024');
  assert.equal(sheetOf(at('2024-03-03T10:00:00Z'), 'scene.cosy').cap, 'Last activated on March 3, 2024');
  assert.equal(sheetOf(at('2026-11-17T12:00:00Z'), 'scene.cosy', 'de').cap, 'Zuletzt aktiviert am 17. November', 'exactly 7 days is a date');
  const h = htmlOf(at('unknown'), 'scene.cosy');
  assert.ok(!h.includes('sh-cap') && !h.includes('words-l'), 'no state line, no caption that repeats the title');
  assert.match(h, /aria-label="Cosy"/);
  assert.deepEqual(js(K.missingKeys('de')), []);
  assert.deepEqual(js(K.missingKeys('en')), []);
});

test('options of an entity that is off are unselected and dimmed, the power row is not', () => {
  const attrs = { friendly_name: 'Fan', supported_features: 8, preset_modes: ['Direct', 'Sleep'], preset_mode: 'Direct' };
  const on = htmlOf([st('fan.f', 'on', attrs)], 'fan.f'), off = htmlOf([st('fan.f', 'off', attrs)], 'fan.f');
  assert.match(on, /class="word on"[^>]*data-p="Direct"/);
  assert.ok(!/class="sh-off"/.test(on));
  assert.ok(!/data-p="Direct"/.test(off.replace(/class="word"[^>]*data-p="Direct"/, '')), 'Direct is not filled');
  assert.match(off, /class="sh-off"><div class="words"[^]*data-p="Direct"/);
  assert.match(off, /class="word on"[^>]*data-p="[^"]*off/i, 'the power row keeps its filled Aus');
  assert.doesNotMatch(css('sheet'), /\.sh-off[^{]*\{[^}]*opacity/, 'the label is muted by ink, never by opacity');
  assert.match(css('sheet'), /\.sh-off \.word\{color:var\(--gr\)/);
});

test('raw lowercase fan presets read in sentence case', () => {
  const h = htmlOf([st('fan.f', 'on', { friendly_name: 'Fan', supported_features: 8, preset_modes: ['auto_low', 'sleep'], preset_mode: 'sleep' })], 'fan.f');
  assert.match(h, /data-p="auto_low"[^>]*>Auto low</);
  assert.match(h, /data-p="sleep"[^>]*>Sleep</);
});

test('the state line is dropped when it repeats the title', () => {
  const o = { lng: 'en', t: k => k, ctx: null };
  assert.ok(!K.sheetHtml(o, { id: 'x.y', title: 'Same', cap: 'Same' }).includes('sh-cap'));
  assert.match(K.sheetHtml(o, { id: 'x.y', title: 'Same', cap: 'Other' }), /sh-cap/);
});
