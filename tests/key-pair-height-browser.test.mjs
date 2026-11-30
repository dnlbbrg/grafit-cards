// Two half width key tiles side by side in one sections row (the live dashboard behind the editor dialog): a name that wraps to
// several lines in one must not leave its neighbour shorter. Home Assistant gives both cards the same row span, so the cap of
// each key reaches the bottom of its cell and both edges the user sees have the same height.
// Run: node --test tests/key-pair-height-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-keypair-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

for (const [w, rows] of [[300, 2], [340, 2], [400, 2], [500, 2], [340, 0], [400, 0]]) {
  test(`two half width keys at ${w} px, rows ${rows || 'auto'}: a wrapped name leaves both caps one height`, async () => {
    const target = { key: `keypair-${w}-${rows}`, id: 'keypair', host: 'ha', screen: 'ha', theme: 'dark', w: 900, h: 900, columns: 1, sections: 1, sidebar: 'none' };
    const page = await openPage(browser, target, bundle);
    try {
      await mount(page, { household: 'longnames', target, palette: 'grafit', phase: 'day', key: target.key, mix: [
        { tag: 'grafit-key', section: 0, grid: { columns: 6, rows }, conf: { entity: 'lock.cellar_door' } },
        { tag: 'grafit-key', section: 0, grid: { columns: 6, rows }, conf: { entity: 'lawn_mower.garden' } }] });
      await page.evaluate(w => { document.getElementById('view').style.width = `${w}px`; }, w);
      await settle(page);
      const m = await page.evaluate(() => window.__cards.map(e => {
        const r = e.shadowRoot.querySelector('.key[data-a=key]').getBoundingClientRect(), c = e.__cell.getBoundingClientRect();
        return { cap: Math.round(r.height), cell: Math.round(c.height), width: Math.round(r.width), fill: e.hasAttribute('data-fill') };
      }));
      assert.equal(m[0].cap, m[1].cap, `the caps differ in height: ${JSON.stringify(m)}`);
    } finally { await page.context().close(); }
  });
}
