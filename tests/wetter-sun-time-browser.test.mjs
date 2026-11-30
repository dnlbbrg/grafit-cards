// The sunrise and sunset facts of the weather day sheet are zero padded 24 h times like every other time in the card ("07:45", not "7:45").
// Run: node --test tests/wetter-sun-time-browser.test.mjs   (needs headless Chromium, builds the card, page clock pinned)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-wxsun-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

test('the day sheet shows sunrise and sunset as HH:MM', async () => {
  const target = { key: 'wxsun', id: 'wxsun', host: 'ha', screen: 'ha', theme: 'light', w: 1440, h: 900, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle, { time: '2026-11-24T10:30:00+01:00' });
  try {
    await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
    await page.evaluate(() => { const c = window.__card; c.view = 'wetter'; c.invalidate(); });
    await settle(page);
    await page.evaluate(() => { const c = window.__card; c.wtDayOpen(c.week(new Date()).cols[0].ts, new Date()); });
    await page.waitForTimeout(2600);
    const times = await page.evaluate(() => { const c = window.__card, root = c.shadowRoot || c.root; return [...root.querySelectorAll('.sheet .wdy .sunf b')].map(b => b.textContent); });
    assert.equal(times.length, 2, JSON.stringify(times));
    for (const t of times) assert.match(t, /^\d\d:\d\d$/, JSON.stringify(times));
  } finally { await page.context().close(); }
});
