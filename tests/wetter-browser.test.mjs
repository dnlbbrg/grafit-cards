// Weather view in a real browser at 390, 375, 1280 and 1440 px: the "Draußen" block draws on the plan weather entity, block
// heads keep 12 px between the captions, units keep their case, the phone shows the next days as a list, "Jetzt" never touches an
// hour label, the day sheet keeps the remaining hours and its keys line up.
// Run: node --test tests/wetter-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-wx-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const SIZES = [[390, 844], [375, 667], [1280, 800], [1440, 900]];
const TIMES = { noon: undefined, evening: '2026-11-24T21:00:00+01:00', late: '2026-11-24T23:30:00+01:00' };

// the weather view of the family demo (the plan has the weather entity, the card config has none) with the day sheet of today open
async function measure(w, h, time) {
  const target = { key: `wx-${w}`, id: 'wx', host: 'ha', screen: 'ha', theme: 'light', w, h, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle, time ? { time } : {});
  try {
    await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
    await page.evaluate(() => { const c = window.__card; c.view = 'wetter'; c.invalidate(); });
    await settle(page);
    await page.waitForTimeout(2800);
    const view = await page.evaluate(() => {
      const root = window.__card.shadowRoot, q = s => [...root.querySelectorAll(s)];
      const box = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
      const textBox = e => { const g = document.createRange(); g.selectNodeContents(e); return box(g); };
      const wt = root.querySelector('.wt');
      return {
        w: window.__card._size.w, skeleton: q('.sk').length, tmp: !!root.querySelector('.b-now .tmp'), forecast: root.querySelector('.b-now .hd .cap:last-child').textContent,
        overflowX: wt.scrollWidth - wt.clientWidth,
        heads: q('.hd').map(hd => ({ caps: [...hd.querySelectorAll(':scope > .cap')].map(c => ({ ...box(c), cut: c.scrollWidth - c.clientWidth, text: c.textContent })), blk: box(hd.closest('.sx')) })),
        plot: box(root.querySelector('.plot')), bday: box(root.querySelector('.b-day')),
        units: q('.un, .gt.g1 .cap').map(e => ({ text: e.textContent, tt: getComputedStyle(e).textTransform })),
        days: q('.dc').map(d => ({ ...box(d), dn: textBox(d.querySelector('.dn')), parts: ['.dn', '.ci', '.bl', '.lo', '.cpw', '.hi'].map(s => box(d.querySelector(s))) })),
        cols: box(root.querySelector('.cols')), colsScroll: root.querySelector('.cols').scrollWidth - root.querySelector('.cols').clientWidth,
        ticks: q('.axr .tk span').filter(e => e.textContent).map(textBox), wcap: q('.wcap').map(e => ({ shown: getComputedStyle(e).display !== 'none', text: e.textContent })), wk: q('.wk').length, tk: q('.axr .tk').length,
        wkBoxes: q('.wk').map(box),
      };
    });
    await page.evaluate(() => { const c = window.__card; c.wtDayOpen(c.week(new Date()).cols[0].ts); });
    await page.waitForTimeout(1800);
    const sheet = await page.evaluate(() => {
      const root = window.__card.shadowRoot, box = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
      const tile = root.querySelector('.sheet .sh-tile');
      return { keys: [...root.querySelectorAll('.sheet .wdn .sh-btn')].map(e => ({ ...box(e), text: e.textContent })), chart: !!root.querySelector('.sheet .wdc'),
        quiet: (root.querySelector('.sheet .wdq') || {}).textContent || '', tile: tile ? getComputedStyle(tile).borderTopWidth : null };
    });
    return { view, sheet };
  } finally { await page.context().close(); }
}

const results = new Map();
const get = async (w, h, t) => { const k = `${w}-${t}`; if (!results.has(k)) results.set(k, await measure(w, h, TIMES[t])); return results.get(k); };

for (const [w, h] of SIZES) {
  const phone = w < 600;
  test(`weather at ${w}: Draußen draws, heads keep 12 px, nothing runs out of the view`, async () => {
    const { view } = await get(w, h, 'noon');
    assert.equal(view.skeleton, 0, 'no skeleton on the plan weather entity');
    assert.ok(view.tmp, 'the temperature is drawn');
    assert.equal(view.forecast.trim().toLowerCase(), 'vorhersage', 'the weather entity own temperature is called a forecast');
    assert.ok(view.overflowX <= 1, `the page does not scroll sideways (${view.overflowX})`);
    assert.ok(view.plot.r <= view.bday.r + 0.5, `the chart ends inside its block (${view.plot.r} vs ${view.bday.r})`);
    for (const hd of view.heads) {
      for (const c of hd.caps) {
        assert.ok(c.cut <= 1, `caption "${c.text}" is cut`);
        assert.ok(c.l >= hd.blk.l - 0.5 && c.r <= hd.blk.r + 0.5, `caption "${c.text}" stays in its block`);
      }
      if (hd.caps.length === 2) {
        const [a, b] = hd.caps;
        assert.ok(b.t >= a.b - 1 || b.l - a.r >= 12 - 0.5, `captions "${a.text}" / "${b.text}": ${b.l - a.r} px apart on one line`);
      }
    }
  });

  test(`weather at ${w}: units keep their case`, async () => {
    const { view } = await get(w, h, 'noon');
    assert.ok(view.units.length >= 2);
    for (const u of view.units) assert.equal(u.tt, 'none', `"${u.text}" is not set in capitals`);
  });

  test(`weather at ${w}: the next days ${phone ? 'are a list' : 'are seven columns with whole labels'}`, async () => {
    const { view } = await get(w, h, 'noon');
    assert.equal(view.days.length, 7);
    assert.ok(view.colsScroll <= 1, 'no sideways scroll in the day block');
    if (phone) {
      for (let i = 1; i < 7; i++) {
        assert.ok(view.days[i].t >= view.days[i - 1].b - 0.5, 'one row per day');
        assert.ok(Math.abs(view.days[i].l - view.days[0].l) < 1, 'rows share the left edge');
      }
      for (const d of view.days) {
        d.parts.forEach((p, i) => {
          assert.ok(p.l >= d.l - 0.5 && p.r <= d.r + 0.5, `part ${i} inside the row`);
          if (i) assert.ok(p.l >= d.parts[i - 1].r - 0.5, `part ${i} right of part ${i - 1}`);
        });
        assert.ok(d.parts[4].r - d.parts[4].l >= 36, 'the range bar has room');
      }
    } else {
      for (let i = 1; i < 7; i++) {
        assert.ok(Math.abs(view.days[i].t - view.days[0].t) < 1, 'one row');
        assert.ok(view.days[i].dn.l - view.days[i - 1].dn.r >= 4, `labels ${i - 1} and ${i} do not touch`);
      }
      view.days.forEach(d => assert.ok(d.dn.l >= d.l - 1 && d.dn.r <= d.r + 1, 'label whole in its column'));
    }
  });

  for (const t of ['noon', 'evening', 'late']) test(`weather at ${w}, ${t}: "Jetzt" never touches an hour label`, async () => {
    const { view } = await get(w, h, t);
    const ticks = [...view.ticks].sort((a, b) => a.l - b.l);
    assert.ok(ticks.length >= 4);
    for (let i = 1; i < ticks.length; i++) assert.ok(ticks[i].l - ticks[i - 1].r >= 3, `axis label ${i} is ${ticks[i].l - ticks[i - 1].r} px from the one before`);
  });

  test(`weather at ${w}: gust row ${phone ? 'keeps its caption and unit and a value under every mark' : 'has a value under every mark'}`, async () => {
    const { view } = await get(w, h, 'noon');
    assert.equal(view.wk, view.tk, 'a gust value under every hour mark');
    if (phone) {
      assert.ok(view.wcap[0].shown && /böen/i.test(view.wcap[0].text) && /km\/h/.test(view.wcap[0].text), 'caption with unit');
      assert.ok(view.wkBoxes[0].t > 0);
    } else assert.ok(!view.wcap[0].shown);
  });

  test(`weather at ${w}: the day sheet key spans its row and the head glyph is no tile`, async () => {
    const { sheet } = await get(w, h, 'noon');
    assert.equal(sheet.keys.length, 1, 'today has the one paging key and no close key (the header X closes)');
    const [a] = sheet.keys;
    assert.ok(a.r - a.l > (phone ? 300 : 500) * 0.6 && !/Schließen/.test(a.text), 'the lone key spans its row');
    assert.equal(sheet.tile, '0px');
  });

  test(`weather at ${w}: today late in the evening keeps the remaining hours, the last hour says none are left`, async () => {
    const ev = (await get(w, h, 'evening')).sheet, late = (await get(w, h, 'late')).sheet;
    assert.ok(ev.chart && !ev.quiet, 'three hours left: the chart');
    assert.ok(!late.chart && /Keine weiteren Stunden heute/.test(late.quiet), `no hour left: "${late.quiet}"`);
  });
}
