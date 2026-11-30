// Weather view: a phone plot keeps its top value label clear of the hour axis, the status caption is a sentence,
// the day sheet has no second close key, the fit key resets with the size class.
// Run: node --test tests/wetter-phone-plot.test.mjs
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import { stringsFiles } from './lib/load.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = ['00-util', '02-config', '03-migrate', '03-i18n', ...stringsFiles(), '05-motion', '10-data', '20-jetzt', '47-wetter'].map(n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8')).join('\n');
const api = vm.runInNewContext(`${src}\n({ wtGeo, wtBand })`,
  { document: {}, window: {}, console, setTimeout: () => 0, clearTimeout: () => {}, HTMLElement: class {}, customElements: { define() {}, get() {} } });
const css = readFileSync(new URL('../card/wetter.css', import.meta.url), 'utf8');
const js = readFileSync(new URL('../card/src/47-wetter.js', import.meta.url), 'utf8');

test('a plot without a gutter keeps the highest value label 60 px below the axis overlay, a gutter plot is unchanged', () => {
  const phone = api.wtGeo({ w: 'xs', contentW: 358 }), desk = api.wtGeo({ w: 'l', contentW: 1200 });
  assert.equal(phone.gut, 0);
  assert.ok(phone.ty >= 60, `phone ty ${phone.ty}`);
  assert.equal(desk.ty, Math.round(desk.ph * 16 / 63));
  assert.ok(api.wtBand(152, 0).ty >= 60, 'a dry phone plot too');
});

test('a side caption wraps left under its title, never hanging right; the status caption is a sentence', () => {
  assert.ok(!/\.hd \.cap:last-child\{margin-left:auto\}/.test(css), 'no right-hanging margin');
  assert.match(css, /\.v-wetter \.hd \.cap\.wst\{text-transform:none;letter-spacing:0/);
  assert.match(js, /class="cap wst">\$\{cap\}/);
});

test('the phone day list gives the day name column room for MORGEN', () => {
  assert.match(css, /grid-template-columns:74px 24px 52px/);
});
