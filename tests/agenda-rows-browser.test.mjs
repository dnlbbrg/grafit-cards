// Glance: one agenda row layout everywhere. The time sits on the first line of the title (top aligned), a long
// title wraps beside it (two lines at most), and every cell of a grid has the same anatomy.
// Run: node --test tests/agenda-rows-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-agenda-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// invented rows: short and long titles next to each other, as in a real calendar
const ROWS = [
  ['Craft day', 'Heute', '08:00'],
  ['Boiler maintenance + floor heating (job 91066)', 'Heute', '12:00'],
  ['Grandma day', 'Heute', '13:00'],
  ['Choir "Singing with Vera"', 'Heute', '15:00'],
  ['Weekend with the cousins + sleepover', 'Heute', '15:30'],
  ['Bin collection', 'Morgen', 'Ganztägig'],
];

async function measure(w, theme) {
  const target = { key: `agenda-${w}`, id: 'agenda', host: 'ha', screen: 'ha', theme, w, h: 800, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', mix: [{ tag: 'grafit-glance', section: 0, conf: { topic: 'agenda' } }], key: target.key });
    await settle(page);
    return await page.evaluate(rows => {
      const root = window.__cards[0].shadowRoot, ul = root.querySelector('.gr');
      ul.classList.remove('gshort');
      ul.innerHTML = rows.map(([title, day, time]) => window.glRowHtml({ name: title, value: `${day} · ${time}`, entity: null })).join('');
      return [...ul.querySelectorAll('li')].map(li => {
        const n = li.querySelector('.gn'), v = li.querySelector('.gv'), nb = n.getBoundingClientRect(), vb = v.getBoundingClientRect(), lh = parseFloat(getComputedStyle(n).lineHeight);
        return { title: n.textContent, vText: v.textContent, vScroll: v.scrollWidth, vClient: Math.round(vb.width), liLeft: li.getBoundingClientRect().left, nBottom: nb.bottom, vTopAbs: vb.top, vLeftAbs: vb.left, lines: Math.round(nb.height / lh), vTop: vb.top - nb.top, vBottom: vb.bottom - nb.top, lh, nRight: nb.right, vLeft: vb.left, vRight: vb.right, liRight: li.getBoundingClientRect().right, liTop: Math.round(li.getBoundingClientRect().top), liH: li.getBoundingClientRect().height, vHeight: vb.height, cols: getComputedStyle(ul).gridTemplateColumns.split(' ').length };
      });
    }, ROWS);
  } finally { await page.context().close(); }
}

describe('agenda rows', { concurrency: true }, () => {
  for (const [w, theme] of [[390, 'light'], [768, 'dark'], [1000, 'light'], [1440, 'dark']]) {
    test(`at ${w} px ${theme}: the time stays beside the first title line, titles wrap to two lines at most (three in a grid)`, async () => {
      const rows = await measure(w, theme);
      assert.equal(rows.length, ROWS.length);
      for (const r of rows) {
        assert.ok(r.lines <= (r.cols >= 2 ? 3 : 2), `${r.title}: ${r.lines} title lines`);
        assert.ok(r.vTop < r.lh * 0.6, `${r.title}: the time is ${r.vTop}px below the title top, not on its first line`);
        assert.ok(r.vBottom <= r.lh * 2.2 + 1, `${r.title}: the time block is ${r.vBottom}px tall`);
        assert.ok(r.nRight <= r.vLeft + 1, `${r.title}: title and time overlap`);
        assert.ok(Math.abs(r.vRight - r.liRight) <= 1, `${r.title}: the time ends ${r.liRight - r.vRight}px short of the row edge`);
      }
    });
  }

  for (const w of [1000, 1440]) {
    test(`at ${w} px: cells are as high as their content and every cell has the same anatomy`, async () => {
      const rows = await measure(w, 'light');
      assert.ok(rows[0].cols >= 2, `needs a grid: ${rows[0].cols} columns`);
      const single = rows.filter(r => r.lines === 1), long = rows.filter(r => r.lines === 2);
      assert.ok(single.length && long.length, 'needs short and long titles');
      // a short cell next to a long one in the same grid row keeps its own height (no dead space under it)
      const h1 = Math.min(...single.map(r => r.liH)), h2 = Math.max(...long.map(r => r.liH));
      assert.ok(h2 - h1 >= single[0].lh * 0.8, `a two line cell is taller than a one line cell: ${h1} vs ${h2}`);
      assert.ok(single.every(r => Math.abs(r.liH - h1) <= 1), `one line cells differ in height: ${single.map(r => r.liH)}`);
      assert.ok(long.every(r => Math.abs(r.liH - h2) <= 1), `two line cells differ in height: ${long.map(r => r.liH)}`);
      // equal anatomy: the time sits at the same offset from the top of its cell in every cell
      const off = rows.map(r => r.vTop + 0), spread = Math.max(...off) - Math.min(...off);
      assert.ok(spread <= 1.5, `the time offset differs between cells: ${off}`);
    });
  }

  // The meta ("Morgen · Ganztägig") is never cut and never leaves its row; when it does not fit beside the title it goes under it, left aligned
  for (const w of [250, 330, 600, 1440]) {
    test(`at ${w} px: the meta stays whole inside its row, under the title and left aligned when it does not fit beside it`, async () => {
      const rows = await measure(w, 'light');
      let stacked = 0;
      for (const r of rows) {
        assert.ok(r.vScroll <= r.vClient + 0.5, `${r.title}: the meta is cut (${r.vScroll} of ${r.vClient} px)`);
        assert.ok(r.vRight <= r.liRight + 0.5 && r.vLeftAbs >= r.liLeft - 0.5, `${r.title}: the meta leaves its row`);
        if (r.vTopAbs >= r.nBottom - 1) { stacked++; assert.ok(Math.abs(r.vLeftAbs - r.liLeft) <= 1, `${r.title}: a stacked meta starts ${r.vLeftAbs - r.liLeft}px from the left edge`); }
        else assert.ok(r.nRight <= r.vLeft + 1, `${r.title}: title and meta overlap`);
      }
      if (w === 250) assert.ok(stacked >= 1, 'at 250 px at least one meta goes under its title');
    });
  }
});
