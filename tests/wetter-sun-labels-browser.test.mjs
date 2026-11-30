// Weather view in a real browser: the sunrise and sunset labels of the 24 hour chart stay inside it, the next days head
// keeps its chevron after the last word of the caption, and the day sheet's paging row sits on the sheet surface.
// Run: node --test tests/wetter-sun-labels-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-wx27-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function open(w, h, time, theme = 'light', palette = 'grafit') {
  const target = { key: `wx27-${w}`, id: 'wx', host: 'ha', screen: 'ha', theme, w, h, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle, { time });
  await mount(page, { household: 'family', target, palette, phase: 'day', key: target.key });
  await page.evaluate(() => { const c = window.__card; c.view = 'wetter'; c.invalidate(); });
  await settle(page);
  await page.waitForTimeout(1200);
  return page;
}

for (const w of [375, 390]) {
  test(`${w} px: every sunrise and sunset label lies inside the chart at any clock time`, async () => {
    for (const hour of [4, 5, 6, 7, 8, 9, 15, 16, 17]) {
      const page = await open(w, 844, `2026-11-24T${String(hour).padStart(2, '0')}:20:00+01:00`);
      try {
        const out = await page.evaluate(() => {
          const root = window.__card.shadowRoot, p = root.querySelector('.b-day .plot').getBoundingClientRect();
          return [...root.querySelectorAll('.b-day .sl')].map(e => { const r = e.getBoundingClientRect(); return { l: r.left - p.left, r: p.right - r.right, text: e.textContent }; });
        });
        for (const l of out) assert.ok(l.l >= 0 && l.r >= 0, `${hour}:20 label "${l.text}" sticks out (${l.l.toFixed(1)} left, ${l.r.toFixed(1)} right)`);
      } finally { await page.context().close(); }
    }
  });
}

test('phone: the chevron of the next days head follows the last word, the range moves under the caption', async () => {
  const page = await open(390, 844, '2026-11-24T12:00:00+01:00', 'dark');
  try {
    const m = await page.evaluate(() => {
      const root = window.__card.shadowRoot, hd = root.querySelector('.b-week .hd'), cap = hd.firstElementChild;
      const g = document.createRange(); g.selectNodeContents(cap);
      const rects = [...g.getClientRects()], last = rects[rects.length - 1], c = cap.getBoundingClientRect(), range = hd.lastElementChild.getBoundingClientRect();
      return { lines: new Set(rects.map(r => Math.round(r.top))).size, after: c.right - last.right, rangeBelow: range.top >= c.bottom - 2, rangeBeside: range.left >= c.right };
    });
    assert.equal(m.lines, 1, 'the caption keeps one line');
    assert.ok(m.after < 26, `the chevron is ${m.after} px after the last word, not at the far end of the row`);
    assert.ok(m.rangeBelow || m.rangeBeside, 'the range sits beside or under the caption');
  } finally { await page.context().close(); }
});

test('dark day sheet: the paging row has no surface of its own', async () => {
  const page = await open(390, 844, '2026-11-24T12:00:00+01:00', 'dark');
  try {
    await page.evaluate(() => { const c = window.__card; c.wtDayOpen(c.week(new Date()).cols[1].ts); });
    await page.waitForTimeout(1200);
    const bg = await page.evaluate(() => { const r = window.__card.shadowRoot, f = e => getComputedStyle(e).backgroundColor; return { sheet: f(r.querySelector('.sheet')), row: f(r.querySelector('.sheet .wdn')) }; });
    assert.ok(bg.row === bg.sheet || bg.row === 'rgba(0, 0, 0, 0)', `row ${bg.row} on sheet ${bg.sheet}`);
  } finally { await page.context().close(); }
});
