// The day sheet's stat grid has equal column tracks, every cell the same structure (label, value, sub-line, reserved
// when empty), and sunrise and sunset share the row evenly. Checked with a day that has gusts and one without.
// Run: node --test tests/wetter-stat-grid-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-w36wx-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const HA = (w, h) => ({ key: `wx36-${w}`, id: 'wx36', host: 'ha', screen: 'ha', theme: 'light', w, h, columns: 1, sections: 1, sidebar: 'none' });
const CASES = [['390', HA(390, 844)], ['1440', HA(1440, 900)], ['wall', { key: 'wx36-wall', id: 'wall', host: 'wall', screen: 'wall', theme: 'dark', w: 1280, h: 800 }]];

async function measure(target, gusts) {
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: target.host === 'wall' ? 'grafit-dark' : 'grafit', phase: 'day', key: target.key });
    await page.evaluate(() => { const c = window.__card; c.view = 'wetter'; c.invalidate(); });
    await settle(page);
    await page.evaluate(g => { const c = window.__card; if (!g) { const strip = x => ({ ...x, wind_gust_speed: undefined }); c.fc = { hourly: c.fc.hourly.map(strip), daily: c.fc.daily.map(strip) }; } const col = c.week(new Date()).cols[0]; c.wtDayOpen(col.ts); }, gusts);
    await page.waitForTimeout(2600);   // the sheet entry animation ends
    return await page.evaluate(g => {
      const c = window.__card;
      const root = c.shadowRoot || c.root, grid = root.querySelector('.sheet .wdy .wdf');
      const r = e => e.getBoundingClientRect();
      const cells = [...grid.querySelectorAll('.f')].filter(f => !f.querySelector('.f')).map(f => ({ cap: f.querySelector('.cap').textContent.trim(), l: r(f).left, w: r(f).width, h: r(f).height, sb: !!f.querySelector('.sb'), sub: (f.querySelector('.sb') || {}).textContent }));
      return { tracks: getComputedStyle(grid).gridTemplateColumns.split(' ').map(parseFloat), gap: parseFloat(getComputedStyle(grid).columnGap), cells, gl: r(grid).left, gw: r(grid).width, gusts: /km\/h/.test(grid.textContent) && grid.querySelectorAll('.sb').length };
    }, gusts);
  } finally { await page.context().close(); }
}

for (const [name, target] of CASES) for (const gusts of [true, false]) {
  test(`day sheet stats at ${name} ${gusts ? 'with' : 'without'} gusts: equal tracks, same cell structure, sunrise and sunset even`, async () => {
    const m = await measure(target, gusts);
    assert.ok(m.tracks.length >= 2, 'a multi column grid');
    for (const t of m.tracks) assert.ok(Math.abs(t - m.tracks[0]) <= 1, `equal tracks ${m.tracks}`);
    assert.equal(m.cells.length, 6);
    assert.ok(m.cells.every(c => c.sb), 'every cell has a sub-line (reserved when empty)');
    const [rain, wind, hum, uv, rise, set] = m.cells;
    assert.equal(/\d/.test(wind.sub), gusts, `the wind sub-line ${gusts ? 'names the gusts' : 'is empty'}: ${JSON.stringify(wind.sub)}`);
    assert.ok(Math.abs(hum.h - rain.h) <= 1 && Math.abs(wind.h - rain.h) <= 1 && Math.abs(uv.h - rain.h) <= 1, 'the fact cells share one height');
    if (m.tracks.length === 4) {
      const t = m.tracks[0] + m.gap;
      [rain, wind, hum, uv].forEach((c, i) => assert.ok(Math.abs(c.l - (m.gl + i * t)) <= 1, `${c.cap} on track ${i}: ${JSON.stringify(m)}`));
      assert.ok(Math.abs(rise.l - m.gl) <= 1 && Math.abs(set.l - (m.gl + t)) <= 1, 'sunrise and sunset fill tracks 1 and 2 in order');
      assert.ok(Math.abs(rise.w - set.w) <= 1 && Math.abs(rise.w - m.tracks[0]) <= 1, 'both take one track');
    } else {
      assert.ok(Math.abs(rise.l - rain.l) <= 1 && Math.abs(set.l - wind.l) <= 1, 'sunrise under rain, sunset under wind');
    }
  });
}
