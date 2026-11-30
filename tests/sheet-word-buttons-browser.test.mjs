// A text word button never breaks inside a word (climate Modus row: Heizen/Kühlen, Heat/Cool), one height, centred labels.
// Run: node --test tests/sheet-word-buttons-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';
import { loadSrc, stubContext } from './lib/load.mjs';

class FakeEl {}
FakeEl.prototype.actions = {};
const K = loadSrc(['00-util', '02-config', '05-motion', '06-glyphs', '07-demo-config', '08-demo', '08-demo-world', '12-classify', '40-key', '41-rail', '42-sheet',
  '43-kind-light', '44-kind-cover', '45-kind-climate'], ['KEY_KINDS', 'classify', 't'], stubContext({ GrafitElement: FakeEl, Shared: { todo: () => () => {} } }));
const st = (id, state, attributes = {}) => ({ entity_id: id, state, attributes, last_changed: '2026-11-24T00:00:00Z' });
const modelOf = (s, lng = 'de') => {
  const c = { hass: { states: { [s.entity_id]: s }, entities: {} }, plan: null, lng, t: (k, v) => K.t(k, v, lng),
    plural: () => '', fmt: null, now: new Date('2026-11-24T12:00:00Z'), size: { w: 'm' }, waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true };
  const cls = K.classify(s.entity_id, undefined, s);
  return JSON.parse(JSON.stringify(K.KEY_KINDS[cls.kind].sheet(c, s.entity_id, cls, s)));
};
const base = { friendly_name: 'Hall Heating', current_temperature: 23.1, hvac_action: 'heating', hvac_modes: ['auto', 'heat', 'heat_cool'], min_temp: 5, max_temp: 35, target_temp_step: 0.5, supported_features: 3 };
const single = st('climate.hall', 'heat', { ...base, temperature: 21, target_temp_high: null, target_temp_low: null });
let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-sheetw45w-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });


async function lines(model, w) {
  const target = { key: 'sh45w', id: 'sh', host: 'ha', screen: 'ha', theme: 'light', w, h: 844, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
    await settle(page);
    await page.evaluate(m => window.__card.open(m), model);
    await page.waitForTimeout(600);
    return await page.evaluate(() => {
      const sh = window.__card.shadowRoot.querySelector('.sheet');
      const g = [...sh.querySelectorAll('.word-g')].find(x => x.querySelector('[data-a=climate-hvac]'));
      return [...g.querySelectorAll('.word')].map(b => {
        const tw = document.createTreeWalker(b, NodeFilter.SHOW_TEXT), chars = [];
        for (let n; (n = tw.nextNode());) for (let i = 0; i < n.nodeValue.length; i++) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1); const q = r.getBoundingClientRect(); chars.push({ c: n.nodeValue[i], top: Math.round(q.top), mid: (q.top + q.bottom) / 2, l: q.left, r: q.right }); }
        const vis = chars.filter(c => c.r > c.l), starts = [];
        vis.forEach((c, i) => { if (i === 0 || c.top !== vis[i - 1].top) starts.push({ c: c.c, prev: i ? vis[i - 1].c : '' }); });
        const bb = b.getBoundingClientRect(), mid = (Math.min(...vis.map(c => c.top)) + Math.max(...vis.map(c => c.top + (c.mid - c.top) * 2))) / 2;
        return { text: b.textContent, starts, h: bb.height, center: (bb.top + bb.bottom) / 2, mid, over: Math.max(...vis.map(c => c.r)) - bb.right, overL: bb.left - Math.min(...vis.map(c => c.l)) };
      });
    });
  } finally { await page.context().close(); }
}

for (const lng of ['de', 'en']) for (const w of [390, 320]) {
  test(`climate Modus row never breaks inside a word (${lng}, ${w}px)`, async () => {
    const rows = await lines(modelOf(single, lng), w);
    assert.equal(rows.length, 3);
    for (const r of rows) {
      for (const s of r.starts) assert.ok(s.prev === '' || s.prev === ' ' || s.prev === '/' || s.prev === ' ', `a line of "${r.text}" starts mid-word at "${s.c}" after "${s.prev}"`);
      assert.ok(r.over <= 1 && r.overL <= 1, `"${r.text}" overflows its button by ${r.over} / ${r.overL}`);
      assert.ok(Math.abs(r.center - r.mid) <= 1, `"${r.text}" centred ${r.mid} vs ${r.center}`);
    }
    assert.ok(Math.max(...rows.map(r => r.h)) - Math.min(...rows.map(r => r.h)) <= 1, `heights ${rows.map(r => r.h)}`);
  });
}
