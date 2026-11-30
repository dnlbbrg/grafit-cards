// The calendar name under the hero event is the same chip (case, size, tracking, weight) as in the list rows.
// Run: node --test tests/agenda-hero-chip-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { cases, openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-w44ag-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

test('the hero calendar name and the row calendar names share one style', async () => {
  const c = cases().find(x => x.household === 'family' && x.target.id === 'ha-phone' && x.target.theme === 'light' && x.palette === 'grafit');
  const page = await openPage(browser, c.target, bundle);
  try {
    await mount(page, c);
    await settle(page);
    const m = await page.evaluate(() => {
      const root = window.__card.root, st = e => { const s = getComputedStyle(e); return [s.textTransform, s.fontSize, s.letterSpacing, s.fontWeight].join('|'); };
      const hero = root.querySelector('.agenda .first p .cap'), row = root.querySelector('.agenda .row small .cap');
      return { hero: hero && st(hero), row: row && st(row) };
    });
    assert.ok(m.hero && m.row, `both chips exist: ${JSON.stringify(m)}`);
    assert.equal(m.hero, m.row);
  } finally { await page.context().close(); }
});
