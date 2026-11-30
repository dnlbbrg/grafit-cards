// In the day sheet the "Jetzt" line, its dot, its label and the curve's current value ring share one x (+-1 px),
// the curve starts at the now point, the min label keeps 8 px from the dashed line, and the facts grid fills its second
// row in order (Aufgang column 1, Untergang column 2), the ring lies on the curve's first point, the wall sheet fits
// without scrolling. At 390, 1440 and the wall, clock pinned to 10:30 and 20:20, also with the day's minimum on the first hour.
// Run: node --test tests/wetter-now-line-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-w39wx-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const HA = (w, h) => ({ key: `wx39-${w}`, id: 'wx39', host: 'ha', screen: 'ha', theme: 'light', w, h, columns: 1, sections: 1, sidebar: 'none' });
const WALL = (w, h) => ({ key: `wx39-wall${w}`, id: `wall${w}`, host: 'wall', screen: 'wall', theme: 'dark', w, h });
const CASES = [['390', HA(390, 844)], ['1440', HA(1440, 900)], ['wall 1280x800', WALL(1280, 800)], ['wall 1920x1080', WALL(1920, 1080)]];
const TIMES = ['2026-11-24T10:30:00+01:00', '2026-11-24T20:20:00+01:00'];
const MODES = ['forecast', 'minimum on the first hour'];

for (const [name, target] of CASES) for (const NOW of TIMES) for (const mode of MODES) {
  test(`day sheet at ${name}, ${NOW.slice(11, 16)}, ${mode}: now line, dot, label and ring share one x, ring on the curve, facts in order`, async () => {
    const page = await openPage(browser, target, bundle, { time: NOW });
    try {
      await mount(page, { household: 'family', target, palette: target.host === 'wall' ? 'grafit-dark' : 'grafit', phase: 'day', key: target.key });
      await page.evaluate(() => { const c = window.__card; c.view = 'wetter'; c.invalidate(); });
      await settle(page);
      if (mode !== 'forecast') await page.evaluate(() => { for (const h of window.__card.fc.hourly) h.temperature = 2 + new Date(h.datetime).getHours(); });
      await page.evaluate(() => { const c = window.__card; c.wtDayOpen(c.week(new Date()).cols[0].ts, new Date()); });
      await page.waitForTimeout(2600);
      const m = await page.evaluate(() => {
        const c = window.__card, root = c.shadowRoot || c.root, r = e => e.getBoundingClientRect(), cx = e => r(e).left + r(e).width / 2;
        const svg = root.querySelector('.sheet .wdy svg.wdc'), line = svg.querySelector('line.nl');
        const lx = cx(line), ring = [...svg.querySelectorAll('circle.pt')].map(e => cx(e)).sort((a, b) => Math.abs(a - lx) - Math.abs(b - lx))[0];
        const tls = [...svg.querySelectorAll('text.tl')].map(e => r(e));
        const left = e => Math.round(r(e).left), f = [...root.querySelectorAll('.sheet .wdy .wdf .f:not(.sunf)')];
        const sun = [...root.querySelectorAll('.sheet .wdy .sunf > .f')];
        const k = r(svg).width / 360, ringEl = [...svg.querySelectorAll('circle.pt')].sort((a, b) => Math.abs(cx(a) - lx) - Math.abs(cx(b) - lx))[0];
        const [px, py] = svg.querySelector('path.ln').getAttribute('d').match(/-?[\d.]+/g).map(Number);
        const body = root.querySelector('.sheet .sh-body');
        return {
          ringDx: Math.abs(Number(ringEl.getAttribute('cx')) - px) * k, ringDy: Math.abs(Number(ringEl.getAttribute('cy')) - py) * k,
          factsB: Math.max(...[...root.querySelectorAll('.sheet .wdy .f')].map(e => r(e).bottom)), bodyB: r(body).bottom, keyT: r(root.querySelector('.sheet .wdn')).top, keyB: r(root.querySelector('.sheet .wdn')).bottom, line: lx, dot: cx(svg.querySelector('circle.nd')), label: cx(svg.querySelector('text.nt')), ring,
          curveLeft: r(svg.querySelector('path.ln')).left, tlGap: Math.min(...tls.map(b => Math.min(Math.abs(b.left - lx), Math.abs(b.right - lx)))), tlOver: tls.some(b => b.left < lx && b.right > lx),
          cols: f.map(left), sun: sun.map(left),
        };
      });
      for (const k of ['dot', 'label', 'ring']) assert.ok(Math.abs(m[k] - m.line) <= 1, `${k} at ${m[k]}, line at ${m.line}`);
      assert.ok(m.ringDx <= 1 && m.ringDy <= 1, `the ring is ${m.ringDx.toFixed(1)}/${m.ringDy.toFixed(1)} px off the curve's first point`);
      // the sheet body keeps 23 px of sticky key padding below its content, so fit means: nothing is cut off without scrolling
      if (target.host === 'wall' && target.h === 800) assert.ok(m.factsB <= m.keyT && m.keyB <= m.bodyB + 1, `the wall sheet needs scrolling: facts end ${m.factsB}, key ${m.keyT} to ${m.keyB}, body ends ${m.bodyB}`);
      assert.ok(m.curveLeft >= m.line - 2, `curve starts at ${m.curveLeft}, left of the now line at ${m.line}`);
      assert.ok(!m.tlOver && m.tlGap >= 8, `a value label sits ${m.tlGap} px from the line (over: ${m.tlOver})`);
      assert.equal(m.sun[0], m.cols[0], `Aufgang in column 1 (${m.sun[0]} vs ${m.cols[0]})`);
      assert.equal(m.sun[1], m.cols[1], `Untergang in column 2 (${m.sun[1]} vs ${m.cols[1]})`);
    } finally { await page.context().close(); }
  });
}
