// An Auf/Zu pair marks the button of the current state (tonal, check) and leaves the other plain; a scene's
// member list says it is what the scene sets. Models come from the real kinds, rendering is a real browser.
// Run: node --test tests/sheet-state-buttons-browser.test.mjs   (needs headless Chromium, builds the card)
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
  '43-kind-light', '44-kind-cover', '46-kind-security', '48-kind-misc'], ['KEY_KINDS', 'classify', 't'], stubContext({ GrafitElement: FakeEl, Shared: { todo: () => () => {} } }));
const st = (id, state, attributes = {}) => ({ entity_id: id, state, attributes, last_changed: '2026-11-24T00:00:00Z' });
const modelOf = (states, id, lng) => {
  const c = { hass: { states: Object.fromEntries(states.map(s => [s.entity_id, s])), entities: {} }, plan: null, lng, t: (k, v) => K.t(k, v, lng),
    plural: () => '', fmt: null, now: new Date('2026-11-24T12:00:00Z'), size: { w: 'm' }, waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true };
  const s = c.hass.states[id], cls = K.classify(id, undefined, s);
  return JSON.parse(JSON.stringify(K.KEY_KINDS[cls.kind].sheet(c, id, cls, s)));
};
const garage = state => modelOf([st('cover.garage', state, { friendly_name: 'Garagentor', device_class: 'garage', supported_features: 3 })], 'cover.garage', 'de');
const scene = lng => modelOf([st('scene.shades', 'unknown', { friendly_name: 'Jalousien EG', entity_id: ['cover.a', 'cover.b'] }),
  st('cover.a', 'closed', { friendly_name: 'Rollladen links', current_position: 0 }), st('cover.b', 'open', { friendly_name: 'Rollladen rechts', current_position: 100 })], 'scene.shades', lng);

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-sheetw25-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function shoot(theme, model, probe) {
  const target = { key: `sh25-${theme}`, id: 'sh', host: 'ha', screen: 'ha', theme, w: 390, h: 844, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
    await settle(page);
    await page.evaluate(m => window.__card.open(m), model);
    await page.waitForTimeout(600);
    return await page.evaluate(probe);
  } finally { await page.context().close(); }
}

const pair = () => [...window.__card.shadowRoot.querySelectorAll('.sheet .word')].map(w => {
  const cs = getComputedStyle(w), ck = getComputedStyle(w, '::after');
  return { text: w.textContent.trim(), bg: cs.backgroundColor, ink: cs.color, check: ck.content !== 'none' && ck.content !== 'normal', dis: w.disabled };
});

for (const theme of ['light', 'dark']) {
  test(`a closed garage marks Zu as the current state and Auf stays a plain action (${theme})`, async () => {
    const [auf, zu] = (await shoot(theme, garage('closed'), pair)).filter(w => w.text === 'Auf' || w.text === 'Zu');
    assert.ok(zu.check && zu.dis, 'Zu is selected: check, no action');
    assert.ok(!auf.check && !auf.dis, 'Auf is the available action');
    assert.notEqual(zu.bg, auf.bg, 'the selected one has its own tonal fill');
  });

  test(`an open garage marks Auf (${theme})`, async () => {
    const [auf, zu] = (await shoot(theme, garage('open'), pair)).filter(w => w.text === 'Auf' || w.text === 'Zu');
    assert.ok(auf.check && auf.dis && !zu.check && !zu.dis);
  });
}

test('the scene sheet heads its member list with what the scene sets, in both languages', async () => {
  for (const [lng, word] of [['de', 'Setzt folgende Zustände'], ['en', 'Sets these states']]) {
    const r = await shoot('light', scene(lng), () => {
      const root = window.__card.shadowRoot, h = root.querySelector('.sheet .sh-rows .sh-rh'), row = root.querySelector('.sheet .sh-rows .sh-row');
      const hs = getComputedStyle(h);
      return { head: h && h.textContent, caps: hs.textTransform, spaced: parseFloat(hs.letterSpacing) > 0, bold: +hs.fontWeight >= 560, rows: root.querySelectorAll('.sheet .sh-rows .sh-row').length, border: row && getComputedStyle(row).borderTopWidth };
    });
    assert.equal(r.head, word);
    assert.equal(r.caps, 'uppercase', 'the heading uses the caption style');
    assert.ok(r.spaced && r.bold);
    assert.equal(r.rows, 2);
    assert.equal(r.border, '0px', 'the first row sits right under the heading without a rule');
  }
});

test('a lock sheet offers the verb only: no check mark on a button, the state stays in the state line', async () => {
  const model = modelOf([st('lock.door', 'unlocked', { friendly_name: 'Haustür', supported_features: 0 })], 'lock.door', 'de');
  const r = await shoot('light', model, () => ({ words: window.__card.shadowRoot.querySelectorAll('.sheet .word').length, cap: window.__card.shadowRoot.querySelector('.sheet .sh-cap').textContent, check: [...window.__card.shadowRoot.querySelectorAll('.sheet .word')].some(w => getComputedStyle(w, '::after').content !== 'none' && getComputedStyle(w, '::after').content !== 'normal') }));
  assert.equal(r.words, 1);
  assert.match(r.cap, /^Offen/);
  assert.equal(r.check, false);
});
