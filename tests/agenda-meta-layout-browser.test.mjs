// Agenda in a real browser (headless Chromium, the built bundle, the real Home card structure):
// One meta layout per agenda list (chip and calendar name on the first line with the description under it for
// every row, or one line for every row); the label column of a list has one rule for timed and all-day rows
// (day and time on one line when it fits for every row, else the time under the day in the secondary ink).
// Run: node --test tests/agenda-meta-layout-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle, PHASES } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-agenda35-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const CASES = [
  ['phone 390', { id: 'ha', host: 'ha', screen: 'ha', theme: 'dark', w: 390, h: 900, columns: 1, sections: 1, sidebar: 'none' }],
  ['tablet 768', { id: 'ha', host: 'ha', screen: 'ha', theme: 'dark', w: 768, h: 900, columns: 1, sections: 1, sidebar: 'none' }],
  ['desktop panel 1440', { id: 'panel', host: 'panel', screen: 'panel', theme: 'grafit', w: 1440, h: 900 }],
  ['wall 1280', { id: 'wall', host: 'wall', screen: 'wall', theme: 'grafit', w: 1280, h: 800 }],
];
const LONG = 'Bring the signed form, the swimming bag, a towel and the library card, and meet at the side entrance of the old school building';

// runs in the page: tonight one hero, tomorrow a timed row, a timed row, an all-day row and one more timed row
function seed(long) {
  const card = window.__card, sleep = ms => new Promise(r => setTimeout(r, ms));
  const at = (n, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const first = Object.keys(card.cal)[0];
  const ev = (summary, a, b, description) => parseEvent({ summary, description, start: { dateTime: a }, end: { dateTime: b } }, { mark: 'accent', name: 'HAUS' });
  const allDay = (summary, description) => parseEvent({ summary, description, start: { date: day(1) }, end: { date: day(2) } }, { mark: 'accent', name: 'HAUS' });
  for (const id of Object.keys(card.cal)) {
    card.cal[id] = id !== first ? [] : [
      ev('Late call', at(0, 20), at(0, 21), 'Phone'),
      ev('Dentist', at(1, 8), at(1, 9), long ? 'LONGTEXT' : 'Town'),
      ev('Bins', at(1, 11), at(1, 11, 30), 'Yard'),
      allDay('Library day', 'School'),
      ev('Choir', at(1, 18), at(1, 19), 'Hall'),
    ];
  }
  card.invalidate();
  return sleep(900);
}

for (const long of [true, false]) {
  for (const [name, base] of CASES) {
    test(`one meta layout and one label rule per agenda list (${long ? 'a long description' : 'short descriptions'}): ${name}`, async () => {
      const target = { key: `base-${base.w}`, ...base };
      const page = await openPage(browser, target, bundle, { time: PHASES.evening });
      try {
        const wall = base.host === 'wall' || base.host === 'panel';
        await mount(page, { household: 'family', target, palette: wall ? 'auto' : 'grafit', phase: 'evening', key: target.key });
        await settle(page);
        const r = await page.evaluate(async ([fn, longText, isLong]) => {
          await eval(`(${fn})`)(isLong);
          if (isLong) for (const c of Object.values(window.__card.cal)) for (const e of c) if (e.sub === 'LONGTEXT') { e.sub = longText; e.desc = longText; }
          window.__card.invalidate();
          await new Promise(r => setTimeout(r, 900));
          const root = window.__card.screenEl;
          return [...root.querySelectorAll('.agenda > .rows > .row')].map(row => {
            const small = row.querySelector('small'), src = small.querySelector('.src'), tx = small.querySelector('.tx'), h = row.querySelector('.h'), ht = h.querySelector('.ht');
            const cs = x => getComputedStyle(x);
            return {
              title: row.querySelector('b').textContent, label: h.textContent,
              under: tx.textContent.trim() ? tx.getBoundingClientRect().top >= src.getBoundingClientRect().bottom - 1 : null,
              txCut: tx.scrollWidth - tx.clientWidth,
              hasHt: !!ht, stacked: ht ? ht.getBoundingClientRect().top - h.getBoundingClientRect().top > parseFloat(cs(h).fontSize) * 0.9 : null,
              htInk: ht ? cs(ht).color : null, hInk: cs(h).color, htSize: ht ? cs(ht).fontSize : null, hSize: cs(h).fontSize, hOver: h.scrollWidth - h.clientWidth,
            };
          });
        }, [seed.toString(), LONG, long]);
        assert.ok(r.length >= 3, `the list shows rows: ${JSON.stringify(r.map(x => x.title))}`);
        const meta = new Set(r.filter(x => x.under !== null).map(x => x.under));
        assert.equal(meta.size, 1, `every row of the list has the same meta layout: ${JSON.stringify(r.map(x => [x.title, x.under]))}`);
        if (long && base.w <= 768) assert.ok([...meta][0], 'a long description puts it under the chip for every row');
        if (!long) assert.equal([...meta][0], false, 'short descriptions keep one line for every row');
        const timed = r.filter(x => x.hasHt);
        assert.ok(timed.length >= 2, `rows of tomorrow carry day and time: ${JSON.stringify(r.map(x => x.label))}`);
        assert.equal(new Set(timed.map(x => x.stacked)).size, 1, `day and time share one rule: ${JSON.stringify(timed.map(x => [x.label, x.stacked]))}`);
        if (timed[0].stacked) {
          for (const x of timed) { assert.notEqual(x.htInk, x.hInk, 'the stacked time is in the secondary ink'); assert.equal(x.htSize, x.hSize, 'at the label size'); }
        } else for (const x of r) assert.ok(x.hOver <= 0, `the label "${x.label}" fits its column on one line`);
      } finally { await page.context().close(); }
    });
  }
}
