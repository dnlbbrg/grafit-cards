// In the day sheet chart the "Jetzt" label and the hour label next to it keep the regular label gap (minus 2 px), no overlap.
// Run: node --test tests/wetter-jetzt-gap-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-w44ax-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const WALL = (w, h) => ({ key: `wx44ax-${w}`, id: `wall${w}`, host: 'wall', screen: 'wall', theme: 'dark', w, h });
const TIMES = ['2026-11-24T08:10:00+01:00', '2026-11-24T10:30:00+01:00', '2026-11-24T14:50:00+01:00', '2026-11-24T15:05:00+01:00', '2026-11-24T15:30:00+01:00'];

for (const [w, h] of [[1280, 800], [1920, 1080]]) for (const NOW of TIMES) {
  test(`day sheet axis at wall ${w}x${h}, ${NOW.slice(11, 16)}: Jetzt keeps the regular gap to its neighbour`, async () => {
    const target = WALL(w, h);
    const page = await openPage(browser, target, bundle, { time: NOW });
    try {
      await mount(page, { household: 'family', target, palette: 'grafit-dark', phase: 'day', key: target.key });
      await page.evaluate(() => { const c = window.__card; c.view = 'wetter'; c.invalidate(); });
      await settle(page);
      await page.evaluate(() => { const c = window.__card; c.wtDayOpen(c.week(new Date()).cols[0].ts, new Date()); });
      await page.waitForTimeout(2600);
      const m = await page.evaluate(() => {
        const c = window.__card, root = c.shadowRoot || c.root;
        const labs = [...root.querySelectorAll('.sheet .wdy svg.wdc text.hl')].map(e => ({ now: e.classList.contains('nt'), b: e.getBoundingClientRect() })).sort((a, b) => a.b.left - b.b.left);
        return labs.map(l => ({ now: l.now, left: l.b.left, right: l.b.right }));
      });
      assert.ok(m.some(l => l.now) && m.length >= 2, `labels: ${JSON.stringify(m)}`);
      const gaps = m.slice(1).map((l, i) => ({ g: l.left - m[i].right, withNow: l.now || m[i].now }));
      const regular = gaps.filter(g => !g.withNow).map(g => g.g);
      const near = gaps.filter(g => g.withNow).map(g => g.g);
      assert.ok(near.every(g => g > 0), `overlap: ${JSON.stringify(gaps)}`);
      if (regular.length) assert.ok(Math.min(...near) >= Math.min(...regular) - 2, `Jetzt gap ${Math.min(...near).toFixed(1)} vs regular ${Math.min(...regular).toFixed(1)}`);
    } finally { await page.context().close(); }
  });
}
