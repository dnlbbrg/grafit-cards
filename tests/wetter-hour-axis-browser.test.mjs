// the 24 hour chart on a phone. The hour axis never drops a single label in the middle of its pattern: the mark
// that would touch "Jetzt" stays as a tick with an empty label, so the gust row under it has a value in every slot, and
// the "Jetzt" text keeps at least 6 px to the night shading (an opaque chip when an edge is that close).
// Run: node --test tests/wetter-hour-axis-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-wx32-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function open(w, time, theme) {
  const target = { key: `wx32-${w}`, id: 'wx', host: 'ha', screen: 'ha', theme, w, h: 844, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle, { time });
  await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
  await page.evaluate(() => { const c = window.__card; c.view = 'wetter'; c.invalidate(); });
  await settle(page);
  return page;
}

const measure = page => page.evaluate(() => {
  const r = window.__card.root;
  const box = e => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
  const ink = e => { const g = document.createRange(); g.selectNodeContents(e); const b = g.getBoundingClientRect(); return { l: b.left, r: b.right }; };
  const ticks = [...r.querySelectorAll('.axr .tk')].map(e => ({ x: e.getBoundingClientRect().left, label: e.textContent, now: e.classList.contains('now'), span: e.querySelector('span') }));
  const now = ticks[0].span;
  return {
    ticks: ticks.map(t => ({ x: t.x, label: t.label })),
    gusts: [...r.querySelectorAll('.wrow .wk')].map(e => ({ x: e.getBoundingClientRect().left + 18, text: e.querySelector('b').textContent, ink: ink(e.querySelector('b')) })),
    bands: [...r.querySelectorAll('.plot .nb')].map(box),
    now: { ink: ink(now), box: box(now), bg: getComputedStyle(now).backgroundColor },
  };
});

// local times with the sunset just after "Jetzt" (night shading edge beside the label) and the 18 h mark one gap away
for (const w of [375, 390]) for (const time of ['2026-11-24T16:20:00+01:00', '2026-11-24T15:50:00+01:00', '2026-11-24T17:05:00+01:00']) for (const theme of ['dark', 'light']) {
  test(`${w} px ${theme} ${time.slice(11, 16)}: even ticks, a gust value under every tick, "Jetzt" keeps 6 px to the shading`, async () => {
    const page = await open(w, time, theme);
    try {
      const m = await measure(page);
      assert.equal(m.gusts.length, m.ticks.length, 'the gust row has one value per tick');
      m.ticks.forEach((t, k) => assert.ok(Math.abs(m.gusts[k].x - (t.x)) < 1, `gust ${k} sits under its tick`));
      // a regular pattern only: every tick carries its label, none is left blank
      assert.ok(m.ticks.every(t => t.label), `a tick lost its label: ${m.ticks.map(t => t.label)}`);
      const gaps = m.ticks.slice(1).map((t, k, arr) => (k ? t.x - arr[k - 1].x : null)).slice(1);
      assert.ok(gaps.length >= 3 && Math.max(...gaps) - Math.min(...gaps) < 1.5, `uneven ticks ${gaps}`);
      // gust values never touch each other
      for (let k = 1; k < m.gusts.length; k++) assert.ok(m.gusts[k].ink.l - m.gusts[k - 1].ink.r >= 2, `gust values ${k - 1} and ${k} touch`);
      // "Jetzt" against every visible night edge: a clear 6 px, or an opaque chip with 6 px around the text
      const { ink, box, bg } = m.now, opaque = !/rgba?\(.*,\s*0\)$/.test(bg) && bg !== 'transparent';
      for (const b of m.bands) for (const e of [b.l, b.r]) {
        if (e < ink.l - 6 || e > ink.r + 6) continue;
        assert.ok(opaque, `night edge ${e.toFixed(1)} is within 6 px of the text ${ink.l.toFixed(1)}..${ink.r.toFixed(1)}`);
        assert.ok(ink.l - box.l >= 5.5 && box.r - ink.r >= 5.5, 'the chip keeps 6 px around the text');
      }
    } finally { await page.context().close(); }
  });
}
