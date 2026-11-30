// The room-list views (rooms, lights, climate, security) in a real browser (headless Chromium, the built bundle, HA's sections view reproduced by
// tests/lib/ha-sections.mjs): the container card of each list fills the row (a lone card or a pair is not left in a corner), no hole inside a column,
// the columns end within one key row of each other where the cards allow it. The Home view: tests/home-columns.test.mjs. Run: node --test tests/view-columns.test.mjs
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openHa, generate, mountView, measureAllColumns } from './lib/ha-sections.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-vcol-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const SCREENS = [{ w: 1024, h: 768, sidebar: 'collapsed', fit: 2 }, { w: 1440, h: 900, sidebar: 'full', fit: 3 }, { w: 1920, h: 1080, sidebar: 'full', fit: 4 }];
const HOUSES = ['studio', 'flat', 'family', 'estate', 'messy', 'longnames', 'us'];
const VIEWS = ['rooms', 'lights', 'climate', 'security'];
const GAP = 24, KEY = 72;   // a kept assignment may be one key off the best (the container changes columns only for a larger gain)

// the measure of every container plus the smallest spread any split of its cards into its columns can have (up to 8 cards; the container's own colLayout does the sums)
async function measureWithBest() {
  const all = await window.__measureAll();
  for (const m of all) {
    const hs = m.items.map(it => it.height), n = hs.length;
    if (n > 8) continue;
    let best = Infinity;
    for (let code = 0; code < m.columns ** n; code++) {
      const col = []; let x = code;
      for (let i = 0; i < n; i++) { col.push(x % m.columns); x = Math.floor(x / m.columns); }
      if (new Set(col).size < m.columns) continue;
      best = Math.min(best, colSpread(colLayout(hs, col, m.columns, -1, 24).ends));
    }
    m.best = best;
  }
  return all;
}

function assertList(m, fit, label) {
  const n = m.items.length, want = Math.min(fit, n);
  assert.equal(m.columns, want, `${label}: ${n} cards in ${fit} fitting columns use ${want}`);
  const byCol = new Map();
  for (const it of m.items) { const k = Math.round(it.left); if (!byCol.has(k)) byCol.set(k, []); byCol.get(k).push(it); }
  assert.equal(byCol.size, want, `${label}: every column holds a card, none is left empty`);
  const ends = [];
  for (const col of byCol.values()) {
    col.sort((a, b) => a.top - b.top);
    assert.ok(Math.abs(col[0].top) <= 1, `${label}: a column starts at the top`);
    col.forEach((it, j) => { if (j) assert.ok(Math.abs(it.top - col[j - 1].top - col[j - 1].height - GAP) <= 1, `${label}: no hole in a column`); });
    ends.push(col[col.length - 1].top + col[col.length - 1].height);
  }
  const right = Math.max(...m.items.map(it => it.left + it.width));
  assert.ok(Math.abs(right - m.hostW) <= 1, `${label}: the cards reach the right edge (${right} of ${m.hostW})`);
  const tallest = Math.max(...m.items.map(it => it.height)), spread = Math.max(...ends) - Math.min(...ends);
  assert.ok(spread <= tallest + GAP + 1, `${label}: ends differ by ${Math.round(spread)} px`);
  return { spread, best: m.best };
}

describe('every screen', { concurrency: true }, () => {
  for (const scr of SCREENS) {
    test(`room lists at ${scr.w} px: full rows, no hole, columns end together`, async () => {
      const page = await openHa(browser, { ...scr, bundle });
      try {
        await page.evaluate(`window.__measureAll = ${measureAllColumns.toString()}`);
        const spreads = [];
        for (const house of HOUSES) for (const view of VIEWS) {
          await mountView(page, await generate(page, { house, view }), 900);
          for (const [i, m] of (await page.evaluate(measureWithBest)).entries()) {
            const { spread, best } = assertList(m, scr.fit, `${view} ${house} ${scr.w} #${i}`);
            // the best split of up to 8 cards, tried one by one: the container is within one key of the best split (the card at index 0 is free here, a list has no Home card)
            if (best != null) assert.ok(spread <= best + KEY, `${view} ${house} ${scr.w} #${i}: ends differ by ${Math.round(spread)} px, the best split by ${Math.round(best)}`);
            spreads.push(spread);
          }
        }
        assert.ok(spreads.length > 0);
        assert.deepEqual(page.__errors, []);
      } finally { await page.context().close(); }
    });
  }
});
