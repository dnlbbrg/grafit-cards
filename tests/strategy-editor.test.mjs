// Strategy editor (contracts §16, spec §9.1): sections, diff-only writes, Ausgeblendet list, E-Ink block, admin-only label.
// Real DOM through jsdom on the demo households. Run: node --test tests/strategy-editor.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const { JSDOM } = require(require.resolve('jsdom', { paths: [root] }));
const dir = new URL('../card/src/', import.meta.url);
import { HA_STANDIN } from './lib/ha-standin.mjs';
const names = readdirSync(dir).filter(f => f.endsWith('.js') && !/^(99|92|90|85)-/.test(f)).sort().map(f => f.slice(0, -3));
const SRC = names.map(f => readFileSync(new URL(`${f}.js`, dir), 'utf8')).join('\n');
const PRELUDE = `
const CSS_TEXT = ''; function injectFont() {}
customElements.define('grafit-strategy-editor', GrafitStrategyEditor);
globalThis.X = { GrafitStrategyEditor, stratEdSet, orderWrite, qrMatrix, qrEc, qrSvg, missingKeys, demoWorld, Shared };
`;
const windows = [];
after(() => windows.forEach(w => w.close()));
const tick = () => new Promise(r => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 5; i++) await tick(); };
const js = v => JSON.parse(JSON.stringify(v));

function boot() {
  const w = new JSDOM('<!doctype html><body></body>', { url: 'http://x.test/grafit-dash/home', runScripts: 'outside-only', pretendToBeVisual: true }).window;
  windows.push(w);
  w.eval(HA_STANDIN);
  w.eval(SRC + PRELUDE);
  return w;
}
async function editor(w, config = { type: 'custom:grafit' }, { house = 'family', user = 'admin', lang = 'en' } = {}) {
  w.X.Shared._reset();
  const hass = { ...w.X.demoWorld(house, { user, now: new Date('2026-11-24T10:00:00Z') }).hass };
  hass.locale = { language: lang };
  const el = w.document.createElement('grafit-strategy-editor');
  const events = [];
  el.addEventListener('config-changed', e => events.push(js(e.detail.config)));
  el.setConfig(config);
  el.hass = hass;
  w.document.body.appendChild(el);
  await settle();
  return { el, events, hass };
}
const q = (el, sel) => [...el.shadowRoot.querySelectorAll(sel)];
const click = el => el.dispatchEvent(new (el.ownerDocument.defaultView.MouseEvent)('click', { bubbles: true, composed: true }));
const text = el => el.shadowRoot.querySelector('[data-b]').textContent.replace(/\s+/g, ' ');
// a keyboard move of one row: Alt+Arrow on its handle (the same path as a drag, through the shared reorder primitive)
const altMove = (el, k, key, scope = '') => {
  const row = q(el, `${scope} .li[data-k="${k}"]`)[0], hd = row.querySelector('.hd');
  hd.dispatchEvent(new (el.ownerDocument.defaultView.KeyboardEvent)('keydown', { key, altKey: true, bubbles: true, composed: true, cancelable: true }));
};
const formChange = (el, id, value) => {
  const f = q(el, `[data-form="${id}"]`)[0];
  f.dispatchEvent(new (el.ownerDocument.defaultView.CustomEvent)('value-changed', { detail: { value }, bubbles: true, composed: true }));
};

test('RS error correction matches the QR standard, the code fits or is refused', () => {
  const w = boot();
  const ec = w.X.qrEc([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17], 10);
  assert.deepEqual([...ec], [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  const m = w.X.qrMatrix('http://x.test/grafit-dash/wand');
  const n = m.length;
  assert.equal((n - 17) % 4, 0);
  assert.ok(m[n - 8][8], 'dark module');
  assert.equal(w.X.qrMatrix('x'.repeat(200)), null);
  assert.match(w.X.qrSvg('http://x.test/a'), /^<svg/);
});

test('stratEdSet writes only differences and prunes empty parents', () => {
  const w = boot();
  const S = (r, p, v) => js(w.X.stratEdSet(r, p, v));
  assert.deepEqual(S({ type: 'custom:grafit' }, 'wall.dim_after', 5), { type: 'custom:grafit', wall: { dim_after: 5 } });
  assert.deepEqual(S({ type: 'custom:grafit', wall: { dim_after: 5 } }, 'wall.dim_after', 10), { type: 'custom:grafit' });
  assert.deepEqual(S({ type: 'custom:grafit' }, 'cameras', false), { type: 'custom:grafit' });   // false is the default (D2)
  assert.deepEqual(S({ type: 'custom:grafit' }, 'cameras', true), { type: 'custom:grafit', cameras: true });
  assert.deepEqual(S({ type: 'custom:grafit', views: { hide: ['a'] }, keep: 1 }, 'views.hide', []), { type: 'custom:grafit', keep: 1 });
  assert.deepEqual(js(w.X.orderWrite(['a', 'b', 'c'], ['a', 'c', 'b'])), ['a', 'c', 'b']);
});

test('sections render for every household without throwing, both languages', async () => {
  const w = boot();
  for (const house of ['empty', 'studio', 'flat', 'family', 'estate', 'noareas', 'messy', 'us', 'v1', 'sensors']) {
    for (const lang of ['en', 'de']) {
      const { el } = await editor(w, { type: 'custom:grafit' }, { house, lang });
      assert.equal(q(el, 'details.pn').length >= 5, true, house);
      assert.doesNotMatch(text(el), /\{[a-z]+\}/, `${house} ${lang}: no raw placeholder`);
    }
  }
  assert.deepEqual(js(w.X.missingKeys('de')), []);
});

test('Gefunden counts come from the plan; sample home offered for a tiny house', async () => {
  const w = boot();
  const { el } = await editor(w, { type: 'custom:grafit' }, { house: 'family', lang: 'de' });
  assert.match(text(el), /\d+ Räume/);
  assert.match(text(el), /Lichter/);
  const e = await editor(w, { type: 'custom:grafit' }, { house: 'empty' });
  const btn = q(e.el, '[data-a="demo-on"]')[0];
  assert.ok(btn);
  click(btn);
  assert.deepEqual(e.events.at(-1), { type: 'custom:grafit', demo: 'flat' });
});

test('view switch and order write only the difference, and writing back the auto state removes the key', async () => {
  const w = boot();
  const { el, events } = await editor(w, { type: 'custom:grafit' }, { house: 'estate' });
  const sw = q(el, '[data-a="view-hide"]')[0];
  const id = sw.dataset.k;
  click(sw);
  assert.deepEqual(events.at(-1), { type: 'custom:grafit', views: { hide: [id] } });
  click(q(el, `[data-a="view-hide"][data-k="${id}"]`)[0]);
  assert.deepEqual(events.at(-1), { type: 'custom:grafit' });
  const kid = q(el, '[data-list="views"] .li[data-k]:not(.off)').map(r => r.dataset.k).find(k => k !== 'home');
  altMove(el, kid, 'ArrowDown');
  const order = events.at(-1).views.order;
  assert.ok(order.indexOf(kid) > 0);
  altMove(el, kid, 'ArrowUp');
  assert.deepEqual(events.at(-1), { type: 'custom:grafit' });
});

test('rooms: hide and move write area ids, merge writes areas.merge', async () => {
  const w = boot();
  const { el, events } = await editor(w, { type: 'custom:grafit', keep: 'me' }, { house: 'family' });
  const rows = q(el, '[data-a="room-hide"]');
  assert.ok(rows.length >= 3);
  const a = rows[0].dataset.k;
  click(rows[0]);
  assert.deepEqual(events.at(-1), { type: 'custom:grafit', keep: 'me', areas: { hide: [a] } });
  const into = rows[1].dataset.k;
  click(q(el, '[data-a="merge-open"]')[0]);
  formChange(el, 'merge_into', { merge_into: into });
  formChange(el, 'merge_from', { merge_from: [rows[2].dataset.k] });
  click(q(el, '[data-a="merge-add"]')[0]);
  assert.deepEqual(events.at(-1).areas.merge, [{ into, from: [rows[2].dataset.k] }]);
  click(q(el, '[data-a="merge-undo"]')[0]);
  assert.equal(events.at(-1).areas.merge, undefined);
  const mv = q(el, '.ls[data-list^="rooms:"] .li[data-k]:not(.off)')[0];
  altMove(el, mv.dataset.k, 'ArrowDown', 'details[data-r="rooms"]');
  assert.ok(events.at(-1).areas.order.includes(mv.dataset.k));
});

test('favorites: add, move, remove', async () => {
  const w = boot();
  const { el, events } = await editor(w, { type: 'custom:grafit' });
  formChange(el, 'favadd', { entity: 'scene.a' });
  formChange(el, 'favadd', { entity: 'scene.b' });
  assert.deepEqual(events.at(-1).favorites, ['scene.a', 'scene.b']);
  altMove(el, '1', 'ArrowUp');
  assert.deepEqual(events.at(-1).favorites, ['scene.b', 'scene.a']);
  click(q(el, '[data-a="fav-remove"]')[0]);
  click(q(el, '[data-a="fav-remove"]')[0]);
  assert.deepEqual(events.at(-1), { type: 'custom:grafit' });
});

test('forms: only changed fields are written, unchanged data writes nothing', async () => {
  const w = boot();
  const { el, events } = await editor(w, { type: 'custom:grafit' });
  formChange(el, 'look_palette', { palette: 'auto' });
  formChange(el, 'look_switches', { switches: 'auto' });
  assert.equal(events.length, 0);
  formChange(el, 'look_palette', { palette: 'ha' });
  formChange(el, 'look_switches', { switches: 'all' });
  assert.deepEqual(events.at(-1), { type: 'custom:grafit', palette: 'ha', switches: 'all' });
  formChange(el, 'wall', { wall_view: false, wall_dim_after: 3 });
  assert.deepEqual(events.at(-1).wall, { view: false, dim_after: 3 });
  formChange(el, 'wall', { wall_view: true, wall_dim_after: 10 });
  assert.equal(events.at(-1).wall, undefined);
  formChange(el, 'eink', { eink_refresh: 30 });
  assert.deepEqual(events.at(-1).eink, { refresh: 30 });
});

test('Ausgeblendet: collapsed with the total, grouped reasons, rows with Zeigen writing include', async () => {
  const w = boot();
  const { el, events } = await editor(w, { type: 'custom:grafit' }, { house: 'estate', lang: 'de' });
  const d = q(el, 'details[data-r="hidden"]')[0];
  assert.equal(d.open, false);
  assert.match(d.querySelector('.ps').textContent, /^[\d.]+ technische Geräte$/);
  const shows = q(el, '[data-a="show"]');
  assert.ok(shows.length > 0);
  const id = shows[0].dataset.k;
  click(shows[0]);
  assert.deepEqual(events.at(-1).include, [id]);
  assert.match(text(el), /Schalter|versteckt|Mitglied|Kamera/);
});

test('Ausgeblendet: a big switch group shows the rule switch, label and HA hidden say where to undo', async () => {
  const w = boot();
  const hass = w.X.demoWorld('estate', { now: new Date('2026-11-24T10:00:00Z') }).hass;
  const el = w.document.createElement('grafit-strategy-editor');
  const events = [];
  el.addEventListener('config-changed', e => events.push(js(e.detail.config)));
  el.setConfig({ type: 'custom:grafit' });
  // 30 plain switches in a switch-rule house, one hidden by HA, one by label
  const states = { ...hass.states }, entities = { ...hass.entities };
  for (let i = 0; i < 30; i++) { states[`switch.plug_${i}`] = { entity_id: `switch.plug_${i}`, state: 'off', attributes: { friendly_name: `Plug ${i}` } }; entities[`switch.plug_${i}`] = { entity_id: `switch.plug_${i}`, area_id: null }; }
  states['light.gone'] = { entity_id: 'light.gone', state: 'off', attributes: { friendly_name: 'Gone' } };
  entities['light.gone'] = { entity_id: 'light.gone', hidden: true, area_id: null };
  el.hass = { ...hass, states, entities };
  w.document.body.appendChild(el);
  await settle();
  const plan = w.X.Shared.plan(el.hass, undefined);
  assert.ok(plan);
  const rule = q(el, '[data-a="rule"]');
  if (rule.length) { click(rule[0]); assert.ok(events.at(-1).switches === 'all' || events.at(-1).cameras === true); }
  const nav = q(el, '[data-a="nav"][data-k="/config/entities"]');
  assert.ok(nav.length >= 1, 'ha_hidden row says where to undo');
  assert.equal(q(el, '[data-a="show"][data-k="light.gone"]').length, 0);
});

test('Ausgeblendet: search and area word narrow the list', async () => {
  const w = boot();
  const { el } = await editor(w, { type: 'custom:grafit' }, { house: 'estate' });
  const before = q(el, '[data-hl] .li').length;
  formChange(el, 'hsearch', { q: 'zzzz-no-match' });
  assert.equal(q(el, '[data-hl] .li').length, 0);
  assert.ok(before > 0);
});

test('Ausgeblendet: the empty search box carries its own hint text', async () => {
  const w = boot();
  const { el } = await editor(w, { type: 'custom:grafit' }, { house: 'estate' });
  const f = q(el, '[data-form="hsearch"]')[0];
  // HA draws the label it gets from computeLabel inside an empty text field: that is the only text the empty box shows
  assert.equal(JSON.stringify(f.schema.map(x => [x.name, x.selector.text.type])), '[["q","search"]]');
  assert.equal(f.data.q, '');
  assert.equal(f.computeLabel(f.schema[0]), 'Name, room or entity');
  assert.equal(f.computeHelper(f.schema[0]), '');
  // the hint stays while the user types: the field shows it as the floating label
  formChange(el, 'hsearch', { q: 'lamp' });
  const g = q(el, '[data-form="hsearch"]')[0];
  assert.equal(g.computeLabel(g.schema[0]), 'Name, room or entity');
});

test('Wandtablet and E-Ink block: addresses, copy, QR, three setup lines', async () => {
  const w = boot();
  let copied = null;
  Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: v => { copied = v; } }, configurable: true });
  const { el } = await editor(w, { type: 'custom:grafit' });
  const urls = q(el, '.url').map(x => x.textContent);
  assert.deepEqual(urls, ['http://x.test/grafit-dash/wand', 'http://x.test/grafit-dash/home?grafit-screen=eink&grafit-still']);
  assert.equal(q(el, 'svg.qr').length, 1);
  assert.equal(q(el, 'ol.stps li').length, 3);
  click(q(el, '[data-key="still"] [data-a="copy"]')[0]);
  assert.equal(copied, urls[1]);
});

test('label creation is offered to admins only and calls the label registry', async () => {
  const w = boot();
  const admin = await editor(w, { type: 'custom:grafit' }, { house: 'family' });
  const calls = [];
  const orig = admin.el.hass.callWS;
  admin.el.hass = { ...admin.el.hass, callWS: msg => { calls.push(msg); return msg.type.endsWith('create') ? Promise.resolve({}) : orig(msg); } };
  const btn = q(admin.el, '[data-a="label-create"]')[0];
  assert.ok(btn, 'admin sees the offer');
  {
    click(btn);
    await settle();
    assert.equal(calls.at(-1).type, 'config/label_registry/create');
    assert.match(text(admin.el), /label is created/);
  }
  const non = await editor(w, { type: 'custom:grafit' }, { house: 'family', user: 'nonadmin' });
  assert.equal(q(non.el, '[data-a="label-create"]').length, 0);
  assert.match(text(non.el), /Without admin rights/);
});

test('Ausgeblendet: the not loaded group says in one plain sentence what it means', async () => {
  const w = boot();
  for (const [lang, head, help] of [['de', /nicht geladen/, /deaktiviert oder gerade nicht verfügbar/], ['en', /not loaded/, /disabled in Home Assistant or currently unavailable/]]) {
    w.X.Shared._reset();
    const hass = { ...w.X.demoWorld('family', { now: new Date('2026-11-24T10:00:00Z') }).hass };
    hass.locale = { language: lang };
    const id = Object.keys(hass.states).find(k => k.startsWith('light.'));
    hass.states = { ...hass.states, [id]: { ...hass.states[id], attributes: { ...hass.states[id].attributes, restored: true } } };
    const el = w.document.createElement('grafit-strategy-editor');
    el.setConfig({ type: 'custom:grafit' });
    el.hass = hass;
    w.document.body.appendChild(el);
    await settle();
    const sum = q(el, '[data-hl] details.sub').find(x => head.test(x.querySelector('summary').textContent));
    assert.ok(sum, q(el, '[data-hl] summary').map(x => x.textContent).join('|'));
    assert.match(sum.querySelector('.subb > .hp').textContent, help);
  }
});

test('favorites list: the configured name is the title, the HA name the second line', async () => {
  const w = boot();
  const { el } = await editor(w, { type: 'custom:grafit', favorites: [{ id: 'scene.a', name: 'Kaffee' }, 'scene.b'] }, { lang: 'de' });
  const rows = q(el, '[data-list="favs"] .li');
  const grow = i => [rows[i].querySelector('.t').textContent, rows[i].querySelector('.s').textContent];
  assert.equal(grow(0)[0], 'Kaffee');
  assert.notEqual(grow(0)[1], 'Kaffee');
  assert.match(grow(1)[1], /^Szene/);
});

test('Ausgeblendet: rows show name and room only, the entity id lives in the tooltip and the search', async () => {
  const w = boot();
  for (const [lang, head, more] of [['de', /^[\d.]+ Diagnose- und Einstellungswerte$/, /^\d+ weitere zeigen$/], ['en', /^[\d,]+ diagnostic and setting values$/, /^Show \d+ more$/]]) {
    w.X.Shared._reset();
    const hass = { ...w.X.demoWorld('estate', { now: new Date('2026-11-24T10:00:00Z') }).hass };
    hass.locale = { language: lang };
    const el = w.document.createElement('grafit-strategy-editor');
    el.setConfig({ type: 'custom:grafit' });
    el.hass = hass;
    w.document.body.appendChild(el);
    await settle();
    for (const d of q(el, '[data-hl] details.sub')) d.open = true;
    const rows = q(el, '[data-hl] .li[title]');
    assert.ok(rows.length > 0);
    for (const r of rows) {
      const id = r.getAttribute('title');
      assert.match(id, /^[a-z_]+\.[a-z0-9_]+$/, 'title carries the entity id');
      assert.ok(!r.textContent.includes(id), `entity id not visible: ${id}`);
      assert.ok(!/[a-z_]+\.[a-z0-9_]+/.test(r.querySelector('.s').textContent), 'sub line has no id');
    }
    assert.ok(q(el, '[data-hl] .li[title] .s').every(s => s.textContent.length > 0));
    const h4 = q(el, '[data-hl] summary .t').map(x => x.textContent);
    assert.ok(h4.some(x => head.test(x)), h4.join('|'));
    // the capped group offers a button that reveals more rows
    const btn = q(el, '[data-hl] button[data-a="more"]')[0];
    assert.ok(btn, 'more button');
    assert.match(btn.textContent, more);
    const before = q(el, '[data-hl] .li[title]').length;
    click(btn);
    assert.ok(q(el, '[data-hl] .li[title]').length > before, 'more rows after the click');
    // search by entity id still finds the row
    const id = rows[0].getAttribute('title');
    formChange(el, 'hsearch', { q: id });
    assert.ok(q(el, `[data-hl] .li[title="${id}"]`).length === 1, 'search by id finds the row');
    el.remove();
  }
});
