// The climate sheet's dial stays inside the sheet above the link row (the radio dial's css no longer shrinks it),
// and a climate with no target shows no dial, no setpoint and no +/-.
// Run: node --test tests/sheet-climate-dial-browser.test.mjs   (needs headless Chromium, builds the card)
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
const range = st('climate.hall', 'heat_cool', { ...base, temperature: null, target_temp_low: 20, target_temp_high: 24 });
const none = st('climate.hall', 'auto', { ...base, temperature: null, target_temp_high: null, target_temp_low: null });

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-sheetw44c-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function shoot(model, w, h) {
  const target = { key: 'sh44c', id: 'sh', host: 'ha', screen: 'ha', theme: 'light', w, h, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
    await settle(page);
    await page.evaluate(m => window.__card.open(m), model);
    await page.waitForTimeout(600);
    return await page.evaluate(() => {
      const sh = window.__card.shadowRoot.querySelector('.sheet'), q = s => sh.querySelector(s), box = e => e && e.getBoundingClientRect();
      const body = q('.sh-body'), dial = q('.dial'), more = q('.sh-more'), face = q('.dial-face');
      const sb = box(sh), bb = box(body), m = box(more);
      // the dial's extent is the union of everything it draws (its own box can be shorter than its content; a wbr break hint has no box)
      const parts = dial ? [dial, ...dial.querySelectorAll('*:not(wbr)')].map(box) : [], d = dial && { top: Math.min(...parts.map(p => p.top)), bottom: Math.max(...parts.map(p => p.bottom)), left: Math.min(...parts.map(p => p.left)), right: Math.max(...parts.map(p => p.right)) };
      return { sheetBottom: sb.bottom, bodyTop: bb.top, bodyBottom: bb.bottom, dial: d,
        face: face && { h: box(face).height, w: box(face).width }, moreTop: m.top, sheetLeft: sb.left, sheetRight: sb.right, scroll: body.scrollHeight, client: body.clientHeight,
        keys: sh.querySelectorAll('.dial-key').length, slider: sh.querySelectorAll('[role=slider]').length, words: sh.querySelectorAll('.word').length };
    });
  } finally { await page.context().close(); }
}

for (const [name, w, h] of [['phone', 390, 844], ['desktop', 1280, 800], ['wall', 1920, 1080]]) {
  test(`climate dial sits inside the sheet above the link row (${name})`, async () => {
    const r = await shoot(modelOf(single), w, h);
    assert.ok(r.face.h > 150, `dial face is ${r.face.h} px high`);
    assert.ok(r.dial.top >= r.bodyTop - 1 && r.dial.bottom <= r.sheetBottom + 1, JSON.stringify(r));
    assert.ok(r.dial.left >= r.sheetLeft && r.dial.right <= r.sheetRight, JSON.stringify(r));
    assert.ok(r.dial.bottom <= r.moreTop + 1, `dial bottom ${r.dial.bottom} below link row ${r.moreTop}`);
  });
}

test('climate without a target: no dial, no slider, no +/-, the mode row stays', () => {
  const s = modelOf(none);
  assert.equal(s.dial, undefined);
  assert.ok(!s.rows || !s.rows.length, 'no row repeats the current temperature of the head');
  assert.ok(!JSON.stringify(s).includes('Aus'), 'never Aus while it heats');
  const modes = s.words.find(w => w.action === 'climate-hvac');
  assert.deepEqual(modes.options.map(o => [o.value, o.text, o.on]), [['auto', 'Auto', true], ['heat', 'Heizen', false], ['heat_cool', 'Heizen/Kühlen', false]]);
  assert.equal(s.html, undefined);
});

test('climate with a single target or a range keeps its dial', () => {
  assert.equal(modelOf(single).dial.value, 21);
  const r = modelOf(range);
  assert.equal(r.dial.text, '20/24°');
  assert.ok(r.html.includes('climate-range'));
});

test('climate without a target renders no dial in the real sheet', async () => {
  const r = await shoot(modelOf(none), 390, 844);
  assert.equal(r.dial, null);
  assert.equal(r.slider, 0);
  assert.equal(r.keys, 0);
  assert.ok(r.words >= 3, 'mode buttons stay');
});
