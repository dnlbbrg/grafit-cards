// The config layer: defaults, shorthand, wrong types, unknown keys, times, caps, marks, units, section flags.
// Run: node --test tests/config.test.mjs
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import { stringsFiles } from './lib/load.mjs';
import assert from 'node:assert/strict';
// values made inside the vm have another Object prototype: compare them as plain JSON
const same = (a, b, m) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, m);
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = ['00-util', '02-config', '03-migrate', '03-i18n', ...stringsFiles('de'), '07-demo-config'].map(n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8')).join('\n');
const api = vm.runInNewContext(`${src}\n({ normalizeConfig, normalizeStrategy, normalizeRoom, normalizeKey, normalizeGlance, normalizeMedia, entityItems, selOf, cfgError, sectionsOf, entityIdsOf, powerW, cfgOf, CONFIG_KEYS, DEFAULTS, DEMO_CONFIG })`,
  { navigator: { language: 'de-DE' } }); // config errors come in the UI language
const { normalizeStrategy, normalizeRoom, normalizeKey, normalizeGlance, normalizeMedia, entityItems, selOf, cfgError } = api;
const { normalizeConfig: norm, sectionsOf, entityIdsOf, powerW, cfgOf } = api;
const ids = n => Array.from({ length: n }, (_, i) => `light.l${i}`);

test('an empty config is valid and every section is off', () => {
  for (const c of [norm({}), norm(undefined), norm({ type: 'custom:grafit-card' })]) {
    same(c.unknown, []);
    assert.ok(Object.values(c.sections).every(v => v === false));
    assert.equal(c.aspect, 'auto');
    assert.equal(c.display, 'auto');
    assert.equal(c.demo, false);
    assert.equal(c.volumeStep, 0.03);
    same(c.phaseTimes, { morgen: 300, tag: 600, abend: 1020, nacht: 1380 });
  }
});

test('shorthand strings and string lists normalise into objects', () => {
  const c = norm({ weather: 'weather.a', temperature_outside: 'sensor.a', temperature_inside: 'sensor.b', door: 'binary_sensor.a',
    cover: 'cover.a', media_player: 'media_player.a', lights: ['light.a', { entity: 'light.b', name: 'B', sub: 'x' }],
    scenes: ['script.a'], calendars: ['calendar.x'], night: { checks: ['cover.a'] } });
  same(c.tempOut, ['sensor.a']);
  same(c.door, { entity: 'binary_sensor.a', name: 'Haustür' });
  same(c.cover, { id: 'cover.a', name: null });
  same(c.media, { id: 'media_player.a', name: null });
  same(c.lights.map(l => [l.id, l.name, l.sub]), [['light.a', null, ''], ['light.b', 'B', 'x']]);
  same(c.scenes.map(s => [s.id, s.domain, s.icon, [...s.phases]]), [['script.a', 'script', 'light', ['morgen', 'tag', 'abend']]]);
  same(c.night.checks, [{ id: 'cover.a', domain: 'cover', name: null }]);
  assert.equal(norm({ door: 'binary_sensor.a', door_name: 'Tür' }).door.name, 'Tür');
});

test('a value of the wrong type throws a German error', () => {
  const bad = [{ weather: 5 }, { weather: 'light.a' }, { lights: 'x' }, { lights: [5] }, { calendars: { entity: 'calendar.a' } },
    { cover: 5 }, { energy: 'sensor.a' }, { demo: 'yes' }, { display: 'big' }, { volume_start: 2 },
    { volume_step: 0.5 }, { phase_times: { morning: '5am' } }, { phase_times: { night: '24:00' } }, { door_name: 3 },
    { calendars: [{ entity: 'calendar.a', mark: 'red' }] }, { scenes: [{ entity: 'script.a', icon: 'x' }] }, 'text', [1]];
  for (const b of bad) assert.throws(() => norm(b), e => /^Grafit: /.test(e.message), JSON.stringify(b));
  assert.throws(() => norm({ weather: 5 }), /„weather“ muss eine Entität/);
});

test('unknown keys and unusable items are listed, not thrown', () => {
  const c = norm({ weather: 'weather.a', colour: 'red', grid_options: {}, scenes: [{ name: 'no entity' }, { entity: 'light.a' }, 'script.a'],
    energy: { home: 'sensor.a', foo: 1 }, night: { x: 1 } });
  same(c.unknown.sort(), ['colour', 'energy.foo', 'night.x', 'scenes[0]', 'scenes[1]'].sort());
  same(c.scenes.map(s => s.id), ['script.a']);
});

test('phase times accept HH:MM and HH:MM:SS and fall back per key', () => {
  const c = norm({ phase_times: { morning: '06:30', day: '9:05:59', night: '22:00:00' } });
  same(c.phaseTimes, { morgen: 390, tag: 545, abend: 1020, nacht: 1320 });
  same(norm({ wake_time: '06:30' }).wakeTime, { hm: [6, 30] });
  same(norm({ wake_time: '07:15:00' }).wakeTime, { hm: [7, 15] });
  same(norm({ wake_time: 'input_datetime.w' }).wakeTime, { entity: 'input_datetime.w' });
});

test('lists are capped: scenes 6, lights 6, favorites 8, night checks 4, solar 3, batteries 3', () => {
  const c = norm({ scenes: ids(9).map(i => i.replace('light', 'script')), lights: ids(9),
    favorites: Array.from({ length: 11 }, (_, i) => ({ name: `F${i}` })), night: { checks: ids(7) },
    energy: { solar: ids(5).map(i => i.replace('light', 'sensor')), batteries: ids(5).map(i => i.replace('light', 'sensor')) } });
  same([c.scenes.length, c.lights.length, c.favorites.length, c.night.checks.length, c.energy.solar.length, c.energy.batteries.length], [6, 6, 8, 4, 3, 3]);
  assert.equal(c.favorites[7].i, 7);
});

test('calendar marks default by position', () => {
  const c = norm({ calendars: ['calendar.a', 'calendar.b', 'calendar.c', 'calendar.d', { entity: 'calendar.e', mark: 'accent' }] });
  same(c.calendars.map(x => x.mark), ['accent', 'filled', 'outline', 'filled', 'accent']);
  assert.equal(c.calendars[0].waste, false);
});

test('favorites default to radio, scenes accept English phase names', () => {
  const c = norm({ favorites: [{ name: 'A' }, { name: 'B', kind: 'playlist', media_content_id: 'x', media_content_type: 'music' }, { meta: 'no name' }],
    scenes: [{ entity: 'scene.a', phases: ['night', 'abend'] }] });
  same(c.favorites.map(f => [f.kind, f.contentId]), [['radio', null], ['playlist', 'x']]);
  same(c.unknown, ['favorites[2]']);
  same([...c.scenes[0].phases], ['nacht', 'abend']);
});

test('energy: shown only with home, grid or solar, names default, kW becomes W', () => {
  assert.equal(norm({ energy: { battery: 'sensor.b' } }).energy, null);
  const e = norm({ energy: { grid: 'sensor.g', invert_grid: true, solar: ['sensor.s1', 'sensor.s2', { entity: 'sensor.s3', name: 'Dach' }], batteries: ['sensor.b1', 'sensor.b2'] } }).energy;
  assert.equal(e.invGrid, true);
  same(e.solar.map(s => s.name), ['Solar', 'Solar 2', 'Dach']);
  same(e.batteries.map(s => s.name), ['Akku', 'Akku 2']);
  assert.equal(powerW({ state: '1.5', attributes: { unit_of_measurement: 'kW' } }), 1500);
  assert.equal(powerW({ state: '420', attributes: { unit_of_measurement: 'W' } }), 420);
  assert.equal(powerW({ state: 'unavailable', attributes: {} }), null);
  assert.equal(powerW(undefined), null);
});

test('sectionsOf for twelve configs', () => {
  const S = c => sectionsOf(norm(c));
  const off = { agenda: false, scenes: false, music: false, lights: false, cover: false, controls: false, energy: false, wetter: false, nightHouse: false };
  same(S({}), off);
  same(S({ weather: 'weather.a' }), { ...off, agenda: true, wetter: true });
  same(S({ calendars: ['calendar.a'] }), { ...off, agenda: true });
  same(S({ scenes: ['script.a'] }), { ...off, scenes: true });
  same(S({ media_player: 'media_player.a' }), { ...off, music: true, controls: true });
  same(S({ lights: ['light.a'] }), { ...off, lights: true, controls: true });
  same(S({ cover: 'cover.a' }), { ...off, cover: true, controls: true });
  same(S({ energy: { home: 'sensor.a' } }), { ...off, energy: true });
  same(S({ energy: { battery: 'sensor.a' } }), off);
  same(S({ night: { scene: 'script.a' } }), { ...off, nightHouse: true });
  same(S({ night: { checks: ['cover.a'] } }), { ...off, nightHouse: true });
  same(S({ lights: ['light.a'], cover: 'cover.a', weather: 'weather.a', scenes: ['script.a'] }), { ...off, agenda: true, scenes: true, lights: true, cover: true, controls: true, wetter: true });
  same(norm({ lights: ['light.a'] }).sections, JSON.parse(JSON.stringify(S({ lights: ['light.a'] }))));
});

test('entityIdsOf lists every id once', () => {
  const c = norm({ weather: 'weather.a', lights: ['light.a', 'light.a'], night: { scene: 'script.n', checks: ['light.a'] }, wake_time: 'input_datetime.w', energy: { home: 'sensor.h' } });
  same(entityIdsOf(c).sort(), ['input_datetime.w', 'light.a', 'script.n', 'sensor.h', 'weather.a']);
});

test('DEMO_CONFIG normalises without error and uses the demo ids', () => {
  const c = norm(api.DEMO_CONFIG);
  same(c.unknown, []);
  assert.equal(c.weather, 'weather.demo_kueste');
  same(c.calendars.map(x => [x.id, x.mark, x.waste]), [['calendar.demo_familie', 'filled', false], ['calendar.demo_ben', 'accent', false], ['calendar.demo_haus', 'outline', true]]);
  assert.equal(c.favorites.filter(f => f.kind === 'radio').length, 3);
  assert.equal(c.energy.solar.length, 3);
  assert.ok(Object.values(c.sections).every(Boolean));
  for (const id of entityIdsOf(c)) assert.match(id, /\.demo_/);
});

test('cfgOf returns the stored config, or the demo config merged with the patch while demo is on', () => {
  const card = { _cfg: norm({ weather: 'weather.a' }) };
  assert.equal(cfgOf(card), card._cfg);
  card._demoKey = 'plain';
  assert.equal(cfgOf(card).weather, 'weather.demo_kueste');
  card._demoPatch = { weather: undefined, lights: ['light.a'] };
  same(cfgOf(card).lights.map(l => l.id), ['light.a']);
  assert.equal(cfgOf(card), card._demoCfg);
});

test('v1 aspect is accepted and ignored, v1 display spellings become wall and card, notes say so', () => {
  const c = norm({ aspect: '5:4', display: 'fullscreen' });
  assert.equal(c.aspect, 'auto');
  assert.equal(c.display, 'wall');
  same(c.notes, ['display_alias', 'aspect']);
  assert.equal(norm({ display: 'inline' }).display, 'card');
  assert.equal(norm({ display: 'panel' }).display, 'panel');
  same(c.unknown, []);
});

test('v2 card keys: defaults, auto from v1 keys, soft values fall back and are listed', () => {
  const c = norm({});
  same([c.auto, c.view, c.views, c.screen, c.language, c.palette, c.font, c.motion, c.switches, c.cameras, c.parts, c.origin],
    [true, 'now', null, 'auto', 'auto', 'auto', 'archivo', 'auto', 'auto', false, null, null]);
  same([c.include, c.exclude], [{ ids: [], areas: [], labels: [] }, { ids: [], areas: [], labels: [] }]);
  assert.equal(norm({ lights: ['light.a'] }).auto, false);
  assert.equal(norm({ lights: ['light.a'], auto: true }).auto, true);
  // the editor select may write the text values
  assert.equal(norm({ auto: 'false' }).auto, false);
  assert.equal(norm({ lights: ['light.a'], auto: 'true' }).auto, true);
  const d = norm({ view: 'rooms', views: ['now', 'rooms'], palette: 'phases', font: 'ha', motion: 'off', switches: 'outlets', cameras: false,
    parts: ['keys', 'now'], _grafit_origin: 'home', include: ['light.x', 'area:kitchen', 'label:pinned'], exclude: 'sensor.s' });
  same([d.view, d.views, d.palette, d.font, d.motion, d.switches, d.cameras, d.parts, d.origin], ['rooms', ['now', 'rooms'], 'phases', 'ha', 'off', 'outlets', false, ['keys', 'now'], 'home']);
  same(d.include, { ids: ['light.x'], areas: ['kitchen'], labels: ['pinned'] });
  same(d.exclude, { ids: ['sensor.s'], areas: [], labels: [] });
  same(d.unknown, []);
  const e = norm({ palette: 'neon', view: 'x', cameras: 'yes', parts: ['keys', 'foo'], include: ['nonsense'] });
  same([e.palette, e.view, e.cameras, e.parts], ['auto', 'now', false, ['keys']]);
  same(e.unknown.sort(), ['cameras', 'include[0]', 'palette', 'parts.foo', 'view']);
});

test('list slots: covers, players, doors wrap the single v1 keys, the first stays readable as cover, media, door', () => {
  const c = norm({ cover: 'cover.a', media_player: 'media_player.a', media_name: 'Küche', door: 'binary_sensor.d', door_name: 'Tür' });
  same(c.covers, [{ id: 'cover.a', name: null, icon: null, tap: null, hold: null, confirm: null }]);
  same(c.players.map(p => p.id), ['media_player.a']);
  same(c.media, { id: 'media_player.a', name: 'Küche' });
  same(c.doors.map(d => [d.id, d.name]), [['binary_sensor.d', 'Tür']]);
  const l = norm({ cover: ['cover.a', { entity: 'cover.b', name: 'B', icon: 'mdi:blinds', tap: { action: 'toggle' }, confirm: 'Sure?' }],
    media_player: ['media_player.a', 'media_player.b'], door: ['binary_sensor.d', 'binary_sensor.e'] });
  same(l.covers.map(x => x.id), ['cover.a', 'cover.b']);
  same(l.covers[1], { id: 'cover.b', name: 'B', icon: 'mdi:blinds', tap: { action: 'toggle' }, hold: null, confirm: 'Sure?' });
  same(l.cover, { id: 'cover.a', name: null });
  same(l.players.map(x => x.id), ['media_player.a', 'media_player.b']);
  same(l.door, { entity: 'binary_sensor.d', name: 'Haustür' });
  same(l.doors.length, 2);
  // a wrong domain in a list drops the item (C5), a malformed id still throws
  const w = norm({ cover: ['light.a', 'cover.b'] });
  same(w.covers.map(x => x.id), ['cover.b']);
  same(w.unknown, ['cover[0]']);
  assert.throws(() => norm({ cover: ['nope'] }), e => e.code === 'not_entity');
});

test('entityItems and selOf', () => {
  same(entityItems('light.a', 'x'), [{ id: 'light.a', name: null, icon: null, tap: null, hold: null, confirm: null }]);
  same(entityItems(undefined, 'x'), []);
  assert.throws(() => entityItems([5], 'x'), e => e.code === 'not_entity_or_object');
  assert.throws(() => entityItems([{ entity: 'light.a', tap: 'toggle' }], 'x'), e => e.code === 'not_object');
  const u = [];
  same(entityItems([{ name: 'n' }, 'switch.a'], 'x', ['light'], u), []);
  same(u, ['x[0]', 'x[1]']);
  same(selOf(['light.a', 'area:wohnzimmer', 'label:x', ' area: b '], 'include'), { ids: ['light.a'], areas: ['wohnzimmer', 'b'], labels: ['x'] });
  const un = [];
  same(selOf(['area:', 7, 'foo'], 'exclude', un), { ids: [], areas: [], labels: [] });
  same(un, ['exclude[0]', 'exclude[1]', 'exclude[2]']);
  assert.throws(() => selOf({ a: 1 }, 'include'), e => e.code === 'not_list');
});

test('cfgError carries the code and speaks the UI language', () => {
  const e = cfgError('not_list', { path: 'lights' });
  assert.equal(e.code, 'not_list');
  assert.match(e.message, /„lights“ muss eine Liste sein/);
  const srcAll = ['00-util', '02-config', '03-migrate', '03-i18n', ...stringsFiles()].map(n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8')).join('\n');
  const en = vm.runInNewContext(`${srcAll}\n({ cfgError })`, { navigator: { language: 'en-GB' } }).cfgError('not_list', { path: 'lights' });
  assert.match(en.message, /"lights" must be a list/);
  assert.throws(() => norm('text'), err => err.code === 'not_object' && /Die Konfiguration/.test(err.message));
});

test('normalizeStrategy: empty config gives every default, unknown keys are listed', () => {
  const s = normalizeStrategy({ type: 'custom:grafit' });
  same(s, { screen: 'auto', language: 'auto', palette: 'auto', font: 'archivo', views: { hide: [], order: [], fold: true }, areas: { order: [], hide: [], merge: [] },
    favorites: [], include: { ids: [], areas: [], labels: [] }, exclude: { ids: [], areas: [], labels: [] }, switches: 'auto', cameras: false,
    room_views: true, home: {}, homeView: { blocks: ['main', 'now', 'rooms'], wide: [], rooms: null, parts: ['masthead', 'attention', 'lead', 'keys'], set: false }, layout: { keys: {}, favorites: [], flow: false }, favoritesAuto: true, setup: null, wall: { view: true, dim_after: 10, area: null }, night: { scene: null, checks: 'auto' },
    phases: { entity: null, times: null, night_entity: null }, eink: { refresh: 15 }, demo: false, unknown: [] });
  same(normalizeStrategy(undefined).unknown, []);
  same(normalizeStrategy({ colour: 1, wall: { x: 1 } }).unknown.sort(), ['colour', 'wall.x']);
});

test('normalizeStrategy: every key of the table', () => {
  const s = normalizeStrategy({ screen: 'wall', language: 'de', palette: 'eink', font: 'ha', views: { hide: ['energy'], order: ['home', 'lights'] },
    areas: { order: ['k'], hide: ['wc'], merge: [{ into: 'hall', from: ['wc', 'cellar'] }] }, favorites: ['light.a', { entity: 'switch.b', name: 'B' }],
    include: ['area:garden', 'light.z'], exclude: ['label:skip'], switches: 'outlets', cameras: false, room_views: false,
    home: { weather: 'weather.a' }, wall: { view: false, dim_after: 0, area: 'living' }, night: { scene: 'script.night', checks: ['cover.a'] },
    phases: { entity: 'input_select.p', times: { morning: '6:30', night: '22:00:00' }, night_entity: 'input_boolean.n' }, eink: { refresh: 30 }, demo: 'family' });
  same([s.screen, s.language, s.palette, s.font, s.switches, s.cameras, s.room_views, s.demo], ['wall', 'de', 'eink', 'ha', 'outlets', false, false, 'family']);
  same(s.views, { hide: ['energy'], order: ['home', 'lights'], fold: true });
  same(s.areas, { order: ['k'], hide: ['wc'], merge: [{ into: 'hall', from: ['wc', 'cellar'] }] });
  same(s.favorites.map(f => [f.id, f.name]), [['light.a', null], ['switch.b', 'B']]);
  same([s.include, s.exclude], [{ ids: ['light.z'], areas: ['garden'], labels: [] }, { ids: [], areas: [], labels: ['skip'] }]);
  same(s.home, { weather: 'weather.a' });
  same(s.wall, { view: false, dim_after: 0, area: 'living' });
  same(s.night, { scene: 'script.night', checks: [{ id: 'cover.a', name: null, icon: null, tap: null, hold: null, confirm: null }] });
  same(s.phases, { entity: 'input_select.p', times: { morning: '06:30', night: '22:00' }, night_entity: 'input_boolean.n' });
  assert.equal(s.eink.refresh, 30);
  same(s.unknown, []);
});

test('normalizeStrategy: gentle errors, soft scalars fall back, only a wrong container throws', () => {
  const s = normalizeStrategy({ screen: 'x', cameras: 'no', wall: { dim_after: -5 }, areas: { merge: [{ into: 'a' }, 'b'], hide: [3] },
    phases: { times: { day: '25:00' } }, night: { scene: 'light.a' } });
  same([s.screen, s.cameras, s.wall.dim_after, s.areas.merge, s.areas.hide, s.phases.times, s.night.scene], ['auto', false, 10, [], [], null, null]);
  same(s.unknown.sort(), ['areas.hide[0]', 'areas.merge[0]', 'areas.merge[1]', 'cameras', 'night.scene[0]', 'phases.times.day', 'screen', 'wall.dim_after'].sort());
  for (const [bad, code] of [[{ views: 'x' }, 'not_object'], [{ areas: { hide: { a: 1 } } }, 'not_list'], [{ home: [] }, 'not_object'], ['x', 'not_object']]) {
    assert.throws(() => normalizeStrategy(bad), e => e.code === code, JSON.stringify(bad));
  }
  assert.throws(() => normalizeStrategy({ demo: 'nope' }), e => e.code === 'not_enum');
});

test('room, key, glance and media cards', () => {
  const r = normalizeRoom({ type: 'custom:grafit-room', area: 'kitchen', show: ['light.a'], kinds: ['light'], hide: ['light.b'], sentence: false, palette: 'ha', _grafit_origin: 'rooms' });
  same([r.area, r.show.map(x => x.id), r.kinds, r.hide, r.sentence, r.climate, r.palette, r.origin, r.unknown], ['kitchen', ['light.a'], ['light'], ['light.b'], false, true, 'ha', 'rooms', []]);
  same(normalizeRoom({ area: 'k' }).show, 'auto');
  assert.throws(() => normalizeRoom({}), e => e.code === 'required' && /„area“/.test(e.message));
  const k = normalizeKey({ entity: 'light.a', name: 'A', hold: { action: 'more-info' }, confirm: 'Sure?', font: 'ha' });
  same([k.entity.id, k.entity.name, k.entity.hold, k.entity.confirm, k.font, k.unknown], ['light.a', 'A', { action: 'more-info' }, 'Sure?', 'ha', []]);
  assert.throws(() => normalizeKey({ name: 'x' }), e => e.code === 'required');
  assert.throws(() => normalizeKey({ entity: 'nope' }), e => e.code === 'not_entity');
  const g = normalizeGlance({ topic: 'climate', floor: 'ground', area: null });
  same([g.topic, g.floor, g.area, g.language], ['climate', 'ground', null, 'auto']);
  assert.throws(() => normalizeGlance({ topic: 'sauna' }), e => e.code === 'not_enum');
  assert.throws(() => normalizeGlance({}), e => e.code === 'required');
  const m = normalizeMedia({ players: ['media_player.a', 'light.x'], favorites: [{ name: 'F' }], volume_start: 0.2 });
  same([m.players.map(p => p.id), m.favorites.length, m.volumeStart, m.volumeStep, m.unknown], [['media_player.a'], 1, 0.2, 0.03, ['players[1]']]);
  same(normalizeMedia({}).players, 'auto');
  assert.throws(() => normalizeMedia({ volume_step: 3 }), e => e.code === 'not_number');
  same(normalizeRoom({ area: 'k', colour: 1 }).unknown, ['colour']);
});

test('room and glance accept the plan options of a strategy', () => {
  const raw = { include: ['light.z'], cameras: false, switches: 'outlets', areas: { hide: ['x'], merge: [{ into: 'a', from: ['b'] }] } };
  for (const c of [normalizeRoom({ area: 'k', ...raw }), normalizeGlance({ topic: 'lights', ...raw })]) {
    same([c.cameras, c.switches, c.include.ids, c.areas.hide, c.areas.merge, c.unknown], [false, 'outlets', ['light.z'], ['x'], [{ into: 'a', from: ['b'] }], []]);
  }
});
