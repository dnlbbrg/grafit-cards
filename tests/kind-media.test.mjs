// Media kinds player and tv, remote fold (contracts 10.1, spec 5): key models, sheets, inline rail, word row actions.
// Run: node --test tests/kind-media.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const HOUSES = ['empty', 'estate', 'family', 'flat', 'messy', 'noareas', 'sensors', 'studio', 'us', 'v1'];
const actions = {};
const ctx = stubContext({ moreInfo() {}, railHtml: m => `<div data-rail="${m.id}"></div>`, wordRowHtml: m => `<div data-words="${m.label}"></div>`,
  GrafitElement: { prototype: { actions } } });
const K = loadSrc(['00-util', '02-config', '03-i18n', '06-glyphs', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`),
  '11-registry', '12-classify', '13-household', '17-reorder', '40-key', '43-kind-light', '44-kind-cover', '49-kind-media'],
  ['KEY_KINDS', 'keyModel', 'keyHtml', 'classify', 'HouseWorld', 'buildPlan', 'planCfgOf', 'missingKeys', 'STRINGS', 't'], ctx);
const { KEY_KINDS, keyModel, classify, HouseWorld, buildPlan, planCfgOf, STRINGS } = K;
const js = v => JSON.parse(JSON.stringify(v));

const st = (id, state, attributes = {}) => ({ entity_id: id, state, attributes });
const hassOf = (states, entities = {}) => ({ states: Object.fromEntries(states.map(s => [s.entity_id, s])), entities });
const mkCtx = (lng, hass, extra = {}) => ({ hass, plan: null, lng, t: (k, v) => K.t(k, v, lng), plural: () => '', fmt: null, now: new Date(),
  size: { w: 'm' }, waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true, ...extra });
const sheetOf = (c, id) => { const s = c.hass.states[id]; return KEY_KINDS[classify(id, null, s).kind].sheet(c, id, classify(id, null, s), s); };

// 4 + 1024 volume, 8 mute, 32 next, 16384 play/pause (cls caps read the bits), 2048 source, 32768 shuffle, 262144 repeat, 524288 join
const FULL = 4 + 8 + 32 + 16384 + 2048 + 32768 + 262144 + 524288;
const player = (state, a = {}) => st('media_player.kitchen', state, { friendly_name: 'Kitchen Radio', supported_features: FULL, volume_level: 0.3, source_list: ['Radio', 'Line'], ...a });

test('player key: title and artist while playing, source fallback, paused, idle and off words', () => {
  const key = (s, lng = 'en') => js(keyModel(mkCtx(lng, hassOf([s])), s.entity_id));
  const p = key(player('playing', { media_title: 'Song', media_artist: 'Band', source: 'Radio' }));
  assert.deepEqual([p.kind, p.state, p.on, p.led], ['player', 'Song', true, true]);
  assert.deepEqual(p.tap, { type: 'service', domain: 'media_player', service: 'media_play_pause', data: { entity_id: 'media_player.kitchen' } });
  assert.equal(key(player('playing', { source: 'Radio' })).state, 'Radio');
  assert.equal(key(player('playing')).state, 'Playing');
  assert.equal(key(player('playing'), 'de').state, 'Läuft');
  const paused = key(player('paused', { media_title: 'Song' }));
  assert.deepEqual([paused.state, paused.on, paused.led], ['Paused', false, false]);
  assert.equal(key(player('idle')).state, 'Ready');
  assert.deepEqual([key(player('off')).state, key(player('standby')).on], ['Off', false]);
  const off = key(player('unavailable'));
  assert.deepEqual([off.state, off.offline, off.tap], ['Offline', true, { type: 'none' }]);
});

test('tv key: source while on, Off while off or standby, power toggle, led follows power', () => {
  const tv = (s, a = {}) => st('media_player.lounge_tv', s, { friendly_name: 'Lounge TV', device_class: 'tv', supported_features: 2048 + 4, source: 'HDMI 1', ...a });
  const key = (s, lng = 'en') => js(keyModel(mkCtx(lng, hassOf([s])), s.entity_id));
  const on = key(tv('on'));
  assert.deepEqual([on.kind, on.state, on.on, on.led, on.toggle], ['tv', 'HDMI 1', true, true, true]);
  assert.deepEqual(on.tap.service, 'toggle');
  assert.equal(key(tv('playing', { source: undefined })).state, 'On');
  assert.equal(key(tv('idle')).on, true);
  for (const s of ['off', 'standby']) assert.deepEqual([key(tv(s)).state, key(tv(s)).on, key(tv(s)).led], ['Off', false, false]);
  assert.equal(key(tv('off'), 'de').state, 'Aus');
  assert.equal(key(tv('unavailable')).state, 'Offline');
});

test('player sheet: volume rail, transport, modes, sources, group; entity travels on every word row', () => {
  const h = hassOf([player('playing', { media_title: 'Song', media_artist: 'Band', source: 'Radio', shuffle: true, repeat: 'all', is_volume_muted: false, group_members: ['media_player.kitchen', 'media_player.desk'] }),
    st('media_player.desk', 'idle', { friendly_name: 'Desk', supported_features: FULL }), st('media_player.off', 'unavailable', { supported_features: FULL }), st('media_player.nojoin', 'idle', { supported_features: 4 })]);
  const s = js(sheetOf(mkCtx('en', h), 'media_player.kitchen'));
  assert.deepEqual([s.id, s.title, s.cap, s.moreInfo], ['media_player.kitchen', 'Kitchen Radio', 'Playing', 'media_player.kitchen']);
  assert.equal(s.since, 'Song · Band');
  assert.deepEqual(s.rails.map(r => [r.attr, r.min, r.max, r.value, r.text, r.call]), [['volume', 0, 1, 0.3, '30 %', { domain: 'media_player', service: 'volume_set', field: 'volume_level' }]]);
  const by = a => s.words.filter(w => w.action === a);
  assert.deepEqual(s.lead[0].options.map(o => [o.value, o.text, o.on]), [['play_pause', 'Pause', true], ['next', 'Next', false]]);
  assert.ok(s.lead[0].options.every(o => /^<svg/.test(o.glyph)), 'transport buttons are icons');
  assert.deepEqual(by('media-cmd')[0].options.map(o => [o.value, o.on]), [['mute', false], ['shuffle', true], ['repeat', true]]);
  assert.ok(by('media-cmd')[0].options.every(o => /^<svg/.test(o.glyph)), 'mode buttons are icons');
  assert.deepEqual(by('media-cmd')[0].options.map(o => [o.text, o.showText]), [['Mute', true], ['Shuffle', true], ['Repeat', true]], 'mode buttons carry a visible word');
  assert.deepEqual(by('media-source')[0].options.map(o => [o.value, o.on]), [['Radio', true], ['Line', false]]);
  assert.deepEqual(by('media-join')[0].options.map(o => [o.value, o.text, o.on]), [['media_player.desk', 'Desk', true]]);
  s.words.forEach(w => assert.equal(w.id, 'media_player.kitchen'));
  const paused = js(sheetOf(mkCtx('de', hassOf([player('paused')])), 'media_player.kitchen'));
  assert.equal(paused.lead[0].options[0].text, 'Abspielen');
  assert.deepEqual([paused.cap, paused.since], ['Pausiert', '']);
  const bare = js(sheetOf(mkCtx('en', hassOf([st('media_player.kitchen', 'playing', { supported_features: 0 })])), 'media_player.kitchen'));
  assert.deepEqual([bare.rails, bare.words], [[], []]);
});

test('player: inline volume rail only while playing and reporting a level', () => {
  const inl = (s, rows = 3) => keyModel(mkCtx('en', hassOf([s])), s.entity_id, { rows });
  const m = inl(player('playing'));
  assert.equal(m.form, 'inline');
  assert.equal(m.inline.attr, 'volume');
  assert.equal(inl(player('paused')).form, 'key');
  assert.equal(inl(player('playing', { volume_level: undefined })).form, 'key');
  assert.match(K.keyHtml(m), /data-rail="media_player.kitchen"/);
});

test('player sheet: a playing source that is not in the source list is listed first and marked', () => {
  const h = hassOf([player('playing', { source: 'Webradio X', source_list: ['Radio', 'Line'] })]);
  const src = js(sheetOf(mkCtx('en', h), 'media_player.kitchen')).words.find(w => w.action === 'media-source');
  assert.deepEqual(src.options.map(o => [o.value, o.on]), [['Webradio X', true], ['Radio', false], ['Line', false]]);
});

test('tv sheet: sources, volume, mute; remote keys and activities only with a remote of the same device', () => {
  const tv = st('media_player.lounge_tv', 'on', { friendly_name: 'Lounge TV', device_class: 'tv', supported_features: 2048 + 4 + 8, source: 'HDMI 1', source_list: ['HDMI 1', 'HDMI 2'], volume_level: 0.5 });
  const lone = js(sheetOf(mkCtx('en', hassOf([tv], { 'media_player.lounge_tv': { device_id: 'd1' } })), 'media_player.lounge_tv'));
  assert.equal(lone.cap, 'On');
  assert.deepEqual(lone.words.map(w => w.action), ['media-source', 'media-cmd']);
  assert.equal(lone.rails[0].text, '50 %');
  const rem = st('remote.lounge', 'on', { activity_list: ['Watch TV', 'Music'], current_activity: 'Watch TV' });
  const stray = st('remote.other', 'on');
  const ents = { 'remote.other': { device_id: 'd2' }, 'media_player.lounge_tv': { device_id: 'd1' }, 'remote.lounge': { device_id: 'd1' } };
  const s = js(sheetOf(mkCtx('de', hassOf([stray, tv, rem], ents)), 'media_player.lounge_tv'));
  assert.deepEqual(s.words.map(w => [w.action, w.id]), [['media-source', 'media_player.lounge_tv'], ['media-cmd', 'media_player.lounge_tv'], ['media-activity', 'remote.lounge'], ['media-remote', 'remote.lounge']]);
  assert.deepEqual(s.words[2].options.map(o => [o.value, o.on]), [['Watch TV', true], ['Music', false]]);
  assert.deepEqual(s.words[3].options.map(o => o.value), ['up', 'down', 'left', 'right', 'select', 'back', 'home']);
  assert.equal(s.words[3].label, 'Fernbedienung');
  const offline = js(sheetOf(mkCtx('en', hassOf([tv, st('remote.lounge', 'unavailable')], ents)), 'media_player.lounge_tv'));
  assert.deepEqual(offline.words.map(w => w.action), ['media-source', 'media-cmd']);
  assert.equal(KEY_KINDS.tv.inline(mkCtx('en', hassOf([st('media_player.lounge_tv', 'off', tv.attributes)])), 'media_player.lounge_tv', classify('media_player.lounge_tv', null, tv), st('x', 'off')), null);
});

test('word row actions: one service call each, toggles read the current state', () => {
  const calls = [];
  const states = { 'media_player.kitchen': player('playing', { shuffle: true, repeat: 'all', is_volume_muted: false, group_members: ['media_player.kitchen', 'media_player.desk'] }) };
  const owner = { _hass: { states }, call: (d, s, data) => calls.push([d, s, data]) };
  const run = (name, p, e) => actions[name].call(owner, p, { dataset: { e } });
  const E = 'media_player.kitchen';
  run('media-cmd', 'play_pause', E); run('media-cmd', 'next', E); run('media-cmd', 'mute', E); run('media-cmd', 'shuffle', E); run('media-cmd', 'repeat', E);
  run('media-source', 'Line', E); run('media-join', 'media_player.desk', E); run('media-join', 'media_player.den', E);
  run('media-remote', 'up', 'remote.lounge'); run('media-activity', 'Music', 'remote.lounge'); run('media-cmd', 'next', 'media_player.gone');
  assert.deepEqual(js(calls), [
    ['media_player', 'media_play_pause', { entity_id: E }], ['media_player', 'media_next_track', { entity_id: E }],
    ['media_player', 'volume_mute', { entity_id: E, is_volume_muted: true }], ['media_player', 'shuffle_set', { entity_id: E, shuffle: false }],
    ['media_player', 'repeat_set', { entity_id: E, repeat: 'one' }], ['media_player', 'select_source', { entity_id: E, source: 'Line' }],
    ['media_player', 'unjoin', { entity_id: 'media_player.desk' }], ['media_player', 'join', { entity_id: E, group_members: ['media_player.den'] }],
    ['remote', 'send_command', { entity_id: 'remote.lounge', command: ['up'] }], ['remote', 'turn_on', { entity_id: 'remote.lounge', activity: 'Music' }]]);
});

test('demo households: every player and tv key and sheet builds, without throwing', () => {
  let n = 0;
  for (const id of HOUSES) {
    const w = new HouseWorld(id), hass = w.hass;
    const plan = buildPlan(hass, { labels: null, energy: null, display: null, degraded: [] }, planCfgOf({}), new Date('2026-11-24T10:00:00Z'));
    const c = mkCtx(hass.language === 'de' ? 'de' : 'en', hass, { plan });
    for (const eid of Object.keys(plan.entities).filter(e => /^(player|tv)$/.test(plan.entities[e].kind))) {
      const m = keyModel(c, eid, null), s = sheetOf(c, eid);
      assert.ok(m.state && s.title && s.cap, `${id} ${eid}`);
      n++;
    }
  }
  assert.ok(n > 0);
});

test('strings: kind.player and kind.tv complete in both languages', () => {
  assert.deepEqual(js(K.missingKeys('de')).filter(k => /^kind\.(player|tv)\./.test(k)), []);
  const keys = Object.keys(STRINGS.en).filter(k => /^kind\.(player|tv)\./.test(k));
  assert.ok(keys.length >= 25);
  keys.forEach(k => assert.ok(STRINGS.de[k], k));
});

test('player key: the state is the title only, the artist goes into the title attribute', () => {
  const key = s => js(keyModel(mkCtx('en', hassOf([s])), s.entity_id));
  const p = key(player('playing', { media_title: 'Evening Song', media_artist: 'Example Band' }));
  assert.equal(p.state, 'Evening Song');
  assert.equal(p.title, 'Kitchen Radio · Example Band');
  assert.equal(key(player('playing', { media_title: 'Evening Song' })).title, 'Kitchen Radio');
});
