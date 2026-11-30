// The Home card's battery gauge labels keep their words (headless Chromium, the built bundle): three batteries with long
// names show whole words on every HA screen (phone, tablet, desktop) and on the wall, never "BATT…". Run: node --test tests/energy-battery-label-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { cases, openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-batt-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const NAMES = ['SolarEdge Batterie', 'Zaunkraftwerk Akku', 'Balkonkraftwerk'];

// every screen the Home card is used on: the phone, both tablets, the 4 column desktop and the portrait wall (the landscape wall sheet has no battery gauges)
const TARGETS = ['ha-phone', 'ha-phone-small', 'ha-tablet-p', 'ha-tablet-l', 'ha-desktop', 'ha-masonry', 'wall-p'];

for (const id of TARGETS) {
  test(`${id}: battery labels draw every word whole, in their own box, and the footer stays inside the card`, async () => {
    const c = cases().find(c => c.household === 'longnames' && c.target.id === id && c.target.theme !== 'dark' && c.palette !== 'ha');
    const page = await openPage(browser, c.target, bundle); await mount(page, c); await settle(page);
    try {
      const m = await page.evaluate(async names => {
        const card = window.__card, es = card.plan.home.energy;
        // three batteries with a state of charge each (the plan's own { id, name } shape): the demo house has two
        es.batteries = names.map((name, i) => ({ id: es.batteries[i % es.batteries.length].id, name }));
        card._homeSig = null; card.invalidate();
        await new Promise(r => setTimeout(r, 500));
        const rows = [...card.root.querySelectorAll('.bt:not(.more) .cap')].map(e => {
          const t = e.firstChild, box = e.getBoundingClientRect(), words = [];
          for (const w of e.textContent.matchAll(/\S+/g)) {
            const r = document.createRange(); r.setStart(t, w.index); r.setEnd(t, w.index + w[0].length);
            const rects = [...r.getClientRects()];
            words.push({ w: w[0], joints: (w[0].match(/\u00AD/g) || []).length, lines: new Set(rects.filter(q => q.width > 0).map(q => Math.round(q.top))).size, over: Math.max(...rects.map(q => q.right)) - box.right });
          }
          return { text: e.textContent, clipped: e.scrollWidth - e.clientWidth, words, box: box.width, bottom: box.bottom, drawn: getComputedStyle(e).overflow };
        });
        const gauges = [...card.root.querySelectorAll('.bt:not(.more) .gauge')].map(g => { const q = g.getBoundingClientRect(); return { l: q.left, r: q.right }; });
        const bt = card.root.querySelector('.batts'), en = bt.parentElement.getBoundingClientRect(), ba = bt.getBoundingClientRect();
        const root = card.root.host.getBoundingClientRect(), host = card.root.host;
        return { rows, gauges, footerOver: Math.max(ba.bottom - en.bottom, ba.right - en.right), pageOver: host.scrollWidth - host.clientWidth, root: root.width };
      }, NAMES);
      assert.equal(m.rows.length, 3, JSON.stringify(m.rows));
      for (const r of m.rows) for (const w of r.words) {
        // a word may break only where the card's own hyphenation set a joint (a compound's seam), never anywhere else
        assert.ok(w.lines <= w.joints + 1, `${r.text}: "${w.w}" is broken over ${w.lines} lines in a ${r.box} px label`);
        assert.ok(w.over <= 1, `${r.text}: "${w.w}" is drawn ${w.over} px past its ${r.box} px label`);
      }
      for (const r of m.rows) assert.ok(r.clipped <= 1, `${r.text}: the label is clipped by ${r.clipped} px`);
      for (const g of m.gauges) {
        assert.ok(Math.abs(g.l - m.gauges[0].l) <= 1, `gauge left edges differ: ${JSON.stringify(m.gauges)}`);
        assert.ok(Math.abs(g.r - m.gauges[0].r) <= 1, `gauge right edges differ: ${JSON.stringify(m.gauges)}`);
      }
      assert.ok(m.footerOver <= 1, `the battery column leaves the energy footer by ${m.footerOver} px`);
      assert.ok(m.pageOver <= 1, `the card is ${m.pageOver} px wider than its box`);
    } finally { await page.context().close(); }
  });
}
