// Kind sheet content. No repeated head state, disabled rails of a light that is off, colour temperature track,
// the current effect and source, group members as keys, scene members with their state, cover head words, action groups,
// media mode state. Real rail and sheet renderers on hand-built states shaped like the demo households.
// Run: node --test tests/kind-sheet-content.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const actions = {};
const ctx = stubContext({ moreInfo() {}, GrafitElement: { prototype: { actions } } });
const K = loadSrc(['00-util', '06-glyphs', '11-registry', '12-classify', '13-household', '17-reorder', '40-key', '41-rail', '42-sheet', '43-kind-light', '44-kind-cover', '46-kind-security', '48-kind-misc', '49-kind-media'],
  ['KEY_KINDS', 'keyModel', 'classify', 'sheetHtml', 'wordRowHtml', 'missingKeys', 't'], ctx);
const { KEY_KINDS, classify } = K;

const NOW = new Date('2026-11-24T12:00:00Z');
const st = (id, state, attributes = {}, last_changed = '2026-11-24T09:00:00Z') => ({ entity_id: id, state, attributes, last_changed });
const hassOf = states => ({ states: Object.fromEntries(states.map(s => [s.entity_id, s])), entities: {} });
const mk = (hass, lng = 'de') => ({ hass, plan: null, lng, t: (k, v) => K.t(k, v, lng), plural: () => '', fmt: null, now: NOW, size: { w: 'm' },
  waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true });
const sheet = (states, id, lng = 'de') => {
  const c = mk(hassOf(states), lng), s = c.hass.states[id], cls = classify(id, undefined, s);
  return KEY_KINDS[cls.kind].sheet(c, id, cls, s);
};
const js = v => JSON.parse(JSON.stringify(v));
const owner = { lng: 'de', t: k => k };
const html = m => K.sheetHtml(owner, m);

test('strings: both languages complete', () => assert.equal(K.missingKeys('de').filter(k => /^kind\.(cover|gate|lock|light|player)\./.test(k)).length, 0));

test('light that is off: one live brightness rail, no colour temperature rail; on again it has both', () => {
  const l = st('light.bad', 'off', { friendly_name: 'Bad', supported_color_modes: ['color_temp'], min_color_temp_kelvin: 2000, max_color_temp_kelvin: 6500 });
  const m = sheet([l], 'light.bad');
  assert.equal(m.rails.length, 1);
  assert.equal(m.rails[0].attr, 'brightness');
  assert.ok(!m.rails[0].disabled, 'brightness rail stays live');
  assert.ok(!m.rails.some(r => r.attr === 'color_temp'));
  assert.doesNotMatch(html(m), /aria-disabled/);
  const on = sheet([{ ...l, state: 'on', attributes: { ...l.attributes, brightness: 128, color_temp_kelvin: 3000 } }], 'light.bad');
  assert.equal(on.rails.length, 2);
  assert.ok(on.rails.every(r => !r.disabled));
});

test('effect list passes the current effect, ten effects mark it in the list', () => {
  const fx = Array.from({ length: 10 }, (_, i) => `fx${i}`);
  const m = sheet([st('light.fx', 'on', { friendly_name: 'Fx', supported_color_modes: ['brightness'], brightness: 100, effect_list: fx, effect: 'fx3' })], 'light.fx');
  assert.equal(m.words[0].current, 'fx3');
  assert.match(html(m), /aria-selected="true"[^>]*><span class="opt-t">Fx3/);
});

test('light group: members are toggle keys, no state row', () => {
  const g = st('light.spots', 'off', { friendly_name: 'Spots', entity_id: ['light.s1', 'light.s2'] });
  const m = sheet([g, st('light.s1', 'off', { friendly_name: 'Spot oben' }), st('light.s2', 'off', { friendly_name: 'Spot unten' })], 'light.spots');
  assert.equal(m.rows, undefined);
  assert.equal(m.keys.length, 2);
  assert.deepEqual(m.keys.map(k => k.tap.service), ['toggle', 'toggle']);
  assert.ok(!html(m).includes('sh-fig'), 'no bold state row');
});

test('gate: the head says it once, no row repeats it', () => {
  const m = sheet([st('cover.garage', 'closed', { friendly_name: 'Garagentor', device_class: 'garage', supported_features: 3 })], 'cover.garage');
  assert.equal(m.rows, undefined);
  assert.equal(m.cap.replace(/\u00a0/g, ' '), 'Zu · seit 3 Std.');
  assert.ok(!html(m).includes('sh-row'));
});

test('cover head: Offen, Teilweise offen or Zu; the percentage only in the position rail', () => {
  const c = (state, pos) => sheet([st('cover.r', state, { friendly_name: 'Rollladen', supported_features: 15, current_position: pos })], 'cover.r');
  assert.equal(c('open', 100).cap, 'Offen');
  assert.equal(c('open', 50).cap, 'Teilweise offen');
  assert.equal(c('closed', 0).cap, 'Zu');
  const h = html(c('open', 50));
  assert.equal((h.match(/50(?: | )%/g) || []).length, 2, 'rail figure and aria-valuetext only, not the head');
  assert.ok(!/sh-cap[^>]*>[^<]*50/.test(h));
});

test('cover and gate actions: the button of the current state is selected, no aria-pressed', () => {
  const emph = m => js(m.words[0].options.filter(o => o.on).map(o => o.value));
  const cv = (state, pos) => sheet([st('cover.r', state, { friendly_name: 'R', supported_features: 15, current_position: pos })], 'cover.r');
  assert.deepEqual(emph(cv('open', 100)), ['open']);
  assert.deepEqual(emph(cv('closed', 0)), ['close']);
  assert.deepEqual(emph(cv('open', 50)), []);
  const h = html(cv('open', 100));
  assert.ok(!/class="word[^"]*"[^>]*aria-pressed/.test(h));
  assert.ok(/class="word on wi"[^>]*data-p="open"/.test(h));
});

// Only the verb that changes the state is offered; nothing is selected or disabled, and there is no pressed state
test('lock actions: only the verb that changes the state is offered, no selected or pressed state', () => {
  const lk = state => sheet([st('lock.tor', state, { friendly_name: 'Tor' })], 'lock.tor');
  const texts = m => js(m.words[0].options.map(o => o.text));
  assert.deepEqual(texts(lk('unlocked')), ['Zuschließen']);
  assert.deepEqual(texts(lk('locked')), ['Aufschließen']);
  assert.deepEqual(texts(lk('jammed')), ['Zuschließen', 'Aufschließen']);
  for (const s of ['unlocked', 'locked']) assert.ok(lk(s).words[0].options.every(o => !o.on && !o.disabled));
  assert.ok(!html(lk('unlocked')).includes('aria-pressed'));
});

test('scene: member rows carry the name and what they set in words, a cover with its position', () => {
  const sc = st('scene.abend', 'unknown', { friendly_name: 'Abend', entity_id: ['cover.links', 'light.l'] });
  const m = sheet([sc, st('cover.links', 'open', { friendly_name: 'Rollladen Wohnzimmer links', supported_features: 15, current_position: 55 }),
    st('light.l', 'on', { friendly_name: 'Lampe', supported_color_modes: ['onoff'] })], 'scene.abend');
  assert.deepEqual(js(m.rows.map(r => [r.text, r.fig])), [['Rollladen Wohnzimmer links', 'Auf 55 %'], ['Lampe', 'An']]);
});

const PLAYER = (a = {}) => st('media_player.k', 'playing', { friendly_name: 'Küche', supported_features: 4 + 8 + 32 + 16384 + 2048 + 32768 + 262144, volume_level: 0.3, source_list: ['Radio', 'Line'], source: 'Line', ...a });
const modes = m => m.words.find(w => w.label === 'Modus');

test('media modes: mute shows the plain speaker unless muted, repeat shows one, state in aria-pressed', () => {
  const a = modes(sheet([PLAYER({ is_volume_muted: false, shuffle: true, repeat: 'off' })], 'media_player.k'));
  const b = modes(sheet([PLAYER({ is_volume_muted: true, repeat: 'one' })], 'media_player.k'));
  const c = modes(sheet([PLAYER({ repeat: 'all' })], 'media_player.k'));
  const opt = (r, v) => r.options.find(o => o.value === v);
  assert.notEqual(opt(a, 'mute').glyph, opt(b, 'mute').glyph);
  assert.equal(opt(a, 'mute').on, false);
  assert.equal(opt(b, 'mute').on, true);
  assert.equal(opt(a, 'shuffle').on, true);
  assert.notEqual(opt(b, 'repeat').glyph, opt(c, 'repeat').glyph);
  assert.equal(opt(a, 'repeat').on, false);
  assert.match(K.wordRowHtml(b), /aria-pressed="true"/);
});

test('media source list passes the current source', () => {
  const m = sheet([PLAYER()], 'media_player.k');
  assert.equal(m.words.find(w => w.label === 'Quelle').current, 'Line');
});
