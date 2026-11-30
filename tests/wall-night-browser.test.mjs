// The night wall (display: wall at night) on a phone, a tablet and a desktop screen, in a real browser (headless Chromium):
// the layout follows the real width, every part keeps its name, no block has a heading and no content, and the layout guards stay clean.
// Run: node --test tests/wall-night-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';
import { ALLOW, guards, guards2, wordGuard } from './lib/layout-guards.mjs';

const NIGHT = '2026-11-26T00:06:00+01:00';
const SIZES = [[390, 844], [768, 1024], [1280, 800], [1440, 900]];
const MORE = [[800, 1280], [960, 1280]]; // the portrait walls of the matrix
let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'wall-night-')), 'grafit-card.js');
  execFileSync('python3', ['tools/build-card.py', '--out', bundle, '--code-gzip-kb', '999'], { cwd: ROOT, stdio: 'pipe' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function wallAt(household, [w, h], theme = 'dark') {
  const target = { id: 'wall-night', host: 'wall', screen: 'wall', theme, w, h, dpr: 1, key: `wall-night-${w}` };
  const page = await openPage(browser, target, bundle, { time: NIGHT });
  await mount(page, { household, target, palette: 'auto', phase: 'night', key: 'k' });
  await settle(page);
  return { page, target, c: { household, palette: 'auto', phase: 'night' } };
}

// the measurements of the night wall in the page
function facts() {
  const s = window.__card.screenEl, q = x => s.querySelector(x), all = x => [...s.querySelectorAll(x)];
  const r = e => e.getBoundingClientRect();
  const lines = e => { const g = document.createRange(); g.selectNodeContents(e); return new Set([...g.getClientRects()].map(b => Math.round(b.top))).size; };
  const main = getComputedStyle(q('.main'));
  const digits = q('.digits'), date = q('.date > span:first-child'), kw = q('.date > span:last-child');
  const cap = q('.tmr .head .cap');
  const nums = all('.hnum').map(r);
  return {
    cols: main.gridTemplateColumns.split(' ').length, dataCols: s.getAttribute('data-cols'),
    tmr: !!q('.tmr'), tmrBody: q('.tmr') ? q('.tmr').children.length : 0,
    clockLeft: Math.round(r(digits).left), dateLeft: Math.round(r(date).left), kwLines: kw ? lines(kw) : 0,
    rowNames: all('.state .r .t').map(e => ({ text: e.textContent, w: Math.round(r(e).width), cut: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1 })),
    capText: cap ? cap.textContent : '', capSegments: cap ? [...cap.querySelectorAll('.sg')].map(e => Math.round(r(e).top)) : [],
    numOverlap: nums.some((a, i) => nums.slice(i + 1).some(b => a.right > b.left && b.right > a.left)),
    titles: all('.rev b').map(e => ({ text: e.textContent, cut: e.scrollWidth > e.clientWidth + 1 })),
    sunOverlap: (() => { const u = all('.sun').map(r); return u.length === 2 && u[0].right > u[1].left && u[1].right > u[0].left && u[0].bottom > u[1].top && u[1].bottom > u[0].top; })(),
    overflowX: s.scrollWidth > s.clientWidth + 1,
  };
}

test('a phone wall takes one column and keeps the names of its rows, the clock sits on the margin', async () => {
  const { page } = await wallAt('v1', [390, 844]);
  const f = await page.evaluate(facts);
  assert.equal(f.cols, 1);
  const shown = f.rowNames.filter(n => n.w > 0); // rows below the rank cut are hidden whole
  assert.ok(shown.length >= 1 && shown.every(n => n.w > 40 && !n.cut), JSON.stringify(f.rowNames));
  assert.ok(Math.abs(f.clockLeft - f.dateLeft) <= 3, `clock ${f.clockLeft} date ${f.dateLeft}`);
  assert.equal(f.kwLines, 1);
  assert.equal(f.overflowX, false);
  await page.context().close();
});

test('the columns follow the real width: one under 720 px of content, two above (clock, tomorrow and house column), the tomorrow block stays where there is room', async () => {
  const one = await wallAt('v1', [768, 1024]);
  const f1 = await one.page.evaluate(facts);
  assert.deepEqual([f1.dataCols, f1.cols], ['1', 1]);
  await one.page.context().close();
  const two = await wallAt('v1', [800, 1280]);
  const f2 = await two.page.evaluate(facts);
  assert.deepEqual([f2.dataCols, f2.cols, f2.tmr, f2.tmrBody > 1], ['2', 3, true, true]);
  await two.page.context().close();
});

test('the caption of tomorrow wraps between its segments only, no line ends in a dot', async () => {
  const { page } = await wallAt('v1', [390, 1500]); // tall enough to show the tomorrow block
  const f = await page.evaluate(() => {
    const segs = [...window.__card.screenEl.querySelectorAll('.tmr .head .cap .sg')];
    const cap = window.__card.screenEl.querySelector('.tmr .head .cap').getBoundingClientRect();
    return { n: segs.length, whole: segs.every(e => e.getClientRects().length === 1), inside: segs.every(e => e.getBoundingClientRect().right <= cap.right + 1),
      lines: new Set([...window.__card.screenEl.querySelectorAll('.tmr .head .cap > *')].map(e => Math.round(e.getBoundingClientRect().top))).size,
      dots: segs.map(e => getComputedStyle(e, '::before').content) };
  });
  assert.equal(f.n, 2);
  assert.ok(f.whole, 'a segment was split over two lines');
  assert.ok(f.inside, 'a segment runs out of its caption');
  assert.ok(f.lines >= 2, 'the caption was expected to wrap on a phone');
  // the dot is part of the segment it leads, so it can never be the last thing on a line
  assert.deepEqual(f.dots, ['"·"', '"·"']);
  await page.context().close();
});

test('the timeline of a phone keeps whole hour numbers, whole titles and sun labels that do not touch', async () => {
  for (const hh of ['v1', 'estate']) {
    const { page } = await wallAt(hh, [390, 844]);
    const f = await page.evaluate(facts);
    assert.equal(f.numOverlap, false, `${hh}: hour numbers overlap`);
    assert.equal(f.sunOverlap, false, `${hh}: sun labels overlap`);
    assert.ok(f.titles.every(t => !t.cut), `${hh}: ${JSON.stringify(f.titles)}`);
    await page.context().close();
  }
});

test('a desktop wall has no block with a heading and no content, and its titles are whole', async () => {
  for (const hh of ['family', 'estate', 'v1']) {
    for (const size of SIZES.slice(2)) {
      const { page } = await wallAt(hh, size);
      const f = await page.evaluate(facts);
      assert.ok(!f.tmr || f.tmrBody > 1, `${hh} ${size}: the tomorrow block holds only its heading`);
      assert.ok(f.titles.every(t => !t.cut), `${hh} ${size}: ${JSON.stringify(f.titles)}`);
      assert.equal(f.overflowX, false);
      await page.context().close();
    }
  }
});

for (const theme of ['light', 'dark']) {
  test(`the layout guards are clean on the night wall at 390, 768, 1280 and 1440 px (${theme})`, async () => {
    for (const hh of ['v1', 'family', 'estate']) {
      for (const size of [...SIZES, ...MORE]) {
        const { page, target, c } = await wallAt(hh, size, theme);
        const f = [...(await page.evaluate(guards, { allow: ALLOW, target, c })).fails, ...await page.evaluate(guards2, { target, c }), ...await page.evaluate(wordGuard, { allow: ALLOW })];
        assert.deepEqual(f, [], `${hh} ${size.join('x')} ${theme}`);
        await page.context().close();
      }
    }
  });
}
