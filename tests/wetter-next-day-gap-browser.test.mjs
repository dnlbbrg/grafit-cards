// The gap from the chart's hour labels to the next-day key is one value at every size: 32 px (+-4)
// at 390, 1440 and the wall (1280x800 and 1920x1080), measured with the sheet body scrolled to its end.
// Run: node --test tests/wetter-next-day-gap-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-w38wx-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const HA = (w, h) => ({ key: `wx38-${w}`, id: 'wx38', host: 'ha', screen: 'ha', theme: 'light', w, h, columns: 1, sections: 1, sidebar: 'none' });
const WALL = (w, h) => ({ key: `wx38-wall${w}`, id: `wall${w}`, host: 'wall', screen: 'wall', theme: 'dark', w, h });
const CASES = [['390', HA(390, 844)], ['1440', HA(1440, 900)], ['wall 1280x800', WALL(1280, 800)], ['wall 1920x1080', WALL(1920, 1080)]];

for (const [name, target] of CASES) {
  test(`day sheet at ${name}: the key sits 32 px (+-4) under the hour labels`, async () => {
    const page = await openPage(browser, target, bundle);
    try {
      await mount(page, { household: 'family', target, palette: target.host === 'wall' ? 'grafit-dark' : 'grafit', phase: 'day', key: target.key });
      await page.evaluate(() => { const c = window.__card; c.view = 'wetter'; c.invalidate(); });
      await settle(page);
      await page.evaluate(() => { const c = window.__card; c.wtDayOpen(c.week(new Date()).cols[0].ts); });
      await page.waitForTimeout(2600);
      const m = await page.evaluate(() => {
        const c = window.__card, root = c.shadowRoot || c.root, r = e => e.getBoundingClientRect();
        const body = root.querySelector('.sheet .sh-body'); body.scrollTop = body.scrollHeight;
        const labels = [...root.querySelectorAll('.sheet .wdy svg.wdc text.hl')];
        return { key: r(root.querySelector('.sheet .wdb')).top, labelBottom: Math.max(...labels.map(l => r(l).bottom)) };
      });
      const gap = m.key - m.labelBottom;
      assert.ok(Math.abs(gap - 32) <= 4, `gap ${gap} px, want 32 +-4`);
    } finally { await page.context().close(); }
  });
}
