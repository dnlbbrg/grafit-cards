// The event sheet keeps the same air between its last row and the close button as between the
// header and its first row, so the button never looks glued to the table. Real browser, the edges the user sees.
// Run: node --test tests/sheet-event-spacing-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

// the shape evOpen builds: glyph, title, calendar as caption, date, time and status rows, the close button as html
const event = text => ({ id: 'ev', glyph: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/></svg>', title: 'Basteltag', cap: 'Familie',
  rows: [{ text: 'Datum', fig: 'Donnerstag, 26. November' }, { text: 'Zeit', fig: '08:00 bis 14:00' }, { text: 'Status', fig: 'Läuft gerade', dot: true }],
  html: `${text ? `<p class="ev-txt">${text}</p>` : ''}<button type="button" class="sh-btn" data-a="sheet-close">Schließen</button>` });

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-sheetw28-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function gaps(theme, w, model) {
  const target = { key: `sh28-${theme}-${w}`, id: 'sh', host: 'ha', screen: 'ha', theme, w, h: 900, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: theme === 'dark' ? 'grafit-dark' : 'grafit', phase: 'day', key: target.key });
    await settle(page);
    await page.evaluate(m => window.__card.open(m), model);
    await page.waitForTimeout(600);
    return await page.evaluate(() => {
      const sh = window.__card.shadowRoot.querySelector('.sheet'), b = e => e.getBoundingClientRect();
      // the ink that is seen: the tile and title block of the head, the label text of the first and the last row
      const head = Math.max(b(sh.querySelector('.sh-tile')).bottom, b(sh.querySelector('.sh-tx')).bottom);
      const rows = [...sh.querySelectorAll('.sh-row .sh-text')], btn = b(sh.querySelector('.sh-btn'));
      const before = sh.querySelector('.sh-btn').previousElementSibling;
      return { top: b(rows[0]).top - head, foot: btn.top - b(before.classList.contains('ev-txt') ? before : rows[rows.length - 1]).bottom };
    });
  } finally { await page.context().close(); }
}

for (const [theme, w] of [['light', 390], ['dark', 390], ['light', 1000], ['dark', 1000]]) {
  test(`the close button sits as far below the last row as the first row sits below the header (${theme}, ${w} px)`, async () => {
    const r = await gaps(theme, w, event(''));
    assert.ok(Math.abs(r.foot - r.top) <= 2, `head to first row ${r.top.toFixed(1)} px, last row to button ${r.foot.toFixed(1)} px`);
  });
}

test('with a description between the rows and the button the button keeps the same air below the text', async () => {
  const r = await gaps('light', 1000, event('Bitte Kleber und Scheren mitbringen.'));
  assert.ok(Math.abs(r.foot - r.top) <= 2, `head to first row ${r.top.toFixed(1)} px, text to button ${r.foot.toFixed(1)} px`);
});
