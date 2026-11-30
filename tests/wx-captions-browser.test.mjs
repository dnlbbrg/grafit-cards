// Weather view in a real browser: wrapped captions keep normal leading, the stat grid keeps air to the column
// divider, the phone day list right aligns its max column, the day sheet's now line never crosses a value label.
// Run: node --test tests/wx-captions-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-wx26-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function open(w, h, theme, host = 'ha', time) {
  const target = { key: `wx26-${host}-${w}-${theme}`, id: 'wx', host, screen: host, theme, w, h, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle, time ? { time } : {});
  await mount(page, { household: 'family', target, palette: 'grafit', phase: theme === 'dark' ? 'night' : 'day', key: target.key });
  // the widest stat values of a real house: "> 10 km", four digit pressure, gusts
  await page.evaluate(() => { const c = window.__card, wx = c.wx; c.wx = function () { return { ...wx.call(this), visibility: 24, wind_speed: 13, wind_gust_speed: 24, pressure: 1022, humidity: 83 }; }; c.view = 'wetter'; c.invalidate(); });
  await settle(page);
  await page.waitForTimeout(3600);
  return page;
}

describe('weather captions', { concurrency: true }, () => {
  test('phone: a wrapped block caption keeps normal leading and the side caption sits on its first line or under it', async () => {
    const page = await open(390, 844, 'dark');
    try {
      const m = await page.evaluate(() => {
        const root = window.__card.shadowRoot, hd = root.querySelector('.b-week .hd'), cap = hd.querySelector('.cap:first-child'), side = hd.querySelector('.cap:last-child');
        const cs = getComputedStyle(cap), r = side.getBoundingClientRect(), c = cap.getBoundingClientRect();
        const lh = parseFloat(cs.lineHeight) / parseFloat(cs.fontSize);
        return { lh: isNaN(lh) ? 1.2 : lh, lines: Math.round(c.height / parseFloat(cs.lineHeight)), sideTop: r.top, capTop: c.top, sideBottom: r.bottom, capH: c.height };
      });
      assert.ok(m.lh >= 1.2, `caption line height ${m.lh}`);
      assert.ok(m.sideTop < m.capTop + m.capH / Math.max(1, m.lines) + 2 || m.sideTop >= m.capTop + m.capH - 1, 'side caption starts on the first line or wholly under the caption, never beside a later line');
    } finally { await page.context().close(); }
  });

  for (const [w, h, host] of [[1024, 768, 'ha'], [1066, 800, 'ha'], [1280, 800, 'ha'], [1440, 900, 'ha']]) {
    test(`${host} ${w}: stat grid values keep 16 px to the column divider`, async () => {
      const page = await open(w, h, 'dark', host);
      try {
        const m = await page.evaluate(() => {
          const root = window.__card.shadowRoot, now = root.querySelector('.b-now'), day = root.querySelector('.b-day');
          const edge = day.getBoundingClientRect().left;
          let max = 0;
          for (const f of root.querySelectorAll('.b-now .fx .f > *')) { const g = document.createRange(); g.selectNodeContents(f); max = Math.max(max, g.getBoundingClientRect().right); }
          const cs = getComputedStyle(now), fx = root.querySelector('.b-now .fx').getBoundingClientRect(), nr = now.getBoundingClientRect();
          return { gap: edge - max, left: fx.left - nr.left, right: nr.right - fx.right, pr: parseFloat(cs.paddingRight) };
        });
        assert.ok(m.gap >= 16, `${m.gap} px between the last value and the divider`);
        assert.ok(Math.abs(m.left - (m.right - m.pr)) < 2 || m.right >= m.pr - 1, `grid padding left ${m.left}, right ${m.right}`);
      } finally { await page.context().close(); }
    });
  }

  test('phone: the day list max column ends at the rule', async () => {
    const page = await open(390, 844, 'light');
    try {
      const m = await page.evaluate(() => {
        const root = window.__card.shadowRoot, cols = root.querySelector('.b-week .cols').getBoundingClientRect();
        return [...root.querySelectorAll('.b-week .dc .hi')].map(e => { const g = document.createRange(); g.selectNodeContents(e); return cols.right - g.getBoundingClientRect().right; });
      });
      for (const d of m) assert.ok(d >= 0 && d < 1.5, `max value ends ${d} px before the rule`);
    } finally { await page.context().close(); }
  });

  for (const theme of ['dark', 'light']) test(`phone ${theme}: the day sheet now line never crosses a value label`, async () => {
    const page = await open(390, 844, theme, 'ha', '2026-11-24T06:20:00+01:00');
    try {
      await page.evaluate(() => { const c = window.__card; c.wtDayOpen(c.week(new Date()).cols[0].ts); });
      await page.waitForTimeout(1500);
      const m = await page.evaluate(() => {
        const root = window.__card.shadowRoot, svg = root.querySelector('.sheet .wdc'), nl = svg.querySelector('.nl');
        const x = nl.getBoundingClientRect().left;
        return [...svg.querySelectorAll('.tl')].map(t => { const r = t.getBoundingClientRect(); return { text: t.textContent, l: r.left, r: r.right, crosses: x > r.left - 3 && x < r.right + 3 }; });
      });
      for (const l of m) assert.ok(!l.crosses, `now line crosses label ${l.text} (${l.l}..${l.r})`);
    } finally { await page.context().close(); }
  });
});
