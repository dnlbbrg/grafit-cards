// The Home card's energy "generation" legend never stacks label and value pairs with equal spacing (headless Chromium,
// the built bundle): at desktop width every label stays closer to its own value than to the value above it.
// Run: node --test tests/energy-legend-browser.test.mjs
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-legend-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

for (const id of ['ha-desktop', 'ha-masonry', 'ha-phone', 'wall-p']) {
  test(`${id}: each legend entry reads as one unit, its label is nearer its own value than the previous value`, async () => {
    const c = cases().find(c => c.household === 'longnames' && c.target.id === id && c.target.theme !== 'dark' && c.palette !== 'ha');
    const page = await openPage(browser, c.target, bundle); await mount(page, c); await settle(page);
    try {
      const m = await page.evaluate(() => [...window.__card.root.querySelectorAll('.legend')].map(lg => [...lg.children].map(s => {
        const cap = s.querySelector('.cap').getBoundingClientRect(), b = s.querySelector('b').getBoundingClientRect();
        return { capTop: cap.top, capBottom: cap.bottom, capLeft: cap.left, bTop: b.top, bBottom: b.bottom, bLeft: b.left };
      })));
      assert.ok(m.length, 'the energy footer has a legend');
      for (const entries of m) for (let i = 1; i < entries.length; i++) {
        const e = entries[i], prev = entries[i - 1];
        if (e.capLeft !== prev.capLeft) continue; // side by side columns: no stacking at all
        const own = e.bTop - e.capBottom, above = e.capTop - prev.bBottom;
        assert.ok(own < above - 4, `label to own value ${own} px is not clearly less than value to next label ${above} px`);
      }
    } finally { await page.context().close(); }
  });
}
