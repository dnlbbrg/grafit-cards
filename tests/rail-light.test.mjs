// Rails first class and the light sheet: track contrast from the tokens, off light keeps a live brightness rail,
// no colour temperature rail while off, a light group of unavailable members is not on, group member keys fill the sheet width.
// Run: node --test tests/rail-light.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadSrc, stubContext } from './lib/load.mjs';

const HOUSES = ['empty', 'estate', 'family', 'flat', 'messy', 'noareas', 'sensors', 'studio', 'us', 'v1'];
class FakeBase {}
FakeBase.prototype.actions = {};
const ctx = stubContext({ moreInfo() {}, wordRowHtml: () => '', GrafitElement: FakeBase });
const K = loadSrc(['00-util', '02-config', '03-i18n', '06-glyphs', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`),
  '11-registry', '12-classify', '13-household', '17-reorder', '15-attention', '15b-battery', '15c-people', '16-sentence', '40-key', '41-rail', '43-kind-light'],
  ['KEY_KINDS', 'keyModel', 'HouseWorld', 'buildPlan', 'planCfgOf', 'classify', 'railHtml', 'railDragText', 'roomFacts', 't'], ctx);
const js = v => JSON.parse(JSON.stringify(v));
const css = f => readFileSync(new URL(`../card/${f}`, import.meta.url), 'utf8');

// ----- contrast of the track, measured from the token values -----
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = c => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const palettes = () => [...css('theme.css').matchAll(/data-palette=([\w-]+)\]\{([^}]*)\}/g)].map(m => ({ name: m[1], tok: Object.fromEntries([...m[2].matchAll(/--([\w-]+):(#[0-9A-Fa-f]{6})/g)].map(t => [t[1], t[2]])) })).filter(p => p.tok.ink);

test('rail track: at least 3:1 against the sheet and the key surface in the light palettes (the dark ones stay quiet, see tests/sheet-option-labels-browser.test.mjs)', () => {
  const mix = /--rail-track:color-mix\(in srgb,var\(--ink\) (\d+)%,var\(--bg\)\)/.exec(css('rail.css'));
  assert.ok(mix, 'the track colour is a mix of ink and surface');
  const k = +mix[1] / 100, ps = palettes();
  assert.ok(ps.length >= 4);
  for (const { name, tok } of ps.filter(p => !/dark|night/.test(p.name))) {
    const ink = rgb(tok.ink), bg = rgb(tok.bg), track = ink.map((c, i) => c * k + bg[i] * (1 - k));
    assert.ok(ratio(track, bg) >= 3, `${name} track on bg ${ratio(track, bg).toFixed(2)}`);
    assert.ok(ratio(track, rgb(tok.cap)) >= 3, `${name} track on cap ${ratio(track, rgb(tok.cap)).toFixed(2)}`);
  }
});

test('rail track in the light palettes: clearly paler than the signal fill and still 3:1', () => {
  const m = /data-palette=grafit-day\] \.rail,[^{]*\{--rail-track:color-mix\(in srgb,var\(--ink\) (\d+)%,var\(--bg\)\)/.exec(css('rail.css'));
  assert.ok(m, 'light palettes carry their own track mix');
  const k = +m[1] / 100;
  for (const { name, tok } of palettes().filter(p => /day|evening/.test(p.name))) {
    const ink = rgb(tok.ink), bg = rgb(tok.bg), track = ink.map((c, i) => c * k + bg[i] * (1 - k));
    assert.ok(ratio(track, bg) >= 3 && ratio(track, rgb(tok.cap)) >= 3, `${name} 3:1`);
    assert.ok(lum(track) - lum(rgb(tok.signal)) >= 0.03, `${name} track lum ${lum(track).toFixed(3)} vs fill ${lum(rgb(tok.signal)).toFixed(3)}`);
  }
});

test('rail geometry: 44 px touch height, thumb at least 20 px, visible track, label tight above its rail', () => {
  const c = css('rail.css');
  assert.ok(+/\.rail\{[^}]*?height:(\d+)px/.exec(c)[1] >= 44);
  assert.ok(+/\.rail\{[^}]*?--th:(\d+)px/.exec(c)[1] >= 20);
  assert.ok(+/\.rail::before\{[^}]*?height:(\d+)px/.exec(c)[1] >= 8);
  assert.match(c, /\.rail-w\{[^}]*row-gap:0/);
  assert.match(c, /\.rail-w\.full \+ \*\{margin-top:-8px\}/);
});

// ----- the light sheet on demo lights -----
const mkCtx = (lng, hass, plan) => ({ hass, plan, lng, t: (k, v) => K.t(k, v, lng), plural: () => '', fmt: null, now: new Date(), size: { w: 'm' },
  waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true });
const sheetOf = (c, id) => { const s = c.hass.states[id], cls = K.classify(id, c.hass.entities[id], s); return K.KEY_KINDS[cls.kind].sheet(c, id, cls, s); };
const demo = house => { const hass = new K.HouseWorld(house).hass; return { hass, plan: K.buildPlan(hass, { labels: null, energy: null, display: null, degraded: [] }, K.planCfgOf({}), new Date('2026-11-24T10:00:00Z')) }; };
const withState = (hass, id, state, attrs = {}) => ({ ...hass, states: { ...hass.states, [id]: { ...hass.states[id], state, attributes: { ...hass.states[id].attributes, ...attrs } } } });

function ctLight() {   // a demo light that can dim and change colour temperature
  for (const house of HOUSES) {
    const w = demo(house);
    for (const id of Object.keys(w.hass.states)) {
      const cls = id.startsWith('light.') && K.classify(id, w.hass.entities[id], w.hass.states[id]);
      if (cls && cls.kind === 'light' && !cls.group && cls.caps.brightness && cls.caps.colorTemp) return { ...w, id };
    }
  }
  throw new Error('no demo light with colour temperature');
}

test('light on: brightness and colour temperature rails with value and thumb', () => {
  const w = ctLight(), on = withState(w.hass, w.id, 'on', { brightness: 128, color_temp_kelvin: 3000, min_color_temp_kelvin: 2000, max_color_temp_kelvin: 6500 });
  const s = sheetOf(mkCtx('en', on, w.plan), w.id);
  assert.deepEqual(js(s.rails).map(r => r.attr), ['brightness', 'color_temp']);
  const html = K.railHtml(s.rails[0], true);
  assert.match(html, /rail-fig">50 %</);
  assert.match(html, /data-a="rail"/);
  assert.match(html, /rail-thumb/);
});

test('light off: live brightness rail at the left end with 0 % as its figure, no colour temperature rail', () => {
  const w = ctLight(), off = withState(w.hass, w.id, 'off');
  for (const [lng, word] of [['de', 'Aus'], ['en', 'Off']]) {
    const s = sheetOf(mkCtx(lng, off, w.plan), w.id);
    assert.deepEqual(js(s.rails).map(r => r.attr), ['brightness']);
    const r = s.rails[0];
    assert.equal(r.value, 0);
    assert.equal(r.text, '0 %');   // never a state word; the value at the label's right as HA's more-info shows it
    assert.ok(!r.disabled);
    const html = K.railHtml(r, true);
    assert.match(html, /rail-fig">0 %<\/span>/);
    assert.match(html, /data-a="rail"/);
    assert.doesNotMatch(html, /aria-disabled|tabindex="-1"|class="rail off/);
    assert.match(html, /--v:0%/);
  }
});

test('light off: a drag shows a percentage, not a bare number, and the release turns the light on at that level', () => {
  const w = ctLight(), r = sheetOf(mkCtx('de', withState(w.hass, w.id, 'off'), w.plan), w.id).rails[0];
  assert.equal(K.railDragText(r, 37), '37 %');
  assert.deepEqual(js(r.call), { domain: 'light', service: 'turn_on', field: 'brightness_pct' });
  assert.equal(K.railDragText({ text: '60 %' }, 5), '5 %');   // a numeric caption is unchanged
});

// ----- groups -----
function messyGroup() {
  const w = demo('messy'), id = 'light.lounge_all', members = w.hass.states[id].attributes.entity_id;
  return { ...w, id, members };
}

test('light group with every member unavailable is not on, whatever the group state says', () => {
  const w = messyGroup();
  let hass = w.hass;
  assert.equal(hass.states[w.id].state, 'on');
  for (const m of w.members) hass = withState(hass, m, 'unavailable');
  const c = mkCtx('en', hass, w.plan), m = K.keyModel(c, w.id);
  assert.equal(m.on, false);
  assert.equal(m.led, false);
  assert.deepEqual(js(sheetOf(c, w.id).rails), []);
  // one live member keeps the group on
  const one = mkCtx('en', withState(hass, w.members[0], 'on', { brightness: 100 }), w.plan);
  assert.equal(K.keyModel(one, w.id).on, true);
});

test('light group of unavailable members is never counted in a room sentence', () => {
  const w = messyGroup(), pe = w.plan.entities[w.id];
  assert.ok(pe && pe.group && pe.group.length);
  const room = { keys: [w.id], contacts: [], air: [] };
  const lit = K.roomFacts(w.plan, room, w.hass, new Date());
  assert.ok(js(lit).some(f => /^light/.test(f.key)), 'counted while a member lives');
  let hass = w.hass;
  for (const m of w.members) hass = withState(hass, m, 'unavailable');
  assert.deepEqual(js(K.roomFacts(w.plan, room, hass, new Date())).filter(f => /^light/.test(f.key)), []);
});

test('group member keys span the sheet width in an even grid', () => {
  const c = css('rail.css');
  assert.match(c, /\.sheet \.sh-body>\.sh-keys\{grid-template-columns:repeat\(auto-fit,minmax\(\d+px,1fr\)\)\}/);
  assert.match(c, /\.sh-keys:has\(>:nth-child\(4\):last-child\)\{grid-template-columns:repeat\(2,/);
  // the base rule of the sheet is auto-fill, which leaves empty tracks on the right
  assert.match(css('sheet.css'), /\.sh-keys\{display:grid;grid-template-columns:repeat\(auto-fill/);
});
