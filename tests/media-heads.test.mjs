// The two column heads of the wide media card share one top line: the player list has no hairline above it and its head
// sits where the now playing head sits. Run: node --test tests/media-heads.test.mjs (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-mediaheads-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

for (const [w, theme] of [[1440, 'dark'], [1024, 'light']]) {
  test(`media card at ${w} px ${theme}: both column heads share one top line, no rule above the player list`, async () => {
    const target = { key: `media-heads-${w}`, id: 'media-wide', host: 'ha', screen: 'ha', theme, w, h: 900, columns: 1, sidebar: 'collapsed' };
    const c = { household: 'family', target, palette: 'grafit', phase: 'day', grid: { columns: 12, rows: 0 }, card: { tag: 'grafit-media' }, key: target.key };
    const page = await openPage(browser, target, bundle);
    try {
      await mount(page, c);
      await settle(page);
      const m = await page.evaluate(() => {
        const root = window.__card.root, box = x => x.getBoundingClientRect(), pcol = root.querySelector('.pcol');
        const l = root.querySelector('.np .hd .cap'), r = pcol && pcol.querySelector('.hd .cap');
        return { two: !!r && box(r).left > box(l).left + 100, lt: box(l).top, rt: r ? box(r).top : 0, rule: pcol ? getComputedStyle(pcol).borderTopWidth : '', pad: pcol ? getComputedStyle(pcol).paddingTop : '' };
      });
      assert.ok(m.two, 'two columns with a player list');
      assert.equal(m.rule, '0px');
      assert.equal(m.pad, '0px');
      assert.ok(Math.abs(m.lt - m.rt) <= 1, `heads at ${m.lt} and ${m.rt}`);
    } finally { await page.context().close(); }
  });
}
