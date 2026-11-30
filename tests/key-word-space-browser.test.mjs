// A key name keeps the font's normal word space (Archivo regular, wdth 100) at every fit step: the narrower width axis and the
// semibold weight of a key name shrink the space glyph with them, so "Kamera Einfahrt" read almost as one word.
// Run: node --test tests/key-word-space-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'key-word-space-')), 'grafit-card.js');
  execFileSync('python3', ['tools/build-card.py', '--out', bundle, '--code-gzip-kb', '999'], { cwd: ROOT, stdio: 'pipe' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// the real key the room card builds, renamed; measured on one line (the name never wraps while measuring), at each width step
const measure = ([steps, sizes]) => {
  const n = window.__card.screenEl.querySelector('.key .kn');
  n.textContent = 'Kamera Einfahrt';
  n.style.cssText = 'white-space:nowrap;overflow:visible;display:block';
  const t = n.firstChild, rg = (a, b) => { const r = document.createRange(); r.setStart(t, a); r.setEnd(t, b); return r.getBoundingClientRect(); };
  const probe = document.createElement('span');
  probe.style.cssText = `position:absolute;white-space:pre;font:400 16px Archivo;font-variation-settings:"wdth" 100`;
  n.parentElement.appendChild(probe);
  const w = s => { probe.textContent = s; return probe.getBoundingClientRect().width; };
  const out = [];
  for (const fs of sizes) {   // the name at its own size and at the larger wall sizes
    n.style.fontSize = `${fs}px`; probe.style.fontSize = `${fs}px`;
    const space = w('a a') - w('aa');
    for (const wd of steps) { n.style.setProperty('--wd', String(wd)); out.push({ wd, fs, gap: rg(7, 8).left - rg(5, 6).right, space }); }
  }
  probe.remove();
  return out;
};

for (const w of [360, 420, 700, 1100]) {
  test(`the gap between the two words of a key name is the font's space at ${w} px, at every width step`, async () => {
    const target = { id: 'ws', host: 'ha', screen: 'ha', theme: 'light', w, h: 900, dpr: 1, columns: 1, sections: 1, sidebar: 'none', key: `ws-${w}` };
    const page = await openPage(browser, target, bundle);
    await mount(page, { household: 'family', target, palette: 'grafit', card: { tag: 'grafit-room', area: 'living' } });
    await settle(page);
    const r = await page.evaluate(measure, [[100, 92, 84, 76], [14, 16, 19, 24]]);
    await page.context().close();
    for (const m of r) assert.ok(Math.abs(m.gap - m.space) <= 1, `width step ${m.wd}: gap ${m.gap} px, font space ${m.space} px at ${m.fs} px`);
    assert.ok(r[0].space > 2, 'the probe measured a real space');
  });
}
