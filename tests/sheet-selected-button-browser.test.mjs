// A selected labelled button (gate Zu) keeps icon and word at the same height as its neighbour, the check takes no layout space.
// Run: node --test tests/sheet-selected-button-browser.test.mjs   (needs headless Chromium, builds the card)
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
  '43-kind-light', '44-kind-cover', '46-kind-security', '48-kind-misc', '49-kind-media'], ['KEY_KINDS', 'classify', 't'], stubContext({ GrafitElement: FakeEl, Shared: { todo: () => () => {} } }));
const st = (id, state, attributes = {}) => ({ entity_id: id, state, attributes, last_changed: '2026-11-24T00:00:00Z' });
const modelOf = (states, id, lng = 'de') => {
  const c = { hass: { states: Object.fromEntries(states.map(s => [s.entity_id, s])), entities: {} }, plan: null, lng, t: (k, v) => K.t(k, v, lng),
    plural: () => '', fmt: null, now: new Date('2026-11-24T12:00:00Z'), size: { w: 'm' }, waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true };
  const s = c.hass.states[id], cls = K.classify(id, undefined, s);
  return JSON.parse(JSON.stringify(K.KEY_KINDS[cls.kind].sheet(c, id, cls, s)));
};
let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-sheetw44b-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function shoot(theme, model, probe, w = 390) {
  const target = { key: `sh44b-${theme}`, id: 'sh', host: 'ha', screen: 'ha', theme, w, h: 844, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: theme === 'dark' ? 'grafit-dark' : 'grafit', phase: 'day', key: target.key });
    await settle(page);
    await page.evaluate(m => window.__card.open(m), model);
    await page.waitForTimeout(600);
    return await page.evaluate(probe);
  } finally { await page.context().close(); }
}


const gate = modelOf([st('cover.tor', 'closed', { friendly_name: 'Garagentor', device_class: 'garage', supported_features: 3 })], 'cover.tor');

for (const [name, w] of [['phone 390', 390], ['desktop dialog', 1280]]) {
  test(`gate sheet Auf/Zu: icons and words aligned, one height, check out of flow (${name})`, async () => {
    const r = await shoot('light', gate, () => {
      const sh = window.__card.shadowRoot.querySelector('.sheet');
      return [...sh.querySelectorAll('.word.wi')].map(b => {
        const s = b.querySelector('span'), v = b.querySelector('svg'), c = r => (r.top + r.bottom) / 2, br = b.getBoundingClientRect();
        return { text: s.textContent, on: b.classList.contains('on'), h: br.height, icon: c(v.getBoundingClientRect()) - br.top, word: c(s.getBoundingClientRect()) - br.top };
      });
    }, w);
    assert.equal(r.length, 2, JSON.stringify(r));
    assert.ok(r.some(b => b.on), JSON.stringify(r));
    assert.ok(Math.abs(r[0].icon - r[1].icon) <= 1, `icon centres ${r.map(b => b.icon)}`);
    assert.ok(Math.abs(r[0].word - r[1].word) <= 1, `word centres ${r.map(b => b.word)}`);
    assert.ok(Math.abs(r[0].h - r[1].h) <= 1, `heights ${r.map(b => b.h)}`);
  });
}
