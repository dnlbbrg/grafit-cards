// Glance data and layout (headless Chromium, demo world, page clock pinned by openPage): the lights summary keeps a count next to its
// room, a forecast day's temperatures never part, the days of a wide forecast are set off by a hairline and keep their spacing.
// Run: node --test tests/glance-data-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'glance-data-')), 'grafit-card.js');
  execFileSync('python3', ['tools/build-card.py', '--out', bundle, '--code-gzip-kb', '999'], { cwd: ROOT, stdio: 'pipe' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function measure(w, topic, fn) {
  const target = { id: 'glance-data', host: 'ha', screen: 'ha', theme: 'dark', w, h: 900, dpr: 1, columns: 1, sections: 1, sidebar: 'none', key: `glance-data-${w}` };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: 'grafit', mix: [{ tag: 'grafit-glance', section: 0, conf: { topic } }], key: target.key });
    await settle(page);
    return await page.evaluate(fn);
  } finally { await page.context().close(); }
}

test('at 1280 px a lights summary row keeps its count within 24 px of the room name', async () => {
  const r = await measure(1280, 'lights', () => {
    const root = window.__cards[0].shadowRoot;
    return [...root.querySelectorAll('.gr li')].map(li => {
      const rg = document.createRange(); rg.selectNodeContents(li.querySelector('.gn'));
      return Math.round(li.querySelector('.gv').getBoundingClientRect().left - rg.getBoundingClientRect().right);
    });
  });
  assert.ok(r.length >= 2, JSON.stringify(r));
  for (const gap of r) assert.ok(gap <= 24, `gap ${gap}: ${JSON.stringify(r)}`);
});

for (const w of [84, 120, 250]) {
  test(`at ${w} px a forecast day's temperatures stay on one line`, async () => {
    const r = await measure(w, 'weather', () => {
      const root = window.__cards[0].shadowRoot, card = root.querySelector('.glance').getBoundingClientRect();
      return [...root.querySelectorAll('.gdt')].map(t => ({ lines: t.getClientRects().length, right: Math.round(t.getBoundingClientRect().right), edge: Math.round(card.right) }));
    });
    assert.ok(r.length >= 3, JSON.stringify(r));
    for (const x of r) assert.ok(x.lines === 1 && x.right <= x.edge, JSON.stringify(r));
  });
}

test('at 900 px the forecast days have a hairline above and 20 px or more below their text', async () => {
  const r = await measure(900, 'weather', () => {
    const root = window.__cards[0].shadowRoot, ul = root.querySelector('.gdays'), cs = getComputedStyle(ul);
    const card = root.querySelector('.glance').getBoundingClientRect();
    const last = [...ul.querySelectorAll('.gdt')].pop().getBoundingClientRect();
    return { top: parseFloat(cs.borderTopWidth), below: Math.round(card.bottom - last.bottom) };
  });
  assert.ok(r.top >= 1, JSON.stringify(r));
  assert.ok(r.below >= 20, JSON.stringify(r));
});
