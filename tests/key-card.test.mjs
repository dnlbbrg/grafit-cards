// grafit-key (contracts 10.1, spec 6.6): rows 1/2/3 forms, config, stub, picker suggestion, actions.
// Real DOM through jsdom, the real key model and kinds. Run: node --test tests/key-card.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const hasJsdom = existsSync(`${root}node_modules/jsdom`);
const { JSDOM } = hasJsdom ? require(require.resolve('jsdom', { paths: [root] })) : {};
const dir = new URL('../card/src/', import.meta.url);
const names = readdirSync(dir).filter(f => /^(0|1|2|3|4|5|6|7|84|86)/.test(f) && f.endsWith('.js') && !/^(08-house|85)/.test(f) || /^08-house-flat/.test(f)).sort();
const src = names.map(f => readFileSync(new URL(f, dir), 'utf8')).join('\n');
const PRELUDE = `
const CSS_TEXT = ''; function injectFont() {}
globalThis.T = { calls: [] };
customElements.define('grafit-key', GrafitKey);
globalThis.GK = GrafitKey; globalThis.Sh = Shared;
`;

const windows = [];
after(() => windows.forEach(w => w.close()));
const frame = w => new Promise(r => w.requestAnimationFrame(() => setTimeout(r, 0)));
const boot = () => {
  const w = new JSDOM('<!doctype html><body></body>', { url: 'http://x.test/', runScripts: 'outside-only', pretendToBeVisual: true }).window;
  windows.push(w);
  w.Element.prototype.animate = () => ({});
  Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get: () => 400 });   // jsdom has no layout: a medium card
  w.eval(src + PRELUDE);
  return w;
};
const st = (id, state, attributes = {}) => ({ entity_id: id, state, attributes });
const hassOf = (list, extra = {}) => ({ states: Object.fromEntries(list.map(s => [s.entity_id, s])), entities: {}, devices: {}, areas: {}, floors: {},
  themes: { darkMode: false }, locale: { language: 'en' }, language: 'en', callService: async () => {}, callWS: async () => null, connection: {}, ...extra });
const LIGHT = [st('light.desk', 'on', { friendly_name: 'Desk', brightness: 128, supported_color_modes: ['brightness'] })];

async function mount(w, cfg, hass) {
  const el = w.document.createElement('grafit-key');
  el.setConfig(cfg);
  el.hass = hass;
  w.document.body.appendChild(el);
  await frame(w);
  return el;
}
const formOf = el => (el.shadowRoot.querySelector('button.key').className.match(/f-(\w+)/) || [])[1];

test('rows from grid_options choose compact, key and inline form', { skip: !hasJsdom }, async () => {
  const w = boot(), h = hassOf(LIGHT);
  assert.equal(formOf(await mount(w, { type: 'custom:grafit-key', entity: 'light.desk' }, h)), 'key', 'a narrow key without rows is a full key in its three row cell');
  assert.equal(formOf(await mount(w, { type: 'custom:grafit-key', entity: 'light.desk', grid_options: { columns: 8 } }, h)), 'key', 'a lone key stays a tile when wide');
  assert.equal(formOf(await mount(w, { type: 'custom:grafit-key', entity: 'light.desk', grid_options: { rows: 1 } }, h)), 'compact');
  assert.equal(formOf(await mount(w, { type: 'custom:grafit-key', entity: 'light.desk', grid_options: { rows: 2 } }, h)), 'key');
  const three = await mount(w, { type: 'custom:grafit-key', entity: 'light.desk', grid_options: { rows: 3 } }, h);
  assert.equal(formOf(three), 'inline');
  assert.ok(three.shadowRoot.querySelector('.keyin .kin [role="slider"]'));
});

test('the key shows the configured name and an entity outside the household plan', { skip: !hasJsdom }, async () => {
  const w = boot();
  const el = await mount(w, { type: 'custom:grafit-key', entity: 'sensor.far', name: 'Far' }, hassOf([st('sensor.far', '3', { unit_of_measurement: 'W' })]));
  assert.match(el.shadowRoot.querySelector('button.key').textContent, /^Far 3/);
  assert.equal(el.shadowRoot.querySelector('button.key').hasAttribute('aria-label'), false);
  assert.equal(el.shadowRoot.querySelector('.kn').textContent, 'Far');
});

test('tap calls the configured action, hold opens the sheet, confirm arms first', { skip: !hasJsdom }, async () => {
  const w = boot(), calls = [];
  const h = hassOf(LIGHT, { callService: async (d, s, data) => { calls.push([d, s, data.entity_id]); } });
  const el = await mount(w, { type: 'custom:grafit-key', entity: 'light.desk', tap: { action: 'perform-action', perform_action: 'scene.turn_on', target: { entity_id: 'scene.x' } } }, h);
  el.shadowRoot.querySelector('button.key').click();
  assert.deepEqual(calls, [['scene', 'turn_on', 'scene.x']]);
  const lock = hassOf([st('lock.door', 'locked', { friendly_name: 'Door' })], { callService: async (d, s, data) => { calls.push([d, s, data.entity_id]); } });
  const k = await mount(w, { type: 'custom:grafit-key', entity: 'lock.door', grid_options: { rows: 2 } }, lock);
  calls.length = 0;
  k.shadowRoot.querySelector('button.key').click();
  assert.equal(calls.length, 0, 'first tap only arms');
  await frame(w);
  k.shadowRoot.querySelector('button.key').click();
  assert.equal(calls.length, 1, 'second tap runs');
  k.actions['key-hold'].call(k, 'lock.door');
  await frame(w);
  assert.ok(k.shadowRoot.querySelector('.sheet'), 'the kind sheet is open');
});

test('watch set is the one entity, GRID and cardSize follow the spec table, stub and suggestion', { skip: !hasJsdom }, () => {
  const w = boot(), G = w.GK;
  assert.deepEqual(JSON.parse(JSON.stringify(G.GRID)), { columns: 6, min_columns: 3, max_columns: 12, rows: 1, min_rows: 1, max_rows: 4 });
  assert.equal(G.cardSize(null, { rows: 1 }), 1);
  assert.equal(G.cardSize(null, { rows: 3 }), 3);
  const el = w.document.createElement('grafit-key');
  el.setConfig({ type: 'custom:grafit-key', entity: 'light.desk' });
  assert.deepEqual([...el.watch({ cfg: el._cfg })], ['light.desk']);
  assert.deepEqual(JSON.parse(JSON.stringify(G.getStubConfig(hassOf([st('sun.sun', 'above_horizon'), ...LIGHT])))), { type: 'custom:grafit-key', entity: 'light.desk' });
  assert.equal(G.getStubConfig(hassOf([st('sun.sun', 'above_horizon')])).entity, 'sun.sun');
  assert.equal(G.getStubConfig(null).entity, 'sun.sun');
  assert.deepEqual(JSON.parse(JSON.stringify(G.getEntitySuggestion(null, 'cover.gate'))), { type: 'custom:grafit-key', entity: 'cover.gate' });
  assert.equal(G.getEntitySuggestion(null, 'nonsense'), null);
  assert.throws(() => el.setConfig({ type: 'custom:grafit-key' }));
});

test('grid options: two rows for a narrow key, a wide one too, the user rows win and make a fixed host with the state on one line', { skip: !hasJsdom }, () => {
  const w = boot(), mk = cfg => { const el = w.document.createElement('grafit-key'); el.setConfig({ type: 'custom:grafit-key', entity: 'light.desk', ...cfg }); return el; };
  const flow = mk({});
  assert.equal(flow.getGridOptions().rows, 2, 'HA fixes the height from numeric rows: the default key (HA tile width, 6 of 12) gets two rows');
  assert.equal(flow.getGridOptions().columns, 6);
  assert.equal(mk({ grid_options: { columns: 3 } }).getGridOptions().rows, 2, 'a narrow cap (about 84 px) stacks in two rows, never three');
  assert.equal(flow.hostFixed(), false);
  assert.equal(mk({ grid_options: { columns: 6 } }).getGridOptions().rows, 2);
  assert.equal(mk({ grid_options: { columns: 8 } }).getGridOptions().rows, 2, 'a lone key stays a tile, also wide');
  // one threshold: the key stacks under 200 px, the sweep's columns are round((w + 8) / 30.67) clamped to 3..12
  const cols = w => Math.max(3, Math.min(12, Math.round((w + 8) / 30.67)));
  for (const [w, rows] of [[84, 2], [120, 2], [170, 2], [190, 2], [200, 2], [250, 2], [330, 2], [430, 2], [1600, 2]]) {
    assert.equal(mk({ grid_options: { columns: cols(w) } }).getGridOptions().rows, rows, `${w} px`);
  }
  const fixed = mk({ grid_options: { rows: 2 } });
  assert.equal(fixed.getGridOptions().rows, 1, 'numeric rows in the config: the static grid options stay');
  assert.equal(fixed.hostFixed(), true);
  const css = readFileSync(new URL('../card/keys.css', import.meta.url), 'utf8');
  assert.match(css, /:host\(\[data-fixed\]\) \.key\[data-a=key\]\.f-compact \.ks\{[^}]*white-space:nowrap[^}]*text-overflow:ellipsis/);
  assert.match(css, /:host\(grafit-key\[data-fill\]\)\{height:100%\}/, 'the key fills the cell HA sizes from its rows');
  assert.equal(flow.hostFills(), true, 'without rows of its own the key fills the cell of the rows it reports');
  const prev = mk({}); prev.preview = true; assert.equal(prev.hostFills(), false, 'the editor preview keeps the natural height');
  assert.equal(fixed.hostFills(), true, 'rows set by the user: the key fills its box');
  assert.match(css, /:host\(\[data-fill\]:not\(\[data-line\]\)\) \.key\[data-a=key\]\{grid-template-rows:auto 1fr 0 auto auto 0/, 'a filled key is the vertical tile: glyph on top, words at the bottom');
  assert.match(css, /:host\(\[data-fill\]\) \.key\[data-a=key\] \.kg\{inline-size:clamp\(24px,28cqi,40px\)/, 'the glyph grows with the cell');
});
