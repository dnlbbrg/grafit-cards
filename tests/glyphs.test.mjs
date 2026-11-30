// Glyph set. Run: node --test tests/glyphs.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../card/src/06-glyphs.js', import.meta.url), 'utf8');
const { GLYPHS, glyph, glyphFor } = vm.runInNewContext(`${src}\n({ GLYPHS, glyph, glyphFor })`, {});

const KINDS = ['light', 'outlet', 'switch', 'flag', 'fan', 'cover', 'gate', 'valve', 'climate', 'water',
  'humidifier', 'lock', 'alarm', 'robot', 'player', 'tv', 'scene', 'automation', 'press', 'value', 'choice',
  'temp', 'humidity', 'air', 'power', 'meter', 'battery', 'when', 'measure', 'contact', 'presence',
  'alarm-sensor', 'appliance', 'person', 'weather', 'calendar', 'todo', 'timer', 'plant', 'update', 'doorbell',
  'camera', 'siren', 'generic'];
const COVER_DC = ['blind', 'shade', 'shutter', 'curtain', 'awning', 'window', 'garage', 'gate', 'door'];
const CONTACT_DC = ['door', 'garage_door', 'opening', 'window'];
const ALARM_DC = ['smoke', 'gas', 'moisture', 'co', 'safety', 'problem'];
const SCENES = ['morning', 'evening', 'night', 'away', 'sun', 'light', 'music', 'door', 'sofa', 'cheap', 'rec'];
const UI = ['more', 'plus', 'minus', 'check'];

const valid = (s) => /^<svg viewBox="0 0 24 24">.+<\/svg>$/.test(s) && !/(<script|on\w+=|[—–])/.test(s);

test('every kind, device class, scene icon and UI mark has a valid glyph', () => {
  const names = [...KINDS, ...COVER_DC.map((d) => `cover-${d}`), ...CONTACT_DC.flatMap((d) => [`contact-${d}`, `contact-${d}-open`]),
    ...ALARM_DC.map((d) => `alarm-sensor-${d}`), 'lock-open', ...SCENES, ...UI];
  for (const n of names) assert.ok(Object.hasOwn(GLYPHS, n) && valid(GLYPHS[n]), n);
});

test('glyph falls back to generic and never throws', () => {
  for (const n of ['nope', undefined, null, 42, '__proto__', 'toString']) assert.equal(glyph(n), GLYPHS.generic);
});

test('glyph adds a sanitised css class', () => {
  assert.match(glyph('plus', 'big'), /^<svg class="big" viewBox/);
  assert.match(glyph("plus", "\"><script>"), /^<svg class="script" viewBox/);
  assert.equal(glyph('plus'), GLYPHS.plus);
});

test('glyphFor picks kind, device class and open variant', () => {
  assert.equal(glyphFor({ kind: 'gate', dc: 'garage' }, { state: 'closed' }), GLYPHS['cover-garage']);
  assert.equal(glyphFor({ kind: 'cover', dc: 'blind' }, undefined), GLYPHS['cover-blind']);
  assert.equal(glyphFor({ kind: 'contact', dc: 'window' }, { state: 'on' }), GLYPHS['contact-window-open']);
  assert.equal(glyphFor({ kind: 'contact', dc: 'window' }, { state: 'off' }), GLYPHS['contact-window']);
  assert.equal(glyphFor({ kind: 'lock', dc: null }, { state: 'unlocked' }), GLYPHS['lock-open']);
  assert.equal(glyphFor({ kind: 'lock', dc: null }, { state: 'locked' }), GLYPHS.lock);
  assert.equal(glyphFor({ kind: 'alarm-sensor', dc: 'smoke' }, { state: 'off' }), GLYPHS['alarm-sensor-smoke']);
});

test('glyphFor falls back for unknown device classes and bad input', () => {
  assert.equal(glyphFor({ kind: 'cover', dc: 'zzz' }, null), GLYPHS.cover);
  assert.equal(glyphFor({ kind: 'weird' }, null), GLYPHS.generic);
  for (const c of [undefined, null, {}]) assert.equal(glyphFor(c, undefined), GLYPHS.generic);
});
