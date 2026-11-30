// Nothing the card draws (weather particles, toasts, overlays) paints above an open sheet. The card has no particle
// layer of its own; this guards the stacking so any layer added later has to live under the sheet scrim.
// Run: node --test tests/wetter-layers-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-wlay-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

for (const [w, h, theme] of [[390, 844, 'dark'], [1440, 900, 'light']]) {
  test(`open weather sheet at ${w}x${h} ${theme}: the sheet is the topmost thing at its text, no layer is above the scrim`, async () => {
    const target = { key: `wlay-${w}-${theme}`, id: 'wlay', host: 'ha', screen: 'ha', theme, w, h, columns: 1, sections: 1, sidebar: 'none' };
    const page = await openPage(browser, target, bundle);
    try {
      await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
      await settle(page);
      await page.evaluate(() => { const c = window.__card; c.wtDayOpen(c.week(new Date()).cols[0].ts); });
      await page.waitForTimeout(1200);
      const r = await page.evaluate(() => {
        const root = window.__card.shadowRoot, scrim = root.querySelector('.sheet-scrim');
        const title = root.querySelector('.sheet .sh-title, .sheet h2, .sheet .sh-head') || root.querySelector('.sheet');
        const b = title.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
        const hit = root.elementFromPoint(x, y);
        // every positioned layer of the card outside the scrim must stack below it
        const z = e => { const v = parseInt(getComputedStyle(e).zIndex, 10); return Number.isNaN(v) ? 0 : v; };
        const sz = z(scrim);
        const above = [...root.querySelectorAll('*')].filter(e => !scrim.contains(e) && e !== scrim && getComputedStyle(e).position !== 'static' && z(e) >= sz && getComputedStyle(e).display !== 'none')
          .map(e => e.className && e.className.baseVal === undefined ? e.className : e.tagName);
        return { inSheet: !!(hit && hit.closest('.sheet')), hit: hit && hit.tagName + '.' + hit.className, above, sz, fixed: getComputedStyle(scrim).position };
      });
      assert.equal(r.fixed, 'fixed');
      assert.ok(r.inSheet, `elementFromPoint at the sheet text is ${r.hit}, not the sheet`);
      assert.ok(r.sz > 30, `the scrim z-index ${r.sz} is above the toast layer`);
      assert.deepEqual(r.above, [], 'no card layer stacks at or above the scrim');
    } finally { await page.context().close(); }
  });
}
