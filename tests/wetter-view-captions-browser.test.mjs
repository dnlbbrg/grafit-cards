// Weather view in a real browser: a wrapped side caption sits left under its title, the status text is not tracked
// capitals, the chart block fills a taller cell, the day sheet has one way to close, MORGEN keeps air before its icon.
// Run: node --test tests/wetter-view-captions-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-wx24-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function measure(w, h, tall) {
  const target = { key: `wx24-${w}`, id: 'wx', host: 'ha', screen: 'ha', theme: 'light', w, h, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle, {});
  try {
    await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
    await page.evaluate(() => { const c = window.__card; c.view = 'wetter'; c.invalidate(); });
    await settle(page);
    if (tall) await page.evaluate(() => { const s = document.createElement('style'); s.textContent = '.v-wetter .b-now{min-height:520px}'; window.__card.shadowRoot.appendChild(s); window.__card.invalidate(); });
    await page.waitForTimeout(3600);
    const view = await page.evaluate(() => {
      const root = window.__card.shadowRoot, box = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
      const textBox = e => { const g = document.createRange(); g.selectNodeContents(e); return box(g); };
      const caps = sel => [...root.querySelectorAll(`${sel} .hd > .cap`)].map(box);
      const blk = root.querySelector('.b-day'), cht = root.querySelector('.b-day .cht');
      const dn = [...root.querySelectorAll('.dc')].map(d => ({ name: textBox(d.querySelector('.dn')), icon: box(d.querySelector('.ci')) }));
      const axis = Math.max(...[...root.querySelectorAll('.b-day .axr .tk span')].map(e => box(e).b));
      const vl = [...root.querySelectorAll('.b-day .vl span')].map(e => box(e).t);
      return {
        day: caps('.b-day'), hdR: { day: box(root.querySelector('.b-day .hd')).r, notes: box(root.querySelector('.b-notes .hd')).r }, notes: caps('.b-notes'), week: caps('.b-week'), status: getComputedStyle(root.querySelector('.b-notes .hd > .cap:last-child')).textTransform,
        spare: blk.getBoundingClientRect().bottom - parseFloat(getComputedStyle(blk).paddingBottom) - box(cht).b, rowH: box(blk).b - box(blk).t, chtH: box(cht).b - box(cht).t,
        dn, axis, vlTop: vl.length ? Math.min(...vl) : 0,
      };
    });
    await page.evaluate(() => { const c = window.__card; c.wtDayOpen(c.week(new Date()).cols[1].ts); });
    await page.waitForTimeout(1500);
    const sheet = await page.evaluate(() => {
      const root = window.__card.shadowRoot, btns = [...root.querySelectorAll('.sheet .wdn .sh-btn')];
      return { texts: btns.map(b => b.textContent), close: !!root.querySelector('.sheet .wdn [data-a="sheet-close"]'), edge: btns.map(b => getComputedStyle(b).borderBottomWidth), bg: btns.map(b => getComputedStyle(b).backgroundColor) };
    });
    return { view, sheet };
  } finally { await page.context().close(); }
}

test('phone: wrapped side captions sit right-aligned under the title, the status is a sentence, labels clear the axis, MORGEN has air', async () => {
  const { view } = await measure(390, 844);
  for (const k of ['day', 'notes']) {
    const [a, b] = view[k];
    if (b.t > a.b - 2) assert.ok(Math.abs(b.r - view.hdR[k]) < 1, `${k}: the wrapped caption ends at ${b.r}, the head at ${view.hdR[k]}`);
  }
  assert.ok(view.day[1].t > view.day[0].b - 2, 'the 24 hour head does wrap on a phone (the case under test)');
  assert.equal(view.status, 'none');
  assert.ok(view.vlTop - view.axis >= 6, `top value label ${view.vlTop - view.axis} px under the axis labels`);
  for (const d of view.dn) assert.ok(d.icon.l - d.name.r >= 10, `name ends ${d.icon.l - d.name.r} px before its icon`);
});

test('desktop: the chart block fills a taller cell', async () => {
  const { view } = await measure(1440, 900, true);
  assert.ok(view.spare <= 8, `${view.spare} px left empty under the chart (cell ${view.rowH}, chart ${view.chtH})`);
});

test('phone day sheet: paging keys only, flat, no second close key', async () => {
  const { sheet } = await measure(390, 844);
  assert.equal(sheet.close, false);
  assert.equal(sheet.texts.length, 2);
  assert.deepEqual(sheet.edge, ['1px', '1px']);
});
