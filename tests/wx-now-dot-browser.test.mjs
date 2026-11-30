// Weather view in a real browser: the now dot sits on the range bar without a halo crescent, the night shading and
// the day sheet's area fill are visible (contrast measured, both themes), the stat grid has air under the sentence and
// between its labels, the week head keeps its range summary on the first line.
// Run: node --test tests/wx-now-dot-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-wx25-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// runs in the page: the colour as [r, g, b, a], and the contrast ratio of two opaque colours
const PAGE_LIB = `
  window.__rgba = c => { const m = c.match(/[\\d.]+/g).map(Number), k = c.startsWith('color(') ? 255 : 1; return [m[0] * k, m[1] * k, m[2] * k, m.length > 3 ? m[3] : 1]; };
  window.__bgOf = el => { const t = document.createElement('i'); t.style.cssText = 'position:absolute;background:var(--bg)'; el.appendChild(t); const c = __rgba(getComputedStyle(t).backgroundColor); t.remove(); return c; };
  window.__over = (f, b) => [0, 1, 2].map(i => f[i] * f[3] + b[i] * (1 - f[3]));
  window.__lum = c => { const k = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * k[0] + .7152 * k[1] + .0722 * k[2]; };
  window.__ratio = (a, b) => { const x = __lum(a), y = __lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };`;

async function open(w, h, theme, view = 'wetter') {
  const target = { key: `wx25-${w}-${theme}`, id: 'wx', host: 'ha', screen: 'ha', theme, w, h, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle, {});
  await mount(page, { household: 'family', target, palette: 'grafit', phase: theme === 'dark' ? 'night' : 'day', key: target.key });
  await page.evaluate(v => { const c = window.__card; c.view = v; c.invalidate(); }, view);
  await settle(page);
  await page.waitForTimeout(3600);
  await page.evaluate(PAGE_LIB);
  return page;
}

describe('weather now dot', { concurrency: true }, () => {
  for (const theme of ['dark', 'light']) {
    test(`phone ${theme}: the now dot sits inside its range bar track, no halo ring cuts the bar; the head keeps the range on line one or puts it under the title`, async () => {
      const page = await open(390, 844, theme);
      try {
        const m = await page.evaluate(() => {
          const root = window.__card.shadowRoot, row = root.querySelector('.dc.td'), cd = row.querySelector('.cd'), trk = row.querySelector('.cpw');
          const a = cd.getBoundingClientRect(), t = trk.getBoundingClientRect(), cs = getComputedStyle(cd);
          const hd = [...root.querySelectorAll('.b-week .hd > .cap')].map(e => e.getBoundingClientRect());
          return { dotL: a.left - t.left, dotR: t.right - a.right, border: parseFloat(cs.borderTopWidth), shadow: cs.boxShadow, hd: hd.map(r => ({ t: r.top, b: r.bottom })) };
        });
        assert.ok(m.dotL >= 0 && m.dotR >= 0, `dot ${m.dotL} px from the track start, ${m.dotR} px from its end`);
        assert.equal(m.border, 0, 'no ring around the dot (it would cut a pale crescent into the bar)');
        assert.ok(Math.abs(m.hd[1].t - m.hd[0].t) < 4 || m.hd[1].t >= m.hd[0].b - 1, `range summary top ${m.hd[1].t} vs title ${m.hd[0].t} to ${m.hd[0].b}: on the title's first line or wholly under it`);
      } finally { await page.context().close(); }
    });

    test(`desktop ${theme}: night shading and stat grid`, async () => {
      const page = await open(1440, 900, theme);
      try {
        const m = await page.evaluate(() => {
          const root = window.__card.shadowRoot, nb = root.querySelector('.b-day .nb i'), blk = root.querySelector('.b-day');
          const base = __bgOf(blk);
          const night = __over(__rgba(getComputedStyle(nb).backgroundColor), base.slice(0, 3));
          const sm = root.querySelector('.b-now .sm').getBoundingClientRect(), fx = root.querySelector('.b-now .fx .f').getBoundingClientRect();
          const caps = [...root.querySelectorAll('.b-now .fx .f:nth-child(-n+3) .cap')].map(e => { const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top }; });
          // The grid is two columns where three do not fit with the gutter, so only captions that share a row are compared
          const gaps = [];
          for (let i = 1; i < caps.length; i++) if (Math.abs(caps[i].t - caps[i - 1].t) < 2) gaps.push(caps[i].l - caps[i - 1].r);
          return { ratio: __ratio(night, base.slice(0, 3)), gapUnderSentence: fx.top - sm.bottom, gaps };
        });
        assert.ok(m.ratio >= 1.18, `night band against the card ${m.ratio.toFixed(3)}:1`);
        assert.ok(m.gapUnderSentence >= 16, `${m.gapUnderSentence} px between sentence and stats`);
        assert.ok(m.gaps.length >= 1, 'two captions share a row');
        for (const g of m.gaps) assert.ok(g >= 20, `labels ${g} px apart`);
      } finally { await page.context().close(); }
    });

    test(`phone ${theme}: day sheet area fill is a gradient that follows the curve, bands stay visible`, async () => {
      const page = await open(390, 844, theme);
      try {
        await page.evaluate(() => { const c = window.__card; c.wtDayOpen(c.week(new Date()).cols[0].ts); });
        await page.waitForTimeout(1500);
        const m = await page.evaluate(() => {
          const root = window.__card.shadowRoot, area = root.querySelector('.sheet .wda'), nbd = root.querySelector('.sheet .nbd');
          const sheet = root.querySelector('.sheet .sh-body') || root.querySelector('.sheet');
          const base = __bgOf(root.querySelector('.sheet'));
          const fill = getComputedStyle(area).fill;
          const night = __over(__rgba(getComputedStyle(nbd).fill), base.slice(0, 3));
          return { fill, ratio: __ratio(night, base.slice(0, 3)), op: getComputedStyle(area).opacity };
        });
        assert.match(m.fill, /url\(/, `area fill is ${m.fill}: a gradient, not a flat tone equal to the night band`);
        assert.ok(m.ratio >= 1.18, `sheet night band against the sheet ${m.ratio.toFixed(3)}:1`);
      } finally { await page.context().close(); }
    });
  }

  test('narrow desktop: the stat grid does not overflow its column', async () => {
    const page = await open(1024, 768, 'light');
    try {
      const m = await page.evaluate(() => { const fx = window.__card.shadowRoot.querySelector('.b-now .fx'); return { sw: fx.scrollWidth, cw: fx.clientWidth }; });
      assert.ok(m.sw <= m.cw + 1, `grid ${m.sw} px in a column of ${m.cw}`);
    } finally { await page.context().close(); }
  });
});
