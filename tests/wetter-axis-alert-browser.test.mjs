// (1) the day sheet axis of today keeps at least two hour labels besides "Jetzt" late in the afternoon and in the
// morning, no overlap, the Jetzt gap kept; (2) the weather view with one alert: the Hinweise block ends at its content.
// Run: node --test tests/wetter-axis-alert-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-w45wx-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const HA = (w, h) => ({ key: `wx45-${w}`, id: `ha${w}`, host: 'ha', screen: 'ha', theme: 'dark', w, h, columns: 1, sections: 1, sidebar: 'none' });
const WALL = (w, h) => ({ key: `wx45-wall${w}`, id: `wall${w}`, host: 'wall', screen: 'wall', theme: 'dark', w, h });
const TIMES = ['2026-11-24T18:10:00+01:00', '2026-11-24T16:20:00+01:00', '2026-11-24T09:30:00+01:00'];

for (const [name, target] of [['390', HA(390, 844)], ['wall 1280x800', WALL(1280, 800)]]) for (const NOW of TIMES) {
  test(`day sheet axis at ${name}, ${NOW.slice(11, 16)}: two hour labels besides Jetzt, no overlap, Jetzt gap kept`, async () => {
    const page = await openPage(browser, target, bundle, { time: NOW });
    try {
      await mount(page, { household: 'family', target, palette: 'grafit-dark', phase: 'day', key: target.key });
      await page.evaluate(() => { const c = window.__card; c.view = 'wetter'; c.invalidate(); });
      await settle(page);
      await page.evaluate(() => { const c = window.__card; c.wtDayOpen(c.week(new Date()).cols[0].ts, new Date()); });
      await page.waitForTimeout(2600);
      const m = await page.evaluate(() => {
        const c = window.__card, root = c.shadowRoot || c.root;
        return [...root.querySelectorAll('.sheet .wdy svg.wdc text.hl')].map(e => { const b = e.getBoundingClientRect(); return { now: e.classList.contains('nt'), t: e.textContent, left: b.left, right: b.right }; }).sort((a, b) => a.left - b.left);
      });
      assert.ok(m.filter(l => !l.now).length >= 2, `labels: ${JSON.stringify(m)}`);
      const gaps = m.slice(1).map((l, i) => ({ g: l.left - m[i].right, withNow: l.now || m[i].now }));
      assert.ok(gaps.every(g => g.g > 0), `overlap: ${JSON.stringify(gaps)}`);
      const regular = gaps.filter(g => !g.withNow).map(g => g.g), near = gaps.filter(g => g.withNow).map(g => g.g);
      // evening (a 4 to 6 hour window): two hour labels beat a full step of air, Jetzt keeps three quarters of the regular gap
      const floor = NOW.includes('T18:') ? Math.min(...regular) * 0.75 : Math.min(...regular) - 2;
      if (regular.length) assert.ok(Math.min(...near) >= floor, `Jetzt gap ${Math.min(...near).toFixed(1)} vs regular ${Math.min(...regular).toFixed(1)}`);
    } finally { await page.context().close(); }
  });
}

for (const [name, target] of [['1440', HA(1440, 900)], ['wall 1280x800', WALL(1280, 800)]]) {
  test(`weather view at ${name} with one alert: the Hinweise block ends at its last row`, async () => {
    const page = await openPage(browser, target, bundle, { time: '2026-11-24T14:00:00+01:00' });
    try {
      await mount(page, { household: 'family', target, palette: 'grafit-dark', phase: 'day', key: target.key });
      await page.evaluate(() => { const c = window.__card; c.view = 'wetter'; c.invalidate(); });
      await settle(page);
      await page.waitForTimeout(2500);
      const m = await page.evaluate(() => {
        const root = window.__card.shadowRoot || window.__card.root, blk = root.querySelector('.b-notes'), rows = [...blk.querySelectorAll('.nr')];
        return { n: rows.length, blockBottom: blk.getBoundingClientRect().bottom, last: Math.max(...rows.map(r => r.getBoundingClientRect().bottom)), week: root.querySelector('.b-week').getBoundingClientRect().height };
      });
      assert.equal(m.n, 1, 'one alert row');
      assert.ok(m.week > 200, 'the forecast column is the taller one');
      assert.ok(m.blockBottom - m.last <= 24, `the block extends ${(m.blockBottom - m.last).toFixed(0)} px below its last row`);
    } finally { await page.context().close(); }
  });
}
