// Weather view in a real browser: the "Draußen" metrics grid has equal column tracks, a real gutter between the columns
// (at least 24 px at wall and desktop, never under 16 px), no text past its track and a right edge that never passes the
// content edge of the column (the "Gefühlt" line). Three columns that do not fit with that gutter become two.
// Run: node --test tests/wetter-metrics-grid-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-wx31-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const TIME = '2026-11-24T12:20:00+01:00';
async function open(w, h, wall, theme = 'dark') {
  const target = wall ? { key: `wx31-wall-${w}`, id: 'wall', host: 'wall', screen: 'wall', theme, w, h }
    : { key: `wx31-${w}`, id: 'wx', host: 'ha', screen: 'ha', theme, w, h, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle, { time: TIME });
  await mount(page, { household: 'family', target, palette: wall ? 'grafit-dark' : 'grafit', phase: 'day', key: target.key });
  await page.evaluate(() => { const c = window.__card; c.view = 'wetter'; c.invalidate(); });
  await settle(page);
  return page;
}

const measure = page => page.evaluate(() => {
  const root = window.__card.root, fx = root.querySelector('.b-now .fx'), fr = fx.getBoundingClientRect();
  const edge = root.querySelector('.b-now .fe') || root.querySelector('.b-now .wd');
  // the real ink extent of a cell: its caption and value line
  const items = [...fx.querySelectorAll('.f')].map(f => {
    const b = f.getBoundingClientRect(), ink = { l: 1e9, r: -1e9 };
    for (const e of f.querySelectorAll('.cap, .v, .sb')) {
      const rg = document.createRange(); rg.selectNodeContents(e);
      for (const q of rg.getClientRects()) { ink.l = Math.min(ink.l, q.left); ink.r = Math.max(ink.r, q.right); }
    }
    return { l: b.left, r: b.right, t: b.top, il: ink.l, ir: ink.r };
  });
  const rows = [...new Set(items.map(i => Math.round(i.t)))];
  return { items, cols: items.filter(i => Math.round(i.t) === rows[0]).length, fxRight: fr.right, edgeRight: edge.getBoundingClientRect().right };
});

// the cap and the fallback: a wide HA column holds exactly three columns (3x2, never 4+2), a column of about 296 px holds two
for (const [w, cols] of [[900, 3], [1024, 2], [1100, 2]]) {
  test(`HA ${w} px: the metrics grid has ${cols} columns`, async () => {
    const page = await open(w, 900, false);
    try {
      const m = await measure(page);
      assert.equal(m.cols, cols, `${m.cols} columns`);
      assert.equal(m.items.length / m.cols, 6 / cols);
      assert.ok(m.fxRight <= m.edgeRight + 0.5);
    } finally { await page.context().close(); }
  });
}

for (const [name, w, h, wall, gutter] of [['phone 375', 375, 812, false, 16], ['phone 390', 390, 844, false, 16], ['tablet 768', 768, 1024, false, 16],
  ['desktop 1440', 1440, 900, false, 24], ['wall 1280', 1280, 800, true, 24]]) {
  test(`${name}: the metrics grid has equal tracks, a gutter of at least ${gutter} px and stays inside the column`, async () => {
    const page = await open(w, h, wall);
    try {
      const m = await measure(page);
      assert.equal(m.items.length, 6);
      assert.ok(m.cols === 2 || m.cols === 3, `${m.cols} columns`);
      const first = m.items.slice(0, m.cols), tracks = first.map(i => i.r - i.l);
      assert.ok(Math.max(...tracks) - Math.min(...tracks) < 1, `unequal tracks ${tracks}`);
      for (let c = 1; c < m.cols; c++) for (const i of [0, 1].map(r => r * m.cols)) {
        const a = m.items[i + c - 1], b = m.items[i + c];
        assert.ok(b.il - a.ir >= gutter, `ink gap ${(b.il - a.ir).toFixed(1)} px between columns ${c} and ${c + 1}`);
        assert.ok(a.ir <= a.r + 0.5, 'text passes its track');
      }
      assert.ok(m.items.every(i => i.ir <= m.fxRight + 0.5), 'text passes the grid edge');
      assert.ok(m.fxRight <= m.edgeRight + 0.5, `grid edge ${m.fxRight} passes the content edge ${m.edgeRight}`);
      if (wall) assert.equal(m.cols, 2, 'the wall column is too narrow for three columns with the gutter');
    } finally { await page.context().close(); }
  });
}
