// The accessibility guard no longer depends on the hour it starts at: every page it opens has the page clock fixed at the
// time of a day phase (tests/lib/page-clock.mjs), and the rank table Tab is checked against knows the night view's regions.
// Run: node --test tests/a11y-clock.test.mjs   (needs headless Chromium for the first test)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadChromium } from '../tools/demo-lib.mjs';
import { loadSrc } from './lib/load.mjs';
import { TIMES, DEFAULT_TIME } from './lib/page-clock.mjs';
import { HOME_RANK, LEGACY_RANK } from './lib/a11y-rank.mjs';
import { openPage } from './a11y.mjs';

let browser;
before(async () => { browser = await (await loadChromium()).launch({ headless: true }); });
after(async () => { if (browser) await browser.close(); });

test('the guard opens its pages at the time of the phase it was asked for', async () => {
  const wall = { id: 'wall-1610', host: 'wall', screen: 'wall', theme: 'grafit', w: 1280, h: 800, key: 'wall-1610#0:grafit' };
  const want = { morning: 7, day: 12, evening: 19, night: 1 };
  for (const phase of Object.keys(TIMES)) {
    const { page, ctx } = await openPage(browser, wall, 'family', phase);
    try {
      const got = await page.evaluate(() => ({ h: new Date().getHours(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone }));
      assert.equal(got.h, want[phase], `${phase}: local hour`);
      assert.equal(got.zone, 'Europe/Berlin');
    } finally { await ctx.close(); }
  }
  const { page, ctx } = await openPage(browser, wall, 'family');
  try { assert.equal(await page.evaluate(() => new Date().getHours()), 12, `without a time the page stands at the default (${DEFAULT_TIME})`); } finally { await ctx.close(); }
});

test('the four times fall into the four phases of the card, one each', () => {
  const X = loadSrc(['02-config'], ['normalizeConfig', 'phaseByTime'], { console });
  const c = X.normalizeConfig({});
  const local = iso => { const m = /T(\d\d):(\d\d)/.exec(iso); return new Date(2026, 10, 24, +m[1], +m[2]); }; // the wall time in the string, whatever the zone of this process
  const phases = Object.entries(TIMES).map(([k, iso]) => [k, X.phaseByTime(c, local(iso))]);
  assert.deepEqual(phases.map(p => p[1]), ['morgen', 'tag', 'abend', 'nacht']);
});

test('every region of the night view has its place in the rank the Tab walk is checked against', () => {
  const shell = readFileSync(new URL('../card/src/90-element.js', import.meta.url), 'utf8');
  const night = [...shell.match(/case 'nacht': return ([^\n]*)/)[1].matchAll(/R\('(\w+)'\)/g)].map(m => m[1]).concat('head');
  const order = ['head', ...night.filter(r => r !== 'head')];
  const at = order.map(r => LEGACY_RANK.indexOf(r));
  assert.ok(at.every(i => i >= 0), `a night region is missing in LEGACY_RANK: ${order.filter((r, k) => at[k] < 0)}`);
  assert.deepEqual([...at].sort((a, b) => a - b), at, 'the night regions are in rank order');
  assert.ok(HOME_RANK.includes('head'));
});

test('the other browser tools fix the page clock too', () => {
  const read = f => readFileSync(new URL(`./${f}`, import.meta.url), 'utf8');
  assert.match(read('browser.mjs'), /'--at', '2026-11-24T12:00:00\+01:00'/, 'browser.mjs hands shot.mjs a fixed time');
  assert.match(read('perf.mjs'), /page\.clock\.setFixedTime\(new Date\(`2026-11-24T\$\{time\}:00\+01:00`\)\)/, 'perf.mjs fixes the rotation page');
  assert.match(read('lib/layout-matrix.mjs'), /clock\.setFixedTime/, 'layout.mjs sets a phase clock per case');
});
