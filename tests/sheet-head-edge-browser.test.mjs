// The head tile and the word buttons have one even hairline edge (no raised bottom), a word with an icon
// shows icon and text side by side. Real browser.
// Run: node --test tests/sheet-head-edge-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-sheetw24-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const model = {
  id: 'x.y', title: 'Garagentor', cap: 'Zu', moreInfo: null, glyph: '<svg viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>', lead: [],
  words: [{ label: 'Steuerung', action: 'noop', actions: true, options: [
    { value: 'open', text: 'Auf', glyph: 'arrow-up', showText: true, on: true },
    { value: 'close', text: 'Zu', glyph: 'arrow-down', showText: true, on: false, disabled: true }] },
  { label: 'Schalter', action: 'noop', options: [{ value: 'a', text: 'An', on: false }, { value: 'b', text: 'Aus', on: true }] }],
};

for (const theme of ['light', 'dark']) {
  test(`sheet edges are even and icon words show the icon above a whole word (${theme})`, async () => {
    const target = { key: `sh24-${theme}`, id: 'sh', host: 'ha', screen: 'ha', theme, w: 390, h: 844, columns: 1, sections: 1, sidebar: 'none' };
    const page = await openPage(browser, target, bundle);
    try {
      await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
      await settle(page);
      await page.evaluate(m => window.__card.open(m), model);
      await page.waitForTimeout(600);
      const r = await page.evaluate(() => {
        const root = window.__card.shadowRoot, cs = e => getComputedStyle(e), edge = e => [cs(e).borderTopWidth, cs(e).borderBottomWidth];
        const w = root.querySelector('.sheet .word.wi'), svg = w.querySelector('svg').getBoundingClientRect(), sp = w.querySelector('span').getBoundingClientRect();
        return { tile: edge(root.querySelector('.sheet .sh-tile')), words: [...root.querySelectorAll('.sheet .word')].map(edge),
          above: svg.bottom <= sp.top + 1 && Math.abs((svg.left + svg.right) / 2 - (sp.left + sp.right) / 2) < 6, svgW: svg.width };
      });
      assert.deepEqual(r.tile, ['1px', '1px'], 'the head tile is flat');
      for (const e of r.words) assert.deepEqual(e, ['1px', '1px'], 'a word button is flat');
      assert.ok(r.above && r.svgW > 16, 'icon above the text, centred');
    } finally { await page.context().close(); }
  });
}
