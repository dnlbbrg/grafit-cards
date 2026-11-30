// Picker and registration (setup brief 2.3 and 5): strategy tile, card names, room and key stubs, key height.
// Real DOM through jsdom, demo households only. Run: node --test tests/setup-picker.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const hasJsdom = existsSync(`${root}node_modules/jsdom`);
const { JSDOM } = hasJsdom ? require(require.resolve('jsdom', { paths: [root] })) : {};
const dir = new URL('../card/src/', import.meta.url);
const files = readdirSync(dir).filter(f => f.endsWith('.js')).sort();
const ALL = files.map(f => readFileSync(new URL(f, dir), 'utf8')).join('\n');
const SRC = files.filter(f => !/^(99|92|90)-/.test(f)).map(f => readFileSync(new URL(f, dir), 'utf8')).join('\n');
const PRELUDE = `
const CSS_TEXT = ''; function injectFont() {}
customElements.define('grafit-key', GrafitKey); customElements.define('grafit-room', GrafitRoom);
globalThis.X = { GrafitKey, GrafitRoom, HouseWorld, Shared, missingKeys, strategyRegister };
`;
const js = v => JSON.parse(JSON.stringify(v));
const windows = [];
after(() => windows.forEach(w => w.close()));
function boot() {
  const w = new JSDOM('<!doctype html><body></body>', { url: 'http://x.test/', runScripts: 'outside-only', pretendToBeVisual: true }).window;
  windows.push(w);
  w.Element.prototype.animate = () => ({});
  w.eval(SRC + PRELUDE);
  return w;
}
const worldHass = (w, house) => new w.X.HouseWorld(house, { now: new Date('2026-11-24T10:00:00Z') }).api;
const st = (id, state) => [id, { entity_id: id, state, attributes: {} }];
const hassOf = (pairs, extra = {}) => ({ states: Object.fromEntries(pairs), ...extra });

// the page as register.test.mjs loads it, for the registered picker entries
function register(lang) {
  const window = { addEventListener() {}, removeEventListener() {} };
  vm.runInNewContext(ALL, {
    console, URL, URLSearchParams, Promise, window, location: { search: '' }, localStorage: { getItem: () => null },
    document: { documentElement: { lang }, createElement: () => ({ getContext: () => ({}) }), getElementById: () => null },
    HTMLElement: class {}, customElements: { get: () => undefined, define() {} },
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0,
  });
  return window;
}

test('strategy entry: name, description and documentation URL in the page language, no images field', () => {
  for (const [lang, name, desc] of [['en', 'Grafit', /dashboard/i], ['de', 'Grafit', /Dashboard/]]) {
    const e = register(lang).customStrategies[0];
    assert.equal(e.type, 'grafit');
    assert.equal(e.strategyType, 'dashboard');
    assert.equal(e.name, name);
    assert.match(e.description, desc);
    assert.match(e.documentationURL, /^https:\/\/github\.com\//);
    assert.equal('images' in e, false);
  }
  assert.notEqual(register('en').customStrategies[0].description, register('de').customStrategies[0].description);
});

test('picker names follow the table and stay within 16 characters, descriptions match the table', () => {
  const en = register('en').customCards, de = register('de').customCards;
  assert.deepEqual(js(en.map(c => c.name)), ['Grafit Home', 'Grafit Room', 'Grafit Key', 'Grafit Overview', 'Grafit Music']);
  assert.deepEqual(js(de.map(c => c.name)), ['Grafit Home', 'Grafit Room', 'Grafit Key', 'Grafit Overview', 'Grafit Music']);
  for (const c of [...en, ...de]) assert.ok(c.name.length <= 16 && !c.name.includes(' · '), c.name);
  assert.equal(de[1].description, 'Ein Raum mit Temperatur, Zustandszeile und seinen Tasten.');
  assert.equal(en[0].description, 'Your home at a glance: clock, weather, events, notices and keys.');
});

test('picker texts: descriptions at most 90 characters, no dash punctuation, no ASCII umlaut stand-ins', () => {
  for (const lang of ['de', 'en']) {
    const r = register(lang);
    for (const c of [...r.customCards, ...r.customStrategies]) {
      assert.ok(c.description && c.description.length <= 90, `${lang} ${c.name}: ${c.description && c.description.length}`);
      assert.ok(!/[\u2013\u2014]/.test(c.name + c.description), `${lang} ${c.name}: dash`);
      assert.ok(!/\b\w*(fuer|ueber|Geraet|Raeume|Groesse|schoen)\w*\b/i.test(c.name + c.description), `${lang} ${c.name}: umlaut stand-in`);
    }
  }
});

test('room stub on every demo household with areas is a real area, never home', { skip: !hasJsdom }, () => {
  for (const name of ['flat', 'family', 'estate']) {
    const w = boot();
    const hass = worldHass(w, name);
    w.X.Shared.plan = () => { throw new Error('no plan'); };
    const area = w.X.GrafitRoom.getStubConfig(hass).area;
    assert.ok(hass.areas[area], `${name}: ${area}`);
  }
});

test('picker strings are complete in both languages', { skip: !hasJsdom }, () => {
  const w = boot();
  assert.deepEqual(js(w.X.missingKeys('de')), []);
  assert.deepEqual(js(w.X.missingKeys('en')), []);
});

test('room stub: the area with the most devices from the registries when the plan throws, never home', { skip: !hasJsdom }, () => {
  const w = boot();
  const hass = worldHass(w, 'family');
  const viaPlan = w.X.GrafitRoom.getStubConfig(hass).area;
  w.X.Shared.plan = () => { throw new Error('no plan'); };
  const area = w.X.GrafitRoom.getStubConfig(hass).area;
  assert.notEqual(area, 'home');
  assert.ok(hass.areas[area], 'a real area');
  const count = a => Object.values(hass.entities).filter(e => (e.area_id || (hass.devices[e.device_id] || {}).area_id) === a).length;
  assert.equal(Object.keys(hass.areas).every(a => count(a) <= count(area)), true, 'the fullest area');
  assert.ok(viaPlan);
  assert.equal(w.X.GrafitRoom.getStubConfig({ states: {} }).area, 'home', 'no area at all: the synthetic room');
});

test('key stub order: lit light with an area, available light, switch fan or input_boolean, sun', { skip: !hasJsdom }, () => {
  const G = boot().X.GrafitKey;
  const ent = (id, area) => [id, { entity_id: id, area_id: area }];
  const entities = Object.fromEntries([ent('light.b', 'room'), ent('light.c', null)]);
  const e = h => G.getStubConfig(h).entity;
  assert.equal(e(hassOf([st('light.a', 'unavailable'), st('light.b', 'on'), st('light.c', 'on')], { entities })), 'light.b');
  assert.equal(e(hassOf([st('light.a', 'unavailable'), st('light.c', 'off'), st('switch.s', 'on')], { entities })), 'light.c');
  assert.equal(e(hassOf([st('light.a', 'unavailable'), st('light.u', 'unknown'), st('switch.s', 'unavailable'), st('fan.f', 'off')])), 'fan.f');
  assert.equal(e(hassOf([st('light.a', 'unavailable'), st('sun.sun', 'above_horizon')])), 'sun.sun');
  assert.equal(e(null), 'sun.sun');
  const devices = { d1: { area_id: 'room' } };
  assert.equal(e(hassOf([st('light.x', 'on'), st('light.y', 'on')], { entities: { 'light.y': { entity_id: 'light.y', device_id: 'd1' } }, devices })), 'light.y');
});

test('key height: fills its cell (rows set or not), and always natural in the picker and the editor preview', { skip: !hasJsdom }, () => {
  const w = boot();
  const mk = cfg => { const el = w.document.createElement('grafit-key'); el.setConfig({ type: 'custom:grafit-key', entity: 'light.a', ...cfg }); return el; };
  assert.equal(mk({}).hostFills(), true, 'without own rows the key still fills its cell');
  assert.equal(mk({ grid_options: { columns: 6 } }).hostFills(), true);
  const set = mk({ grid_options: { rows: 2 } });
  assert.equal(set.hostFills(), true, 'rows set: it fills its box');
  set.preview = true;
  assert.equal(set.hostFills(), false, 'editor preview');
  for (const tag of ['hui-card-picker', 'hui-card-preview', 'hui-dialog-edit-card']) {
    const host = w.document.createElement(tag), inner = w.document.createElement('div');
    host.attachShadow({ mode: 'open' }).appendChild(inner);
    const el = mk({ grid_options: { rows: 2 } });
    inner.appendChild(el);
    assert.equal(el.hostFills(), false, tag);
  }
});

test('room stub: the room with the most kinds of device, never the loose devices, the house or a room of equally named plugs', { skip: !hasJsdom }, () => {
  const w = boot();
  const mk = (id, area, name) => ({ id, area, name });
  const items = [mk('switch.p1', 'a', 'Plug'), mk('switch.p2', 'a', 'Plug'), mk('switch.p3', 'a', 'Plug'), mk('switch.p4', 'a', 'Plug'), mk('switch.p5', 'a', 'Plug'),
    mk('light.l', 'b', 'Lamp'), mk('cover.c', 'b', 'Blind'), mk('fan.f', 'b', 'Fan'), mk('light.m', 'c', 'Lamp'), mk('light.n', 'c', 'Spot'),
    mk('switch.x1', '', 'Loose one'), mk('switch.x2', '', 'Loose two'), mk('switch.x3', '', 'Loose three'), mk('switch.x4', '', 'Loose four'), mk('switch.x5', '', 'Loose five'), mk('switch.x6', '', 'Loose six')];
  const hass = { language: 'en', locale: { language: 'en' }, config: {}, user: {}, themes: {},
    areas: { a: { area_id: 'a', name: 'Cellar', floor_id: null }, b: { area_id: 'b', name: 'Living', floor_id: null }, c: { area_id: 'c', name: 'Hall', floor_id: null } }, devices: {},
    states: Object.fromEntries(items.map(i => [i.id, { entity_id: i.id, state: 'on', attributes: { friendly_name: i.name }, last_changed: new Date().toISOString(), last_updated: new Date().toISOString() }])),
    entities: Object.fromEntries(items.map(i => [i.id, { entity_id: i.id, area_id: i.area || null, platform: 'x' }])) };
  assert.equal(w.X.GrafitRoom.getStubConfig(hass).area, 'b');
});
