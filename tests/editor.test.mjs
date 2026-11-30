// The visual editor: form schema, labels, assertConfig, stub config and the picker entry.
// Run: node --test tests/editor.test.mjs
import { test } from 'node:test';
import { stringsFiles } from './lib/load.mjs';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const read = n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8');
// every source file up to the editor as the build concatenates them (the real cards and the shared store), without the
// v1 host, the v1 element and the registrations; the pure v1 form tests below run on the same context
const names = readdirSync(new URL('../card/src/', import.meta.url)).filter(f => f.endsWith('.js') && !/^(85|90|99)-/.test(f) && !/^08-house-(?!flat)/.test(f)).sort().map(f => f.slice(0, -3));
const src = names.map(read).join('\n');
const ctx = { console, URL, URLSearchParams, Promise, HTMLElement: class {}, customElements: { get: () => undefined, define() {} },
  window: { addEventListener() {}, removeEventListener() {} }, document: { documentElement: { lang: 'de' }, createElement: () => ({ getContext: () => ({}) }) },
  location: { search: '' }, localStorage: { getItem: () => null }, setTimeout, clearTimeout, CustomEvent: class { constructor(type, init) { this.type = type; Object.assign(this, init); } }, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0 };
const load = () => vm.runInNewContext(`class GrafitCard {}\n${src}\n({ GrafitCard, GrafitRoom, GrafitKey, GrafitGlance, GrafitMedia, formSchema, editorForm, editorDefaults, editorDisplayData, editorWriteData, normalizeConfig, normalizeRoom, normalizeKey, normalizeGlance, normalizeMedia, CONFIG_KEYS, HouseWorld, createGrafitLabel, missingKeys, Shared, editorDetected, editorAutoSetup, editorHints, editorLabelsNote, editorElement: typeof GrafitFormEditor })`, { ...ctx });
const api = load();
const { GrafitCard, normalizeConfig: norm, CONFIG_KEYS } = api;
const json = v => JSON.parse(JSON.stringify(v));

const st = (ids, attributes = {}) => Object.fromEntries(ids.map(id => [id, { state: 'on', attributes: attributes[id] || {} }]));
const flat = () => new api.HouseWorld('flat', { now: new Date(2026, 10, 24, 10, 0) });

test('editorDetected picks the area with the most lights (area on the entity)', () => {
  const hass = {
    states: st(['weather.x', 'calendar.x', 'light.a', 'light.b', 'light.c', 'light.d', 'cover.a', 'cover.b', 'media_player.a', 'media_player.b']),
    entities: {
      'light.a': { area_id: 'room1' }, 'light.b': { area_id: 'room2' }, 'light.c': { area_id: 'room2' }, 'light.d': { area_id: 'room2', hidden: true },
      'cover.a': { area_id: 'room1' }, 'cover.b': { area_id: 'room2' }, 'media_player.a': { area_id: 'room1' }, 'media_player.b': { area_id: 'room2' },
    },
    devices: {},
  };
  const c = json(api.editorDetected(hass));
  assert.deepEqual(c.lights, ['light.b', 'light.c']);
  assert.equal(c.cover, 'cover.b');
  assert.equal(c.media_player, 'media_player.b');
  assert.equal(c.weather, 'weather.x');
  assert.deepEqual(c.calendars, ['calendar.x']);
  assert.doesNotThrow(() => norm(c));
});

test('editorDetected finds the area through the device and skips garage covers', () => {
  const hass = {
    states: st(['calendar.x', 'light.a', 'light.b', 'light.c', 'cover.g', 'cover.h', 'media_player.a', 'sensor.garden_temp'], {
      'cover.g': { device_class: 'garage' }, 'sensor.garden_temp': { device_class: 'temperature' } }),
    entities: { 'light.a': { device_id: 'd1' }, 'light.b': { device_id: 'd1' }, 'light.c': { device_id: 'd2' },
      'cover.g': { device_id: 'd1' }, 'cover.h': { device_id: 'd1' } },
    devices: { d1: { area_id: 'room1' }, d2: { area_id: 'room2' } },
  };
  const c = json(api.editorDetected(hass));
  assert.deepEqual(c.lights, ['light.a', 'light.b']);
  assert.equal(c.cover, 'cover.h');
  assert.equal(c.media_player, 'media_player.a');
  assert.deepEqual(c.temperature_outside, ['sensor.garden_temp']);
  assert.doesNotThrow(() => norm(c));
});

test('editorDetected moves holiday calendars to holiday_calendar and caps calendars at three', () => {
  const hass = { states: st(['calendar.holidays_de', 'calendar.a', 'calendar.b', 'calendar.c', 'calendar.d']), entities: {}, devices: {} };
  const c = json(api.editorDetected(hass));
  assert.equal(c.holiday_calendar, 'calendar.holidays_de');
  assert.deepEqual(c.calendars, ['calendar.a', 'calendar.b', 'calendar.c']);
  assert.equal(norm(c).holidayCal, 'calendar.holidays_de');
});

test('getStubConfig is {type} for a house with an area of keys and the flat demo otherwise', () => {
  assert.deepEqual(json(api.GrafitCard.getStubConfig(flat().hass)), { type: 'custom:grafit-card' });
  // a fresh context per house: the shared store caches the plan
  for (const hass of [undefined, { states: {}, entities: {}, devices: {} }, { states: st(['sun.sun', 'sensor.x']) }]) {
    const c = json(load().GrafitCard.getStubConfig(hass));
    assert.deepEqual(c, { type: 'custom:grafit-card', demo: 'flat' });
    assert.equal(norm(c).demo, 'flat');
  }
});

// ---------- v2: the card form, the four other cards, label creation ----------

test('label creation: admin creates the label under its localised name', async () => {
  const calls = [];
  const hass = { user: { is_admin: true }, callWS: async m => { calls.push(m); return {}; } };
  assert.deepEqual(json(await api.createGrafitLabel(hass, 'grafit_hide')), { ok: true, code: 'created' });
  assert.deepEqual(json(calls), [{ type: 'config/label_registry/create', name: 'Grafit verstecken' }]);
});

test('label creation: non admins, unknown labels and failures never throw and never write', async () => {
  api.Shared._reset();   // an earlier card plan fetched the registries into the page store
  const calls = [];
  const ws = async m => { calls.push(m); return {}; };
  assert.deepEqual(json(await api.createGrafitLabel({ user: { is_admin: false }, callWS: ws }, 'grafit_hide')), { ok: false, code: 'admin_only' });
  assert.deepEqual(json(await api.createGrafitLabel({ callWS: ws }, 'grafit_hide')), { ok: false, code: 'admin_only' });
  assert.deepEqual(json(await api.createGrafitLabel({ user: { is_admin: true }, callWS: ws }, 'grafit_nothing')), { ok: false, code: 'unknown_label' });
  assert.deepEqual(json(calls), []);
  const bad = { user: { is_admin: true }, callWS: async () => { throw { code: 'connection_lost' }; } };
  assert.deepEqual(json(await api.createGrafitLabel(bad, 'grafit_hide')), { ok: false, code: 'connection_lost' });
});

test('label creation: the English name when the page is English', async () => {
  const calls = [];
  const en = vm.runInNewContext(`class GrafitCard {}\n${src}\n({ createGrafitLabel })`, { ...ctx, document: { documentElement: { lang: 'en' } } });
  await en.createGrafitLabel({ user: { is_admin: true }, callWS: async m => { calls.push(m); } }, 'grafit_hide');
  assert.equal(calls[0].name, 'Grafit hide');
});

test('label creation: a label that exists by name is not created twice', async () => {
  const calls = [];
  const hass = { user: { is_admin: true }, callWS: async m => { calls.push(m); return {}; } };
  api.Shared.seedExtras({ labels: [{ label_id: 'abc123', name: 'Grafit verstecken' }], energy: null, display: null, degraded: [] });
  await api.Shared.extras({ ...hass, entities: {}, callWS: async m => (m.type === 'config/label_registry/list' ? [{ label_id: 'abc123', name: 'Grafit verstecken' }] : Promise.reject({ code: 'x' })) });
  assert.deepEqual(json(await api.createGrafitLabel(hass, 'grafit_hide')), { ok: true, code: 'exists' });
  assert.deepEqual(json(calls), []);
});

test('editorAutoSetup turns auto on and drops exactly the keys equal to what auto detects', () => {
  const hass = { states: st(['weather.x', 'light.a', 'light.b', 'media_player.a']), entities: {}, devices: {} };
  const out = json(api.editorAutoSetup({ weather: 'weather.x', lights: ['light.a', 'light.b'], media_player: ['media_player.a'], cover: 'cover.mine', scenes: ['script.a'] }, hass));
  assert.deepEqual(out, { auto: true, cover: 'cover.mine', scenes: ['script.a'] });
  assert.deepEqual(json(api.editorAutoSetup({ weather: 'weather.other' }, hass)), { auto: true, weather: 'weather.other' });
});

test('createGrafitLabel teaches the shared registry the new label (no second create)', async () => {
  const calls = [];
  const hass = { user: { is_admin: true }, callWS: async m => { calls.push(m); return { label_id: 'x' + calls.length, name: m.name }; } };
  api.Shared.seedExtras({ labels: [], energy: null, display: null, degraded: [] });
  assert.deepEqual(json(await api.createGrafitLabel(hass, 'grafit_hide')), { ok: true, code: 'created' });
  assert.deepEqual(json(await api.createGrafitLabel(hass, 'grafit_hide')), { ok: true, code: 'exists' });
  assert.equal(calls.length, 1);
});

test('the editor strings are complete in both languages', () => {
  assert.deepEqual(json(api.missingKeys('de')), []);
  assert.deepEqual(json(api.missingKeys('en')), []);
});


test('editorHints: aspect, v1 config, missing labels for admins and a strategy origin', () => {
  const ids = (c, h) => json(api.editorHints(c, h).map(x => x.id));
  assert.deepEqual(ids({ aspect: '16:9' }), ['aspect']);
  assert.deepEqual(ids({ weather: 'weather.x' }), ['auto']);
  assert.deepEqual(ids({ weather: 'weather.x', auto: true }), []);
  assert.deepEqual(ids({}), []);
  assert.deepEqual(ids({ _grafit_origin: 'home' }), ['origin']);
  const h = api.editorHints({ aspect: '4:3', lights: ['light.a'] }, undefined);
  assert.equal(h[0].text, 'Seitenverhältnis wird nicht mehr gebraucht: Grafit füllt jeden Bildschirm.');
  assert.equal(h[0].action, 'Entfernen');
  assert.equal(h[1].action, 'Automatik einschalten');
  api.Shared.seedExtras({ labels: [{ label_id: 'l1', name: 'Grafit verstecken' }], energy: null, display: null, degraded: [] });
  // missing labels are no hint line any more: they are a calm note at the end of the form (editorLabelsNote)
  assert.deepEqual(ids({}, { user: { is_admin: true } }), []);
  assert.equal(api.editorLabelsNote('grafit-card', {}, { user: { is_admin: false } }), null);
  assert.equal(api.editorLabelsNote('grafit-card', {}, { user: { is_admin: true } }), null);
  const lab = api.editorLabelsNote('grafit-card', { auto: true, scenes: ['scene.a'], favorites: ['x'], display: 'wall' }, { user: { is_admin: true }, language: 'de' });
  assert.equal(lab.n, 3);
  assert.match(lab.text, /^Labels sind Markierungen.*die fehlenden an\.$/);
  assert.equal(lab.action, 'Labels anlegen');
  assert.equal(api.editorLabelsNote('grafit-card', { auto: true, scenes: ['scene.a'] }, { user: { is_admin: true } }).n, 1);
  assert.equal(api.editorLabelsNote('grafit-room', { area: 'k' }, { user: { is_admin: true } }), null);
  assert.equal(api.editorLabelsNote('grafit-card', { auto: false }, { user: { is_admin: true } }), null);
  assert.equal(api.editorHints({ _grafit_origin: 'x' }, { language: 'en' })[0].action, 'Back to Grafit automatic');
});

test('getConfigForm gives schema and callbacks for every card, the card form adds what auto picked', () => {
  const f = GrafitCard.getConfigForm(flat().hass);
  assert.ok(f.schema.some(s => /^Licht und Rollo · \d+ Geräte$/.test(s.title || '')), f.schema.map(s => s.title).join('|'));
  for (const s of f.schema) if (s.title) assert.ok(!/[·\s]$/.test(s.title) && !s.title.includes('· ·'), s.title);
  assert.ok(f.schema.some(s => /^Termine · \d+ Kalender$/.test(s.title || '')));
  assert.ok(f.schema.some(s => /^Musik · \d+ Player$/.test(s.title || '')), 'the music title names its noun');
  assert.ok(!f.schema.some(s => /automatisch/.test(s.title || '')), 'no bare automatic count');
  assert.equal(f.schema[f.schema.length - 1].title, 'Weitere Einstellungen');
  assert.equal(f.computeLabel({ name: 'weather' }), 'Wetter');
  assert.equal(f.computeLabel({ name: 'nothing_known' }), undefined);
  assert.throws(() => f.assertConfig({ night: { checks: [{ entity: 'cover.a' }] } }), /night\.checks/);
  assert.doesNotThrow(() => f.assertConfig({ night: { checks: ['cover.a'] } }));
  for (const C of [api.GrafitRoom, api.GrafitKey, api.GrafitGlance, api.GrafitMedia]) assert.equal(C.getConfigForm().assertConfig, undefined);
});
