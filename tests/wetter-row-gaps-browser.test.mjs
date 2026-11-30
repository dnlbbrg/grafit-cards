// The day sheet keeps one row gap (16 px or more) between the stat rows, the next-day key keeps 24 px or more
// from the chart's hour labels, and every condition icon of the chart sits centred over its own hour column ("Jetzt" too).
// Run: node --test tests/wetter-row-gaps-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-w37wx-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const HA = (w, h) => ({ key: `wx37-${w}`, id: 'wx37', host: 'ha', screen: 'ha', theme: 'light', w, h, columns: 1, sections: 1, sidebar: 'none' });
const CASES = [['390', HA(390, 844)], ['1440', HA(1440, 900)], ['wall', { key: 'wx37-wall', id: 'wall', host: 'wall', screen: 'wall', theme: 'dark', w: 1280, h: 800 }]];

async function measure(target) {
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: target.host === 'wall' ? 'grafit-dark' : 'grafit', phase: 'day', key: target.key });
    await page.evaluate(() => { const c = window.__card; c.view = 'wetter'; c.invalidate(); });
    await settle(page);
    await page.evaluate(() => { const c = window.__card; c.wtDayOpen(c.week(new Date()).cols[0].ts); });
    await page.waitForTimeout(2600);   // the sheet entry animation ends
    return await page.evaluate(() => {
      const c = window.__card, root = c.shadowRoot || c.root, r = e => e.getBoundingClientRect();
      const body = root.querySelector('.sheet .sh-body'); body.scrollTop = body.scrollHeight;   // the sticky key rests at its natural place
      const cells = [...root.querySelectorAll('.sheet .wdy .wdf .f')].filter(f => !f.querySelector('.f')).map(f => ({ top: r(f).top, subBottom: r(f).bottom }));
      const svg = root.querySelector('.sheet .wdy svg.wdc'), labels = [...svg.querySelectorAll('text.hl')], icons = [...svg.children].filter(e => e.tagName === 'svg');
      const cx = e => r(e).left + r(e).width / 2;
      const key = root.querySelector('.sheet .wdb');
      return {
        cells, key: key ? r(key).top : null, labelBottom: Math.max(...labels.map(l => r(l).bottom)),
        labels: labels.map(cx), icons: icons.map(cx), jetzt: svg.querySelector('text.nt') ? cx(svg.querySelector('text.nt')) : null,
      };
    });
  } finally { await page.context().close(); }
}

for (const [name, target] of CASES) {
  test(`day sheet at ${name}: row gaps, key distance and icon columns`, async () => {
    const m = await measure(target);
    const rows = [...new Set(m.cells.map(c => Math.round(c.top)))].sort((a, b) => a - b);
    assert.ok(rows.length >= 2, 'at least two stat rows');
    for (let i = 1; i < rows.length; i++) {
      const above = Math.max(...m.cells.filter(c => Math.round(c.top) === rows[i - 1]).map(c => c.subBottom));
      assert.ok(rows[i] - above >= 16 - 0.5, `row ${i}: gap ${rows[i] - above} px between a sub-line and the next label`);
    }
    assert.ok(m.key != null, 'the next day key exists');
    assert.ok(m.key - m.labelBottom >= 24 - 0.5, `key ${m.key - m.labelBottom} px under the hour labels`);
    assert.ok(m.jetzt != null, 'today has a Jetzt label');
    assert.equal(m.icons.length, m.labels.length, `one icon per label: ${JSON.stringify(m)}`);
    for (const x of m.labels) assert.ok(m.icons.some(i => Math.abs(i - x) <= 1.5), `an icon centred over the label at ${x}: ${JSON.stringify(m)}`);
  });
}
