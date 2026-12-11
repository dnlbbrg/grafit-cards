// A mode button of a sheet keeps its label inside its padding: on a phone the alarm row (Unscharf, Zuhause, Abwesend,
// Nacht) set four columns of 5.5em and "Abwesend" ran into the right border (house round 2026-12-11). Measured on the
// text itself against the content box of its button, in light and dark, on narrow phones up to the desktop.
// Run: node --test tests/sheet-word-fit-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-wordfit-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// the German labels of the longest mode rows the card writes (alarm, climate presets, fan, cover actions)
const ROWS = [
  ['Unscharf', 'Zuhause', 'Abwesend', 'Nacht'],
  ['Unscharf', 'Zuhause', 'Abwesend', 'Nacht', 'Urlaub', 'Eigene'],
  ['Komfort', 'Abwesend', 'Eco', 'Boost', 'Schlafen', 'Aktivität'],
  ['Öffnen', 'Stopp', 'Schließen'],
];

async function open(w, h, theme, on) {
  const target = { key: `wf-${w}-${theme}`, id: 'wf', host: 'ha', screen: 'ha', theme, w, h, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
  await settle(page);
  await page.evaluate(([rows, on]) => {
    window.__card.open({ id: 'x.y', title: 'Alarmanlage', cap: 'Unscharf', rows: [],
      glyph: '<svg viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>',
      words: rows.map((r, i) => ({ label: `Modus ${i}`, action: 'noop', options: r.map(v => ({ value: v, text: v, on: on === 'all' || v === on })) })) });
  }, [ROWS, on]);
  await page.waitForTimeout(600);
  return page;
}

for (const theme of ['light', 'dark']) {
  for (const [w, h] of [[320, 640], [360, 760], [390, 844], [1440, 900]]) {
    for (const on of ['Unscharf', 'all']) {
      test(`every mode label stays inside its button padding at ${w} (${theme}, ${on === 'all' ? 'all selected' : 'one selected'})`, async () => {
        const page = await open(w, h, theme, on);
        try {
          const bad = await page.evaluate(() => {
            const out = [];
            for (const b of window.__card.shadowRoot.querySelectorAll('.sheet .word-g > .word')) {
              const cs = getComputedStyle(b), r = b.getBoundingClientRect();
              const l = r.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft), rt = r.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight);
              const range = document.createRange(); range.selectNodeContents(b);
              for (const q of range.getClientRects()) if (q.left < l - 0.5 || q.right > rt + 0.5) out.push(`${b.textContent} ${Math.round(Math.max(l - q.left, q.right - rt))}px past the padding (button ${Math.round(r.width)}px)`);
            }
            return out;
          });
          assert.deepEqual(bad, []);
        } finally { await page.context().close(); }
      });
    }
  }
}
