// Wall: the night state at phone width and on the wall, in a real browser (headless Chromium), clock pinned at 23:30.
// 1. the tab row marks that there is more: its fade starts where the last whole tab ends, so no label is cut hard mid-word
// 2. the timeline head keeps "MORGEN" and its "+N weitere" count on one line, the hour span goes first
// 3. the night checklist ends in a "+N weitere" row that agrees with the rows it hides and names the open ones among them
// Run: node --test tests/wall-tabs-timeline-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

const NIGHT = '2026-11-26T23:30:00+01:00';
let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'wall-tabs-')), 'grafit-card.js');
  execFileSync('python3', ['tools/build-card.py', '--out', bundle, '--code-gzip-kb', '999'], { cwd: ROOT, stdio: 'pipe' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function wall(household, [w, h], phase = 'night') {
  const target = { id: 'wall-night', host: 'wall', screen: 'wall', theme: 'dark', w, h, dpr: 1, key: `wall-tabs-${w}x${h}` };
  const page = await openPage(browser, target, bundle, { time: NIGHT });
  await mount(page, { household, target, palette: 'auto', phase, key: 'k' });
  await settle(page);
  return page;
}

test('the tab row fades from the end of the last whole tab, at 360 and 390 px, night and day, and its last tab is reachable', async () => {
  for (const phase of ['night', 'day']) {
    for (const size of [[360, 780], [390, 844]]) {
      const page = await wall('estate', size, phase);
      const f = await page.evaluate(() => {
        const nav = window.__card.screenEl.querySelector('.nav'), tabs = [...nav.querySelectorAll('a')];
        const n = nav.getBoundingClientRect(), right = a => a.getBoundingClientRect().right;
        const whole = tabs.filter(a => right(a) <= n.right + 1);
        const fade = parseFloat(nav.style.getPropertyValue('--nav-r') || '0');
        const overflow = nav.scrollWidth > nav.clientWidth + 1;
        const out = { overflow, fadeStart: n.right - fade, lastWholeRight: right(whole[whole.length - 1]), cut: tabs.some(a => right(a) > n.right + 1) };
        nav.scrollLeft = nav.scrollWidth;
        return { ...out, reachable: right(tabs[tabs.length - 1]) <= nav.getBoundingClientRect().right + 1 };
      });
      assert.ok(f.overflow && f.cut, `${phase} ${size}: the tab row must overflow here`);
      assert.ok(f.fadeStart <= f.lastWholeRight + 1, `${phase} ${size}: the fade starts at ${f.fadeStart}, the last whole tab ends at ${f.lastWholeRight}`);
      assert.equal(f.reachable, true, `${phase} ${size}: the last tab cannot be scrolled into view`);
      await page.context().close();
    }
  }
});

// the real ruler() of the card, drawn with a crowd of events so the count appears
const CROWD = [[8, 9, 'Workshop'], [9.5, 10, 'Kurz'], [10.5, 11, 'Zahnarzt'], [12, 13, 'Heizungswartung mit Fußbodenheizung und Zählerstand (Vorgang 91066)'],
  [13, 14, 'Oma-Tag'], [16, 17, 'Chor'], [18.5, 19.5, 'Elternabend in der Grundschule am Waldrand'], [20.5, 21.5, 'Übergabe Spätschicht Team Nord und Süd']];

test('the timeline head holds the word and the count on one line, the count at the right end, the hour span goes first', async () => {
  for (const size of [[360, 780], [390, 844], [1280, 800], [1440, 900]]) {
    const page = await wall('v1', size);
    const f = await page.evaluate(evs => {
      const card = window.__card, s = card.screenEl, day = dayStart(new Date());
      const at = h => new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(h), Math.round((h % 1) * 60));
      s.querySelector('.day').outerHTML = card.ruler(day, 'Morgen', evs.map(([a, b, title]) => ({ start: at(a), end: at(b), title, src: 'outline', point: false })), null, null);
      const q = x => s.querySelector(x), r = e => e.getBoundingClientRect();
      const text = e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); };
      const lbl = r(q('.day .lbl')), word = text(q('.day .lbl .cap b')), plus = q('.day .plus'), hrs = q('.day .lbl .hrs');
      return { has: !!plus, plusTop: plus && r(plus).top, wordTop: word.top, plusRight: plus && r(plus).right, lblRight: lbl.right, plusLeft: plus && r(plus).left,
        hrsOnLine: hrs.getBoundingClientRect().top < word.bottom - 1, hrsClipped: hrs.getBoundingClientRect().top >= word.bottom - 1, wordRight: word.right, capRight: r(q('.day .lbl .cap')).right };
    }, CROWD);
    assert.ok(f.has, `${size}: the crowd must overflow`);
    assert.ok(Math.abs(f.plusTop - f.wordTop) <= 3, `${size}: the count is on its own line (${f.plusTop} vs ${f.wordTop})`);
    assert.ok(f.plusLeft >= f.wordRight, `${size}: the count overlaps the word`);
    assert.ok(f.hrsOnLine || f.hrsClipped);
    if (size[0] < 720) assert.ok(f.lblRight - f.plusRight <= 2, `${size}: the count is not at the right end (${f.lblRight - f.plusRight} px short)`);
    if (size[0] === 360) assert.equal(f.hrsClipped, true, 'at 360 px the hour span goes before the count wraps');
    await page.context().close();
  }
});

test('the night checklist shows the rows that fit and a "+N weitere" row that agrees with the rows it hides', async () => {
  for (const hh of ['estate', 'family']) {
    for (const size of [[360, 780], [390, 844], [390, 1000], [1280, 800], [1440, 900]]) {
      const page = await wall(hh, size);
      const f = await page.evaluate(() => {
        const card = window.__card, s = card.screenEl, vis = e => e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
        const rows = [...s.querySelectorAll('.state .r')].filter(vis), more = [...s.querySelectorAll('.state .nmore')].filter(vis);
        const st = s.querySelector('.state');
        const all = card.houseRows();
        return { total: all.length, open: all.filter(r => r.open).length, openShown: rows.filter(e => e.classList.contains('on')).length, rows: rows.length, more: more.map(e => e.textContent.trim()), stateShown: st && vis(st), overflow: st ? st.scrollHeight > st.clientHeight + 1 : false,
          cutByFrame: more.concat(rows).some(e => e.getBoundingClientRect().bottom > s.getBoundingClientRect().bottom + 1) };
      });
      assert.ok(f.stateShown && f.rows >= 1, `${hh} ${size}: no rows`);
      const hidden = f.total - f.rows;
      assert.ok(hidden > 0, `${hh} ${size}: the checklist must hide rows here (total ${f.total}, shown ${f.rows})`);
      const o = f.open - f.openShown;   // the head says "N offen": the more-row names the open ones it hides
      assert.deepEqual(f.more, [o > 0 ? `+${hidden} weitere, ${o} offen` : `+${hidden} weitere`], `${hh} ${size}: shown ${f.rows} of ${f.total}, ${f.open} open`);
      assert.equal(f.cutByFrame, false, `${hh} ${size}: a row runs out of the frame`);
      await page.context().close();
    }
  }
});
