// A key card fills the cell Home Assistant gives it from the rows it reports (sweep guard 10), also
// without grid_options of its own; the picker and the editor preview keep the natural height.
// Run: node --test tests/key-fill.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-keyfill-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

for (const [w, entity] of [[120, 'light.guest_bedside'], [250, 'lock.cellar_door'], [330, 'switch.dishwasher'], [700, 'light.guest_bedside']]) {
  test(`key at ${w} px in a 2 row cell: the cap reaches both edges of the 120 px cell`, async () => {
    const target = { key: `keyfill-${w}`, id: 'keyfill', host: 'ha', screen: 'ha', theme: 'light', w: 900, h: 900, columns: 1, sections: 1, sidebar: 'none' };
    const page = await openPage(browser, target, bundle);
    try {
      await mount(page, { household: 'longnames', target, palette: 'grafit', phase: 'day', key: target.key, mix: [{ tag: 'grafit-key', section: 0, conf: { entity } }] });
      await page.evaluate(w => { const e = window.__cards[0]; document.getElementById('view').style.width = `${w}px`; e.__cell.style.gridColumn = '1 / -1'; e.__cell.style.height = '120px'; }, w);
      await settle(page);
      const m = await page.evaluate(() => {
        const e = window.__cards[0], k = e.shadowRoot.querySelector('.key[data-a=key]'), c = e.__cell.getBoundingClientRect(), r = k.getBoundingClientRect();
        const q = x => e.shadowRoot.querySelector(x).getBoundingClientRect();
        return { cell: c.height, key: r.height, gap: c.bottom - r.bottom, top: r.top - c.top, glyphTop: q('.kg').top - r.top, stateBottom: r.bottom - q('.ks').bottom };
      });
      assert.ok(Math.abs(m.cell - 120) < 1, JSON.stringify(m));
      assert.ok(m.gap < 1.5 && m.gap > -1.5 && Math.abs(m.top) < 1.5, `the key leaves a gap in its cell: ${JSON.stringify(m)}`);
      assert.ok(m.glyphTop < 12 && m.stateBottom < 12, `glyph at the top, state at the bottom: ${JSON.stringify(m)}`);
    } finally { await page.context().close(); }
  });
}
