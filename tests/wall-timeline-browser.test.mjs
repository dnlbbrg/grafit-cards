// The day timeline of the wall (the ruler of the night view) in a real browser (headless Chromium): the overflow count is a
// labelled part of the caption line, an event title uses the width there is and wraps before it is cut, and no marker line
// crosses an hour number. The events are synthetic (long titles, a crowd) and drawn by the card's own ruler() into the real page.
// Run: node --test tests/wall-timeline-browser.test.mjs
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

const NIGHT = '2026-11-26T00:06:00+01:00';
const SIZES = [[390, 844], [768, 1024], [1280, 800], [1440, 900]];
let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'wall-timeline-')), 'grafit-card.js');
  execFileSync('python3', ['tools/build-card.py', '--out', bundle, '--code-gzip-kb', '999'], { cwd: ROOT, stdio: 'pipe' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// [start hour, end hour, title]: a long title in the middle and near the right edge, neighbours that crowd the columns
const CROWD = [[8, 9, 'Workshop'], [9.5, 10, 'Kurz'], [10.5, 11, 'Zahnarzt'], [12, 13, 'Heizungswartung mit Fußbodenheizung und Zählerstand (Vorgang 91066)'],
  [13, 14, 'Oma-Tag'], [16, 17, 'Chor'], [18.5, 19.5, 'Elternabend in der Grundschule am Waldrand'], [20.5, 21.5, 'Übergabe Spätschicht Team Nord und Süd']];
// a 40 character title near noon: on a phone ruler it needs three lines and must still clear the bars below it
const NOON = [[8, 9, 'Basteltag'], [12, 13, 'Viebrock Heizungswartung Fußbodenheizung']];
const FEW = [[8, 9, 'Workshop'], [12, 13, 'Heizungswartung mit Zählerstand'], [13, 14, 'Oma-Tag'], [20.5, 21.5, 'Übergabe Spätschicht Team']];

// draws the day section again with the given events and returns what it measured
function draw({ evs, sunrise }) {
  const card = window.__card, s = card.screenEl;
  const day = dayStart(new Date());
  const at = h => new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(h), Math.round((h % 1) * 60));
  const list = evs.map(([a, b, title]) => ({ start: at(a), end: at(b), title, src: 'outline', point: false }));
  const old = s.querySelector('.day');
  old.outerHTML = card.ruler(day, 'Heute', list, null, null);
  const q = x => s.querySelector(x), all = x => [...s.querySelectorAll(x)], r = e => e.getBoundingClientRect();
  const ruler = r(q('.ruler')), box = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  const texts = all('.rev').flatMap(e => [...e.children].map(c => { const g = document.createRange(); g.selectNodeContents(c); const b = g.getBoundingClientRect(); return { who: c.textContent, b }; }));
  const hnum = all('.hnum').map(r);
  const lines = all('.sun').map(e => {
    const cs = getComputedStyle(e, '::before'), b = r(e), x = e.classList.contains('set') ? b.right : b.left, top = b.top + parseFloat(cs.top);
    return { who: e.textContent, x, top, bottom: top + parseFloat(cs.height) };
  });
  const plus = q('.day .plus');
  // the top of the ruler's ink (ticks, spans, points): no label text reaches it
  const inkTop = Math.min(...all('.ruler .hr, .ruler .span, .ruler .pt').map(e => r(e).top));
  const below = texts.filter(t => t.b.bottom > inkTop + 0.5).map(t => t.who);
  const cap = q('.day .lbl .cap'), capB = cap.querySelector('b');
  return {
    below, plusFlush: plus ? (r(plus).top < r(capB).bottom || Math.abs(r(plus).left - r(capB).left) <= 1) : null,
    plusInRuler: !!q('.ruler .plus'), plusText: plus ? plus.textContent.trim() : null,
    plusOnCaption: plus ? r(plus).top >= r(q('.day .lbl')).top - 1 && r(plus).bottom <= r(q('.day .lbl')).bottom + 1 : null,
    titles: all('.rev b').map(e => ({ text: e.textContent, cut: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1, outside: r(e).right > ruler.right + 1 || r(e).left < ruler.left - 20 })),
    collisions: texts.flatMap((a, i) => texts.slice(i + 1).filter(c => box(a.b, c.b)).map(c => `${a.who} x ${c.who}`)),
    lineHits: lines.flatMap(l => hnum.filter(h => l.x >= h.left - 1 && l.x <= h.right + 1 && l.bottom > h.top && l.top < h.bottom).map(() => l.who)),
  };
}

describe('the day timeline of the wall', { concurrency: true }, () => {
  for (const [w, h] of SIZES) {
    test(`${w} px: the count sits on the caption line, titles wrap before they are cut, marker lines stop above hour numbers`, async () => {
      const target = { id: 'wall-night', host: 'wall', screen: 'wall', theme: 'dark', w, h, dpr: 1, key: `wall-timeline-${w}` };
      const page = await openPage(browser, target, bundle, { time: NIGHT });
      await mount(page, { household: 'v1', target, palette: 'auto', phase: 'night', key: 'k' });
      await settle(page);
      await page.evaluate(`window.__draw = ${draw}`);
      for (const [name, evs] of [['crowd', CROWD], ['few', FEW], ['noon', NOON]]) {
        const f = await page.evaluate(d => window.__draw(d), { evs });
        assert.equal(f.plusInRuler, false, `${name}: the count floats in the ruler`);
        if (f.plusText != null) {
          assert.match(f.plusText, /^\+\d+ (weitere|more)$/, name);
          assert.equal(f.plusOnCaption, true, `${name}: the count is off the caption line`);
        }
        assert.deepEqual(f.titles.filter(t => t.cut || t.outside), [], `${name} ${w}: a title is cut or leaves the ruler`);
        assert.deepEqual(f.below, [], `${name} ${w}: label text reaches the ruler`);
        if (f.plusText != null) assert.equal(f.plusFlush, true, `${name} ${w}: a wrapped count is indented`);
        assert.deepEqual(f.collisions, [], `${name} ${w}: label texts overlap`);
        assert.deepEqual(f.lineHits, [], `${name} ${w}: a marker line crosses an hour number`);
        if (name === 'crowd' && w < 768) assert.ok(f.plusText, 'the crowd must overflow on a phone');
        if (name === 'noon') assert.ok(f.titles.length === 2, 'both titles are drawn');
        if (name === 'few') assert.ok(f.titles.length >= 2, 'the titles are drawn');
      }
      await page.context().close();
    });
  }
});

// the tab row of the wall head: a tab that is cut by the edge of the row always has its fade (also where scroll timelines are missing
// or a test finishes every animation)
describe('the tab row of the wall head', () => {
  for (const [w, h] of [[390, 844], [320, 640]]) {
    test(`${w} px: a cut tab never shows without a fade on its edge`, async () => {
      const target = { id: 'wall-night', host: 'wall', screen: 'wall', theme: 'dark', w, h, dpr: 1, key: `wall-tabs-${w}` };
      const page = await openPage(browser, target, bundle, { time: NIGHT });
      await mount(page, { household: 'family', target, palette: 'auto', phase: 'night', key: 'k' });
      await settle(page);
      const f = await page.evaluate(() => {
        const nav = window.__card.screenEl.querySelector('.nav'), n = nav.getBoundingClientRect();
        const tabs = [...nav.querySelectorAll('a')].map(a => a.getBoundingClientRect());
        const fade = p => parseFloat(nav.style.getPropertyValue(p) || '0');
        return { overflow: nav.scrollWidth > nav.clientWidth + 1, cutRight: tabs.some(t => t.right > n.right + 1), fadeR: fade('--nav-r'), fadeL: fade('--nav-l') };
      });
      assert.equal(f.overflow, true, 'the tab row must overflow at this width');
      assert.equal(f.cutRight, true);
      assert.ok(f.fadeR >= 20, `a cut tab shows hard: fade ${f.fadeR}px`);
      assert.equal(f.fadeL, 0);
      await page.context().close();
    });
  }
});
