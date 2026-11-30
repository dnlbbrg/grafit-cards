// Weather value label placement: the first free spot of preferred side, other side, shifted sideways; none free drops it.
// Run: node --test tests/wetter-value-labels.test.mjs
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import { stringsFiles } from './lib/load.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = ['00-util', '02-config', '03-migrate', '03-i18n', ...stringsFiles(), '05-motion', '10-data', '20-jetzt', '47-wetter'].map(n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8')).join('\n');
const api = vm.runInNewContext(`${src}\n({ wtPlace })`,
  { document: {}, window: {}, console, setTimeout: () => 0, clearTimeout: () => {}, HTMLElement: class {}, customElements: { define() {}, get() {} } });

// a flat line at y 100 with a low point at x 120 (y 110)
const pts = [[18, 100], [60, 100], [90, 104], [120, 110], [150, 104], [180, 100], [222, 100]], g = { pw: 240, ph: 200 };
const hit = (a, b) => a.l < b.r + 4 && b.l < a.r + 4 && a.t < b.b + 4 && b.t < a.b + 4;

test('a free low point keeps its label below', () => {
  const p = api.wtPlace(pts, 3, 120, false, 30, [], g);
  assert.equal(p.x, 120);
  assert.ok(p.y >= 110 + 6, `top ${p.y}`);
});

test('a sun time under the low point sends the label above it', () => {
  const sun = { l: 90, r: 150, t: 116, b: 132 };
  const p = api.wtPlace(pts, 3, 120, false, 30, [sun], g);
  assert.equal(p.x, 120);
  assert.ok(p.box.b + 6 <= 107 + 1e-9, `bottom ${p.box.b} clears the line (107 at the span ends)`);
  assert.ok(!hit(p.box, sun));
});

test('both sides taken: the label moves sideways, clear of every box', () => {
  const taken = [{ l: 108, r: 132, t: 116, b: 132 }, { l: 108, r: 132, t: 60, b: 92 }];
  const p = api.wtPlace(pts, 3, 120, false, 30, taken, g);
  assert.ok(p && p.x !== 120, 'shifted');
  for (const b of taken) assert.ok(!hit(p.box, b));
});

test('no free spot: the label is dropped', () => {
  assert.equal(api.wtPlace(pts, 3, 120, false, 30, [{ l: 0, r: 240, t: 0, b: 200 }], g), null);
});
