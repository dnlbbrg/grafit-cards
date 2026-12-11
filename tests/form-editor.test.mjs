// The shared card editor: schema, display data, write data (diff only, roundtrip safe) and the grafit-form-editor element.
// Real DOM through jsdom on the demo households. Run: node --test tests/form-editor.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const { JSDOM } = require(require.resolve('jsdom', { paths: [root] }));
const dir = new URL('../card/src/', import.meta.url);
const names = readdirSync(dir).filter(f => f.endsWith('.js') && !/^99-/.test(f)).sort().map(f => f.slice(0, -3));
const SRC = names.map(f => readFileSync(new URL(`${f}.js`, dir), 'utf8')).join('\n');
const PRELUDE = `
const CSS_TEXT = ''; function injectFont() {}
customElements.define('grafit-form-editor', GrafitFormEditor);
globalThis.X = { GrafitCard, GrafitRoom, GrafitKey, GrafitGlance, GrafitMedia, formSchema, editorForm, editorDefaults, editorDisplayData, editorWriteData, missingKeys, demoWorld, Shared, STRINGS, plural, t };
`;
const windows = [];
after(() => windows.forEach(w => w.close()));
const js = v => JSON.parse(JSON.stringify(v));
const w = new JSDOM('<!doctype html><html lang="de"><body></body>', { url: 'http://x.test/', runScripts: 'outside-only', pretendToBeVisual: true }).window;
windows.push(w);
w.eval(SRC + PRELUDE);
const X = w.X;
const TYPES = ['grafit-card', 'grafit-room', 'grafit-key', 'grafit-glance', 'grafit-media'];
const CLS = { 'grafit-card': X.GrafitCard, 'grafit-room': X.GrafitRoom, 'grafit-key': X.GrafitKey, 'grafit-glance': X.GrafitGlance, 'grafit-media': X.GrafitMedia };
const hassOf = (language = 'de') => ({ language });

// every field of a schema with its dotted path (grids and nameless expandables do not nest)
const walk = (schema, prefix = [], out = [], after = []) => {
  schema.forEach((f, i) => {
    if (f.type === 'constant') return;   // the helper line under a list or text field
    // the helper lines of a grid follow the grid (a line inside it would take the cell beside the field)
    if (f.schema) walk(f.schema, f.name ? [...prefix, f.name] : prefix, out, f.type === 'grid' ? schema.slice(i + 1).filter(x => x.type === 'constant') : []);
    // helperLine and labelLine: the lines Grafit draws for a text field instead of HA's helper and label
    else out.push({ ...f, path: [...prefix, f.name].join('.'), helperLine: (schema[i + 1] && schema[i + 1].name === `${f.name}_helper` ? schema[i + 1] : null) || after.find(x => x.name === `${f.name}_helper`) || null, labelLine: schema[i - 1] && schema[i - 1].name === `${f.name}_label` ? schema[i - 1] : null });
  });
  return out;
};
const sections = (schema, out = []) => { for (const f of schema) if (f.schema) { out.push(f); sections(f.schema, out); } return out; };
const BASES = { 'grafit-card': { type: 'custom:grafit-card' }, 'grafit-room': { type: 'custom:grafit-room', area: 'kitchen' }, 'grafit-key': { type: 'custom:grafit-key', entity: 'light.a' },
  'grafit-glance': { type: 'custom:grafit-glance', topic: 'lights' }, 'grafit-media': { type: 'custom:grafit-media' } };
const FULL = { type: 'custom:grafit-card', auto: true, view: 'media', weather: 'weather.w', temperature_outside: ['sensor.t'], door_name: 'Tür', cover: 'cover.c',
  calendars: [{ entity: 'calendar.a', name: 'A' }], scenes: [{ entity: 'scene.s', extra_key: 1 }], lights: ['light.a'], volume_start: 0.16, volume_step: 0.05,
  phase_times: { morning: '06:30' }, night: { scene: 'scene.n', checks: ['lock.l'] }, energy: { grid: 'sensor.g', invert_grid: true, solar_total: 'sensor.st' },
  palette: 'ha', language: 'en', demo: 'flat', aspect: '16:9', _grafit_origin: 'home', unknown_yaml_key: { a: [1] } };
const V1 = { type: 'custom:grafit-card', weather: 'weather.w', lights: ['light.a'], media_player: 'media_player.m', door: 'binary_sensor.d' };

test('every select shows a value that is one of its options, booleans with a default show it', () => {
  for (const type of TYPES) for (const cfg of [BASES[type], type === 'grafit-card' ? FULL : BASES[type]]) {
    const data = X.editorDisplayData(type, cfg);
    for (const f of walk(X.formSchema(type, hassOf(), cfg))) {
      if (f.selector && f.selector.select && !f.selector.select.multiple) {
        assert.ok(f.selector.select.options.some(o => o.value === data[f.path] || (f.path.includes('.') && o.value === f.path.split('.').reduce((a, k) => a && a[k], data))), `${type} ${f.path} = ${data[f.path]}`);
      }
    }
  }
  assert.equal(X.editorDisplayData('grafit-room', BASES['grafit-room']).sentence, true);
  assert.equal(X.editorDisplayData('grafit-room', BASES['grafit-room']).climate, true);
  assert.equal(X.editorDisplayData('grafit-card', { type: 'x' }).auto, 'auto');
  assert.equal(X.editorDisplayData('grafit-card', V1).auto, 'manual');
});

test('no select option value is a boolean or a number, in any schema', () => {
  for (const type of TYPES) for (const lng of ['de', 'en']) {
    const check = o => {
      if (Array.isArray(o)) return o.forEach(check);
      if (!o || typeof o !== 'object') return;
      if (o.select) for (const op of o.select.options) assert.equal(typeof (op && op.value !== undefined ? op.value : op), 'string', `${type} ${JSON.stringify(op)}`);
      Object.values(o).forEach(check);
    };
    check(X.formSchema(type, hassOf(lng), type === 'grafit-card' ? FULL : BASES[type]));
  }
});

test('roundtrip: display then write gives the config back, unknown keys stay', () => {
  for (const type of TYPES) {
    const cfgs = type === 'grafit-card' ? [BASES[type], V1, { ...FULL, auto: undefined, demo: 'flat' }, FULL] : [BASES[type], { ...BASES[type], language: 'de', mystery: [1, { a: 2 }] }];
    for (const cfg of cfgs) {
      const c = js(cfg);
      assert.deepEqual(js(X.editorWriteData(type, js(X.editorDisplayData(type, c)), c)), c, `${type} ${JSON.stringify(c).slice(0, 60)}`);
    }
  }
});

test('writing a default deletes the key and prunes empty parents', () => {
  const W = (v, c, type = 'grafit-card') => js(X.editorWriteData(type, { ...X.editorDisplayData(type, c), ...v }, c));
  assert.deepEqual(W({ view: 'now' }, { type: 'x', view: 'rooms' }), { type: 'x' });
  assert.deepEqual(W({ palette: 'auto', font: 'archivo' }, { type: 'x', palette: 'ha', font: 'ha' }), { type: 'x' });
  assert.deepEqual(W({ phase_times: { morning: '05:00:00', day: '10:00', evening: '17:00', night: '23:00' } }, { type: 'x', phase_times: { morning: '06:00' } }), { type: 'x' });
  assert.deepEqual(W({ phase_times: { morning: '05:30:00', day: '10:00', evening: '17:00', night: '23:00' } }, { type: 'x' }), { type: 'x', phase_times: { morning: '05:30' } });
  assert.deepEqual(W({ volume_step: '0.03' }, { type: 'x', volume_step: 0.05 }), { type: 'x' });
  assert.deepEqual(W({ volume_start: 'keep' }, { type: 'x', favorites: [{ name: 'F' }], volume_start: 0.3 }), { type: 'x', favorites: [{ name: 'F' }] });
  // no favourite: the field is not in the form, a stored value stays untouched
  assert.deepEqual(W({}, { type: 'x', volume_start: 0.3 }), { type: 'x', volume_start: 0.3 });
  assert.deepEqual(W({ sentence: true }, { type: 'x', area: 'k', sentence: false }, 'grafit-room'), { type: 'x', area: 'k' });
  assert.deepEqual(W({ sentence: false }, { type: 'x', area: 'k' }, 'grafit-room'), { type: 'x', area: 'k', sentence: false });
  assert.deepEqual(W({ demo: false }, { type: 'x', demo: 'flat' }), { type: 'x' });
  // the last v1 key goes: the card stays manual, so the choice is written
  assert.deepEqual(W({ cover: [] }, { type: 'x', cover: 'cover.a' }), { type: 'x', auto: false });
  assert.deepEqual(W({ night: { scene: undefined, checks: [] } }, { type: 'x', auto: false, night: { scene: 'scene.n' } }), { type: 'x', auto: false });
});

test('auto: manual writes false, auto deletes the key unless v1 entity keys are set', () => {
  const W = (auto, c) => js(X.editorWriteData('grafit-card', { ...X.editorDisplayData('grafit-card', c), auto }, c));
  assert.deepEqual(W('manual', { type: 'x' }), { type: 'x', auto: false });
  assert.deepEqual(W('auto', { type: 'x', auto: false }), { type: 'x' });
  assert.deepEqual(W('auto', V1), { ...V1, auto: true });
  assert.deepEqual(W('manual', { ...V1, auto: true }), V1);
});

test('volumes: 30 % writes 0.3, a stored 0.16 shows its own option and writes back', () => {
  const opt = (c, name) => walk(X.formSchema('grafit-media', hassOf('de'), c)).find(f => f.name === name).selector.select.options;
  const F = [{ name: 'F' }];
  assert.deepEqual(js(opt({ favorites: F }, 'volume_start').map(o => o.value)), ['keep', '0.1', '0.15', '0.2', '0.25', '0.3', '0.4', '0.5']);
  assert.deepEqual(js(opt({}, 'volume_step').map(o => o.label)), ['1 %', '2 %', '3 %', '5 %', '10 %']);
  assert.deepEqual(js(X.editorWriteData('grafit-media', { favorites: F, volume_start: '0.3' }, { type: 'x', favorites: F })), { type: 'x', favorites: F, volume_start: 0.3 });
  const c = { type: 'x', favorites: F, volume_start: 0.16 };
  assert.equal(X.editorDisplayData('grafit-media', c).volume_start, '0.16');
  assert.ok(opt(c, 'volume_start').some(o => o.value === '0.16' && o.label === '16 %'));
  assert.equal(opt({ volume_step: 0.155 }, 'volume_step').find(o => o.value === '0.155').label, '15,5 %');
  assert.equal(opt({ volume_step: 0.155 }, 'volume_step').length, 6);
});

test('helpers: every field has one except list items and the sibling times, list helpers start with Leer lassen', () => {
  const SIBLINGS = ['phase_times.morning', 'phase_times.day', 'phase_times.evening', 'phase_times.night', 'tap', 'hold'];   // tap and hold name their default in the label
  for (const lng of ['de', 'en']) for (const type of TYPES) {
    const cfg = type === 'grafit-card' ? FULL : BASES[type];
    const form = X.editorForm(type, hassOf(lng), cfg);
    for (const f of walk(form.schema)) {
      const h = form.computeHelper(f) || (f.helperLine ? form.computeLabel(f.helperLine) : undefined);
      if (!SIBLINGS.includes(f.path)) assert.ok(h, `${lng} ${type} ${f.path} has a helper`);
      assert.ok(f.labelLine ? form.computeLabel(f.labelLine) && form.computeLabel(f) === '' : form.computeLabel(f), `${lng} ${type} ${f.path} has a label`);
      const sel = f.selector || {};
      const list = (sel.entity && sel.entity.multiple) || (sel.object && sel.object.multiple) || (sel.select && sel.select.multiple);
      if (list && f.path !== 'name_parts' && f.path !== 'parts') assert.match(h, lng === 'de' ? /^Leer lassen/ : /^Leave empty/, `${type} ${f.path}`);
    }
  }
});

test('no helper or label line sits inside a grid: it would take the cell beside its field (Aufstehzeit, house round 2026-12-11)', () => {
  const inGrid = (schema, grid) => schema.flatMap(f => f.schema ? inGrid(f.schema, f.type === 'grid') : grid && f.type === 'constant' ? [f.name] : []);
  for (const lng of ['de', 'en']) for (const type of TYPES) {
    const form = X.editorForm(type, hassOf(lng), type === 'grafit-card' ? FULL : BASES[type]);
    assert.equal(inGrid(form.schema, false).join(', '), '', `${lng} ${type}`);
  }
  const de = X.editorForm('grafit-card', hassOf('de'), FULL), flat = JSON.stringify(de.schema);
  assert.ok(flat.includes('"wake_time_helper"'), 'the wake time keeps its helper line, after the grid');
});

test('helper texts: the times group names itself once, kinds and favourites explain themselves', () => {
  const de = X.editorForm('grafit-card', hassOf('de'), FULL), room = X.editorForm('grafit-room', hassOf('de'), BASES['grafit-room']);
  const times = walk(de.schema).filter(f => f.path.startsWith('phase_times.'));
  assert.equal(times.length, 4);
  assert.ok(times.every(f => !de.computeHelper(f)), 'no single time field carries the group text');
  const grp = JSON.stringify(de.schema).match(/"title":"(Ab wann Morgen[^"]*)"/);
  assert.ok(grp, 'the group heading says what the times mean');
  assert.ok(!grp[1].includes(' ,') && !/[\u2013\u2014]/.test(grp[1]));
  const kinds = walk(room.schema).find(f => f.name === 'kinds');
  assert.match(room.computeLabel(kinds.helperLine), /^Leer lassen: alle\. Zum Beispiel Lichter, Rollos oder Steckdosen\.$/);
  assert.equal(room.computeLabel(kinds.labelLine), 'Gerätearten');
  assert.ok(!/\bArt\b/.test(room.computeLabel(kinds.helperLine)), 'the helper names examples, it does not define a word');
  assert.deepEqual(js(kinds.selector.select.options.map(o => o.label)).slice(0, 4), ['Licht', 'Steckdosen', 'Schalter', 'Rollos']);
  const fav = walk(X.editorForm('grafit-media', hassOf('de'), BASES['grafit-media']).schema).find(f => f.name === 'favorites');
  assert.match(X.editorForm('grafit-media', hassOf('de'), {}).computeLabel(fav.helperLine), /^Leer lassen: keine Favoriten\. Ein Favorit ist eine Playlist oder ein Sender als Kachel, ein Tippen spielt ihn ab\.$/);
});

test('wake time sits in a grid like the phase times, so it has the width of its sibling time pickers', () => {
  const s = X.formSchema('grafit-card', hassOf(), { type: 'x' });
  const grids = sections(s).filter(f => f.type === 'grid');
  const has = n => grids.find(g => g.schema.some(f => f.name === n));
  assert.ok(has('phase_times.morning') || has('morning'), 'the phase times are a grid');
  const g = has('wake_time');
  assert.ok(g, 'wake_time is inside a grid, not a bare top level field');
  assert.equal(g.name, '');
  assert.equal(walk(s).filter(f => f.name === 'wake_time').length, 1);
});

test('field order, sections and conditional fields', () => {
  const s = X.formSchema('grafit-card', hassOf(), { type: 'x' });
  assert.ok(!walk(s).some(f => f.name === 'aspect'));
  assert.deepEqual(js(s.map(f => f.name || f.title)), ['view', 'auto', 'Inhalt', 'Termine', 'Licht und Rollo', 'Musik', 'Weitere Einstellungen']);
  const more = s.find(f => f.title === 'Weitere Einstellungen');
  assert.deepEqual(js(more.schema.map(f => f.name || f.title)), ['Kopfzeile', 'Tageszeiten und Nacht', 'warnings', 'energy', 'Darstellung']);
  assert.ok(!more.expanded);
  const sec = t => s.concat(more.schema).find(f => f.title === t);
  assert.ok(walk(sec('Musik').schema).some(f => f.name === 'favorites'));
  assert.ok(!walk(sec('Inhalt').schema).some(f => f.name === 'favorites'));
  assert.equal(walk(sec('Kopfzeile').schema)[0].name, 'weather');
  const music = c => js(walk(X.formSchema('grafit-card', hassOf(), c).find(f => f.title === 'Musik').schema).map(f => f.name));
  assert.deepEqual(music({}).slice(-2), ['volume_step', 'favorites']);
  assert.deepEqual(music({ favorites: [{ name: 'F' }] }).slice(-2), ['favorites', 'volume_start']);
  const energy = c => walk(X.formSchema('grafit-card', hassOf(), c).find(f => f.title === 'Weitere Einstellungen').schema.find(f => f.name === 'energy').schema).map(f => f.name);
  assert.ok(!energy({}).includes('invert_grid') && !energy({}).includes('invert_battery'));
  assert.ok(energy({ energy: { grid: 'sensor.g' } }).includes('invert_grid'));
  assert.ok(energy({ energy: { battery: 'sensor.b' } }).includes('invert_battery'));
  for (const type of TYPES) for (const sc of sections(X.formSchema(type, hassOf(), FULL))) assert.ok(!/[(]/.test(sc.title || ''), sc.title);
  const key = walk(X.formSchema('grafit-key', hassOf(), {}));
  assert.ok(key.find(f => f.name === 'icon').selector.icon);
  assert.ok(!walk(X.formSchema('grafit-room', hassOf(), {})).some(f => f.name === 'language'));
});

test('the home card editor shows only the sections the chosen view reads', () => {
  const names = (view, lng = 'de') => js(X.formSchema('grafit-card', hassOf(lng), view === undefined ? {} : { view }).map(f => f.name || f.title));
  const de = ['view', 'auto', 'Inhalt', 'Termine', 'Licht und Rollo', 'Musik', 'Weitere Einstellungen'];
  assert.deepEqual(names(undefined), de);
  for (const v of ['now', 'rooms', 'house']) assert.deepEqual(names(v), de, v);
  assert.deepEqual(names('media'), ['view', 'auto', 'Musik', 'Weitere Einstellungen']);
  for (const v of ['weather', 'energy']) assert.deepEqual(names(v), ['view', 'auto', 'Weitere Einstellungen'], v);
  assert.deepEqual(names('now', 'en'), ['view', 'auto', 'Contents', 'Events', 'Lights and covers', 'Music', 'More settings']);
});

test('labels never use the old jargon and follow the Home Assistant language', () => {
  for (const type of TYPES) {
    const de = X.editorForm(type, hassOf('de'), FULL), en = X.editorForm(type, hassOf('en'), FULL);
    for (const f of walk(de.schema)) {
      assert.ok(!['Entität', 'Bereiche', 'Satz', 'Anzeigen'].includes(de.computeLabel(f)), f.path);
    }
  }
  assert.equal(X.editorForm('grafit-room', hassOf('en')).computeLabel({ name: 'sentence' }), 'Status line');
  assert.equal(X.editorForm('grafit-room', hassOf('de')).computeLabel({ name: 'sentence' }), 'Zustandszeile');
  assert.equal(X.editorForm('grafit-glance', hassOf('en')).computeHelper({ name: 'area' }), 'Nothing selected: all rooms.');
  assert.equal(X.editorForm('grafit-glance', hassOf('de')).computeHelper({ name: 'floor' }), 'Ohne Auswahl: alle Etagen.');
  assert.equal(X.editorForm('grafit-glance', hassOf('en')).computeHelper({ name: 'floor' }), 'Nothing selected: all floors.');
  // the glance fields Etage and Raum are floating-label fields like Thema: no label line above, no field repeating its own heading
  for (const lng of ['de', 'en']) {
    const form = X.editorForm('grafit-glance', hassOf(lng), BASES['grafit-glance']);
    assert.ok(!js(form.schema).some(f => /^(floor|area)_label$/.test(f.name)), `${lng}: no label line above floor or area`);
    assert.equal(form.computeLabel({ name: 'floor', selector: { floor: {} } }), lng === 'de' ? 'Etage' : 'Floor');
    assert.equal(form.computeLabel({ name: 'area', selector: { area: {} } }), lng === 'de' ? 'Raum' : 'Room');
  }
  assert.equal(X.STRINGS.de['media.players'], 'Musik-Player');
  assert.equal(X.editorForm('grafit-room', hassOf('en')).computeHelper({ name: 'area' }), 'The room the card shows.');
  const autoF = X.formSchema('grafit-card', hassOf('en'), {}).find(f => f.name === 'auto');
  assert.deepEqual(js(autoF.selector.select.options.map(o => o.label)), ['Automatic', 'Choose myself']);
  // two options as radios: no clear button, no asterisk
  assert.equal(autoF.selector.select.mode, 'list');
  assert.equal(X.formSchema('grafit-card', hassOf('de'), {}).find(f => f.name === 'auto').selector.select.options[0].label, 'Automatisch');
  assert.equal(X.formSchema('grafit-card', hassOf('de'), {}).find(f => f.name === 'view').selector.select.mode, 'dropdown');
  const home = X.editorForm('grafit-card', hassOf('de'), {}), lab = home.computeLabel;
  assert.deepEqual([lab({ name: 'view' }), lab(walk(home.schema).find(f => f.name === 'auto').labelLine)], ['Was soll die Karte zeigen?', 'Geräte']);
  assert.deepEqual(js(X.missingKeys('de')), []);
  assert.deepEqual(js(X.missingKeys('en')), []);
  for (const lng of ['de', 'en']) for (const [k, v] of Object.entries(X.STRINGS[lng])) if (k.startsWith('editor.')) assert.ok(!/[–—]/.test(v), k);
});

test('energy helpers: the Energy dashboard fallback is only claimed for a section with nothing set', () => {
  // hhEnergy reads the config alone as soon as the energy object exists, so solar helper must not promise the dashboard
  for (const lng of ['de', 'en']) {
    const form = X.editorForm('grafit-card', hassOf(lng), {});
    const dash = lng === 'de' ? /Energie-Dashboard/ : /Energy dashboard/, cond = lng === 'de' ? /gar nichts/ : /nothing at all/;
    assert.doesNotMatch(form.computeHelper({ name: 'solar' }), dash, `${lng} solar`);
    assert.match(form.computeHelper({ name: 'home' }), cond, `${lng} home`);
  }
});

test('the room helper names what auto shows', () => {
  X.Shared._reset();
  const hass = { ...X.demoWorld('family', { now: new Date('2026-11-24T10:00:00Z') }).hass, language: 'en', locale: { language: 'en' } };
  const area = Object.keys(hass.areas)[0];
  const form = X.editorForm('grafit-room', hass, { area });
  assert.match(form.computeHelper({ name: 'show' }), /^Leave empty: .* Now: /);
});

test('getConfigElement exists on all five cards and returns the editor element', () => {
  for (const type of TYPES) {
    assert.equal(typeof CLS[type].getConfigElement, 'function');
    const el = CLS[type].getConfigElement();
    assert.equal(el.localName, 'grafit-form-editor');
    assert.equal(el.cardType, type);
  }
});

const editor = (type, config, hass = hassOf('de')) => {
  const el = w.document.createElement('grafit-form-editor');
  el.cardType = type;
  const events = [];
  el.addEventListener('config-changed', e => events.push(js(e.detail.config)));
  el.setConfig(config);
  el.hass = hass;
  w.document.body.appendChild(el);
  return { el, events, form: el.shadowRoot.querySelector('ha-form') };
};
const change = (form, value) => form.dispatchEvent(new w.CustomEvent('value-changed', { detail: { value }, bubbles: true, composed: true }));

test('the element gives ha-form the display data and dispatches config-changed only on a real difference', () => {
  const { form, events } = editor('grafit-card', { type: 'custom:grafit-card' });
  assert.equal(form.data.view, 'now');
  assert.equal(form.data.auto, 'auto');
  assert.equal(form.computeLabel({ name: 'view' }), 'Was soll die Karte zeigen?');
  change(form, js(form.data));
  assert.deepEqual(events, []);
  change(form, { ...js(form.data), view: 'rooms' });
  assert.deepEqual(events, [{ type: 'custom:grafit-card', view: 'rooms' }]);
  change(form, { ...js(form.data), view: 'now' });
  assert.deepEqual(events[1], { type: 'custom:grafit-card' });
});

test('hint lines: aspect, v1 and origin with their buttons; the aspect button removes the key', () => {
  const { el, events } = editor('grafit-card', { ...V1, aspect: '4:3', _grafit_origin: 'home' });
  const hints = () => [...el.shadowRoot.querySelectorAll('.li.one.nosort')].map(h => `${h.querySelector('.t').textContent} ${h.querySelector('.tb').textContent}`);
  assert.deepEqual(hints(), ['Seitenverhältnis wird nicht mehr gebraucht: Grafit füllt jeden Bildschirm. Entfernen', 'Grafit kann den Rest selbst finden. Automatik einschalten', 'Automatisch von Grafit erzeugt. Zurück zu Grafit automatisch']);
  el.shadowRoot.querySelector('[data-a="aspect"]').click();
  assert.ok(!('aspect' in events[0]));
  assert.equal(hints().length, 2);
  el.shadowRoot.querySelector('[data-a="auto"]').click();
  assert.equal(events[1].auto, true);
  el.shadowRoot.querySelector('[data-a="origin"]').click();
  assert.match(el.shadowRoot.querySelector('.sheet pre').textContent, /custom:grafit/);
  el.shadowRoot.querySelector('[data-a="close"]').click();
  assert.equal(el.shadowRoot.querySelector('.sheet'), null);
});

test('the status line says what auto set up, setConfig throws for objects in night.checks', () => {
  X.Shared._reset();
  const hass = { ...X.demoWorld('family', { now: new Date('2026-11-24T10:00:00Z') }).hass, language: 'de' };
  const { el } = editor('grafit-card', { type: 'custom:grafit-card' }, hass);
  assert.match(el.shadowRoot.querySelector('[data-r="status"]').textContent, /^Automatisch eingerichtet: \d+ Geräte in \d+ Räumen\.$/);
  assert.throws(() => el.setConfig({ night: { checks: [{ entity: 'cover.a' }] } }), /night\.checks/);
});

test('T7 every dropdown with a default is required (no clear icon, HA adds its asterisk), the auto radios are not, and the shown value is the default', () => {
  const NAMES = ['palette', 'font', 'language', 'display', 'motion', 'view', 'topic', 'volume_start', 'volume_step'];
  const seen = new Set();
  for (const type of TYPES) for (const f of walk(X.formSchema(type, hassOf(), type === 'grafit-media' ? { favorites: [{ name: 'A' }] } : BASES[type]))) {
    if (f.selector && f.selector.select && f.selector.select.mode === 'dropdown' && NAMES.includes(f.path)) { assert.equal(f.required, true, `${type} ${f.path}`); seen.add(f.path); }
    if (f.path === 'auto') assert.ok(!f.required, 'the auto radios stay');
  }
  assert.deepEqual([...seen].sort(), [...NAMES].sort());
  const data = js(X.editorDisplayData('grafit-media', { type: 'custom:grafit-media' }));
  assert.deepEqual([data.palette, data.font, data.volume_start, data.volume_step], ['auto', 'archivo', 'keep', '0.03']);
});

test('helper texts are plain: no Automatisch or Default dumps, no double colons, in both languages', () => {
  for (const lng of ['de', 'en']) for (const [k, v] of Object.entries(X.STRINGS[lng])) {
    if (!/^editor\..*helper/.test(k)) continue;
    assert.ok(!/^(Automatisch|Standard|Automatic|Default):/.test(v), k);
    assert.ok((v.match(/:/g) || []).length <= 1, `${k}: ${v}`);
  }
});

test('the labels note sits at the end of the form with its own box and only where labels are needed', () => {
  X.Shared._reset();
  X.Shared.seedExtras({ labels: [], energy: null, display: null, degraded: [] });
  const admin = { ...hassOf('de'), user: { is_admin: true } };
  const { el } = editor('grafit-card', { type: 'custom:grafit-card', auto: true, scenes: ['scene.a'] }, admin);
  const kids = [...el.shadowRoot.querySelector('.fe').children].filter(c => c.dataset && c.dataset.r || c.localName === 'ha-form').map(c => c.dataset.r || 'form');
  assert.ok(kids.indexOf('labels') > kids.indexOf('form'), kids.join());
  const note = el.shadowRoot.querySelector('[data-r="labels"]');
  assert.ok(!note.hidden);
  assert.match(note.textContent, /Labels sind Markierungen/);
  assert.equal(el.shadowRoot.querySelectorAll('.li').length, 0);
  assert.ok(note.querySelector('[data-a="labels"]'));
  assert.ok(editor('grafit-room', { type: 'custom:grafit-room', area: 'kitchen' }, admin).el.shadowRoot.querySelector('[data-r="labels"]').hidden);
  X.Shared._reset();
});

test('the status line never ends with an empty slot', () => {
  X.Shared._reset();
  const hass = { ...X.demoWorld('family', { now: new Date('2026-11-24T10:00:00Z') }).hass, language: 'de' };
  const { el } = editor('grafit-card', { type: 'custom:grafit-card' }, hass);
  const text = el.shadowRoot.querySelector('[data-r="status"]').textContent;
  assert.ok(!/ in \.|Tasten|\{|undefined/.test(text), text);
});

test('the status line has a singular form, never "1 Räumen"', () => {
  for (const [lng, want] of [['de', ['1 Gerät', '1 Raum']], ['en', ['1 device', '1 room']]]) {
    const text = X.t('editor.auto_status', { devices: X.plural('editor.auto_devices', 1, undefined, lng), rooms: X.plural('editor.auto_rooms', 1, undefined, lng) }, lng);
    assert.ok(text.includes(`${want[0]} in ${want[1]}.`), text);
  }
  assert.equal(X.plural('editor.auto_rooms', 19, undefined, 'de'), '19 Räumen');
  assert.equal(X.plural('editor.auto_rooms', 3, undefined, 'en'), '3 rooms');
});

test('the labels note only shows for labels the setup uses', () => {
  X.Shared._reset();
  X.Shared.seedExtras({ labels: [], energy: null, display: null, degraded: [] });
  const admin = { ...hassOf('de'), user: { is_admin: true } };
  const note = el => el.shadowRoot.querySelector('[data-r="labels"]');
  assert.ok(note(editor('grafit-card', { type: 'custom:grafit-card' }, admin).el).hidden);
  assert.ok(note(editor('grafit-card', { type: 'custom:grafit-card', display: 'card' }, admin).el).hidden);
  assert.ok(!note(editor('grafit-card', { type: 'custom:grafit-card', auto: true, scenes: ['scene.a'] }, admin).el).hidden);
  assert.ok(!note(editor('grafit-card', { type: 'custom:grafit-card', display: 'wall' }, admin).el).hidden);
  X.Shared._reset();
});

test('every editor field of every card editor has a non-empty helper in de and en, shown where HA draws it', () => {
  const SIBLINGS = ['phase_times.morning', 'phase_times.day', 'phase_times.evening', 'phase_times.night', 'tap', 'hold'];
  for (const lng of ['de', 'en']) for (const type of TYPES) {
    const form = X.editorForm(type, hassOf(lng), type === 'grafit-card' ? FULL : BASES[type]);
    // the fields inside the object selectors (scenes, calendars, lights, favorites, solar, batteries) carry their helper themselves
    for (const f of walk(form.schema)) if (f.selector && f.selector.object) for (const [n, item] of Object.entries(f.selector.object.fields || {})) {
      assert.ok(typeof item.helper === 'string' && item.helper.trim().length > 5 && !/\{\w+\}/.test(item.helper), `${lng} ${type} ${f.path}.${n} item helper`);
    }
    for (const f of walk(form.schema)) {
      if (SIBLINGS.includes(f.path)) continue;
      const h = form.computeHelper(f) || (f.helperLine ? form.computeLabel(f.helperLine) : undefined);
      assert.ok(typeof h === 'string' && h.trim().length > 5 && !/\{\w+\}/.test(h), `${lng} ${type} ${f.path} helper`);
    }
  }
});

test('start page parts: an empty stored list shows every part ticked; unticking stores the rest; all ticked stores nothing', () => {
  const ALL = ['masthead', 'attention', 'lead', 'keys', 'now', 'controls', 'energy'];
  for (const cfg of [{}, { parts: [] }, { parts: null }]) assert.deepEqual(js(X.editorDisplayData('grafit-card', cfg).parts), ALL, JSON.stringify(cfg));
  assert.deepEqual(js(X.editorDisplayData('grafit-card', { parts: ['lead', 'keys'] }).parts), ['lead', 'keys'], 'a stored list (v1) stays');
  const without = ALL.filter(p => p !== 'energy');
  assert.deepEqual(js(X.editorWriteData('grafit-card', { parts: without }, {}).parts), without);
  assert.equal('parts' in X.editorWriteData('grafit-card', { parts: [...ALL].reverse() }, { parts: without }), false, 'all ticked again is automatic');
  assert.deepEqual(js(X.editorWriteData('grafit-card', { parts: ['keys'] }, { parts: ['lead'] }).parts), ['keys']);
  for (const lng of ['de', 'en']) {
    const h = X.editorForm('grafit-card', hassOf(lng), {}).computeHelper({ name: 'parts' });
    assert.doesNotMatch(h, /Leer lassen|Leave empty/);
    assert.match(h, lng === 'de' ? /Abwählen/ : /Untick/);
  }
});

test('start page parts: a visible multiple select with the parts by name, the label like the Szenen label, no list in the helper', () => {
  const de = X.editorForm('grafit-card', hassOf('de'), {}), en = X.editorForm('grafit-card', hassOf('en'), {});
  assert.doesNotMatch(de.computeLabel({ name: 'parts' }), /Teile/);
  for (const [form, names] of [[de, ['Uhr', 'Hinweise', 'Wetter', 'Szenen', 'Aktuell im Haus', 'Musik', 'Energie']], [en, ['Clock', 'Notices', 'Weather', 'Scenes', 'Around the house', 'Music', 'Energy']]]) {
    const start = sections(form.schema).find(s => s.schema.some(f => f.name === 'parts'));
    const parts = start.schema.find(f => f.name === 'parts'), scenes = start.schema.find(f => f.name === 'scenes');
    assert.equal(parts.selector.select.multiple, true);
    assert.equal(parts.selector.select.mode, 'list', 'options visible, not a grey free list');
    assert.deepEqual(js(parts.selector.select.options.map(o => o.label)), names);
    assert.deepEqual(js(parts.selector.select.options.map(o => o.value)), ['masthead', 'attention', 'lead', 'keys', 'now', 'controls', 'energy']);
    // both list fields carry Grafit's label line, HA's own label of the selector is empty
    assert.equal(start.schema.filter(f => f.type === 'constant' && /^(parts|scenes)_label$/.test(f.name)).length, 2);
    assert.equal(form.computeLabel(parts), '');
    assert.equal(form.computeLabel(scenes), '');
    assert.ok(form.computeLabel(start.schema.find(f => f.name === 'parts_label')) && form.computeLabel(start.schema.find(f => f.name === 'scenes_label')));
    assert.doesNotMatch(start.schema.find(f => f.name === 'parts_helper').text, new RegExp(names.join('|')), 'the options are visible, the helper does not list them');
  }
  for (const lng of ['de', 'en']) {
    assert.doesNotMatch(X.editorForm('grafit-key', hassOf(lng), {}).computeHelper({ name: 'name' }), /chip|tippe/i);
    assert.doesNotMatch(X.editorForm('grafit-media', hassOf(lng), {}).computeHelper({ name: 'players' }), /Hauptplayer|main player/i);
    assert.doesNotMatch(X.editorForm('grafit-media', hassOf(lng), {}).computeLabel({ name: 'volume_start' }), /Start$|on start$/);
  }
});

test('the helper line under a list field is styled as helper text inside the shadow root of its constant', async () => {
  const el = w.document.createElement('grafit-form-editor');
  el.cardType = 'grafit-media';
  const root = w.document.createElement('div'), constant = w.document.createElement('ha-form-constant');
  constant.attachShadow({ mode: 'open' });
  root.attachShadow({ mode: 'open' }).appendChild(constant);
  el._form = Object.assign(root, { updateComplete: Promise.resolve() });
  el._styleHelperLines();
  el._styleHelperLines();
  await new Promise(r => setTimeout(r, 0));
  let calls = 0;
  el._styleHelperLines = () => { calls++; };
  el.render();
  assert.equal(calls, 1, 'every render styles the helper lines');
  const styles = constant.shadowRoot.querySelectorAll('style[data-grafit]');
  assert.equal(styles.length, 1);
  assert.match(styles[0].textContent, /\.label\.label\{[^}]*font-weight:400/, 'doubled class beats the static sheet that HA adopts after this style');
  assert.match(styles[0].textContent, /secondary-text-color/);
});

test('helper lines inside an expandable (a nested ha-form shadow root) are styled too, a *_label constant gets the field label look', async () => {
  const el = w.document.createElement('grafit-form-editor');
  el.cardType = 'grafit-card';
  const mk = (doc, tag, root) => { const e = doc.createElement(tag); if (root !== false) e.attachShadow({ mode: 'open' }); return e; };
  const inner = mk(w.document, 'ha-form'), expandable = mk(w.document, 'ha-form-expandable');
  const helper = mk(w.document, 'ha-form-constant'), label = mk(w.document, 'ha-form-constant');
  helper.schema = { name: 'scenes_helper' }; label.schema = { name: 'area_label' };
  inner.shadowRoot.append(helper, label);
  inner.updateComplete = new Promise(r => setTimeout(r, 5));   // the nested form renders after the outer one
  expandable.shadowRoot.appendChild(inner);
  const top = w.document.createElement('div');
  top.attachShadow({ mode: 'open' }).appendChild(expandable);
  el._form = Object.assign(top, { updateComplete: Promise.resolve() });
  el._styleHelperLines();
  await new Promise(r => setTimeout(r, 30));
  assert.match(helper.shadowRoot.querySelector('style[data-grafit]').textContent, /secondary-text-color/);
  const l = label.shadowRoot.querySelector('style[data-grafit]').textContent;
  assert.match(l, /font-weight:500/);
  assert.match(l, /primary-text-color/);
  assert.doesNotMatch(l, /secondary-text-color/);
});

test('an empty object list (scenes, calendars) drops HA\'s empty 16 px list box, so its add button sits 8 px under the label like every field', async () => {
  // the shape HA 2026.11 draws: ha-form-selector > ha-selector > ha-selector-object > .items-container > ha-sortable, ha-button
  const el = w.document.createElement('grafit-form-editor');
  el.cardType = 'grafit-card';
  const mk = tag => { const e = w.document.createElement(tag); e.attachShadow({ mode: 'open' }); return e; };
  const fsel = mk('ha-form-selector'), sel = mk('ha-selector'), obj = mk('ha-selector-object');
  obj.shadowRoot.innerHTML = '<div class="items-container"><ha-sortable></ha-sortable><ha-button></ha-button></div>';
  sel.shadowRoot.appendChild(obj); fsel.shadowRoot.appendChild(sel);
  const top = w.document.createElement('div');
  top.attachShadow({ mode: 'open' }).appendChild(fsel);
  el._form = Object.assign(top, { updateComplete: Promise.resolve() });
  const css = () => (obj.shadowRoot.querySelector('style[data-grafit]') || {}).textContent || '';
  obj.value = [];
  el._styleHelperLines();
  await new Promise(r => setTimeout(r, 20));
  assert.match(css(), /ha-sortable\{display:none\}/, 'empty: the empty list box goes');
  obj.value = [{ entity: 'scene.x' }];
  el._styleHelperLines();
  await new Promise(r => setTimeout(r, 20));
  assert.doesNotMatch(css(), /display:none/, 'with items the list shows');
  assert.equal(obj.shadowRoot.querySelectorAll('style[data-grafit]').length, 1);
});

test('the room picker gets its own label line above it, in both languages', () => {
  for (const lng of ['de', 'en']) {
    const form = X.editorForm('grafit-room', hassOf(lng), BASES['grafit-room']);
    const [first, second] = form.schema;
    assert.equal(first.type, 'constant');
    assert.equal(first.name, 'area_label');
    assert.equal(second.name, 'area');
    assert.equal(form.computeLabel(first), lng === 'de' ? 'Raum' : 'Room');
  }
});

test('every field that draws its own label outside the box gets one Grafit label line, floating-label fields stay as they are', () => {
  const flat = (schema, out = []) => { schema.forEach((f, i) => { if (f.schema) flat(f.schema, out); else out.push([f, schema[i - 1]]); }); return out; };
  const outside = (f, type) => f.selector && !(type === 'grafit-glance' && (f.selector.area || f.selector.floor)) && (f.selector.area || f.selector.floor || (f.selector.entity && f.selector.entity.multiple) || (f.selector.object && f.selector.object.multiple)
    || (f.selector.select && (f.selector.select.multiple || f.selector.select.mode === 'list')));
  let lines = 0;
  for (const type of TYPES) for (const lng of ['de', 'en']) {
    const form = X.editorForm(type, hassOf(lng), type === 'grafit-card' ? FULL : BASES[type]);
    for (const [f, prev] of flat(form.schema)) {
      if (f.type === 'constant') continue;
      const line = prev && prev.type === 'constant' && prev.name === `${f.name}_label` ? prev : null;
      if (outside(f, type)) {
        lines++;
        assert.ok(line && line.text, `${type} ${f.name} has a label line`);
        assert.equal(form.computeLabel(f), '', `${type} ${f.name}: the selector's own label is empty`);
        assert.equal(form.computeLabel(line), line.text);
      } else assert.equal(line, null, `${type} ${f.name} keeps its floating label`);
    }
  }
  assert.ok(lines > 10);
});

test('the label line style: one weight 500, 8 px to the field box', async () => {
  const el = w.document.createElement('grafit-form-editor');
  const label = w.document.createElement('ha-form-constant');
  label.attachShadow({ mode: 'open' });
  label.schema = { name: 'show_label' };
  const root = w.document.createElement('div');
  root.attachShadow({ mode: 'open' }).appendChild(label);
  el._form = Object.assign(root, { updateComplete: Promise.resolve() });
  el._styleHelperLines();
  await new Promise(r => setTimeout(r, 0));
  const css = label.shadowRoot.querySelector('style[data-grafit]').textContent;
  assert.match(css, /font-weight:500/);
  assert.match(css, /margin:0 0 calc\(-1 \* var\(--ha-space-6,24px\) \+ 8px\)/);
});

test('the strategy editor never says "never" about a device row it offers to show', () => {
  for (const lng of ['de', 'en']) {
    assert.doesNotMatch(X.t('strategy.reason_domain', { c: 1 }, lng).one || X.plural('strategy.reason_domain', 1, { c: 1 }, lng), /\bnie\b|never/i);
  }
});

// the schema as HA gets it, constants included
const rawFields = (schema, out = []) => { for (const f of schema) { out.push(f); if (f.schema) rawFields(f.schema, out); } return out; };

test('list fields: a short label above and the helper as a line below, like single fields', () => {
  for (const lng of ['de', 'en']) for (const type of TYPES) {
    const form = X.editorForm(type, hassOf(lng), type === 'grafit-card' ? FULL : BASES[type]);
    for (const list of [form.schema, ...rawFields(form.schema).filter(f => f.schema).map(f => f.schema)]) list.forEach((f, i) => {
      if (!(f.selector && f.selector.object && f.selector.object.multiple)) return;
      const next = list[i + 1];
      assert.ok(next && next.type === 'constant' && next.name === `${f.name}_helper`, `${lng} ${type} ${f.name} is followed by its helper line`);
      assert.equal(next.value, '');
      assert.equal(form.computeLabel(next), form.computeHelper(f), `${lng} ${type} ${f.name} line is the helper`);
      assert.ok(!form.computeLabel(f).includes('·') && form.computeLabel(f).length < 30, `${lng} ${type} ${f.name} label stays short: ${form.computeLabel(f)}`);
    });
  }
  const written = X.editorWriteData('grafit-card', { scenes: [{ entity: 'scene.a' }], scenes_helper: '' }, { type: 'custom:grafit-card' });
  assert.deepEqual(js(written).scenes, [{ entity: 'scene.a' }]);
  assert.ok(!('scenes_helper' in js(written)));
});

test('no helper in any editor holds a raw state word (morning, day, evening, night), the day phase helper names them in words', () => {
  // German prose never holds the English words; English prose may say "until morning", but never lists two of the state values
  const W = 'morning|day|evening|night';
  const RAW = new RegExp(`\\b(${W})\\b[,/ ]+(or |and )?\\b(${W})\\b`);
  const bare = h => h.replace(/„[^“]*“|"[^"]*"/g, '');
  const RAW_DE = new RegExp(`\\b(${W})\\b`);
  for (const lng of ['de', 'en']) for (const type of TYPES) {
    const form = X.editorForm(type, hassOf(lng), type === 'grafit-card' ? FULL : BASES[type]);
    for (const f of rawFields(form.schema)) assert.ok(!(lng === 'de' ? RAW_DE : RAW).test(bare(form.computeHelper(f) || '')), `${lng} ${type} ${f.name}: ${form.computeHelper(f)}`);
  }
  for (const lng of ['de', 'en']) for (const [k, v] of Object.entries(X.STRINGS[lng])) if (/^editor\..*helper/.test(k)) assert.ok(!(lng === 'de' ? RAW_DE : RAW).test(bare(v)), `${lng} ${k}`);
  assert.equal(X.editorForm('grafit-card', hassOf('de'), {}).computeHelper({ name: 'phase_entity' }), 'Leer lassen: die Uhrzeit entscheidet. Ein Gerät, das die Tageszeit meldet (Morgen, Tag, Abend, Nacht), hat Vorrang.');
});

test('helpers never point at something the user cannot see: the room name says where it shows', () => {
  const de = X.editorForm('grafit-card', hassOf('de'), {}), en = X.editorForm('grafit-card', hassOf('en'), {});
  assert.doesNotMatch(de.computeHelper({ name: 'media_name' }), /Radio/);
  assert.match(de.computeHelper({ name: 'media_name' }), /^Der Name über der Musiksteuerung, zum Beispiel „Wohnzimmer“\./);
  assert.match(en.computeHelper({ name: 'media_name' }), /^The name above the music controls/);
});

test('a text field helper line pulls up to sit right under its field, like the helper of a picker', async () => {
  const el = w.document.createElement('grafit-form-editor');
  const root = w.document.createElement('div'), helper = w.document.createElement('ha-form-constant');
  helper.schema = { name: 'name_helper' };
  helper.attachShadow({ mode: 'open' });
  root.attachShadow({ mode: 'open' }).appendChild(helper);
  el._form = Object.assign(root, { updateComplete: Promise.resolve() });
  el._styleHelperLines();
  await new Promise(r => setTimeout(r, 0));
  assert.match(helper.shadowRoot.querySelector('style[data-grafit]').textContent, /:host\{[^}]*margin-top:calc\(-1 \* var\(--ha-space-6,24px\)\)/);
});

test('key editor: tap and hold name their default in the label, no helper and no HA default option while nothing is chosen', () => {
  const states = { 'light.a': { state: 'on', attributes: {} }, 'sensor.t': { state: '20', attributes: { device_class: 'temperature' } } };
  const f = (lng, entity, extra) => X.editorForm('grafit-key', { language: lng, states }, { type: 'custom:grafit-key', entity, ...extra });
  const label = (lng, entity, name, extra) => f(lng, entity, extra).computeLabel({ name });
  assert.equal(label('de', 'light.a', 'tap'), 'Beim Tippen (Umschalten)');
  assert.equal(label('en', 'light.a', 'tap'), 'On tap (Toggle)');
  assert.equal(label('de', 'sensor.t', 'tap'), 'Beim Tippen (Details öffnen)');
  assert.equal(label('de', 'light.a', 'hold'), 'Beim langen Drücken (Details öffnen)');
  assert.equal(label('de', undefined, 'tap'), 'Beim Tippen');
  // an action is stored: the plain label, and the default is one option to go back to
  assert.equal(label('de', 'light.a', 'tap', { tap: { action: 'none' } }), 'Beim Tippen');
  const ui = (e, extra, name) => walk(f('de', e, extra).schema).find(x => x.name === name).selector.ui_action;
  assert.deepEqual(js(ui('light.a', {}, 'tap')), {});
  assert.deepEqual(js(ui('light.a', {}, 'hold')), {});
  assert.equal(ui('light.a', { tap: { action: 'none' } }, 'tap').default_action, 'toggle');
  assert.equal(ui('sensor.t', { tap: { action: 'none' } }, 'tap').default_action, 'more-info');
  assert.equal(ui('light.a', { hold: { action: 'none' } }, 'hold').default_action, 'more-info');
  for (const lng of ['de', 'en']) {
    const form = f(lng, 'light.a');
    for (const n of ['tap', 'hold']) {
      assert.equal(form.computeHelper({ name: n, selector: { ui_action: {} } }), undefined);
      assert.ok(!walk(form.schema).find(x => x.name === n).helperLine, `${lng} ${n} has no helper line`);
    }
    assert.doesNotMatch(JSON.stringify(Object.entries(X.STRINGS[lng]).filter(([k]) => /^editor\.(tap|hold|default_action)/.test(k))), /Ohne Auswahl|Without a choice/);
  }
});

test('key editor: the icon field shows the registry icon the key draws, else none (never the entity state icon)', () => {
  const field = (hass, id) => walk(X.formSchema('grafit-key', hass, { entity: id })).find(x => x.name === 'icon');
  const withIcon = icon => ({ language: 'de', states: {}, entities: { 'lawn_mower.m': { icon } } });
  assert.equal(field(withIcon('mdi:robot-mower'), 'lawn_mower.m').selector.icon.placeholder, 'mdi:robot-mower');
  assert.equal(field(withIcon('mdi:power-socket-eu'), 'lawn_mower.m').selector.icon.placeholder, undefined);
  assert.equal(field({ language: 'de', states: {} }, 'lawn_mower.m').selector.icon.placeholder, undefined);
  assert.equal(field(withIcon('mdi:robot-mower'), 'lawn_mower.m').context, undefined);
});

test('key editor: one name field with the device name as placeholder, the composed name sits behind Name zusammensetzen with a live example', () => {
  const hi = { 'light.a': { state: 'on', attributes: { friendly_name: 'Highboard' } } };
  const hass = (lng, extra = {}) => ({ language: lng, states: hi, entities: { 'light.a': { device_id: 'd', entity_id: 'light.a' } }, devices: { d: { area_id: 'ar' } }, areas: { ar: { name: 'Garten', floor_id: 'fl' } }, floors: { fl: { name: 'Erdgeschoss' } }, ...extra });
  const names = cfg => X.formSchema('grafit-key', hass('de'), cfg).filter(f => !f.schema).map(f => f.name);
  assert.deepEqual(js(names({ entity: 'light.a' })), ['entity', 'name']);
  assert.deepEqual(js(names({ entity: 'light.a', name: 'Lamp' })), ['entity', 'name']);
  const schema = X.formSchema('grafit-key', hass('de'), { entity: 'light.a' });
  const name = schema.find(f => f.name === 'name');
  assert.ok(name.selector.text);
  assert.equal(name.placeholder, 'Highboard');
  assert.equal(X.formSchema('grafit-key', hassOf('de'), { entity: 'light.a' }).find(f => f.name === 'name').placeholder, undefined);
  assert.ok(!schema.some(f => f.name === 'name_mode'));
  const sec = schema.filter(f => f.schema);
  assert.deepEqual(js(sec.map(f => f.title)), ['Name zusammensetzen', 'Aussehen und Aktionen']);
  assert.ok(sec.every(f => !f.expanded));
  assert.deepEqual(js(walk(sec[0].schema).map(f => f.name)), ['name_parts']);
  assert.deepEqual(js(walk(sec[1].schema).map(f => f.name)), ['icon', 'tap', 'hold', 'confirm', 'palette', 'font']);
  const opts = (lng, cfg) => walk(X.formSchema('grafit-key', hassOf(lng), cfg)).find(f => f.name === 'name_parts').selector.select.options.map(o => o.label);
  assert.deepEqual(js(opts('de', { entity: 'light.a' })), ['Raum', 'Etage']);
  assert.deepEqual(js(opts('en', { entity: 'light.a' })), ['Room', 'Floor']);
  assert.equal(opts('de', { entity: 'light.a', name: [{ type: 'entity' }] }).length, 3);
  { const form = X.editorForm('grafit-key', hass('de'), { entity: 'light.a' }); assert.equal(form.computeLabel(walk(form.schema).find(f => f.name === 'name_parts').labelLine), 'An den Namen anhängen'); }
  { const form = X.editorForm('grafit-key', hass('en'), { entity: 'light.a' }); assert.equal(form.computeLabel(walk(form.schema).find(f => f.name === 'name_parts').labelLine), 'Append to the name'); }
  for (const lng of ['de', 'en']) {
    const form = X.editorForm('grafit-key', hass(lng), { entity: 'light.a' });
    const all = JSON.stringify([...walk(form.schema).flatMap(f => [form.computeLabel(f), form.computeHelper(f), f.helperLine && form.computeLabel(f.helperLine)]), ...Object.entries(X.STRINGS[lng]).filter(([k]) => /^editor\.(name|icon|tap|hold|confirm|default_action)/.test(k))]);
    assert.doesNotMatch(all, /Leer lassen|Leave empty|Zusammengesetzt|Benutzerdefiniert|Name aus Teilen|Name from parts|Erweitert|Advanced|Composed|Custom\b|Entität|Entity|Eigener Text/, lng);
  }
  const form = X.editorForm('grafit-key', hass('de'), { entity: 'light.a' });
  assert.equal(form.computeLabel({ name: 'icon' }), 'Symbol');
  assert.equal(form.computeLabel({ name: 'name' }), 'Name');
  assert.equal(form.computeLabel({ name: 'confirm' }), 'Bestätigung vor dem Ausführen');
  // the line under the name field names the device; it does not repeat in the parts helper
  assert.equal(form.computeLabel(form.schema.find(f => f.name === 'name_helper')), 'Ohne Eingabe: der Name des Geräts (Highboard).');
  assert.equal(X.editorForm('grafit-key', hassOf('de'), { entity: 'light.a' }).schema.find(f => f.name === 'name_helper') && X.editorForm('grafit-key', hassOf('de'), { entity: 'light.a' }).computeLabel(X.editorForm('grafit-key', hassOf('de'), { entity: 'light.a' }).schema.find(f => f.name === 'name_helper')), 'Ohne Eingabe: der Name des Geräts.');
  // live example: it follows the stored parts
  const ex = cfg => X.editorForm('grafit-key', hass('de'), cfg).computeHelper({ name: 'name_parts' });
  const say = e => `Hängt Raum oder Etage an den Gerätenamen an, zum Beispiel „${e}“`;
  assert.equal(ex({ entity: 'light.a' }), say('Highboard Garten'), 'nothing ticked: the example shows what the room adds');
  assert.equal(ex({ entity: 'light.a', name: [{ type: 'area' }, { type: 'device' }] }), say('Garten Highboard'));
  assert.equal(ex({ entity: 'light.a', name: [{ type: 'floor' }, { type: 'text', text: '/' }, { type: 'area' }] }), say('Erdgeschoss / Garten'));
  assert.equal(ex({ entity: 'light.a', name: 'Lamp' }), say('Lamp'));
  assert.match(X.editorForm('grafit-key', hass('en'), { entity: 'light.a' }).computeHelper({ name: 'name_parts' }), /^Adds the room or floor to the device name, for example '/);
  assert.equal(X.editorForm('grafit-key', hass('de'), { entity: 'light.a', name: [{ type: 'area' }] }).computeLabel(X.editorForm('grafit-key', hass('de'), { entity: 'light.a', name: [{ type: 'area' }] }).schema.find(f => f.name === 'name_helper')), 'Der Name wird aus Teilen gebildet (unter Name zusammensetzen). Ein Text hier ersetzt ihn.');
  // data: the text and the parts; stored names keep their shape
  const plain = { type: 'x', entity: 'light.a', name: 'Lamp' };
  assert.equal(X.editorDisplayData('grafit-key', plain).name, 'Lamp');
  assert.ok(!('name_mode' in X.editorDisplayData('grafit-key', plain)));
  const cfg = { type: 'x', entity: 'light.a', name: [{ type: 'device' }, { type: 'text', text: ' / ' }, { type: 'area' }] }, data = X.editorDisplayData('grafit-key', cfg);
  assert.equal(data.name, '');
  assert.deepEqual(js(data.name_parts), ['area'], 'the device is the base, never a choice');
  assert.deepEqual(js(X.editorWriteData('grafit-key', { ...data, confirm: 'Sure?' }, cfg).name), js(cfg.name));
  assert.deepEqual(js(X.editorWriteData('grafit-key', { ...data, name_parts: ['area'] }, cfg).name), js(cfg.name), 'the stored device and text stay');
  assert.equal(X.editorWriteData('grafit-key', { ...data, name_parts: [] }, { ...cfg, name: [{ type: 'area' }, { type: 'device' }] }).name, undefined);
  // a text part between the parts that stay is kept when a part is added (a stored composed name loses nothing)
  assert.deepEqual(js(X.editorWriteData('grafit-key', { ...data, name_parts: ['area', 'floor'] }, cfg).name), [...js(cfg.name), { type: 'floor' }]);
  const rev = { ...cfg, name: [{ type: 'area' }, { type: 'device' }] };
  assert.deepEqual(js(X.editorWriteData('grafit-key', { ...X.editorDisplayData('grafit-key', rev), name_parts: ['area', 'floor'] }, rev).name), [{ type: 'area' }, { type: 'device' }, { type: 'floor' }], 'a stored device keeps its place');
  assert.deepEqual(js(X.editorWriteData('grafit-key', { ...data, name_parts: ['floor'] }, cfg).name), [{ type: 'device' }, { type: 'floor' }]);
  assert.deepEqual(js(X.editorWriteData('grafit-key', { entity: 'light.a', name: '', name_parts: ['area'] }, { entity: 'light.a' }).name), [{ type: 'device' }, { type: 'area' }]);
  assert.equal(X.editorWriteData('grafit-key', { ...data, name_parts: [] }, cfg).name, undefined);
  // a typed text wins over the parts; an empty field with parts keeps them, an emptied text clears the name
  assert.equal(X.editorWriteData('grafit-key', { ...data, name: 'Lamp' }, cfg).name, 'Lamp');
  assert.equal(X.editorWriteData('grafit-key', { ...data, name: '' }, cfg).name !== undefined, true);
  assert.equal(X.editorWriteData('grafit-key', { ...X.editorDisplayData('grafit-key', plain), name: '' }, plain).name, undefined);
  assert.equal(X.editorWriteData('grafit-key', { ...X.editorDisplayData('grafit-key', plain), name: 'Other' }, plain).name, 'Other');
  assert.equal(X.editorWriteData('grafit-key', X.editorDisplayData('grafit-key', plain), plain).name, 'Lamp');
  // a part ticked while a text is stored replaces the text (the example under the parts must not lie)
  assert.deepEqual(js(X.editorWriteData('grafit-key', { ...X.editorDisplayData('grafit-key', plain), name_parts: ['area'] }, plain).name), [{ type: 'device' }, { type: 'area' }]);
  assert.ok(!('name_mode' in X.editorWriteData('grafit-key', { ...data, name: 'Lamp' }, cfg)));
});

test('text field helpers state the default and never tell the user to leave the field empty', () => {
  for (const lng of ['de', 'en']) assert.doesNotMatch(JSON.stringify(Object.entries(X.STRINGS[lng]).filter(([k]) => /^editor\.(door_name|media_name)\./.test(k))), /Leer lassen|Leave empty/, lng);
});

test('media editor: the players helper names the player the card shows while the field is empty', () => {
  const hass = { ...X.demoWorld('family', { now: new Date('2026-11-24T10:00:00Z') }).hass, language: 'de' };
  const form = X.editorForm('grafit-media', hass, {});
  const h = form.computeLabel(form.schema.find(f => f.name === 'players_helper'));
  assert.match(h, /^Leer lassen: alle Player im Haus\. .*Jetzt: \S/);
  assert.doesNotMatch(h, /Der erste steuert/);
  // the plain call (no selector) says the same
  assert.equal(form.computeHelper({ name: 'players' }), h);
});

test('media editor: the Jetzt hint names the playing player, else the first, like the card and its preview', () => {
  const mk = states => {
    const ids = Object.keys(states), ent = {}, hass = { language: 'de', states: {}, entities: {}, devices: {}, areas: {}, floors: {}, config: {} };
    for (const id of ids) { hass.states[id] = { entity_id: id, state: states[id], attributes: { friendly_name: id.split('.')[1].toUpperCase() }, last_changed: '2026-11-24T10:00:00Z' }; hass.entities[id] = { entity_id: id, platform: 'x' }; }
    return hass;
  };
  const hint = hass => { const f = X.editorForm('grafit-media', hass, {}); return f.computeHelper({ name: 'players' }); };
  const some = mk({ 'media_player.alpha': 'idle', 'media_player.beta': 'idle', 'media_player.gamma': 'playing' });
  assert.match(hint(some), /Jetzt: GAMMA/);
  assert.doesNotMatch(hint(some), /ALPHA/);
  const none = mk({ 'media_player.alpha': 'idle', 'media_player.beta': 'idle' });
  assert.match(hint(none), /Jetzt: ALPHA/);
});

test('media editor: every list field draws its helper as a line, one sentence says what a favourite is', () => {
  for (const lng of ['de', 'en']) {
    const form = X.editorForm('grafit-media', hassOf(lng), {}), names = form.schema.map(f => f.name);
    assert.ok(!names.includes('volume_heading'), 'no constant heading: the volume fields are plain labelled like the others');
    assert.deepEqual(js(names.slice(names.indexOf('favorites'), names.indexOf('favorites') + 2)), ['favorites', 'favorites_helper']);
    assert.ok(!names.includes('volume_start') && !names.includes('volume_start_helper'), 'no favourite: no favourite volume');
    assert.ok(!names.includes('volume_step'), 'the step is not part of the favourites block');
    const fav = X.editorForm('grafit-media', hassOf(lng), { favorites: [{ name: 'F' }] }).schema.map(f => f.name);
    assert.deepEqual(js(fav.slice(fav.indexOf('favorites'))).slice(0, 4), ['favorites', 'favorites_helper', 'volume_start', 'volume_start_helper']);
    const look = X.editorForm('grafit-media', hassOf(lng), {}).schema.find(f => f.type === 'expandable');
    assert.ok(look.schema.some(f => f.name === 'volume_step') && look.schema.some(f => f.name === 'volume_step_helper'), 'step sits in Aussehen with its helper');
    assert.ok(names.includes('players_helper') && names.indexOf('players_helper') === names.indexOf('players') + 1);
    assert.match(form.computeLabel(form.schema.find(f => f.name === 'favorites_helper')), lng === 'de' ? /Ein Favorit ist eine Playlist oder ein Sender/ : /A favourite is a playlist or a station/);
    assert.equal(X.missingKeys(lng).length, 0);
  }
  assert.ok(!JSON.stringify(X.formSchema('grafit-card', hassOf(), {})).includes('volume_heading'));
  assert.deepEqual(js(X.editorWriteData('grafit-media', X.editorDisplayData('grafit-media', { type: 'x', volume_step: 0.05 }), { type: 'x', volume_step: 0.05 })), { type: 'x', volume_step: 0.05 });
});

test('the parts helper says what unticking does, in both languages', () => {
  const h = lng => sections(X.editorForm('grafit-card', hassOf(lng), { ...FULL, view: 'now' }).schema).flatMap(f => f.schema).find(f => f.name === 'parts_helper').text;
  assert.match(h('de'), /^Abwählen blendet einen Teil aus\. Alles angehakt: die Karte entscheidet selbst\.$/);
  assert.match(h('en'), /^Untick a part to hide it\. All ticked: the card decides by itself\.$/);
});

// Test header: HA's ha-form is not loaded in jsdom, so a minimal ha-form of that tag stands in. It builds the structure the real one
// does for the room editor: a ha-form-constant (own shadow root with a .label span) per constant, a field box (label row plus a 56 px
// field) per selector, and for a boolean the helper beside the switch. Grafit's own code (the real editor element, the real schema)
// does everything else.
test('room editor: every helper is a line of Grafit at the label x, none is left to HA, which would indent it', async () => {
  class MiniForm extends w.HTMLElement {
    constructor() { super(); this.attachShadow({ mode: 'open' }); }
    get updateComplete() { return Promise.resolve(); }
    set schema(v) {
      this._s = v;
      this.shadowRoot.replaceChildren();
      for (const f of v) {
        if (f.type === 'constant') {
          const c = w.document.createElement('ha-form-constant');
          c.attachShadow({ mode: 'open' }).innerHTML = `<span class="label">${f.text}</span>`;
          c.schema = f;
          this.shadowRoot.appendChild(c);
        } else {
          const box = w.document.createElement('div');
          box.dataset.field = f.name;
          box.innerHTML = '<label>x</label><div style="height:56px"></div>';
          if (f.selector && f.selector.boolean) box.dataset.boolean = '';
          this.shadowRoot.appendChild(box);
        }
      }
    }
    get schema() { return this._s; }
  }
  if (!w.customElements.get('ha-form')) w.customElements.define('ha-form', MiniForm);
  if (!w.customElements.get('ha-form-constant')) w.customElements.define('ha-form-constant', class extends w.HTMLElement {});
  for (const lng of ['de', 'en']) {
    const el = w.document.createElement('grafit-form-editor');
    el.cardType = 'grafit-room';
    w.document.body.appendChild(el);
    el.hass = { language: lng, states: {}, entities: {}, areas: {}, devices: {}, floors: {} };
    el.setConfig({ type: 'custom:grafit-room', area: 'kitchen' });
    await new Promise(r => setTimeout(r, 20));
    const fields = [...el._form.shadowRoot.querySelectorAll('[data-field]')];
    const lines = [...el._form.shadowRoot.querySelectorAll('ha-form-constant')];
    assert.ok(fields.length >= 5 && lines.length >= 3, 'the real structure was built');
    // every non-switch field with a helper text is followed by its own line, styled flush at the label x
    for (const f of el._form.schema.filter(x => x.type !== 'constant' && x.selector && !x.selector.boolean && !x.schema)) {
      const form = X.editorForm('grafit-room', el.hass, { type: 'custom:grafit-room', area: 'kitchen' });
      if (!form.computeLabel({ name: f.name, selector: f.selector }) || !form.computeHelper({ name: f.name })) continue;
      assert.ok(el._form.schema.some(x => x.name === `${f.name}_helper`), `${lng} ${f.name} has a Grafit helper line`);
      assert.equal(form.computeHelper(f), undefined, `${lng} ${f.name}: HA draws no helper of its own`);
    }
    for (const c of lines.filter(c => /_helper$/.test(c.schema.name))) {
      const st = c.shadowRoot.querySelector('style[data-grafit]');
      assert.ok(st, `${c.schema.name} is styled`);
      const pad = st.textContent.match(/\.label\.label\{[^}]*padding:([^;}]+)/);
      assert.equal(pad && pad[1].trim(), '0', `${lng} ${c.schema.name} starts at the label x, no inset`);
    }
    el.remove();
  }
});

// Same stand-in header as above (HA's ha-form is not loaded in jsdom): the rendered media form has one label style, no heading.
test('media editor: the rendered form has no bold indented heading, every line Grafit draws is a helper at the label x', async () => {
  if (!w.customElements.get('ha-form')) w.customElements.define('ha-form', class extends w.HTMLElement {
    constructor() { super(); this.attachShadow({ mode: 'open' }); }
    get updateComplete() { return Promise.resolve(); }
    set schema(v) {
      this._s = v;
      this.shadowRoot.replaceChildren();
      for (const f of v) {
        const c = w.document.createElement(f.type === 'constant' ? 'ha-form-constant' : 'div');
        if (f.type === 'constant') { c.attachShadow({ mode: 'open' }).innerHTML = `<span class="label">${f.text}</span>`; c.schema = f; }
        this.shadowRoot.appendChild(c);
      }
    }
    get schema() { return this._s; }
  });
  if (!w.customElements.get('ha-form-constant')) w.customElements.define('ha-form-constant', class extends w.HTMLElement {});
  const el = w.document.createElement('grafit-form-editor');
  el.cardType = 'grafit-media';
  w.document.body.appendChild(el);
  el.hass = { language: 'de', states: {}, entities: {}, areas: {}, devices: {}, floors: {} };
  el.setConfig({ type: 'custom:grafit-media' });
  await new Promise(r => setTimeout(r, 20));
  const lines = [...el._form.shadowRoot.querySelectorAll('ha-form-constant')];
  assert.ok(lines.length >= 3, 'the real structure was built');
  const css = new Set(lines.map(c => c.shadowRoot.querySelector('style[data-grafit]').textContent));
  assert.equal(css.size, 2, 'one style for the label lines, one for the helper lines');
  assert.equal([...css].filter(c => /font-weight:500/.test(c)).length, 1);
  assert.doesNotMatch([...css].find(c => !/font-weight:500/.test(c)), /padding:16px/);
  assert.ok(!lines.some(c => c.shadowRoot.textContent.includes('Lautstärke') && !/_helper$/.test(c.schema.name)));
  el.remove();
});

test('the glance Thema helper says what a Thema picks, never "the whole house" (Etage and Raum narrow it)', () => {
  const want = { de: 'Was die Karte zeigt, etwa Klima oder Sicherheit.', en: 'What the card shows, such as climate or security.' };
  for (const lng of ['de', 'en']) {
    const form = X.editorForm('grafit-glance', hassOf(lng), { type: 'custom:grafit-glance', topic: 'lights' });
    const f = walk(form.schema).find(x => x.path === 'topic');
    const h = form.computeHelper(f) || form.computeLabel(f.helperLine);
    assert.equal(h, want[lng]);
    assert.doesNotMatch(h, /ganze Haus|whole house/i);
  }
});

test('home card editor: one word per thing, labels say what the user sets (de and en)', () => {
  for (const [lng, scenes, now, hint] of [['de', 'Szenen', 'Aktuell im Haus', /Bis zu 6 Szenen\./], ['en', 'Scenes', 'Around the house', /Up to 6 scenes\./]]) {
    const f = X.editorForm('grafit-card', hassOf(lng), { ...FULL, view: 'now' });
    const fields = walk(f.schema), scn = fields.find(x => x.name === 'scenes'), parts = fields.find(x => x.name === 'parts');
    const labels = Object.fromEntries(parts.selector.select.options.map(o => [o.value, o.label]));
    assert.equal(f.computeLabel(scn.labelLine), scenes);
    assert.equal(labels.keys, scenes, 'the checkbox for the scene keys uses the field name');
    assert.equal(labels.now, now, 'the checkbox uses the heading the card shows');
    assert.match(f.computeLabel(scn.helperLine), hint, 'the hint counts scenes, not keys');
    assert.equal(new Set(Object.values(labels)).size, Object.values(labels).length, 'no two checkboxes share a word');
  }
});

// ---- browser part: T2 (DOM audit of the five card editors) and T7 (no clear icon on a select with a default) ----------
// Real layout is needed (the audit counts only what is drawn), so this runs in headless Chromium on the built card with
// the shared HA stand-in. The audit function is tools/lib/editor-audit.mjs, the one source of the editor tests.
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { collectEditorAudit } from '../tools/lib/editor-audit.mjs';
import { HA_STANDIN } from './lib/ha-standin.mjs';

const browserRun = async fn => {
  const bundle = join(mkdtempSync(join(tmpdir(), 'gc-fe-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  const browser = await (await loadChromium()).launch({ headless: true });
  try { return await fn(browser, readFileSync(bundle, 'utf8')); } finally { await browser.close(); }
};
const FE_CONFIGS = { ...BASES, 'grafit-card': { ...V1, aspect: '4:3', _grafit_origin: 'home' } };

test('T2 T7 card editors in a browser: no checkbox, underline, pill border or clear icon, hint rows are rows, selects carry no clear icon', async () => {
  const items = [];
  for (const type of TYPES) for (const f of walk(X.formSchema(type, hassOf(), FE_CONFIGS[type]))) {
    if (f.selector && f.selector.select && f.selector.select.mode === 'dropdown') items.push({ type, name: f.name, path: f.path, required: !!f.required, selector: js(f.selector), value: js(X.editorDisplayData(type, FE_CONFIGS[type]))[f.path] });
  }
  assert.ok(items.length >= 9);
  const r = await browserRun(async (browser, code) => {
    const page = await (await browser.newContext({ viewport: { width: 600, height: 900 }, locale: 'de-DE' })).newPage();
    await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0"><div id="host" style="width:560px"></div></body>');
    await page.addScriptTag({ content: HA_STANDIN });
    await page.addScriptTag({ content: code });
    return page.evaluate(async ({ types, configs, items, audit }) => {
      const run = new Function(`return (${audit})`)();
      const out = { audits: {}, hints: 0, clear: [], rule: [] };
      for (const type of types) {
        const el = document.createElement('grafit-form-editor');
        el.cardType = type; el.hass = { language: 'de', locale: { language: 'de' }, states: {}, entities: {}, areas: {}, devices: {} };
        el.setConfig(configs[type]);
        document.getElementById('host').append(el);
        await new Promise(r => setTimeout(r, 150));
        out.audits[type] = run(document, 'grafit-form-editor');
        if (type === 'grafit-card') {
          const rows = [...el.shadowRoot.querySelectorAll('.li.one.nosort')];
          out.hints = rows.length;
          out.rule = rows.map(row => [getComputedStyle(row.querySelector('.tb')).textDecorationLine, getComputedStyle(row.querySelector('.tb')).borderTopWidth, row.getBoundingClientRect().height]);
        }
        for (const it of items.filter(i => i.type === type)) {
          el._form.schema = [{ name: it.name, required: it.required, selector: it.selector }];
          el._form.data = { [it.name]: it.value };
          await new Promise(r => setTimeout(r, 20));
          const c = el._form.shadowRoot.querySelector('[data-clear]');
          out.clear.push([type, it.path, !!c && c.getClientRects().length > 0]);
        }
        el.remove();
      }
      return out;
    }, { types: TYPES, configs: FE_CONFIGS, items, audit: collectEditorAudit.toString() });
  });
  const ZERO = { checkboxes: 0, summaryMarkers: 0, underlinedButtons: 0, pillButtons: 0, clearIcons: 0, sameTitleSub: 0, entitaet: 0, haButtons: 0 };
  for (const type of TYPES) assert.deepEqual(r.audits[type], ZERO, type);
  assert.equal(r.hints, 3);
  for (const [dec, border, h] of r.rule) { assert.ok(!/underline/.test(dec)); assert.equal(border, '0px'); assert.ok(h >= 48, `row height ${h}`); }
  assert.ok(r.clear.length >= 9);
  assert.deepEqual(r.clear.filter(c => c[2]), [], 'a visible clear icon on a select with a default');
});
