// The weather day sheet drawn in a real browser. The chart is whole (points, value labels, icons, hour labels inside the
// plot), the shaded area lies inside the chart (it spans exactly the line, see wetter-label-placement.test.mjs), and the chart and both paging keys are inside the sheet's visible area.
// Run: node --test tests/wetter-day-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
const SHOTS = process.env.WEATHER_DAY_SHOTS || '';
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-wday-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
});
after(async () => { if (browser) await browser.close(); });

const CASES = [[390, 844], [375, 667], [1440, 900], [1280, 800]].flatMap(([w, h]) => ['light', 'dark'].map(theme => [w, h, theme]));

// opens the sheet of the given day (0 = today, 1 = tomorrow) and measures it in the page
async function measureDay(w, h, theme, dayIndex) {
  const target = { key: `wday-${w}-${theme}`, id: 'wday', host: 'ha', screen: 'ha', theme, w, h, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
    await settle(page);
    await page.evaluate(i => { const c = window.__card; c.wtDayOpen(c.week(new Date()).cols[i].ts); }, dayIndex);
    await page.waitForTimeout(2600); // the entry animations of the chart end
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `day${dayIndex}-${w}x${h}-${theme}.png`) });
    const m = await page.evaluate(() => {
      const root = window.__card.shadowRoot, sheet = root.querySelector('.sheet'), body = root.querySelector('.sheet .sh-body');
      const box = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
      const svg = root.querySelector('.sheet .wdc');
      if (!svg) return { noChart: true };
      const sheetB = box(sheet), bodyB = box(body);
      const nav = box(root.querySelector('.sheet .wdn')), keys = [...root.querySelectorAll('.sheet .wdn .sh-btn')].map(box);
      const q = sel => [...svg.querySelectorAll(sel)].map(box);
      const area = svg.querySelector('.wda');
      return {
        nav, svg: box(svg), sheet: sheetB, body: bodyB, keys, scrolls: body.scrollHeight > body.clientHeight + 1, scrollTop: body.scrollTop,
        area: area ? box(area) : null, bl: box(svg.querySelector('.bl')),
        pts: q('.pt'), nd: q('.nd'), tl: q('.tl'), icons: q('svg.wi'), hl: q('.hl'), hlText: [...svg.querySelectorAll('.hl')].map(e => e.textContent),
        hlVisible: [...svg.querySelectorAll('.hl')].every(e => getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).opacity !== '0'),
      };
    });
    // scrolled to the end of the sheet: where the hour labels and the sticky key row end up, and the fact grid columns
    m.end = await page.evaluate(() => {
      const root = window.__card.shadowRoot, body = root.querySelector('.sheet .sh-body');
      body.scrollTop = body.scrollHeight;
      const top = e => e.getBoundingClientRect().top, left = e => e.getBoundingClientRect().left;
      const hl = [...root.querySelectorAll('.sheet .wdc .hl')].map(e => e.getBoundingClientRect().bottom);
      const facts = {};
      for (const f of root.querySelectorAll('.sheet .wdy .f')) { const c = f.querySelector('.cap'); if (c && !f.querySelector('.f')) facts[c.textContent.trim()] = left(f); }
      return { keyTop: top(root.querySelector('.sheet .wdn')), hlBottom: Math.max(...hl), facts };
    });
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `day${dayIndex}-${w}x${h}-${theme}-end.png`) });
    return m;
  } finally { await page.context().close(); }
}

for (const [w, h, theme] of CASES) {
  test(`weather day sheet at ${w}x${h} ${theme}: the chart is whole inside its plot`, async () => {
    for (const day of [0, 1]) {
      const m = await measureDay(w, h, theme, day);
      assert.ok(!m.noChart, `day ${day} draws a chart`);
      const E = 0.75, S = m.svg, tag = `day ${day}`;
      const inside = (b, what) => assert.ok(b.l >= S.l - E && b.r <= S.r + E && b.t >= S.t - E && b.b <= S.b + E, `${tag}: ${what} ${JSON.stringify(b)} outside the chart ${JSON.stringify(S)}`);
      m.pts.forEach(b => inside(b, 'point'));
      m.nd.forEach(b => inside(b, 'now marker'));
      m.tl.forEach(b => inside(b, 'value label'));
      m.icons.forEach(b => inside(b, 'icon'));
      m.hl.forEach(b => inside(b, 'hour label'));
      assert.ok(m.pts.length >= 2, `${tag}: both end points`);
      assert.ok(m.area && m.area.l >= S.l - E && m.area.r <= S.r + E, `${tag}: the shaded area lies inside the chart (${m.area && m.area.l} to ${m.area && m.area.r})`);
      assert.ok(Math.abs(m.bl.l - S.l) <= E && Math.abs(m.bl.r - S.r) <= E, `${tag}: the baseline spans the chart`);
      assert.ok(m.hl.length >= 2 && m.hlVisible, `${tag}: hour labels exist (${m.hlText})`);
      m.hl.forEach(b => assert.ok(b.t >= m.bl.t - E, `${tag}: hour label under the plot`));
      // the chart is whole in the sheet's visible area, or the body scrolls to show it whole
      const vis = b => b.t >= m.body.t - E && b.b <= m.body.b + E;
      const keysIn = m.keys.every(k => k.t >= m.sheet.t && k.b <= m.sheet.b + E);
      assert.equal(m.keys.length, day === 0 ? 1 : 2, `${tag}: paging keys only, the header X closes`);
      assert.ok(keysIn, `${tag}: keys inside the sheet ${JSON.stringify(m.keys)} ${JSON.stringify(m.sheet)}`);
      if (!m.scrolls) assert.ok(vis(S), `${tag}: chart bottom ${S.b} inside the visible body ${m.body.b}`);
      else {
        assert.ok(S.b - S.t <= m.body.b - m.body.t, `${tag}: the chart is shorter than the visible body`);
        assert.ok(S.t >= m.body.t - E || m.scrollTop > 0, `${tag}: chart top reachable`);
      }
      // the keys never cover the chart: no key overlaps the chart box where the body shows it
      // at rest the sticky key row never cuts an hour label: each is whole above the row or fully below its top edge (revealed by scrolling)
      m.hl.forEach(b => assert.ok(b.b <= m.nav.t + E || b.t >= m.nav.t - E, `${tag}: hour label ${JSON.stringify(b)} cut by the key row at ${m.nav.t}`));
      if (!m.scrolls) for (const k of m.keys) assert.ok(k.t >= S.b - E, `${tag}: key ${k.t} overlaps the chart bottom ${S.b}`);
    }
  });
}

for (const [w, h, theme] of CASES) {
  test(`weather day sheet at ${w}x${h} ${theme}: hour labels clear the sticky key row, facts share one grid`, async () => {
    const m = await measureDay(w, h, theme, 0);
    assert.ok(m.end.hlBottom <= m.end.keyTop + 0.5, `hour labels end at ${m.end.hlBottom}, the key row starts at ${m.end.keyTop}`);
    const F = Object.values(m.end.facts);
    assert.equal(F.length, 6, `six facts (${Object.keys(m.end.facts)})`);
    // order in the markup: rain, wind, humidity, uv, sunrise, sunset: sunrise under rain, sunset under wind, at every width
    assert.ok(Math.abs(F[4] - F[0]) <= 1, `sunrise ${F[4]} under rain ${F[0]}`);
    const under = F[1];
    assert.ok(Math.abs(F[5] - under) <= 1, `sunset ${F[5]} under ${under}`);
  });
}

test('weather day sheet at 1280x800: chart bottom and both paging keys are visible without scrolling', async () => {
  for (const theme of ['light', 'dark']) {
    const m = await measureDay(1280, 800, theme, 1);
    assert.ok(m.svg.b <= m.keys[0].t + 0.75, `${theme}: chart ends at ${m.svg.b}, keys start at ${m.keys[0].t}`);
    assert.ok(m.keys.every(k => k.b <= 800), `${theme}: keys end inside the window`);
  }
});
