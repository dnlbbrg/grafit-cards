// A sheet header whose title wraps keeps the icon tile and the close button at the top of the
// title, a title longer than three lines clamps with an ellipsis and the full text shows in the body.
// Run: node --test tests/sheet-title-wrap-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

const GLYPH = '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/></svg>';
const LONG = 'Heizungswartung und Fußbodenheizung samt Heizkreisverteiler (BV 91066) mit Prüfung aller Stellantriebe, Spülung der Leitungen, Entlüftung und Einstellung der Regelung für das ganze Haus';
const model = title => ({ id: 'ev', glyph: GLYPH, title, cap: 'Privat', rows: [{ text: 'Datum', fig: 'Donnerstag, 26. November' }] });

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-sheetw31-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function head(w, title) {
  const target = { key: `sh31-${w}`, id: 'sh', host: 'ha', screen: 'ha', theme: 'light', w, h: 900, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
    await settle(page);
    await page.evaluate(m => window.__card.open(m), model(title));
    await page.waitForTimeout(600);
    return await page.evaluate(() => {
      const sh = window.__card.shadowRoot.querySelector('.sheet'), b = s => sh.querySelector(s).getBoundingClientRect();
      const h2 = sh.querySelector('h2'), lh = parseFloat(getComputedStyle(h2).lineHeight), full = sh.querySelector('.sh-full');
      return { tile: b('.sh-tile').top, title: b('h2').top, x: b('.sh-x svg').top, lines: Math.round(b('h2').height / lh),
        full: full ? full.textContent : null, clamped: h2.scrollHeight > h2.clientHeight + 1, ellipsis: getComputedStyle(h2).textOverflow };
    });
  } finally { await page.context().close(); }
}

for (const w of [390, 1000]) {
  test(`a wrapping title keeps tile and close button at the top of the first line (${w} px)`, async () => {
    const r = await head(w, w < 600 ? 'Heizungswartung und Fußbodenheizung (BV 91066)' : 'Heizungswartung und Fußbodenheizung samt Heizkreisverteiler (BV 91066)');
    assert.ok(r.lines >= 2, `title has ${r.lines} lines`);
    assert.ok(Math.abs(r.tile - r.title) <= 2, `tile top ${r.tile} vs title top ${r.title}`);
    assert.ok(Math.abs(r.x - r.title) <= 14, `close icon top ${r.x} vs title top ${r.title}`);
    assert.equal(r.full, null, 'a title that fits is not repeated in the body');
  });
  test(`a title over three lines clamps and the body shows it in full (${w} px)`, async () => {
    const r = await head(w, LONG);
    assert.equal(r.lines, 3);
    assert.ok(r.clamped);
    assert.equal(r.full, LONG);
    assert.ok(Math.abs(r.tile - r.title) <= 2);
  });
}
