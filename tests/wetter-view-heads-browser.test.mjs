// Weather view in a real browser at 390, 375, 1280 and 1440 px: phone block heads keep their air under the rule above,
// one hairline between hints and days, the rain column of the day list lines up, a dry chart has no mm axis, the late
// day sheet draws an hour axis.
// Run: node --test tests/wetter-view-heads-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-wx23-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const SIZES = [[390, 844], [375, 667], [1280, 800], [1440, 900]];

async function measure(w, h, time, dry) {
  const target = { key: `wx23-${w}`, id: 'wx', host: 'ha', screen: 'ha', theme: 'light', w, h, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle, time ? { time } : {});
  try {
    await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
    // a dry world: the same forecast with no rain at all
    if (dry) await page.evaluate(() => { const c = window.__card; c.fc = { ...c.fc, hourly: c.fc.hourly.map(x => ({ ...x, precipitation: 0, precipitation_probability: 0 })) }; });
    await page.evaluate(() => { const c = window.__card; c.view = 'wetter'; c.invalidate(); });
    await settle(page);
    await page.waitForTimeout(2800);
    const view = await page.evaluate(() => {
      const root = window.__card.shadowRoot, q = s => [...root.querySelectorAll(s)];
      const box = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
      const textBox = e => { const g = document.createRange(); g.selectNodeContents(e); return box(g); };
      const cs = (s, p) => getComputedStyle(root.querySelector(s))[p];
      const lastNr = q('.b-notes .nr').pop();
      return {
        dayHeadGap: box(root.querySelector('.b-day .hd')).t - box(root.querySelector('.b-now')).b,
        notesBorder: cs('.b-notes', 'borderBottomWidth'), weekBorder: cs('.b-week', 'borderTopWidth'), lastNrBorder: lastNr ? getComputedStyle(lastNr).borderBottomWidth : '0px',
        weekHeadGap: box(root.querySelector('.b-week .hd')).t - box(root.querySelector('.b-notes')).b,
        rows: q('.dc').map(d => ({ row: box(d), rn: textBox(d.querySelector('.rn')), bl: box(d.querySelector('.bl')), mm: d.querySelector('.mm').textContent, lo: textBox(d.querySelector('.lo')) })),
        rainVar: root.querySelector('.b-day .cht').style.getPropertyValue('--rain').trim(), rbCount: q('.rb').length, plotH: box(root.querySelector('.b-day .plot')).b - box(root.querySelector('.b-day .plot')).t,
        ticks: q('.b-day .axr .tk').filter(e => e.textContent).map(e => ({ x: box(e.querySelector('span')), t: e.textContent })),
        mmCap: q('.gt.g1 .cap').map(e => e.textContent), bars: q('.rb i').filter(i => /scaleY\((?!0\.000)/.test(i.getAttribute('style'))).length,
      };
    });
    await page.evaluate(() => { const c = window.__card; c.wtDayOpen(c.week(new Date()).cols[0].ts); });
    await page.waitForTimeout(1800);
    const sheet = await page.evaluate(() => {
      const root = window.__card.shadowRoot, box = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
      const svg = root.querySelector('.sheet .wdc'), nav = root.querySelector('.sheet .wdn');
      return { hours: [...root.querySelectorAll('.sheet .wdc .hl')].map(e => e.textContent), chart: svg ? box(svg) : null, nav: nav ? box(nav) : null,
        nowLabel: [...root.querySelectorAll('.sheet .wdc .hl.nt')].map(e => e.textContent),
        lastLabel: svg ? Math.max(...[...svg.querySelectorAll('.hl')].map(e => e.getBoundingClientRect().bottom)) : 0 };
    });
    return { view, sheet };
  } finally { await page.context().close(); }
}

const results = new Map();
const get = async (w, h, t, dry) => { const k = `${w}-${t}-${!!dry}`; if (!results.has(k)) results.set(k, await measure(w, h, t, dry)); return results.get(k); };

for (const [w, h] of SIZES) {
  const phone = w < 600;
  test(`weather at ${w}: block heads keep air under the rule, one hairline between hints and days`, async () => {
    const { view } = await get(w, h, undefined);
    if (!phone) return;
    assert.ok(view.dayHeadGap >= 19, `the 24 hour head is ${view.dayHeadGap} px under the rule above`);
    assert.ok(view.weekHeadGap >= 19, `the days head is ${view.weekHeadGap} px under the rule above`);
    assert.equal(view.notesBorder, '1px');
    assert.equal(view.weekBorder, '0px', 'one rule, not two stacked');
    assert.equal(view.lastNrBorder, '0px', 'the last hint draws no rule of its own');
  });

  test(`weather at ${w}: the rain column of the day list is centred on its row and left aligned`, async () => {
    const { view } = await get(w, h, undefined);
    if (!phone) return;
    const lefts = view.rows.map(r => r.rn.l);
    assert.ok(Math.max(...lefts) - Math.min(...lefts) < 1, `rain left edges ${lefts}`);
    for (const r of view.rows) assert.ok(Math.abs((r.bl.t + r.bl.b) / 2 - (r.lo.t + r.lo.b) / 2) < 3 && (r.mm || Math.abs((r.rn.t + r.rn.b) / 2 - (r.lo.t + r.lo.b) / 2) < 3), `rain value on the row centre: ${JSON.stringify(r)}`);
  });

  test(`weather at ${w}: a dry 24 hour chart has no mm axis caption and no empty rain band, a wet one keeps both`, async () => {
    const { view } = await get(w, h, undefined, true);
    assert.equal(view.bars, 0, 'no rain bar is visible');
    assert.ok(!view.mmCap.includes('mm'), `captions ${view.mmCap}`);
    assert.equal(view.rbCount, 0, 'no bar columns');
    assert.equal(view.rainVar, '0px', 'no rain band reserved');
    const wet = (await get(w, h, undefined, false)).view;
    assert.ok(wet.bars > 0 && wet.mmCap.includes('mm') && wet.rainVar !== '0px', 'the demo rain keeps its band and caption');
    // a phone plot is as tall as its band; the two-column chart block grows to fill its cell, so it only never exceeds the wet one
    assert.ok(wet.plotH - view.plotH >= (w < 600 ? 30 : 0), `the dry plot is ${wet.plotH - view.plotH} px shorter`);
  });

  test(`weather at ${w}: late in the evening Jetzt and the next mark are as far apart as the other marks`, async () => {
    const { view } = await get(w, h, '2026-11-24T21:20:00+01:00');
    const mid = t => (t.x.l + t.x.r) / 2, d = view.ticks.map(mid);
    assert.equal(view.ticks[0].t, 'Jetzt');
    const first = d[1] - d[0], rest = d.slice(2).map((x, i) => x - d[i + 1]).filter(g => g > 0);
    assert.ok(view.ticks.length >= 4, `ticks ${view.ticks.map(t => t.t)}`);
    assert.ok(first >= Math.min(...rest) * 0.8, `Jetzt to next ${first} px, other gaps ${rest}`);
  });

  test(`weather at ${w}: the day sheet late in the evening has an hour axis and a named now line`, async () => {
    const { sheet } = await get(w, h, '2026-11-24T21:20:00+01:00');
    assert.ok(sheet.chart, 'a chart is drawn, not the quiet text');
    assert.ok(sheet.hours.length >= 2, `hour labels ${sheet.hours}`);
    assert.deepEqual(sheet.nowLabel, ['Jetzt']);
    assert.ok(sheet.chart.b - sheet.lastLabel <= 20, 'the axis labels sit at the foot of the chart box');
  });
}
