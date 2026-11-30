// The weather view's section heads ("Nächste 24 Stunden" with its status, "Die nächsten Tage" with its range) keep the
// right-hand part on the title line, right-aligned, in sentence style. Phone 390 and 320.
// Run: node --test tests/wetter-section-heads-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-w44wx-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const HA = (w, h) => ({ key: `wx44-${w}`, id: 'wx44', host: 'ha', screen: 'ha', theme: 'light', w, h, columns: 1, sections: 1, sidebar: 'none' });

for (const w of [390, 320]) {
  test(`weather heads at ${w}: the status and the range stay on the title line, right-aligned, sentence style`, async () => {
    const target = HA(w, 844);
    const page = await openPage(browser, target, bundle, { time: '2026-11-24T10:30:00+01:00' });
    try {
      await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
      await page.evaluate(() => { const c = window.__card; c.view = 'wetter'; c.invalidate(); });
      await settle(page);
      await page.waitForTimeout(1500);
      const m = await page.evaluate(() => {
        const c = window.__card, root = c.shadowRoot || c.root, r = e => e.getBoundingClientRect();
        return ['.b-day', '.b-week'].map(sel => {
          const hd = root.querySelector(`.v-wetter ${sel} .hd`), caps = [...hd.querySelectorAll(':scope > .cap')], a = caps[0], b = caps[caps.length - 1];
          return { sel, n: caps.length, sameLine: r(b).top < r(a).bottom, fits: a.scrollWidth + b.scrollWidth + 12 <= r(hd).width, rightGap: r(hd).right - r(b).right, tt: getComputedStyle(b).textTransform, text: b.textContent };
        });
      });
      for (const h of m) {
        assert.equal(h.n, 2, `${h.sel} has title and status`);
        assert.ok(h.sameLine || !h.fits, `${h.sel} status "${h.text}" wrapped below the title although both fit one line`);
        assert.ok(Math.abs(h.rightGap) <= 1, `${h.sel} status is ${h.rightGap} px from the right edge`);
        assert.equal(h.tt, 'none', `${h.sel} status is in caps`);
      }
    } finally { await page.context().close(); }
  });
}
