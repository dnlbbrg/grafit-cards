// (1) the day sheet chart plots edge to edge (no empty strip right of the line, the fill reaches the frame),
// (2) a window of 6 hours or less labels every 2 hours and "Jetzt" keeps its label at every width without touching
// another label, (3) the daily columns draw the range pill inside a visible track of one height per column.
// Run: node --test tests/wetter-sheet-chart-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-wx33-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const SIZES = [['phone 390', 390, 844, false], ['desktop 1440', 1440, 900, false], ['wall 1280', 1280, 800, true]];
async function open(w, h, wall, time) {
  const target = wall ? { key: `wx33-wall-${w}`, id: 'wall', host: 'wall', screen: 'wall', theme: 'dark', w, h }
    : { key: `wx33-${w}`, id: 'wx', host: 'ha', screen: 'ha', theme: 'dark', w, h, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle, { time });
  await mount(page, { household: 'family', target, palette: wall ? 'grafit-dark' : 'grafit', phase: 'day', key: target.key });
  await page.evaluate(() => { const c = window.__card; c.view = 'wetter'; c.invalidate(); });
  await settle(page);
  return page;
}

// opens the day sheet (0 today, 1 tomorrow) and measures its chart against the frame the user sees
async function sheet(page, day) {
  await page.evaluate(i => { const c = window.__card; c.wtDayOpen(c.week(new Date()).cols[i].ts); }, day);
  await page.waitForTimeout(2600);
  return page.evaluate(() => {
    const c = window.__card, root = c.shadowRoot || c.root, svg = root.querySelector('.sheet .wdc');
    const box = e => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
    const hl = [...svg.querySelectorAll('.hl:not(.nt)')];
    const nt = svg.querySelector('.hl.nt');
    return {
      frame: box(svg), line: box(svg.querySelector('.ln')), area: box(svg.querySelector('.wda')), scale: svg.getBoundingClientRect().width / 360,
      hours: hl.map(e => ({ text: e.textContent, ...box(e) })), now: nt ? { text: nt.textContent, ...box(nt) } : null,
      bands: [...svg.querySelectorAll('.nbd')].map(box),
    };
  });
}

for (const [name, w, h, wall] of SIZES) {
  test(`${name}: the day chart plots edge to edge, the fill reaches the frame`, async () => {
    for (const time of ['2026-11-24T12:20:00+01:00', '2026-11-24T20:20:00+01:00']) {
      const page = await open(w, h, wall, time);
      try {
        for (const day of [0, 1]) {
          const m = await sheet(page, day), pad = 14 * m.scale + 5 * m.scale; // the end point and its stroke
          assert.ok(m.frame.r - m.line.r <= pad, `${time} day ${day}: empty strip ${(m.frame.r - m.line.r).toFixed(1)} px right of the line`);
          assert.ok(Math.abs(m.area.r - m.frame.r) <= 1 && Math.abs(m.area.l - m.frame.l) <= 1, `${time} day ${day}: the fill spans the frame`);
        }
      } finally { await page.context().close(); }
    }
  });

  test(`${name}: a window of 6 hours or less labels every 2 hours, "Jetzt" is named and touches nothing`, async () => {
    const page = await open(w, h, wall, '2026-11-24T20:20:00+01:00'); // 20 to 23: 3 hours left today
    try {
      const m = await sheet(page, 0);
      assert.ok(m.now && m.now.text, 'the now line carries its label');
      assert.ok(m.hours.length >= 1 && m.hours.every(x => Number(x.text) % 2 === 0), `hour labels on even hours: ${m.hours.map(x => x.text)}`);
      for (const x of m.hours) assert.ok(x.r <= m.now.l - 2 || x.l >= m.now.r + 2, `hour ${x.text} touches Jetzt`);
      for (const b of m.bands) assert.ok(m.now.t >= b.b - 0.5 || m.now.r < b.l || m.now.l > b.r, 'Jetzt does not touch the night shading');
      assert.ok(m.now.l >= m.frame.l && m.now.r <= m.frame.r, 'Jetzt is inside the chart');
    } finally { await page.context().close(); }
  });

  test(`${name}: the daily columns draw the range inside a visible track of one size`, async () => {
    const page = await open(w, h, wall, '2026-11-24T12:20:00+01:00');
    try {
      const m = await page.evaluate(() => {
        const c = window.__card, root = c.shadowRoot || c.root;
        const box = e => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
        return [...root.querySelectorAll('.b-week .dc')].map(d => {
          const trk = d.querySelector('.cpw');
          return { trk: box(trk), bg: getComputedStyle(trk).backgroundColor, pill: box(d.querySelector('.cp')), hi: box(d.querySelector('.hi')), lo: box(d.querySelector('.lo')) };
        });
      });
      assert.ok(m.length >= 5, 'columns exist');
      const horizontal = w < 600;
      for (const c of m) {
        assert.ok(!/rgba?\(.*,\s*0\)$/.test(c.bg) && c.bg !== 'transparent', `the track is visible (${c.bg})`);
        assert.ok(c.pill.t >= c.trk.t - 1 && c.pill.b <= c.trk.b + 1 && c.pill.l >= c.trk.l - 1 && c.pill.r <= c.trk.r + 1, 'the pill lies inside the track');
        if (!horizontal) { assert.ok(c.hi.b <= c.trk.t + 0.5 && c.lo.t >= c.trk.b - 0.5, 'high above, low below the track'); assert.ok(c.hi.b >= c.trk.t - 16 && c.lo.t <= c.trk.b + 16, 'the values sit at the track ends'); }
      }
      const key = horizontal ? c => c.trk.r - c.trk.l : c => c.trk.b - c.trk.t;
      assert.ok(Math.max(...m.map(key)) - Math.min(...m.map(key)) <= 1, `one track size: ${m.map(key)}`);
    } finally { await page.context().close(); }
  });
}
