// The row dividers of a sheet are as visible in dark as in light: the contrast of the divider to the
// sheet surface in the dark palettes stays within 0.3 of the light ratio.
// Run: node --test tests/sheet-divider-contrast-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

const GLYPH = '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/></svg>';
const model = { id: 'ev', glyph: GLYPH, title: 'Dentist', cap: 'Privat', rows: [
  { text: 'Datum', fig: 'Thursday' }, { text: 'Zeit', fig: '09:00' }, { text: 'Status', fig: 'Open' }, { text: 'Ort', fig: 'Town' }] };

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-sheetw35-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// the contrast ratio of the second row's top rule to the sheet surface, as the browser paints them
async function ratio(theme, palette) {
  const target = { key: `sh35-${theme}`, id: 'sh', host: 'ha', screen: 'ha', theme, w: 390, h: 900, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette, phase: 'day', key: target.key });
    await settle(page);
    await page.evaluate(m => window.__card.open(m), model);
    await page.waitForTimeout(600);
    return await page.evaluate(() => {
      const sh = window.__card.shadowRoot.querySelector('.sheet');
      const px = css => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = '#000'; c.fillStyle = css; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
      const lum = ([r, g, b]) => { const f = v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
      const rule = getComputedStyle(sh.querySelectorAll('.sh-row')[1]).borderTopColor, surface = getComputedStyle(sh).backgroundColor;
      const [a, b] = [lum(px(rule)), lum(px(surface))].sort((x, y) => y - x);
      return { rule, surface, ratio: (a + .05) / (b + .05), pal: sh.closest('.screen').dataset.palette };
    });
  } finally { await page.context().close(); }
}

test('sheet row dividers are as visible in dark as in light', async () => {
  const light = await ratio('light', 'grafit'), dark = await ratio('dark', 'grafit');
  console.log(JSON.stringify({ light, dark }));
  assert.ok(light.ratio > 1.2, `light divider ${light.ratio}`);
  assert.ok(Math.abs(light.ratio - dark.ratio) <= 0.3, `light ${light.ratio.toFixed(2)} (${light.pal}) vs dark ${dark.ratio.toFixed(2)} (${dark.pal})`);
});
