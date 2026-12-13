// Strategy editor setup brief section 3: found sentence, collapsed details with counts, one merge block, favourites,
// wall address panel, look helpers, one reset with a second-tap confirm. Demo households only.
// Run: node --test tests/strategy-editor-setup.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { HA_STANDIN } from './lib/ha-standin.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const { JSDOM } = require(require.resolve('jsdom', { paths: [root] }));
const dir = new URL('../card/src/', import.meta.url);
const names = readdirSync(dir).filter(f => f.endsWith('.js') && !/^(99|92|90|85)-/.test(f)).sort().map(f => f.slice(0, -3));
const SRC = names.map(f => readFileSync(new URL(`${f}.js`, dir), 'utf8')).join('\n');
const PRELUDE = `
const CSS_TEXT = ''; function injectFont() {}
customElements.define('grafit-strategy-editor', GrafitStrategyEditor);
globalThis.X = { demoWorld, Shared, STRAT_ED_CSS, STRAT_ED_NARROW, edLook, orderWrite, planCfgOf, normalizeStrategy, GrafitDashboardStrategy, GrafitRoomSectionStrategy };
`;
const windows = [];
after(() => windows.forEach(w => w.close()));
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0)); };
const js = v => JSON.parse(JSON.stringify(v));

function boot(path = '/grafit-dash/home') {
  const w = new JSDOM('<!doctype html><body></body>', { url: `http://x.test${path}`, runScripts: 'outside-only', pretendToBeVisual: true }).window;
  windows.push(w);
  w.eval(HA_STANDIN);
  w.eval(SRC + PRELUDE);
  return w;
}
async function editor(w, config = { type: 'custom:grafit' }, { house = 'family', lang = 'en', tweak } = {}) {
  w.X.Shared._reset();
  let hass = { ...w.X.demoWorld(house, { user: 'admin', now: new Date('2026-11-24T10:00:00Z') }).hass, locale: { language: lang } };
  if (tweak) hass = tweak(hass);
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
const txt = n => n.textContent.replace(/\s+/g, ' ').trim();
const formChange = (el, id, value) => q(el, `[data-form="${id}"]`)[0].dispatchEvent(new (el.ownerDocument.defaultView.CustomEvent)('value-changed', { detail: { value }, bubbles: true, composed: true }));
const planOf = (w, el) => w.X.Shared.plan(el._hassNow(), w.X.planCfgOf(el._cfg), el._extras || undefined);

const fieldOf = (el, id) => q(el, `[data-form="${id}"]`)[0].closest('.fb');
const pn = (el, id) => q(el, `details.pn[data-r="${id}"]`)[0];

test('found sentence: one line with the plan numbers, both languages, no heading and no ready line', async () => {
  const w = boot();
  const en = await editor(w, undefined, { lang: 'en' });
  const c = planOf(w, en.el).counts;
  const first = txt(q(en.el, '.intro .fs')[0]);
  assert.match(first, new RegExp(`^Found: ${c.rooms} rooms on ${c.floors} floors, `));
  assert.match(first, /\d+ lights?/);
  assert.match(first, /\.$/);
  assert.equal(q(en.el, '.intro h1,.intro h2,.intro h3,.intro h4').length, 0);
  assert.doesNotMatch(txt(q(en.el, '.intro')[0]), /All done/);
  const de = await editor(w, undefined, { lang: 'de' });
  assert.match(txt(q(de.el, '.intro .fs')[0]), /^Gefunden: \d+ Räume auf \d+ Etagen, .*\.$/);
  const flat = await editor(w, undefined, { house: 'flat', lang: 'en' });
  assert.doesNotMatch(txt(q(flat.el, '.intro .fs')[0]), / on \d+ floors?/);
  assert.doesNotMatch(txt(q(flat.el, '.intro .fs')[0]), /, \./);
});

test('panels are closed details whose summary line carries the counts', async () => {
  const w = boot();
  const { el } = await editor(w, { type: 'custom:grafit', views: { hide: ['energy'] } }, { lang: 'en' });
  const plan = planOf(w, el);
  for (const id of ['views', 'rooms', 'favs', 'wall', 'look', 'hidden', 'eink']) { assert.ok(pn(el, id), id); assert.equal(pn(el, id).hasAttribute('open'), false, id); }
  assert.match(txt(pn(el, 'views').querySelector('.ps')), /^\d+ of \d+ shown · /);
  assert.match(txt(pn(el, 'rooms').querySelector('.ps')), new RegExp(`^${plan.counts.rooms} shown on ${plan.counts.floors} floors`));
  assert.match(txt(pn(el, 'hidden').querySelector('.ps')), /^[\d,]+ technical devices?$/);
  assert.match(txt(pn(el, 'eink').querySelector('.ps')), /^Refreshes every \d+ min$/);
  // a render keeps what the viewer opened
  pn(el, 'views').open = true;
  pn(el, 'views').dispatchEvent(new w.Event('toggle'));
  click(q(el, '[data-a="view-hide"]')[0]);
  assert.equal(pn(el, 'views').hasAttribute('open'), true);
});

test('views: the Zuhause row has an eye and a handle and says it opens first, a help line replaces the column headers', async () => {
  const w = boot();
  const { el } = await editor(w, undefined, { lang: 'de' });
  const home = q(el, 'details.pn[data-r="views"] .li')[0];
  assert.match(txt(home), /^ZuhauseStartseite · öffnet zuerst/);
  assert.ok(home.querySelector('[data-a="view-hide"]') && home.querySelector('.hd'), 'Home has the eye and the handle like every view');
  assert.match(txt(q(el, 'details.pn[data-r="views"] .pb > .hp')[0]), /oberste Ansicht öffnet sich zuerst.*Auge antippen/);
});

test('rooms: one merge control, merge writes areas.merge and undo removes it, empty rooms are listed apart without controls', async () => {
  const w = boot();
  // a room with three plain readings and no key: it has a room page but no device to show
  const ids = ['sensor.cellar_temp', 'sensor.cellar_hum', 'sensor.cellar_co2'], dc = ['temperature', 'humidity', 'carbon_dioxide'];
  const tweak = h => ({ ...h, areas: { ...h.areas, void_room: { area_id: 'void_room', name: 'Empty Cellar', floor_id: null } },
    states: { ...h.states, ...Object.fromEntries(ids.map((id, i) => [id, { entity_id: id, state: '12', attributes: { friendly_name: id, device_class: dc[i] } }])) },
    entities: { ...h.entities, ...Object.fromEntries(ids.map(id => [id, { entity_id: id, area_id: 'void_room' }])) } });
  const { el, events } = await editor(w, undefined, { lang: 'de', tweak });
  assert.equal(q(el, '[data-form="merge_from"]').length, 0, 'the merge form is closed until asked for');
  assert.match(txt(pn(el, 'rooms')), /Kleine Räume zusammenlegen/);
  const empty = q(el, 'details.pn[data-r="rooms"] .li.empty');
  assert.ok(empty.length >= 1, 'empty room listed');
  assert.equal(empty[0].querySelectorAll('input,button').length, 0);
  assert.match(txt(pn(el, 'rooms')), /Ohne Geräte/);
  const [into, from] = [q(el, '[data-a="room-hide"]')[0].dataset.k, q(el, '[data-a="room-hide"]')[1].dataset.k];
  click(q(el, '[data-a="merge-open"]')[0]);
  assert.equal(q(el, '[data-form="merge_from"]').length + q(el, '[data-form="merge_into"]').length, 2);
  assert.ok(q(el, '[data-a="merge-add"]')[0].disabled);
  formChange(el, 'merge_into', { merge_into: into });
  assert.equal(events.length, 0, 'half a merge writes nothing');
  const add = q(el, '[data-a="merge-add"]')[0];
  add.disabled = false;   // even an enabled button writes nothing while a field is empty
  click(add);
  assert.equal(events.length, 0, 'half a merge is refused by the action itself');
  formChange(el, 'merge_from', { merge_from: [from] });
  assert.equal(events.length, 0, 'both fields set still writes nothing until the add button');
  assert.equal(q(el, '[data-a="merge-add"]')[0].disabled, false);
  click(q(el, '[data-a="merge-add"]')[0]);
  assert.deepEqual(events.at(-1).areas.merge, [{ into, from: [from] }]);
  assert.match(txt(pn(el, 'rooms')), /Zusammengelegt|erscheint in/);
  click(q(el, '[data-a="merge-undo"]')[0]);
  assert.equal(events.at(-1).areas, undefined);
  click(q(el, '[data-a="merge-open"]')[0]);
  click(q(el, '[data-a="merge-cancel"]')[0]);
  assert.equal(q(el, '[data-form="merge_from"]').length, 0);
});

test('favourites: the picker is labelled Add favourite with a helper and a placeholder, the label hint shows while empty', async () => {
  const w = boot();
  const { el } = await editor(w, undefined, { lang: 'en' });
  const sec = pn(el, 'favs');
  assert.match(txt(sec), /Devices with the label "Grafit favorite" are added by themselves\./);
  assert.equal(txt(sec.querySelector('.fb label,.fb .fl,.fb > :first-child')), 'Add favourite');
  assert.match(txt(sec.querySelector('.fb')), /Shows as a key at the top of the start page/);
  assert.equal(el._forms.favadd.schema[0].default, 'Search a scene, script or device');
  assert.ok(!el._forms.favadd.schema[0].required, 'a required item would hide the placeholder (V2)');
  formChange(el, 'favadd', { entity: 'scene.a' });
  assert.doesNotMatch(txt(pn(el, 'favs')), /added by themselves/);
  assert.match(txt(pn(el, 'favs').querySelector('.ps')), /^1 key on the start page$/);
});

test('wall: off renders no address or fields, on renders the QR and URL in one block', async () => {
  const w = boot();
  const off = await editor(w, { type: 'custom:grafit', wall: { view: false } });
  assert.equal(q(off.el, 'details[data-r="wall"] .qr, details[data-r="wall"] svg.qr').length, 0);
  assert.deepEqual(js(off.el._forms.wall.schema.map(s => s.name)), ['wall_view']);
  assert.equal(pn(off.el, 'eink'), undefined);
  const on = await editor(w);
  const addr = q(on.el, '[data-key="wall"]');
  assert.equal(addr.length, 1);
  assert.equal(addr[0].querySelectorAll('svg.qr').length, 1);
  assert.equal(txt(addr[0].querySelector('.url')), 'http://x.test/grafit-dash/wand');
  assert.deepEqual(['wall', 'wallarea', 'night', 'walldim'].map(id => on.el._forms[id].schema[0].name), ['wall_view', 'wall_area', 'night_scene', 'wall_dim_after']);
  // the create dialog has no dashboard address yet and no Aktionen block
  const w2 = boot('/config/lovelace/dashboards');
  const create = await editor(w2, { type: 'custom:grafit', wall: { view: true } });
  assert.equal(q(create.el, '[data-key="wall"]').length, 0);
  assert.match(txt(create.el.shadowRoot.querySelector('[data-b]')), /The address appears once the dashboard exists\./);
});

test('every field has a helper line of its own, the night scene shows a name and never an id', async () => {
  const w = boot();
  const { el } = await editor(w, undefined, { lang: 'en' });
  for (const id of ['look_palette', 'look_font', 'look_language', 'look_switches', 'wallarea', 'night', 'walldim', 'eink', 'favadd']) {
    const f = fieldOf(el, id);
    assert.equal(el._forms[id].label(), '', id);
    assert.equal(el._forms[id].helper(), '', id);
    assert.ok(f.querySelector('.fh') && txt(f.querySelector('.fh')).length > 10, `${id} helper`);
  }
  assert.ok(q(el, 'details.pn:not([data-r="home"]) .sw .sh').every(p => txt(p).length > 10));
  assert.match(txt(q(el, 'details.pn:not([data-r="home"]) .sw')[1] || q(el, 'details.pn:not([data-r="home"]) .sw')[0]), /Show cameras|Wall view/);
  const plan = planOf(w, el);
  const night = txt(fieldOf(el, 'night').querySelector('.fh'));
  if (plan.home.night.scene) {
    assert.match(night, /^Picked automatically: [^:]+$/);
    assert.doesNotMatch(night, /\b[a-z_]+\.[a-z0-9_]+\b/);
    assert.equal(el._forms.night.data.night_scene, plan.home.night.scene, 'the automatic choice is the field value');
  } else assert.match(night, /^Leave empty: /);
  const d = Object.assign({}, ...Object.keys(el._forms).filter(k => k.startsWith('look_')).map(k => el._forms[k].data));
  assert.deepEqual(js(d), { palette: 'auto', font: 'archivo', language: 'auto', switches: 'auto', cameras: false });
  for (const s of ['palette', 'font', 'language', 'switches'].map(n => el._forms[`look_${n}`].schema[0])) assert.ok(s.selector.select.options.some(o => o.value === d[s.name]), s.name);
});

test('one reset control: the first tap asks, the second writes only the type and keeps the setup marker', async () => {
  const w = boot();
  const { el, events } = await editor(w, { type: 'custom:grafit', palette: 'ha', wall: { dim_after: 3 }, favorites: ['scene.a'], setup: 1 }, { lang: 'en' });
  assert.equal(q(el, '[data-a^="reset"]').length, 1);
  assert.equal(txt(q(el, '[data-a="reset-all"]')[0]), 'Everything to automatic');
  click(q(el, '[data-a="reset-all"]')[0]);
  assert.equal(events.length, 0);
  assert.equal(txt(q(el, '[data-a="reset-all"]')[0]), 'Really reset? Tap again.');
  click(q(el, '[data-a="reset-all"]')[0]);
  assert.deepEqual(events.at(-1), { type: 'custom:grafit', setup: 1 });
  assert.equal(txt(q(el, '[data-a="reset-all"]')[0]), 'Everything to automatic');
  const bare = await editor(w, { type: 'custom:grafit', palette: 'ha' }, { lang: 'en' });
  click(q(bare.el, '[data-a="reset-all"]')[0]);
  click(q(bare.el, '[data-a="reset-all"]')[0]);
  assert.deepEqual(bare.events.at(-1), { type: 'custom:grafit' });
});

test('css: two columns with a sticky preview from 760 px, a rounded border-free stage, white QR tile, no dvh in the editor rules', async () => {
  const w = boot();
  const css = w.X.STRAT_ED_CSS;
  assert.match(css, /:host\{[^}]*container-type:inline-size/);
  const wide = css.slice(css.indexOf('@container (min-width:760px)'));
  assert.match(wide, /grid-template-columns:minmax\(0,1fr\) 360px/);
  assert.match(wide, /position:sticky/);
  assert.equal(w.X.STRAT_ED_NARROW, 760);
  assert.doesNotMatch(css, /\dvh/);
  assert.doesNotMatch(css, /pv\{[^}]*border:/);
});

test('good night scene: a "Room: Scene" name reads "Scene (Room)", no double colon, the choice is the value and never written', async () => {
  const w = boot();
  const probe = await editor(w, undefined, { lang: 'en', house: 'scripts' });
  const id = planOf(w, probe.el).home.night.scene;
  assert.ok(id, 'the scripts demo house has a scene named for the night');
  const tweak = hass => ({ ...hass, states: { ...hass.states, [id]: { ...hass.states[id], attributes: { ...hass.states[id].attributes, friendly_name: 'Dining room: Good night' } } } });
  const { el, events } = await editor(w, undefined, { lang: 'en', house: 'scripts', tweak });
  assert.equal(planOf(w, el).home.night.scene, id);
  const note = txt(fieldOf(el, 'night').querySelector('.fh'));
  assert.equal(note, 'Picked automatically: Good night (Dining room). The wall tablet starts it on Good night.');
  assert.doesNotMatch(note, /:.*:/);
  assert.equal(el._forms.night.data.night_scene, id);
  formChange(el, 'night', { night_scene: id });
  assert.equal(events.length, 0, 'the automatic value is not a setting');
});

test('german: the hidden count explains itself, e-ink is the last panel, no panel repeats its summary as helper', async () => {
  const w = boot();
  const { el } = await editor(w, undefined, { lang: 'de', house: 'estate' });
  assert.match(txt(pn(el, 'hidden').querySelector('.ps')), /^[\d.]+ technische Geräte$/);
  const ids = q(el, 'details.pn').map(d => d.dataset.r);
  assert.equal(ids.at(-1), 'eink');
  assert.ok(ids.indexOf('wall') < ids.indexOf('eink'));
  const sums = q(el, 'details.pn .ps').map(txt);
  for (const d of q(el, 'details.pn')) for (const p of d.querySelectorAll(':scope > .pb > .hp')) assert.ok(!sums.includes(txt(p)), txt(p));
});

test('wall block: off in a dashboard being created, on in a saved one, closed either way', async () => {
  const w = boot('/config/lovelace/dashboards');
  const create = await editor(w, { type: 'custom:grafit' });
  assert.deepEqual(create.events.at(-1), { type: 'custom:grafit', wall: { view: false } });
  assert.equal(pn(create.el, 'wall').open, false);
  assert.equal(create.el._forms.wall.data.wall_view, false);
  const saved = await editor(boot(), { type: 'custom:grafit' });
  assert.equal(saved.events.length, 0);
  assert.equal(pn(saved.el, 'wall').open, false);
  assert.equal(saved.el._forms.wall.data.wall_view, true);
});

test('urls: a break chance only after "/" or "?", never inside a word', async () => {
  const w = boot('/grafit-test/home');
  const { el } = await editor(w, { type: 'custom:grafit' });
  const u = q(el, '.url')[0];
  assert.equal(u.textContent, 'http://x.test/grafit-test/wand');
  assert.deepEqual([...q(el, '[data-key="still"] .url span.nb')].map(s => s.textContent).slice(0, 3), ['http:/', '/', 'x.test/']);
  assert.match(w.X.STRAT_ED_CSS, /\.url \.nb\{white-space:nowrap\}/);
});

test('look select fields are required (HA draws no clear key), and the look summary names only what differs', async () => {
  const w = boot();
  const { el } = await editor(w, { type: 'custom:grafit' }, { lang: 'de' });
  const selects = Object.keys(el._forms).filter(k => k.startsWith('look_')).map(k => el._forms[k].schema[0]).filter(x => x.selector.select);
  assert.equal(selects.length, 4);
  assert.ok(selects.every(x => x.required === true));
  assert.equal(txt(pn(el, 'look').querySelector('.ps')), 'Alles automatisch');
  const dark = await editor(w, { type: 'custom:grafit', palette: 'ha' }, { lang: 'de' });
  assert.match(txt(pn(dark.el, 'look').querySelector('.ps')), /^Farben Wie Home Assistant/);
});

test('add-dashboard tile: the dashboard strategy suggests a title and icon, the section stub never throws', () => {
  const w = boot();
  const s = js(w.X.GrafitDashboardStrategy.getCreateSuggestions(null));
  assert.ok(s.title && s.icon);
  assert.doesNotThrow(() => w.X.GrafitDashboardStrategy.getCreateSuggestions(undefined));
  for (const bad of [null, undefined, {}, { states: null }]) assert.doesNotThrow(() => w.X.GrafitRoomSectionStrategy.getStubConfig(bad));
});

test('switches helper describes the auto rule (outlets plus switches in rooms without lights), not outlets only', () => {
  for (const l of ['de', 'en']) {
    const s = readFileSync(new URL(`04-strings-${l}-strategy.js`, dir), 'utf8');
    const h = s.match(/'strategy\.h_switches': '([^']*)'/)[1];
    const first = h.split(/\.\s/)[0];
    assert.doesNotMatch(first, l === 'de' ? /nur Steckdosen/i : /outlets only/i, first);
    assert.match(first, l === 'de' ? /Steckdosen.*Räumen ohne Licht/ : /outlets.*rooms without lights/, first);
  }
});
