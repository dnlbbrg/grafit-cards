// Events: in the event sheet a detail value that does not fit beside its label goes under it,
// left-aligned, with a tight line height; a short value stays right-aligned beside its label.
// Run: node --test tests/event-sheet-detail-values-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-evw39-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const LONG_PLACE = 'Building complex Northern Meadow, Entrance C, 32427 Springfield Spa, Country';

// runs in the page: a two-day all-day event with a long address, then a timed one with a short place; each sheet is measured
async function measure(page) {
  return page.evaluate(async args => {
    const card = window.__card, sleep = ms => new Promise(r => setTimeout(r, ms));
    const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const at = h => { const d = new Date(); d.setHours(h, 0, 0, 0); return d.toISOString(); };
    const first = Object.keys(card.cal)[0];
    for (const id of Object.keys(card.cal)) {
      card.cal[id] = id === first ? [
        parseEvent({ summary: 'Two day trip', location: args.long, start: { date: day(0) }, end: { date: day(2) } }, { mark: 'accent', name: 'Private' }),
        parseEvent({ summary: 'Short one', location: 'Town', start: { dateTime: at(23) }, end: { dateTime: at(23) } }, { mark: 'accent', name: 'Private' })] : [];
    }
    card.invalidate();
    await sleep(900);
    const out = {}, root = card.shadowRoot || card.screenEl.getRootNode();
    for (const e of card.agenda(dayStart(new Date()))) {
      card.evOpen(`${e.src}|${evId(e)}`);
      await sleep(500);
      const sh = root.querySelector('.sheet'), rows = {};
      if (!sh) throw new Error(`no sheet for ${e.title}`);
      for (const row of sh.querySelectorAll('.sh-row')) {
        const t = row.querySelector('.sh-text'), v = row.querySelector('.sh-fig'), rt = t.getBoundingClientRect(), rv = v.getBoundingClientRect(), rr = row.getBoundingClientRect();
        const fs = parseFloat(getComputedStyle(v).fontSize);
        rows[t.textContent] = { labelLeft: rt.left, labelBottom: rt.bottom, labelRight: rt.right, valueTop: rv.top, valueLeft: rv.left, valueRight: rv.right, rowRight: rr.right,
          height: rv.height, lines: Math.round(rv.height / (parseFloat(getComputedStyle(v).lineHeight) || 1.3 * fs)), lhRatio: (parseFloat(getComputedStyle(v).lineHeight) || 1.3 * fs) / fs, align: getComputedStyle(v).textAlign };
      }
      out[e.title] = rows;
      root.querySelector('.sheet [data-a=sheet-close]').click();
      await sleep(400);
    }
    return out;
  }, { long: LONG_PLACE });
}

const CASES = [['card 390', { key: 'event-sheet-390', id: 'ha', host: 'ha', screen: 'ha', theme: 'dark', w: 390, h: 900, columns: 1, sections: 1, sidebar: 'none' }, 'grafit'],
  ['wall 1280', { key: 'event-sheet-wall', id: 'wall', host: 'wall', screen: 'wall', theme: 'grafit', w: 1280, h: 800 }, 'auto']];
for (const [name, target, palette] of CASES) {
  test(`a long value goes under its label, a short one stays beside it: ${name}`, async () => {
    const page = await openPage(browser, target, bundle);
    try {
      await mount(page, { household: 'family', target, palette, phase: 'day', key: target.key });
      await settle(page);
      const r = await measure(page);
      const long = r['Two day trip'], short = r['Short one'];
      assert.ok(long && short, `both sheets opened: ${Object.keys(r)}`);
      assert.ok(long.Datum.valueTop < long.Datum.labelBottom, 'the short two-day date fits on one line beside its label');
      assert.equal(long.Datum.lines, 1);
      for (const k of ['Ort']) {
        const row = long[k];
        assert.ok(row, `row ${k}`);
        assert.ok(row.valueTop >= row.labelBottom - 1, `${k}: the value is under its label (${row.valueTop} vs ${row.labelBottom})`);
        assert.ok(Math.abs(row.valueLeft - row.labelLeft) <= 1, `${k}: the value starts at the label's left edge`);
        assert.notEqual(row.align, 'right');
        assert.notEqual(row.align, 'end');
        assert.ok(row.lhRatio <= 1.5, `${k}: line height ${row.lhRatio} em`);
      }
      assert.ok(short.Ort.valueTop < short.Ort.labelBottom, 'a short place stays beside its label');
      assert.ok(Math.abs(short.Ort.valueRight - short.Ort.rowRight) <= 1, 'and right-aligned');
      assert.ok(short.Zeit.valueLeft > short.Zeit.labelRight, 'the time stays beside its label');
    } finally { await page.context().close(); }
  });
}
