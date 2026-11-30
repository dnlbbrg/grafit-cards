// The stop glyph is a filled square like the arrows, energy totals scale to kWh and MWh, the HA link row is quiet.
// Run: node --test tests/sheet-stop-glyph-browser.test.mjs   (needs headless Chromium, builds the card)
// Run: node --test tests/sheet-dark-dialog-browser.test.mjs   (needs headless Chromium, builds the card)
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
const modelOf = (states, id) => {
  const c = { hass: { states: Object.fromEntries(states.map(s => [s.entity_id, s])), entities: {} }, plan: null, lng: 'de', t: (k, v) => K.t(k, v, 'de'),
    plural: () => '', fmt: null, now: new Date('2026-11-24T12:00:00Z'), size: { w: 'm' }, waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true };
  const s = c.hass.states[id], cls = K.classify(id, undefined, s);
  return JSON.parse(JSON.stringify(K.KEY_KINDS[cls.kind].sheet(c, id, cls, s)));
};
const lamp = state => modelOf([st('light.lamp', state, { friendly_name: 'Kirschbaum', supported_color_modes: ['brightness'], brightness: state === 'on' ? 128 : undefined })], 'light.lamp');
const shutter = (state, pos) => modelOf([st('cover.shutter', state, { friendly_name: 'Rollo', device_class: 'shutter', current_position: pos, supported_features: 15 })], 'cover.shutter');
const SOURCES = ['Line-in', 'Radio Nordlicht Das junge Programm', 'Radio Nordlicht Club Elektro', 'Eigener Sender',
  'Das lange Abendhörbuch. Traumreisen für ruhige Nächte und noch ein sehr langer Zusatz', 'Die 40 schönsten Geschichten für Kinder und alle die zuhören wollen', 'Sechste', 'Siebte', 'Achte'];
const player = () => modelOf([st('media_player.den', 'paused', { friendly_name: 'Lesezimmer', source: SOURCES[3], source_list: SOURCES, supported_features: 0x7FFFF, volume_level: .2 })], 'media_player.den');
const note = { id: 'ev', title: 'Termin', cap: 'Heute', html: '<button type="button" class="sh-btn" data-a="sheet-close">Schließen</button>' };

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-sheetw27-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function shoot(theme, model, probe, w = 390) {
  const target = { key: `sh27-${theme}`, id: 'sh', host: 'ha', screen: 'ha', theme, w, h: 844, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: theme === 'dark' ? 'grafit-dark' : 'grafit', phase: 'day', key: target.key });
    await settle(page);
    await page.evaluate(m => window.__card.open(m), model);
    await page.waitForTimeout(600);
    return await page.evaluate(probe);
  } finally { await page.context().close(); }
}


const outlet = (wh, unit = 'Wh') => modelOf([st('switch.o', 'on', { friendly_name: 'Steckdose', device_class: 'outlet' }), st('sensor.o_e', String(wh), { device_class: 'energy', unit_of_measurement: unit })], 'switch.o');
test('energy totals scale like HA (source of the model, no browser)', () => {
  const ents = { 'switch.o': { device_id: 'd' }, 'sensor.o_e': { device_id: 'd' } };
  const fig = (v, u) => {
    const states = [st('switch.o', 'on', { device_class: 'outlet' }), st('sensor.o_e', String(v), { device_class: 'energy', unit_of_measurement: u })];
    const c = { hass: { states: Object.fromEntries(states.map(s => [s.entity_id, s])), entities: ents }, lng: 'de', t: (k, x) => K.t(k, x, 'de'), plural: () => '', fmt: null, now: new Date(), size: { w: 'm' },
      waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true };
    return K.KEY_KINDS.outlet.sheet(c, 'switch.o', K.classify('switch.o', undefined, states[0]), states[0]).rows.find(r => r.text === 'Energie').fig;
  };
  assert.equal(fig(713862, 'Wh'), '713,9\u00A0kWh');
  assert.equal(fig(450, 'Wh'), '450\u00A0Wh');
  assert.equal(fig(2000, 'Wh'), '2\u00A0kWh');
  assert.equal(fig(1234567, 'Wh'), '1,2\u00A0MWh');
  assert.equal(fig(12.5, 'kWh'), '12,5\u00A0kWh');
});

for (const theme of ['light', 'dark']) {
  test(`the stop glyph is a filled square as big as the arrows (${theme})`, async () => {
    const r = await shoot(theme, shutter('open', 50), () => {
      const g = [...window.__card.shadowRoot.querySelectorAll('.sheet .word-g .word svg')].map(s => { const b = s.getBBox ? s.firstElementChild.getBBox() : null; const el = s.firstElementChild;
        return { fill: getComputedStyle(el).fill, w: Math.round(s.getBoundingClientRect().width), box: Math.max(b.width, b.height) }; });
      return g;
    });
    assert.equal(r.length, 3);
    const stop = r[1];
    assert.notEqual(stop.fill, 'none', 'stop is filled');
    assert.equal(stop.w, r[0].w, 'same icon size as the arrows');
  });
}

test('the HA link row is regular weight, muted, with the HA chevron', async () => {
  const r = await shoot('light', lamp('on'), () => {
    const sh = window.__card.shadowRoot.querySelector('.sheet'), more = sh.querySelector('.sh-more'), btn = sh.querySelector('.word');
    const cs = getComputedStyle(more), probe = getComputedStyle(sh.querySelector('.sh-cap') || more);
    return { weight: cs.fontWeight, color: cs.color, ink: getComputedStyle(sh).getPropertyValue('--ink'), chev: !!more.querySelector('svg path'), size: parseFloat(cs.fontSize), btn: btn ? parseFloat(getComputedStyle(btn).fontSize) : 0 };
  });
  assert.equal(r.weight, '400');
  assert.ok(r.chev, 'svg chevron');
  assert.ok(r.size <= 16);
});
