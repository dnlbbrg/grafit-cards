// Agenda in a real browser (headless Chromium, the built bundle, the real Home card): a row with a location line is
// not taller than a row without one beyond the location itself, so the title-to-label gap is the same in every row.
// The harness pins the clock to 12:00 on 2026-11-24, the events start later that day. Run: node --test tests/agenda-location-row-browser.test.mjs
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-agloc-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

for (const [w, h, columns] of [[390, 844, 1], [1440, 900, 3]]) {
  test(`the title-to-label gap is equal with and without a location: ${w} px`, async () => {
    const target = { key: `agenda-${w}`, id: 'ha', host: 'ha', screen: 'ha', theme: 'light', w, h, columns, sections: columns, sidebar: 'none' };
    const page = await openPage(browser, target, bundle);
    try {
      await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
      await settle(page);
      const rows = await page.evaluate(async () => {
        const card = window.__card, sleep = ms => new Promise(r => setTimeout(r, ms));
        const at = h => ({ dateTime: `2026-11-24T${h}:00:00+01:00` });
        const raw = (summary, location, h) => ({ summary, location, start: at(h), end: at(h + 1) });
        const plain = card._calendars().find(c => !c.waste && !c.holiday);
        card._hass.callApi = async (m, path) => !path.includes(plain.id) ? [] : [raw('Hero entry', '', 13), raw('Garden plan', '', 14), raw('Lawyer visit', 'Elm Street 24', 15), raw('Choir', '', 16)];
        SH.cal.clear();
        await card.fetchCalendars();
        card.invalidate();
        await sleep(700);
        return [...card.root.querySelectorAll('.home .agenda .row')].map(r => {
          const b = r.querySelector('b').getBoundingClientRect(), m = r.querySelector('small .src > .cap').getBoundingClientRect();
          return { loc: !!r.querySelector('small .tx')?.textContent.trim(), gap: m.top + m.height / 2 - b.bottom, label: r.querySelector('small').getBoundingClientRect().height, row: r.getBoundingClientRect().height };
        });
      });
      assert.ok(rows.some(r => r.loc) && rows.some(r => !r.loc), `rows with and without a location: ${JSON.stringify(rows)}`);
      const gaps = rows.map(r => r.gap);
      assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 1, `title-to-label gaps: ${gaps.join(', ')}`);
      // the label row has one line height whether or not a location sits beside the calendar name
      const labels = rows.map(r => r.label);
      assert.ok(Math.max(...labels) - Math.min(...labels) <= 1, `label row heights: ${labels.join(', ')}`);
    } finally { await page.context().close(); }
  });
}
