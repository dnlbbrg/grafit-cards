// Free text in a todo item button (a long URL, a long compound word) wraps inside the sheet; only mode labels
// in a word row are kept whole. Run: node --test tests/sheet-todo-wrap-browser.test.mjs   (needs headless Chromium)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';
import { loadSrc, stubContext } from './lib/load.mjs';

const LONG = 'https://shop.example.org/products/an-extremely-long-product-path-without-any-spaces-at-all';
class FakeEl {}
FakeEl.prototype.actions = {};
const K = loadSrc(['00-util', '02-config', '05-motion', '06-glyphs', '07-demo-config', '08-demo', '08-demo-world', '12-classify', '40-key', '41-rail', '42-sheet',
  '43-kind-light', '44-kind-cover', '46-kind-security', '48-kind-misc'], ['KEY_KINDS', 'classify', 't'],
  stubContext({ GrafitElement: FakeEl, Shared: { todo: (h, id, cb) => { cb([{ uid: 'u1', summary: LONG, status: 'needs_action' }, { uid: 'u2', summary: 'Milk', status: 'needs_action' }]); return () => {}; } } }));
const s = { entity_id: 'todo.shop', state: '2', attributes: { friendly_name: 'Shopping', supported_features: 5 }, last_changed: '2026-11-24T00:00:00Z' };
const c = { hass: { states: { [s.entity_id]: s }, entities: {} }, plan: null, lng: 'en', t: (k, v) => K.t(k, v, 'en'), plural: () => '', fmt: null,
  now: new Date('2026-11-24T12:00:00Z'), size: { w: 'm' }, waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true };
const cls = K.classify(s.entity_id, undefined, s);
const model = JSON.parse(JSON.stringify(K.KEY_KINDS[cls.kind].sheet(c, s.entity_id, cls, s)));
let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-sheetw45t-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

for (const w of [390, 320]) test(`a long todo item wraps inside its button and the sheet (${w}px)`, async () => {
  assert.match(model.html || JSON.stringify(model), /an-extremely-long/);
  const target = { key: 'sh45t', id: 'sh', host: 'ha', screen: 'ha', theme: 'light', w, h: 844, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
    await settle(page);
    await page.evaluate(m => window.__card.open(m), model);
    await page.waitForTimeout(600);
    const r = await page.evaluate(() => {
      const sh = window.__card.shadowRoot.querySelector('.sheet');
      const b = [...sh.querySelectorAll('[data-a=misc-todo]')].find(x => x.textContent.includes('extremely'));
      const bb = b.getBoundingClientRect(), sb = sh.getBoundingClientRect();
      return { over: b.scrollWidth - b.clientWidth, right: bb.right - sb.right, h: bb.height };
    });
    assert.ok(r.over <= 1, `the todo text overflows its button by ${r.over}px`);
    assert.ok(r.right <= 1, `the todo button runs ${r.right}px past the sheet`);
    assert.ok(r.h > 60, `the long item should wrap onto several lines (height ${r.h})`);
  } finally { await page.context().close(); }
});
