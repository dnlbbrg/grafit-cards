// A paused player without a track shows one calm line on the left. Its first text line starts on the same y as the
// right column's PLAYER heading (+-2 px) at desktop and wall width. Run: node --test tests/media-bare-head.test.mjs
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-mediabare-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

for (const [name, w, h] of [['desktop', 1440, 900], ['wall', 1280, 800]]) {
  test(`bare paused media card at ${name}: left line and PLAYER heading start on one y`, async () => {
    const target = { key: `media-bare-${name}`, id: 'media-wide', host: 'ha', screen: 'ha', theme: 'dark', w, h, columns: 1, sidebar: 'collapsed' };
    const c = { household: 'family', target, palette: 'grafit', phase: 'day', grid: { columns: 12, rows: 0 }, card: { tag: 'grafit-media' }, key: target.key };
    const page = await openPage(browser, target, bundle);
    try {
      await mount(page, c);
      await settle(page);
      const m = await page.evaluate(async () => {
        const e = window.__card, ids = e.players().map(p => p.id);
        for (const id of ids) e._demo.put(id, 'paused', { friendly_name: id, source: 'Queue', volume_level: 0.3, supported_features: 152461 });
        e._demo.snapshot(); e.hass = e._demo.api;
        e.setConfig({ type: 'custom:grafit-media', palette: 'grafit', players: ids });
        e.invalidate();
        await new Promise(r => setTimeout(r, 800));
        const root = e.root, line = el => { const r = document.createRange(); r.selectNodeContents(el); return r.getClientRects()[0].top };
        const l = root.querySelector('.np .calm'), r = root.querySelector('.pcol .hd .cap');
        return { calm: !!l, lt: l && line(l), rt: r && line(r) };
      });
      assert.ok(m.calm, 'the bare calm line renders');
      assert.ok(Math.abs(m.lt - m.rt) <= 2, `left line at ${m.lt}, PLAYER at ${m.rt}`);
    } finally { await page.context().close(); }
  });
}
