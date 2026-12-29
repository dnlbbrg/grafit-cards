// The v1 migration: display aliases, aspect note, list wrap, auto default, every v1 fixture.
// Run: node --test tests/migrate.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const same = (a, b, m) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), m);
const src = ['03-migrate', '07-demo-config'].map(n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8')).join('\n');
const { migrate, V1_ENTITY_KEYS, DEMO_CONFIG } = vm.runInNewContext(`${src}\n({ migrate, V1_ENTITY_KEYS, DEMO_CONFIG })`, {});
const run = raw => { const r = migrate(raw); return { cfg: JSON.parse(JSON.stringify(r.cfg)), notes: [...r.notes] }; };

test('display aliases map to the v2 names with a note', () => {
  assert.equal(run({ display: 'fullscreen' }).cfg.display, 'wall');
  assert.equal(run({ display: 'inline' }).cfg.display, 'card');
  same(run({ display: 'inline' }).notes, ['display_alias']);
  same(run({ display: 'panel' }).notes, []);
  assert.equal(run({ display: 'panel' }).cfg.display, 'panel');
});

test('aspect is dropped for any value and noted', () => {
  for (const a of ['auto', '16:10', '4:3', 7, null]) {
    const r = run({ aspect: a });
    assert.ok(!('aspect' in r.cfg));
    same(r.notes, ['aspect']);
  }
});

test('single cover, media_player and door are wrapped, door_name rides along', () => {
  const c = run({ cover: 'cover.a', media_player: 'media_player.a', door: 'binary_sensor.a', door_name: 'Garden' }).cfg;
  same(c.covers, ['cover.a']);
  same(c.players, ['media_player.a']);
  same(c.doors, [{ entity: 'binary_sensor.a', name: 'Garden' }]);
  assert.equal(c.cover, 'cover.a');
  same(run({ door: 'binary_sensor.a' }).cfg.doors, ['binary_sensor.a']);
  same(run({ cover: { entity: 'cover.a', name: 'A' } }).cfg.covers, [{ entity: 'cover.a', name: 'A' }]);
  same(run({ cover: 'cover.a', covers: ['cover.b'] }).cfg.covers, ['cover.b']);
});

test('auto defaults to false with any v1 entity key, else true, and an explicit value wins', () => {
  for (const k of V1_ENTITY_KEYS) assert.equal(run({ [k]: 'x.y' }).cfg.auto, false, k);
  assert.equal(run({}).cfg.auto, true);
  assert.equal(run({ display: 'wall' }).cfg.auto, true);
  assert.equal(run({ weather: 'weather.a', auto: true }).cfg.auto, true);
  assert.equal(run({ auto: false }).cfg.auto, false);
});

test('pure and tolerant: the input is untouched and odd values never throw', () => {
  const raw = { display: 'fullscreen', aspect: '4:3', cover: 'cover.a' };
  const before = JSON.stringify(raw);
  migrate(raw);
  assert.equal(JSON.stringify(raw), before);
  for (const v of [undefined, null, 5, 'x', [], { display: 7, cover: 5, door: {}, aspect: undefined }]) assert.doesNotThrow(() => migrate(v));
  assert.equal(run(null).cfg.auto, true);
});

test('the v1 demo config normalises: auto false, lists wrapped, idempotent', () => {
  const r = run(DEMO_CONFIG);
  assert.equal(r.cfg.auto, false);
  for (const k of V1_ENTITY_KEYS) if (DEMO_CONFIG[k] != null) assert.deepEqual(JSON.parse(JSON.stringify(r.cfg[k])), JSON.parse(JSON.stringify(DEMO_CONFIG[k])), k);
  if (DEMO_CONFIG.cover) assert.equal(r.cfg.covers.length, 1);
  same(run(r.cfg).cfg, r.cfg);
});

// ---------- every v1 fixture normalises ----------
// Literal copies of the v1 configs used elsewhere; the source of each is the first element.
const V1_FIXTURES = [
  ['card/src/07-demo-config.js DEMO_CONFIG', DEMO_CONFIG],
  ['guide/setup.md quick start', { type: 'custom:grafit-card', demo: true }],
  ['guide/configuration.md minimal', { type: 'custom:grafit-card', weather: 'weather.home', calendars: ['calendar.family'], lights: ['light.floor_lamp'], media_player: 'media_player.living_room' }],
  ['guide/configuration.md fuller', {
    type: 'custom:grafit-card', weather: 'weather.home', temperature_outside: 'sensor.garden_temperature', temperature_inside: 'sensor.living_room_temperature',
    door: 'binary_sensor.front_door',
    calendars: [{ entity: 'calendar.family', name: 'Family', mark: 'accent' }, { entity: 'calendar.waste', name: 'Waste', waste: true }],
    holiday_calendar: 'calendar.holidays',
    scenes: [{ entity: 'script.good_morning', name: 'Morning', icon: 'morgen', phases: ['morning'] }, { entity: 'scene.movie', name: 'Movie', icon: 'sofa', phases: ['evening'] }],
    lights: [{ entity: 'light.floor_lamp', name: 'Floor lamp' }], cover: 'cover.living_room_blind', media_player: 'media_player.living_room',
    favorites: [{ name: 'Morning radio', source: 'Morning radio', kind: 'radio' }], volume_start: 0.2,
    night: { scene: 'script.good_night', checks: ['lock.front_door', 'binary_sensor.window_kitchen'] },
    energy: { home: 'sensor.house_power', grid: 'sensor.grid_power', solar: ['sensor.roof_power'] },
  }],
  ['tests/demo.test.mjs REAL_CONFIG', { weather: 'weather.real_a', calendars: [{ entity: 'calendar.real_a', name: 'RealSentinel' }], lights: [{ entity: 'light.real_a', name: 'RealSentinelLicht' }], media_player: 'media_player.real_a' }],
  ['tests/demo-switch (test file)', { temperature_inside: 'sensor.fixture_inside' }],
  ['tests/music.test.mjs', { media_player: 'media_player.demo_kueche', favorites: [{ name: 'Küstenwelle', source: 'Küstenwelle' }] }],
  ['tests/wetter-day.test.mjs', { weather: 'weather.demo_kueste', warnings: { current: 'sensor.demo_warnung_aktuell', advance: 'sensor.demo_warnung_vorab' } }],
  ['tests/nacht.test.mjs', { calendars: ['calendar.demo_familie'] }],
  ['tests/energy.test.mjs', { energy: { home: 'sensor.house_power' } }],
  ['tests/motion.test.mjs', { cover: { entity: 'cover.demo_terrasse', name: 'Terrasse' }, media_player: 'media_player.demo_kueche', temperature_outside: ['sensor.demo_aussen'], temperature_inside: 'sensor.demo_innen', door: 'binary_sensor.demo_haustuer' }],
  ['tests/host.test.mjs aspect', { aspect: '4:3' }],
  ['tests/host.test.mjs aspect auto', { aspect: 'auto', display: 'fullscreen' }],
  ['guide/configuration.md display inline', { display: 'inline', door: 'binary_sensor.front_door', door_name: 'Garden' }],
  ['guide/dashboard.md phases', { phase_entity: 'sensor.dashboard_phase', night_entity: 'input_boolean.night', phase_times: { morning: '06:00', night: '22:00' }, wake_time: '06:45', alarm: 'sensor.alarm' }],
  ['tests/wetter.test.mjs CFG', { weather: 'weather.demo_kueste', temperature_outside: ['sensor.demo_aussen'], warnings: { current: 'sensor.demo_warnung_aktuell', advance: 'sensor.demo_warnung_vorab' } }],
  ['tests/jetzt.test.mjs CFG', { weather: 'weather.demo_kueste', temperature_outside: ['sensor.demo_aussen'], temperature_inside: 'sensor.demo_innen', door: 'binary_sensor.demo_haustuer',
    calendars: ['calendar.demo_familie'], media_player: 'media_player.demo_kueche', warnings: { current: 'sensor.demo_warnung_aktuell' } }],
  ['tests/motion.test.mjs CFG', { cover: 'cover.demo_terrasse', media_player: 'media_player.demo_kueche', temperature_outside: ['sensor.demo_aussen'], temperature_inside: 'sensor.demo_innen', door: 'binary_sensor.demo_haustuer',
    energy: { home: 'sensor.demo_verbrauch', grid: 'sensor.demo_netz', solar: ['sensor.demo_solar_dach', 'sensor.demo_solar_balkon', 'sensor.demo_solar_zaun'], battery: 'sensor.demo_akku_leistung', battery_soc: 'sensor.demo_akku_soc' } }],
  ['tests/radio.test.mjs FAVS', { media_player: 'media_player.demo_kueche', favorites: [{ name: 'Nordwelle', meta: 'Nordsee', source: 'Nordwelle' }, { name: 'Radio Nordlicht', meta: 'Pop und Nachrichten', source: 'Radio Nordlicht' },
    { name: 'Fjordfunk', meta: 'Jazz', source: 'Fjordfunk - Der Sender am Hafen' }, { name: 'Abendlieder', kind: 'playlist', source: 'Abendlieder' }] }],
  ['tests/radio.test.mjs STATIONS', { favorites: [{ name: 'Nordwelle', meta: 'Nordsee', source: 'Nordwelle' }, { name: 'Abendlieder', kind: 'playlist', source: 'Abendlieder' }] }],
  ['tests/hide.test.mjs scenes phases', { scenes: [{ entity: 'script.a', name: 'Nur Abend', phases: ['abend'] }] }],
  ['tests/hide.test.mjs section flags agenda', { calendars: ['calendar.a'] }],
  ['tests/hide.test.mjs section flags weather', { weather: 'weather.a' }],
  ['tests/hide.test.mjs section flags scenes', { scenes: ['script.a'] }],
  ['tests/hide.test.mjs section flags music', { media_player: 'media_player.a' }],
  ['tests/hide.test.mjs section flags lights', { lights: ['light.a'] }],
  ['tests/hide.test.mjs section flags cover', { cover: 'cover.a' }],
  ['tests/hide.test.mjs section flags energy', { energy: { home: 'sensor.a' } }],
  ['tests/hide.test.mjs section flags house', { night: { scene: 'script.n' } }],
  ['tests/actions.test.mjs scenes', { scenes: ['script.a', 'scene.b', 'automation.c', 'input_boolean.d', 'switch.e'] }],
  ['tests/actions.test.mjs scene confirm', { scenes: [{ entity: 'script.a', name: 'Weg', confirm: 'Licht aus?' }] }],
  ['tests/actions.test.mjs lights', { lights: ['light.a', 'light.b', 'switch.c'] }],
  ['tests/actions.test.mjs night checks A', { night: { checks: ['cover.a', 'cover.g', 'light.b', 'switch.c'] } }],
  ['tests/actions.test.mjs night checks B', { night: { checks: ['lock.d', 'binary_sensor.e'] } }],
  ['tests/actions.test.mjs night scene', { night: { scene: 'script.n' } }],
  ['tests/config.test.mjs shorthand', { weather: 'weather.a', temperature_outside: 'sensor.a', temperature_inside: 'sensor.b', door: 'binary_sensor.a',
    cover: 'cover.a', media_player: 'media_player.a', lights: ['light.a', { entity: 'light.b', name: 'B', sub: 'x' }], scenes: ['script.a'], calendars: ['calendar.x'], night: { checks: ['cover.a'] } }],
  ['tests/config.test.mjs unknown keys', { weather: 'weather.a', colour: 'red', grid_options: {}, scenes: [{ name: 'no entity' }, { entity: 'light.a' }, 'script.a'], energy: { home: 'sensor.a', foo: 1 }, night: { x: 1 } }],
  ['tests/config.test.mjs phase times', { phase_times: { morning: '06:30', day: '9:05:59', night: '22:00:00' } }],
  ['tests/config.test.mjs wake_time entity', { wake_time: 'input_datetime.w' }],
  ['tests/config.test.mjs favorites kinds', { favorites: [{ name: 'A' }, { name: 'B', kind: 'playlist', media_content_id: 'x', media_content_type: 'music' }, { meta: 'no name' }], scenes: [{ entity: 'scene.a', phases: ['night', 'abend'] }] }],
  ['tests/config.test.mjs energy', { energy: { grid: 'sensor.g', invert_grid: true, solar: ['sensor.s1', 'sensor.s2', { entity: 'sensor.s3', name: 'Dach' }], batteries: ['sensor.b1', 'sensor.b2'] } }],
  ['tests/config.test.mjs entityIdsOf', { weather: 'weather.a', lights: ['light.a', 'light.a'], night: { scene: 'script.n', checks: ['light.a'] }, wake_time: 'input_datetime.w', energy: { home: 'sensor.h' } }],
  ['tests/config.test.mjs calendars', { calendars: ['calendar.a', 'calendar.b', 'calendar.c', 'calendar.d', { entity: 'calendar.e', mark: 'accent' }] }],
  ['tests/phase.test.mjs', { phase_entity: 'sensor.p', night_entity: 'input_boolean.n' }],
  ['tests/editor.test.mjs getStubConfig', { type: 'custom:grafit-card', lights: ['light.a', 'light.b'], cover: 'cover.h', media_player: 'media_player.a', temperature_outside: ['sensor.garden_temp'], weather: 'weather.x', calendars: ['calendar.a', 'calendar.b', 'calendar.c'], holiday_calendar: 'calendar.holidays_de' }],
  ['tests/demo-switch (test file) demo on', { temperature_inside: 'sensor.fixture_inside', demo: true }],
  ['empty', {}],
];
const TOPLEVEL_NOTES = ['aspect', 'display_alias'];

for (const [source, v1] of V1_FIXTURES) {
  test(`v1 fixture normalises: ${source}`, () => {
    const before = JSON.stringify(v1);
    let r;
    assert.doesNotThrow(() => { r = run(v1); });
    assert.equal(JSON.stringify(v1), before, 'input untouched');
    const { cfg, notes } = r;
    // v2 shape
    assert.equal(typeof cfg.auto, 'boolean');
    assert.ok(!('aspect' in cfg));
    assert.ok(!['fullscreen', 'inline'].includes(cfg.display));
    for (const n of notes) assert.ok(TOPLEVEL_NOTES.includes(n), n);
    for (const k of ['covers', 'players', 'doors']) assert.ok(cfg[k] === undefined || Array.isArray(cfg[k]), k);
    // idempotent
    same(run(cfg).cfg, cfg, 'idempotent');
    same(run(cfg).notes, [], 'no second notes');
    // every v1 key keeps its meaning (aspect and display are the documented exceptions)
    for (const k of Object.keys(v1)) {
      if (k === 'aspect') { assert.ok(notes.includes('aspect')); continue; }
      if (k === 'display') { assert.equal(cfg.display, { fullscreen: 'wall', inline: 'card' }[v1.display] || v1.display); continue; }
      same(cfg[k], v1[k], k);
    }
    if (v1.cover != null) same(cfg.covers, Array.isArray(v1.cover) ? v1.cover : [v1.cover]);
    if (v1.media_player != null) same(cfg.players, [v1.media_player]);
    if (v1.door != null) same(cfg.doors, [v1.door_name != null ? { entity: v1.door, name: v1.door_name } : v1.door]);
    assert.equal(cfg.auto, !V1_ENTITY_KEYS.some(k => v1[k] != null));
  });
}
