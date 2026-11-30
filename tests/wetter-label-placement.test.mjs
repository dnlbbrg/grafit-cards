// Weather label placement: above a rising or peak point, below a falling or low point, 4 px clear of the line.
// Run: node --test tests/wetter-label-placement.test.mjs
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import { stringsFiles } from './lib/load.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = ['00-util', '02-config', '03-migrate', '03-i18n', ...stringsFiles(), '05-motion', '10-data', '20-jetzt', '47-wetter'].map(n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8')).join('\n');
const api = vm.runInNewContext(`${src}\n({ wtLabelUp, wtLabelTop })`,
  { document: {}, window: {}, console, setTimeout: () => 0, clearTimeout: () => {}, HTMLElement: class {}, customElements: { define() {}, get() {} } });

test('the side follows the curve: rising and peak above, falling and low below', () => {
  assert.equal(api.wtLabelUp([1, 2, 3], 1), true, 'rising');
  assert.equal(api.wtLabelUp([1, 3, 1], 1), true, 'peak');
  assert.equal(api.wtLabelUp([3, 2, 1], 1), false, 'falling');
  assert.equal(api.wtLabelUp([3, 1, 3], 1), false, 'low');
  assert.equal(api.wtLabelUp([1, 2], 0), true, 'first point rising');
  assert.equal(api.wtLabelUp([2, 1], 0), false, 'first point falling');
  assert.equal(api.wtLabelUp([1, 2], 1), true, 'last point rising');
  assert.equal(api.wtLabelUp([2, 1], 1), false, 'last point falling');
});

test('a label on a steep rising start clears the line over its whole width and the now dot', () => {
  const pts = [[18, 100], [48, 70], [78, 40], [108, 30]], x = 34, top = api.wtLabelTop(pts, 0, x, true);
  // the line over the label span [x-16, x+16] is highest (smallest y) at its right end
  const y = px => 100 - (px - 18) * 1;
  assert.ok(top + 17 + 4 <= y(x + 16) + 1e-6, `label bottom ${top + 17} within 4 px of the line at ${y(x + 16)}`);
  assert.ok(top + 17 + 4 <= 100 - 6 + 1e-6, 'and above the now dot');
});

test('a label below a falling point sits under the lowest line in its span', () => {
  const pts = [[18, 40], [48, 70], [78, 100], [108, 100]], top = api.wtLabelTop(pts, 2, 78, false);
  assert.ok(top >= 100 + 4);
});
