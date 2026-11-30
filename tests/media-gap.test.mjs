// The media card's left column never holds a hole: the volume slider and the step keys stay together,
// extra height goes below the last block. Run: node --test tests/media-gap.test.mjs (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-mediagap-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// 1024 and 1440 on a desktop, then the two wall sizes (screens.mjs wall-169): the sections shell stands in for the wall page
// (the media card mounts through the same harness; a blank wall page cannot take the demo switch)
for (const [w, theme] of [[1024, 'dark'], [1440, 'light'], [1424, 'dark'], [1920, 'dark']]) {
  test(`media card at ${w} px ${theme}: no gap inside the left column above 24 px next to a long player list`, async () => {
    const target = { key: `media-gap-${w}`, id: 'media-wide', host: 'ha', screen: 'ha', theme, w, h: 900, columns: 1, sidebar: 'collapsed' };
    const c = { household: 'family', target, palette: 'grafit', phase: 'day', grid: { columns: 12, rows: 0 }, card: { tag: 'grafit-media' }, key: target.key };
    const page = await openPage(browser, target, bundle);
    try {
      await mount(page, c);
      await settle(page);
      // nine more players, all listed: the right column is far taller than the left one needs to be
      const m = await page.evaluate(async () => {
        const e = window.__card, ids = e.players().map(p => p.id);
        for (let i = 1; i <= 9; i++) { e._demo.put(`media_player.extra_${i}`, 'idle', { friendly_name: `Extra ${i}`, volume_level: 0.3, supported_features: 152461 }); ids.push(`media_player.extra_${i}`) }
        e._demo.snapshot(); e.hass = e._demo.api;
        e.setConfig({ type: 'custom:grafit-media', palette: 'grafit', players: ids });
        e._plAll = true; e.invalidate();
        await new Promise(r => setTimeout(r, 600));
        const root = e.root, box = x => x.getBoundingClientRect();
        const pcol = root.querySelector('.pcol'), left = ['.np', '.vcol', '.vcol .hd', '.vol', '.both'].map(s => root.querySelector(s));
        return { two: !!pcol && !left.includes(null) && box(pcol).left > box(left[0]).left + 100, rects: left.map(x => { const r = box(x); return { t: r.top, b: r.bottom } }), pcolH: pcol ? box(pcol).height : 0 };
      });
      assert.ok(m.two, 'two columns at this width');
      assert.ok(m.pcolH > 600, `the player list is tall (${m.pcolH} px)`);
      // now playing to the volume block, its head, head to the slider row, slider row to the step keys
      for (const i of [1, 2, 3, 4]) assert.ok(m.rects[i].t - m.rects[i - 1].b <= 24, `gap ${i}: ${m.rects[i].t - m.rects[i - 1].b} px`);
    } finally { await page.context().close(); }
  });
}
