// The player sheet's Modus buttons keep every label whole on one line (icon above the word), at one height.
// Run: node --test tests/sheet-player-modes-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-sheetw43-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function shoot(theme, model, probe, w = 390) {
  const target = { key: `sh43-${theme}`, id: 'sh', host: 'ha', screen: 'ha', theme, w, h: 844, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: theme === 'dark' ? 'grafit-dark' : 'grafit', phase: 'day', key: target.key });
    await settle(page);
    await page.evaluate(m => window.__card.open(m), model);
    await page.waitForTimeout(600);
    return await page.evaluate(probe);
  } finally { await page.context().close(); }
}

const player = lng => modelOf([st('media_player.den', 'playing', { friendly_name: 'Lesezimmer', is_volume_muted: false, shuffle: false, repeat: 'off', supported_features: 0x7FFFF, volume_level: .2 })], 'media_player.den', lng);

for (const [lng, word] of [['de', 'Wiederholen'], ['en', 'Repeat']]) for (const w of [390, 320]) {
  test(`player sheet Modus buttons: whole one-line labels, one height (${lng}, ${w} px)`, async () => {
    const r = await shoot('light', player(lng), () => {
      const sh = window.__card.shadowRoot.querySelector('.sheet');
      return [...sh.querySelectorAll('.word.wi')].map(b => {
        const s = b.querySelector('span'), v = b.querySelector('svg'), cs = getComputedStyle(s);
        const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
        return { text: s.textContent, line: s.getBoundingClientRect().height / lh, h: b.getBoundingClientRect().height, iconAbove: v.getBoundingClientRect().bottom <= s.getBoundingClientRect().top + 1,
          fits: s.scrollWidth <= s.clientWidth + 1 && s.getBoundingClientRect().right <= b.getBoundingClientRect().right };
      });
    }, w);
    const modes = r.filter(b => b.text);
    assert.equal(modes.length, 3, JSON.stringify(r));
    assert.ok(modes.some(b => b.text === word), JSON.stringify(modes));
    for (const b of modes) { assert.ok(b.line < 1.3, `${b.text} wraps (${b.line} lines)`); assert.ok(b.iconAbove, `${b.text}: icon not above`); assert.ok(b.fits, `${b.text} overflows`); }
    assert.ok(Math.max(...modes.map(b => b.h)) - Math.min(...modes.map(b => b.h)) < 1, `heights ${modes.map(b => b.h)}`);
  });
}
