// The configuration reference (README plus docs/guide/*.md) lists every option the card accepts, every enum value, and its images exist.
// Run: node --test tests/readme-config.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { english, read } from './lib/docs.mjs';
import { loadSrc, stubContext } from './lib/load.mjs';

const root = new URL('..', import.meta.url).pathname;
const readme = english();
const { CONFIG_KEYS, CFG_ENUMS } = loadSrc(['00-util', '02-config'], ['CONFIG_KEYS', 'CFG_ENUMS'], stubContext());

test('the guide has the configuration reference anchor', () => {
  assert.match(readme, /^## Configuration reference$/m);
  assert.match(read('README.md'), /#configuration-reference/);
});

test('every public card option appears in the guide', () => {
  const missing = CONFIG_KEYS.filter(k => !k.startsWith('_') && !readme.includes('`' + k + '`'));
  assert.equal(missing.join(", "), "");
});

test('every key of the room, key, glance, media cards and the dashboard appears in the guide', () => {
  const src = readFileSync(`${root}card/src/02-config.js`, 'utf8');
  const keys = new Set();
  const lists = [...src.matchAll(/cfgTop\(raw, \[([^\]]*)\]/g)].map(m => m[1]);
  assert.ok(lists.length >= 5);
  for (const l of lists) for (const m of l.matchAll(/'([a-z_]+)'/g)) keys.add(m[1]);
  for (const m of src.match(/CFG_PLAN_KEYS = \[([^\]]*)\]/)[1].matchAll(/'([a-z_]+)'/g)) keys.add(m[1]);
  for (const m of src.matchAll(/cfgBlock\(raw\.\w+, '\w+', \[([^\]]*)\]/g)) for (const k of m[1].matchAll(/'([a-z_]+)'/g)) keys.add(k[1]);
  const missing = [...keys].filter(k => !readme.includes('`' + k + '`') && !readme.includes('.' + k + '`'));
  assert.equal(missing.join(', '), '');
});

test('the configuration reference is not inside a collapsed block', () => {
  const at = readme.indexOf('## Configuration reference');
  assert.ok(!readme.slice(at, at + 400).includes('<details'));
});

test('every enum value appears in the guide', () => {
  const missing = [];
  for (const [key, values] of Object.entries(CFG_ENUMS)) {
    for (const v of values) if (!readme.includes('`' + v + '`')) missing.push(`${key}: ${v}`);
  }
  assert.equal(missing.join(", "), "");
});

test('every README and chapter image is a tracked file under docs/images', () => {
  const urls = [...readme.matchAll(/raw\.githubusercontent\.com\/dnlbbrg\/grafit-cards\/main\/(docs\/images\/[\w.-]+)/g)].map(m => m[1]);
  assert.ok(urls.length >= 8);
  for (const u of urls) assert.ok(existsSync(root + u), u);
});
