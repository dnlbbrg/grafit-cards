// Weather view in a real browser: a temperature label of the 24 hour chart keeps clear of the curve and the now dot,
// the phone's gust caption starts at the chart's start line, the last hint row has equal air above and below, and the day
// sheet's line and fill end at the same x.
// Run: node --test tests/wetter-chart-labels-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-wx28-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function open(w, h, time, theme = 'light') {
  const target = { key: `wx28-${w}`, id: 'wx', host: 'ha', screen: 'ha', theme, w, h, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle, { time });
  await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
  await page.evaluate(() => { const c = window.__card; c.view = 'wetter'; c.invalidate(); });
  await settle(page);
  await page.waitForTimeout(1200);
  return page;
}

for (const [w, h] of [[1280, 800], [390, 844]]) {
  test(`${w} px: no temperature label touches the curve or the now dot (4 px clear)`, async () => {
    for (const hour of [0, 3, 6, 9, 12, 15, 18, 21]) {
      const page = await open(w, h, `2026-11-24T${String(hour).padStart(2, '0')}:20:00+01:00`);
      try {
        const out = await page.evaluate(() => {
          const root = window.__card.shadowRoot, plot = root.querySelector('.b-day .plot'), p = plot.getBoundingClientRect();
          const path = plot.querySelector('.pl .ln'), len = path.getTotalLength(), samples = [];
          for (let s = 0; s <= len; s += 1) { const q = path.getPointAtLength(s); samples.push([q.x, q.y]); }
          const dot = plot.querySelector('.nd2 i').getBoundingClientRect();
          const dotBox = { l: dot.left - p.left, r: dot.right - p.left, t: dot.top - p.top, b: dot.bottom - p.top };
          return [...plot.querySelectorAll('.vl span')].map(e => {
            const r = e.getBoundingClientRect(), box = { l: r.left - p.left, r: r.right - p.left, t: r.top - p.top, b: r.bottom - p.top };
            const near = Math.min(...samples.map(([x, y]) => Math.hypot(Math.max(box.l - x, 0, x - box.r), Math.max(box.t - y, 0, y - box.b))));
            const dd = Math.hypot(Math.max(box.l - dotBox.r, 0, dotBox.l - box.r), Math.max(box.t - dotBox.b, 0, dotBox.t - box.b));
            return { text: e.textContent, near, dd };
          });
        });
        assert.ok(out.length >= 2, 'labels exist');
        for (const l of out) {
          assert.ok(l.near >= 4, `${hour}:20 label "${l.text}" is ${l.near.toFixed(1)} px from the curve`);
          assert.ok(l.dd >= 4, `${hour}:20 label "${l.text}" is ${l.dd.toFixed(1)} px from the now dot`);
        }
      } finally { await page.context().close(); }
    }
  });
}

test('phone: the gust caption starts at the chart start line', async () => {
  const page = await open(390, 844, '2026-11-24T12:00:00+01:00', 'dark');
  try {
    const m = await page.evaluate(() => {
      const root = window.__card.shadowRoot, cap = root.querySelector('.b-day .wcap').getBoundingClientRect(), nl = root.querySelector('.b-day .plot .nl').getBoundingClientRect();
      return { cap: cap.left, nl: nl.left };
    });
    assert.ok(Math.abs(m.cap - m.nl) <= 1, `caption at ${m.cap}, start line at ${m.nl}`);
  } finally { await page.context().close(); }
});

test('phone: the last hint row has equal air above and below', async () => {
  const page = await open(390, 844, '2026-11-24T22:00:00+01:00', 'light');
  try {
    const m = await page.evaluate(() => {
      const root = window.__card.shadowRoot, blk = root.querySelector('.b-notes'), rows = [...blk.querySelectorAll('.nr')];
      if (!rows.length) return null;
      const last = rows[rows.length - 1], tx = last.querySelector('.tx').getBoundingClientRect(), r = last.getBoundingClientRect(), b = blk.getBoundingClientRect();
      return { above: tx.top - r.top, below: b.bottom - tx.bottom, n: rows.length };
    });
    assert.ok(m, 'a hint row exists');
    assert.ok(Math.abs(m.above - m.below) <= 4, `above ${m.above}, below ${m.below}`);
  } finally { await page.context().close(); }
});

test('day sheet: the fill runs to the chart frame on both sides', async () => {
  const page = await open(390, 844, '2026-11-24T12:00:00+01:00', 'dark');
  try {
    await page.evaluate(() => { const c = window.__card; c.wtDayOpen(c.week(new Date()).cols[1].ts); });
    await page.waitForTimeout(2600);
    const m = await page.evaluate(() => {
      const svg = window.__card.shadowRoot.querySelector('.sheet .wdc'), f = svg.getBoundingClientRect(), a = svg.querySelector('.wda').getBoundingClientRect();
      return { aR: a.right, fR: f.right, aL: a.left, fL: f.left };
    });
    assert.ok(Math.abs(m.aR - m.fR) <= 1, `fill ends at ${m.aR}, frame at ${m.fR}`);
    assert.ok(Math.abs(m.aL - m.fL) <= 1, `fill starts at ${m.aL}, frame at ${m.fL}`);
  } finally { await page.context().close(); }
});
