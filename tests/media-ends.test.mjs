// The two-column media card ends both columns on one line: no dead block above 24 px under either column, with 12 players.
// Run: node --test tests/media-ends.test.mjs (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-mediaends-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

for (const [w, theme] of [[1440, 'light'], [1424, 'dark'], [1920, 'dark'], [1100, 'dark'], [700,'dark'],[900,'light']]) {
  test(`media card at ${w} px ${theme}: both columns end on one line with 12 players`, async () => {
    const target = { key: `media-ends-${w}`, id: 'media-wide', host: 'ha', screen: 'ha', theme, w, h: 900, columns: 1, sidebar: 'collapsed' };
    const c = { household: 'estate', target, palette: 'grafit', phase: 'day', grid: { columns: 12, rows: 0 }, card: { tag: 'grafit-media' }, key: target.key };
    const page = await openPage(browser, target, bundle);
    try {
      await mount(page, c);
      await settle(page);
      const m = await page.evaluate(async () => {
        const e = window.__card, ids = e.players().map(p => p.id);
        for (let i = 1; ids.length < 12; i++) { e._demo.put(`media_player.extra_${i}`, 'idle', { friendly_name: `Extra ${i}`, volume_level: 0.3, supported_features: 152461 }); ids.push(`media_player.extra_${i}`) }
        e._demo.snapshot(); e.hass = e._demo.api;
        e.setConfig({ type: 'custom:grafit-media', palette: 'grafit', players: ids });
        e.invalidate();
        await new Promise(r => setTimeout(r, 800));
        const root = e.root, box = x => x.getBoundingClientRect();
        const pcol = root.querySelector('.pcol'), both = root.querySelector('.both'), mu = root.querySelector('.mu');
        const left = [...root.querySelectorAll('.mu > section > *')].filter(x => !x.classList.contains('pcol') && box(x).left < box(pcol).left - 50 || x === both);
        const leftEnd = Math.max(...[...root.querySelectorAll('.np,.vcol,.mu > section:nth-child(2) > *')].filter(x => box(x).right <= box(pcol).left + 1).map(x => box(x).bottom));
        const rows = [...pcol.querySelectorAll('.pl > *')], rightEnd = Math.max(...rows.map(x => box(x).bottom));
        return { two: box(pcol).left > box(both).left + 100, leftEnd, rightEnd, muEnd: box(mu).bottom, n: rows.length };
      });
      assert.ok(m.two, 'two columns at this width');
      assert.ok(Math.abs(m.leftEnd - m.rightEnd) <= 24, `left ends ${m.leftEnd}, right ends ${m.rightEnd} (${m.n} rows)`);
    } finally { await page.context().close(); }
  });
}
