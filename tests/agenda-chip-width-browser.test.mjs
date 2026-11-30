// Agenda: an event row's calendar chip keeps its natural width, the meta text after it takes the rest and ellipsizes.
// Run: node --test tests/agenda-chip-width-browser.test.mjs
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-agenda33-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const ADDRESS = 'Building complex Northern Meadow, Entrance C, 32427 Springfield, Country X';
const CASES = [['wall 1280', 1280, 800, true], ['desktop 1440', 1440, 900, false], ['phone 390', 390, 900, false]];

// runs in the page: all-day rows tomorrow, calendar "HAUS" (4 letters), a 60+ character address
function seed(addr) {
  const card = window.__card, sleep = ms => new Promise(r => setTimeout(r, ms));
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); const p = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  const first = Object.keys(card.cal)[0];
  for (const id of Object.keys(card.cal)) {
    card.cal[id] = id === first ? [1, 2, 3, 4].map(n => parseEvent({ summary: `Bin ${n}`, location: addr, start: { date: day(1) }, end: { date: day(2) } }, { mark: 'accent', name: 'HAUS' })) : [];
  }
  card.invalidate();
  return sleep(900);
}

for (const [name, w, h, wall] of CASES) {
  test(`the calendar chip keeps its whole name, the address gives way: ${name}`, async () => {
    const target = wall ? { key: `agenda-chip-${w}`, id: 'wall', host: 'wall', screen: 'wall', theme: 'grafit', w, h }
      : { key: `agenda-chip-${w}`, id: 'ha', host: 'ha', screen: 'ha', theme: 'dark', w, h, columns: 1, sections: 1, sidebar: 'none' };
    const page = await openPage(browser, target, bundle);
    try {
      await mount(page, { household: 'family', target, palette: wall ? 'auto' : 'grafit', phase: 'day', key: target.key });
      await settle(page);
      const rows = await page.evaluate(async ([fn, addr]) => {
        await eval(`(${fn})`)(addr);
        return [...window.__card.screenEl.querySelectorAll('.agenda .row small')].map(s => {
          const cap = s.querySelector('.src > .cap'), tx = s.querySelector('.tx');
          return cap && { cap: cap.textContent, over: cap.scrollWidth - cap.clientWidth, capW: cap.getBoundingClientRect().width, txW: tx ? tx.getBoundingClientRect().width : 0, text: tx ? tx.textContent : '' };
        }).filter(Boolean);
      }, [seed.toString(), ADDRESS]);
      assert.ok(rows.length >= 1, 'the agenda shows event rows with a calendar chip');
      for (const r of rows) {
        assert.equal(r.cap, 'HAUS');
        assert.ok(r.over <= 0, `the chip "${r.cap}" is cut (${r.over} px overflow)`);
        assert.ok(r.capW > 20, `the chip is ${r.capW} px wide`);
      }
      assert.ok(rows.some(r => r.txW > 0 && r.text.includes('Building')), 'the meta text still shows its start');
    } finally { await page.context().close(); }
  });
}
