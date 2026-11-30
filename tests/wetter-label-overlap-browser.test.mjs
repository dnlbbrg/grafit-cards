// Weather view in a real browser: a value label of the 24 hour chart never overlaps another label (sunrise, sunset,
// hour axis, rain, warning, other value labels), the curve or the now dot, also with the low point right next to sunrise
// or sunset; the now dot has one size and one halo in every theme; the night band stands out as much in dark as in light.
// Run: node --test tests/wetter-label-overlap-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-wx29-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const TIME = '2026-11-24T12:20:00+01:00'; // the family world: sunset 16:20, sunrise 7:45 the next morning
async function open(w, h, theme, wall = false) {
  const target = wall ? { key: `wx29-wall-${w}-${theme}`, id: 'wall', host: 'wall', screen: 'wall', theme, w, h }
    : { key: `wx29-${w}-${theme}`, id: 'wx', host: 'ha', screen: 'ha', theme, w, h, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle, { time: TIME });
  await mount(page, { household: 'family', target, palette: wall ? (theme === 'dark' ? 'grafit-dark' : 'grafit-day') : 'grafit', phase: 'day', key: target.key });
  await page.evaluate(() => { const c = window.__card; c.view = 'wetter'; c.invalidate(); });
  await settle(page);
  return page;
}

// the temperatures of the window: a flat frost night whose lowest hour is `low` (local hour), as on the real house
async function lowAt(page, low) {
  await page.evaluate(low => {
    const c = window.__card;
    c.fc = { ...c.fc, hourly: c.fc.hourly.map(h => {
      const d = new Date(h.datetime), dh = (d.getHours() - low + 36) % 24 - 12; // signed hours to `low`, wrapped
      return { ...h, temperature: -4 + Math.min(3, Math.abs(dh) * 0.45) };
    }) };
    c.invalidate();
  }, low);
  await settle(page);
}

// every value label against every other label, the curve and the now dot (plot coordinates)
const measure = page => page.evaluate(() => {
  const root = window.__card.root, plot = root.querySelector('.b-day .plot'), p = plot.getBoundingClientRect();
  const box = e => { const r = e.getBoundingClientRect(); return { l: r.left - p.left, r: r.right - p.left, t: r.top - p.top, b: r.bottom - p.top, text: e.textContent.trim() }; };
  const path = plot.querySelector('.pl .ln'), len = path.getTotalLength(), curve = [];
  for (let s = 0; s <= len; s += 1) { const q = path.getPointAtLength(s); curve.push([q.x, q.y]); }
  const others = [...root.querySelectorAll('.b-day .sl, .b-day .tk span, .b-day .rl span, .b-day .wb .cap')].map(box).filter(b => b.r > b.l);
  return { vl: [...plot.querySelectorAll('.vl span')].map(e => ({ ...box(e), ex: e.classList.contains('ex') })), others, curve, dot: box(plot.querySelector('.nd2 i')) };
});
const gap = (a, b) => Math.hypot(Math.max(a.l - b.r, 0, b.l - a.r), Math.max(a.t - b.b, 0, b.t - a.b));

const SIZES = [['phone 375', 375, 812], ['phone 390', 390, 844], ['tablet 768', 768, 1024], ['desktop 1280', 1280, 800], ['wall 1280', 1280, 800, true]];
for (const [name, w, h, wall] of SIZES) {
  for (const [where, low] of [['sunrise', 6], ['sunset', 18]]) {
    test(`${name}: a low point next to ${where}: no value label overlaps a label, the curve or the now dot`, async () => {
      const page = await open(w, h, 'light', wall);
      try {
        await lowAt(page, low);
        const m = await measure(page);
        assert.ok(m.others.some(o => /\d:\d\d/.test(o.text)), 'a sun label is drawn');
        assert.equal(m.vl.filter(l => l.ex).length, 2, 'both extremes keep their label');
        assert.ok(m.vl.some(l => l.ex && l.text === '−4°'), 'the low label is shown');
        for (const [i, l] of m.vl.entries()) {
          for (const o of [...m.others, ...m.vl.filter((_, j) => j !== i)]) assert.ok(gap(l, o) >= 2, `"${l.text}" overlaps "${o.text}" (${JSON.stringify(l)} ${JSON.stringify(o)})`);
          const near = Math.min(...m.curve.map(([x, y]) => Math.hypot(Math.max(l.l - x, 0, x - l.r), Math.max(l.t - y, 0, y - l.b))));
          assert.ok(near >= 4, `"${l.text}" is ${near.toFixed(1)} px from the curve`);
          assert.ok(gap(l, m.dot) >= 4, `"${l.text}" is ${gap(l, m.dot).toFixed(1)} px from the now dot`);
        }
      } finally { await page.context().close(); }
    });
  }
}

// the dot right after a render and after a second one: full size, the same halo in light and dark, on the wall and in HA
test('the now dot has one size and one halo in every theme and screen, also right after a render', async () => {
  const seen = [];
  for (const [w, h, wall] of [[1280, 800, true], [390, 844, false]]) for (const theme of ['light', 'dark']) {
    const page = await open(w, h, theme, wall);
    try {
      for (const again of [false, true]) {
        if (again) await page.evaluate(() => { const c = window.__card; c._wtFill = null; c._wtDone = false; c.invalidate(); });
        await page.waitForTimeout(again ? 120 : 0);
        const d = await page.evaluate(() => {
          const i = window.__card.root.querySelector('.b-day .nd2 i'), r = i.getBoundingClientRect(), cs = getComputedStyle(i);
          const sh = /(\d+(?:\.\d+)?)px\s*$/.exec(cs.boxShadow.replace(/^.*?\)\s*/, '')) || /0px 0px 0px (\d+(?:\.\d+)?)px/.exec(cs.boxShadow);
          const alpha = /rgba?\([^)]*?,\s*([\d.]+)\)|\/\s*([\d.]+)\)/.exec(cs.boxShadow);
          return { w: r.width, shadow: cs.boxShadow, spread: sh ? Number(sh[1]) : 0, alpha: alpha ? Number(alpha[1] || alpha[2]) : 1 };
        });
        seen.push({ where: `${wall ? 'wall' : 'ha'} ${w} ${theme}${again ? ' after a render' : ''}`, ...d });
      }
    } finally { await page.context().close(); }
  }
  for (const s of seen) {
    assert.ok(Math.abs(s.w - 12) <= 0.5, `${s.where}: dot ${s.w} px wide`);
    assert.equal(s.spread, seen[0].spread, `${s.where}: halo ${s.shadow}`);
    assert.ok(s.spread >= 4, `${s.where}: halo ${s.shadow}`);
    assert.ok(Math.abs(s.alpha - seen[0].alpha) <= 0.01, `${s.where}: halo ${s.shadow} vs ${seen[0].shadow}`);
  }
});

// CIE L* of a computed colour painted over a surface colour (a see-through band blends with the surface it lies on)
const lightness = page => page.evaluate(() => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  window.__L = (css, under = css) => {
    for (const c of [under, css]) { cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); }
    const y = [...cv.getImageData(0, 0, 1, 1).data.slice(0, 3)].map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    const Y = 0.2126 * y[0] + 0.7152 * y[1] + 0.0722 * y[2];
    return Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y;
  };
});

test('the night band stands out from its surface as much in dark as in light, on the view and in the day sheet', async () => {
  const d = {};
  for (const theme of ['light', 'dark']) {
    const page = await open(1280, 800, theme);
    try {
      await lightness(page);
      d[theme] = await page.evaluate(async () => {
        const c = window.__card, root = c.root, bg = e => { while (e && getComputedStyle(e).backgroundColor === 'rgba(0, 0, 0, 0)') e = e.parentElement || e.getRootNode().host; return getComputedStyle(e).backgroundColor; };
        const band = root.querySelector('.b-day .nb i'), under = bg(band.parentElement), view = Math.abs(window.__L(getComputedStyle(band).backgroundColor, under) - window.__L(under));
        c.wtDayOpen(c.week(new Date()).cols[0].ts);
        await new Promise(r => setTimeout(r, 2600));
        const rect = root.querySelector('.sheet .wdc .nbd'), surf = bg(root.querySelector('.sheet .wdy')), sheet = Math.abs(window.__L(getComputedStyle(rect).fill, surf) - window.__L(surf));
        return { view, sheet };
      });
    } finally { await page.context().close(); }
  }
  for (const k of ['view', 'sheet']) {
    assert.ok(d.dark[k] >= 6, `${k}: dark band only ${d.dark[k].toFixed(1)} L* from its surface`);
    assert.ok(Math.abs(d.dark[k] - d.light[k]) <= 2, `${k}: dark ${d.dark[k].toFixed(1)} vs light ${d.light[k].toFixed(1)} L*`);
  }
});
