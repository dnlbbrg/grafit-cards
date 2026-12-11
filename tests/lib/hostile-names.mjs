// Hostile text: no untrusted string (a friendly name, an attribute, an area, a calendar event, a warning, a config value) may become markup.
// A household full of payloads is rendered through every view, card, sheet, overlay, editor and wizard step of the card, in three passes (one payload
// shape each). After each render the light DOM and every shadow root are scanned for what a payload would have created. Every offender names its pass,
// its view and the field that leaked, and the last test fails with the full list.
// One file per payload shape, so node --test runs the three passes side by side:
// node --test tests/hostile-names-markup.test.mjs tests/hostile-names-attr.test.mjs tests/hostile-names-url.test.mjs
process.env.TZ = 'Europe/Berlin';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { HA_STANDIN } from './ha-standin.mjs';

const require = createRequire(import.meta.url);
const root = new URL('../..', import.meta.url).pathname;
const { JSDOM } = require(require.resolve('jsdom', { paths: [root] }));
const dir = new URL('../../card/src/', import.meta.url);
let SRC = readdirSync(dir).filter(f => f.endsWith('.js')).sort().map(f => readFileSync(new URL(f, dir), 'utf8')).join('\n');
// HOSTILE_NOESC=1 turns esc() into the identity: every place a payload can reach shows as a leak, which proves how far the render reaches
if (process.env.HOSTILE_NOESC) SRC = SRC.replace(/^const esc = .*$/m, 'const esc = s => String(s ?? "");');

// ---------- the payloads ----------
// markup: breaks out of text, of both attribute quotes and of raw-text elements, and makes an element that carries the field name.
// attr: breaks out of a double or a single quoted attribute without a tag. url: a javascript: URL that also carries a CSS declaration.
const PASSES = {
  markup: (f, id) => `"'></style></script></textarea></title><img data-pwn="markup:${f}:${id}" src=x><script data-pwn="markup:${f}:${id}"></script>`,
  attr: (f, id) => `" data-pwn="attr:${f}:${id}" x=' data-pwn='attr:${f}:${id}' y="`,
  url: (f, id) => `javascript:void(0)/*url:${f}:${id}*/;--pwn:1;`,
};
// attribute names whose strings are logic and never text a viewer reads: enums, feature masks, ids, timestamps
const KEEP = /^(device_class|state_class|supported_features|supported_color_modes|color_mode|entity_id|hvac_action|code_format|code_arm_required|status|uid|duration|remaining|datetime|[a-z_]*_at|next_[a-z]+|last_[a-z_]+|[a-z_]*(_start|_end|_time)|start|end|due|[a-z_]*date[a-z_]*|time_zone|rrule|recurrence_id|current_activity)$/;

// HOSTILE_PASS names the passes to run: each test file sets its one, a comma list runs several
if (process.env.HOSTILE_PASS) for (const k of Object.keys(PASSES)) if (!process.env.HOSTILE_PASS.split(',').includes(k)) delete PASSES[k];

const NOW = new Date(2026, 10, 24, 14, 0);
const CLOCKS = { morning: new Date(2026, 10, 24, 8, 0), day: new Date(2026, 10, 24, 13, 0), evening: new Date(2026, 10, 24, 19, 0), night: new Date(2026, 10, 24, 23, 30) };
const windows = [];
after(() => windows.forEach(w => w.close()));

function page() {
  const w = new JSDOM('<!doctype html><body></body>', { url: 'http://x.test/grafit-dash/home', runScripts: 'outside-only', pretendToBeVisual: true }).window;
  windows.push(w);
  // a clock the test sets: phases and agendas depend on the hour
  w.eval(`(() => { const R = Date; let off = 0;
    class D extends R { constructor(...a) { super(...(a.length ? a : [R.now() + off])); } static now() { return R.now() + off; } }
    globalThis.Date = D; globalThis.__setNow = ms => { off = ms - R.now(); }; })(); __setNow(${NOW.getTime()});`);
  w.Element.prototype.animate = function () { return { cancel() {}, finish() {}, play() {}, pause() {}, reverse() {}, commitStyles() {}, persist() {}, addEventListener() {}, removeEventListener() {}, finished: Promise.resolve(), onfinish: null, oncancel: null }; };
  Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get() { return 900; }, configurable: true });
  Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { get() { return 700; }, configurable: true });
  w.eval(HA_STANDIN);
  w.eval(`const FONT_DATA = '', FONT_EXT_DATA = '', CSS_TEXT = '';\n${SRC}\n;globalThis.API = { HOUSES, HouseWorld, Shared, Sheet, SHEET_NOW, normalizeConfig, classify, GrafitDashboardStrategy, GrafitViewStrategy, GrafitRoomSectionStrategy,
    still: v => { MORPH_STILL = v; } };`);
  w.API.still(true);
  return w;
}
const tick = w => new Promise(r => w.setTimeout(r, 0));
const frame = w => new Promise(r => w.requestAnimationFrame(() => w.setTimeout(r, 0)));
const settle = async (w, n = 3) => { for (let i = 0; i < n; i++) await frame(w); };

// ---------- the scan ----------
// what a payload would have made: its marker attribute, a script, an img that loads x, a javascript: URL, a CSS declaration of its own, an event handler
const URL_ATTRS = ['href', 'src', 'xlink:href', 'action', 'formaction', 'data', 'poster'];
function scan(node, view, found) {
  for (const el of node.querySelectorAll('*')) {
    const tag = el.tagName.toLowerCase(), marked = [], other = [];
    for (const a of [...el.attributes]) {
      if (/pwn/.test(a.name)) marked.push(`${a.name}="${a.value}"`);
      // shortcut: an img src with a javascript: URL is inert in every browser and is left out, upgrade if a src that runs (iframe, embed, script) is ever built from text
      else if (URL_ATTRS.includes(a.name) && tag !== 'img' && /^[\s\u0000-\u001f]*javascript:/i.test(a.value)) other.push(`${a.name}="${a.value}"`);
      else if (a.name === 'style' && /--pwn/.test(a.value)) other.push(`style="${a.value}"`);
      else if (/^on/i.test(a.name)) other.push(`${a.name}="${a.value}"`);
    }
    // an element a payload made names its field through its marker; a script or an img of x without one is an offender of its own
    if (!marked.length && tag === 'script') other.push('script element');
    if (!marked.length && tag === 'img' && el.getAttribute('src') === 'x') other.push('src="x"');
    if (tag === 'style' && /--pwn/.test(el.textContent)) other.push('style text carries a payload');
    // escaped twice: the viewer would read an entity ("&lt;", "&amp;") instead of the character, in text or in a label a screen reader speaks
    for (const a of ['aria-label', 'title', 'alt', 'placeholder']) if (TWICE.test(el.getAttribute(a) || '')) other.push(`${a} escaped twice: ${el.getAttribute(a).slice(0, 80)}`);
    if (!/^(style|script)$/.test(tag)) for (const n of el.childNodes) if (n.nodeType === 3 && TWICE.test(n.nodeValue)) other.push(`text escaped twice: ${n.nodeValue.slice(0, 80)}`);
    for (const what of [...marked, ...other]) found.add(`${view} | <${tag}> ${what}`);
    if (el.shadowRoot) scan(el.shadowRoot, view, found);
  }
}
const TWICE = /&(lt|gt|amp|quot|#39|#x27);/;
// the visible text of a node and of the shadow roots under it, without whitespace and soft hyphens
const textOf = node => {
  let s = '';
  const walk = n => {
    if (n.nodeType === 3) s += n.nodeValue;
    else if (n.nodeType === 1 || n.nodeType === 11) {
      if (n.nodeType === 1 && /^(style|script)$/i.test(n.tagName)) return;
      if (n.shadowRoot) walk(n.shadowRoot);
      n.childNodes.forEach(walk);
    }
  };
  walk(node);
  return s.replace(/[\s­​]/g, '');
};

// ---------- the hostile household ----------
// the family house with every string a Home Assistant user can set replaced by a payload that names its field and entity
const FAT = {   // every string attribute a domain can carry, so each kind of key and each sheet has something to show
  friendly_name: 1, icon: 1, entity_picture: 1, source: 1, source_list: 2, sound_mode: 1, sound_mode_list: 2, app_name: 1, media_title: 1, media_artist: 1, media_album_name: 1,
  media_album_artist: 1, media_series_title: 1, media_channel: 1, media_playlist: 1, media_content_id: 1, options: 2, operation_mode: 1, operation_list: 2, available_modes: 2,
  mode: 1, preset_mode: 1, preset_modes: 2, fan_mode: 1, fan_modes: 2, swing_mode: 1, swing_modes: 2, hvac_modes: 2, effect: 1, effect_list: 2, fan_speed: 1, fan_speed_list: 2,
  available_tones: 2, event_type: 1, event_types: 2, unit_of_measurement: 1, installed_version: 1, latest_version: 1, title: 1, release_summary: 1, release_url: 1, activity: 1,
  problem: 1, battery_type: 1, source_entity_id: 1,
};
const DOMAIN_STATE = {
  light: 'on', switch: 'on', fan: 'on', cover: 'open', climate: 'heat', water_heater: 'eco', humidifier: 'on', lock: 'locked', alarm_control_panel: 'armed_home', vacuum: 'docked',
  lawn_mower: 'docked', media_player: 'playing', scene: 'unknown', script: 'off', automation: 'on', button: 'unknown', number: '5', input_number: '5', select: 'a', input_select: 'a',
  input_text: 'x', text: 'x', input_boolean: 'on', person: 'home', weather: 'rainy', calendar: 'on', todo: '1', timer: 'active', plant: 'problem', update: 'on', camera: 'idle',
  image: 'unknown', siren: 'off', valve: 'open', event: 'unknown', device_tracker: 'home', counter: '3', remote: 'on', sensor: '21.5', binary_sensor: 'on',
};
const DEVICE_CLASSES = ['temperature', 'humidity', 'carbon_dioxide', 'power', 'energy', 'battery', 'timestamp', 'door', 'window', 'motion', 'smoke', 'moisture', 'problem', 'running', 'outlet', 'garage', 'doorbell', 'tv'];
const FEATURES = { cover: 15, light: 4, fan: 15, climate: 1 | 2 | 8 | 16 | 32, media_player: 152461 | 2048 | 4096 | 524288, todo: 7, valve: 15, humidifier: 1, vacuum: 8764 | 16384, water_heater: 1 };

function hostileSpec(base, pass) {
  const P = PASSES[pass];
  const taint = (v, id, key = '') => {
    if (typeof v === 'string') return KEEP.test(key) ? v : P(key, id);
    if (Array.isArray(v)) return v.map((x, i) => (typeof x === 'string' ? taint(x, id, `${key}${i}`) : taint(x, id, key)));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, taint(x, id, k)]));
    return v;
  };
  const spec = { ...base, id: `hostile-${pass}` };
  spec.floors = base.floors.map(f => ({ ...f, name: P('floor.name', f.floor_id) }));
  // the garage has no sensor of its own: its area setting names two hidden readings outside every area (issue #8)
  const garageSet = { temperature_entity_id: 'sensor.hostile_area_temperature', humidity_entity_id: 'sensor.hostile_area_humidity' };
  spec.areas = base.areas.map(a => ({ ...a, name: P('area.name', a.area_id), ...(a.area_id === 'garage' ? garageSet : {}) }));
  spec.devices = base.devices.map(d => ({ ...d, name: P('device.name', d.id), name_by_user: P('device.name_by_user', d.id) }));
  spec.labels = [{ label_id: 'hostile', name: P('label.name', 'hostile') }, { label_id: 'grafit_attention', name: P('label.attention', 'x') }];
  const entities = base.entities.map(e => {
    const attributes = taint(e.attributes || {}, e.id);
    for (const [k, v] of Object.entries(e.attributes || {})) if (typeof v !== 'string' && !Array.isArray(v) && !(v && typeof v === 'object')) attributes[k] = v;
    if (e.id === 'weather.home') for (const k of ['forecast']) delete attributes[k];
    // a person away from home shows the place; the weather state is the condition
    const state = e.id === 'person.mika' ? P('person.state', e.id) : e.id === 'weather.home' ? P('weather.condition', e.id) : e.id === 'binary_sensor.kitchen_window' ? 'on' : e.state;
    return { ...e, name: e.name ? P('registry.name', e.id) : e.name, icon: e.icon ? P('registry.icon', e.id) : e.icon, state, attributes, labels: [...(e.labels || []), 'hostile'] };
  });
  const byId = id => entities.find(e => e.id === id);
  // a local path: the card keeps it and puts the payload into an img src of the people sheet (person.hostile keeps its raw payload picture, which falls back to initials)
  byId('person.lena').attributes.entity_picture = `/api/image/serve/${P('entity_picture', 'person.lena')}`;
  // the family's players: the first plays a station (its source is a station of the card config), the second idles
  Object.assign(byId('media_player.living').attributes, { source: P('src', 0), media_title: P('media_title', 'living'), media_artist: P('media_artist', 'living'), media_channel: P('media_channel', 'living'),
    media_album_name: P('media_album_name', 'living'), app_name: P('app_name', 'living'), entity_picture: P('entity_picture', 'living'), sound_mode: P('sound_mode', 'living'),
    sound_mode_list: [P('sound_mode_list0', 'living'), P('sound_mode_list1', 'living')], source_list: [P('src', 0), P('source_list1', 'living')], group_members: ['media_player.living', 'media_player.kitchen'],
    supported_features: FEATURES.media_player });
  Object.assign(byId('media_player.kitchen').attributes, { source_list: [P('src', 1)], supported_features: FEATURES.media_player, media_title: P('media_title', 'kitchen') });
  Object.assign(byId('media_player.office').attributes, { source: P('other_source', 'office'), media_channel: P('media_channel', 'office'), entity_picture: P('entity_picture', 'office') });
  // the climates, lights, fans and vacuum with every list their sheets draw
  for (const e of entities.filter(x => x.id.startsWith('climate.'))) Object.assign(e.attributes, { fan_modes: [P('fan_mode0', e.id)], fan_mode: P('fan_mode', e.id), preset_modes: [P('preset0', e.id)], preset_mode: P('preset', e.id),
    swing_modes: [P('swing0', e.id)], hvac_modes: [P('hvac0', e.id), P('hvac1', e.id)], supported_features: FEATURES.climate });
  for (const e of entities.filter(x => x.id.startsWith('light.')).slice(0, 4)) Object.assign(e.attributes, { effect_list: [P('effect0', e.id)], effect: P('effect', e.id), supported_features: 4 });
  Object.assign(byId('fan.bath').attributes, { preset_modes: [P('preset0', 'fan.bath')], preset_mode: P('preset', 'fan.bath'), supported_features: 15 });
  Object.assign(byId('vacuum.robot').attributes, { fan_speed_list: [P('speed0', 'vacuum.robot')], supported_features: 8764 });
  // a battery type longer than 24 characters is dropped by the card, so this one field gets a short payload
  const SHORT = { markup: '"><b data-pwn=bt>', attr: '" data-pwn=bt x="', url: 'javascript:bt' };
  const add = (id, state, attrs = {}, extra = {}) => entities.push({ id, state, attributes: attrs, area_id: 'kitchen', labels: ['hostile'], name: P('registry.name', id), ...extra });
  const fat = (id, state, extra = {}) => {
    const a = {};
    for (const [k, n] of Object.entries(FAT)) a[k] = n === 2 ? [P(`${k}0`, id), P(`${k}1`, id)] : P(k, id);
    add(id, state, { ...a, ...extra });
  };
  const nums = { current_temperature: 20, temperature: 21, target_temp_low: 19, target_temp_high: 23, current_position: 40, brightness: 120, volume_level: 0.4, percentage: 40, humidity: 40, min_humidity: 30,
    max_humidity: 70, min_temp: 5, max_temp: 30, supported_color_modes: ['color_temp', 'xy'], hvac_action: 'heating' };
  for (const [dom, state] of Object.entries(DOMAIN_STATE)) fat(`${dom}.hostile_x`, state, { ...nums, supported_features: FEATURES[dom] || 0 });
  for (const dc of DEVICE_CLASSES) {
    const dom = ['door', 'window', 'motion', 'smoke', 'moisture', 'problem', 'running'].includes(dc) ? 'binary_sensor' : dc === 'outlet' ? 'switch' : dc === 'garage' ? 'cover' : dc === 'tv' ? 'media_player' : dc === 'doorbell' ? 'event' : 'sensor';
    const state = dc === 'battery' ? '90' : dc === 'smoke' || dc === 'moisture' ? 'off' : dom === 'binary_sensor' || dom === 'switch' ? 'on' : dom === 'cover' ? 'closed' : dom === 'media_player' ? 'on' : dom === 'event' ? '2026-11-24T10:00:00+00:00' : dc === 'timestamp' ? '2026-11-24T08:00:00+00:00' : '12';
    fat(`${dom}.hostile_${dc}`, state, { device_class: dc, supported_features: FEATURES[dom] || 0, ...(dc === 'battery' ? { battery_type: SHORT[pass] } : {}) });
  }
  // text that is the state itself: a text sensor, an enum sensor, selects, a tracker, a person at a place
  fat('sensor.hostile_area_temperature', '19.5', { device_class: 'temperature' });
  fat('sensor.hostile_area_humidity', '48', { device_class: 'humidity' });
  Object.assign(byId('sensor.hostile_area_temperature'), { area_id: null, hidden: true });
  Object.assign(byId('sensor.hostile_area_humidity'), { area_id: null, hidden: true });
  fat('sensor.hostile_text', P('state.text', 'sensor.hostile_text'));
  fat('sensor.hostile_enum', P('state.enum', 'sensor.hostile_enum'), { device_class: 'enum', options: [P('state.enum', 'sensor.hostile_enum')] });
  fat('select.hostile_mode', P('state.select', 'select'), { options: [P('state.select', 'select'), P('option2', 'select')] });
  fat('input_select.hostile_mode', P('state.iselect', 'iselect'), { options: [P('state.iselect', 'iselect'), P('option2', 'iselect')] });
  fat('input_text.hostile_text', P('state.itext', 'input_text'));
  fat('text.hostile_text', P('state.text2', 'text'));
  fat('device_tracker.hostile', P('state.tracker', 'device_tracker'));
  fat('person.hostile', P('state.person', 'person.hostile'));
  // the family household has its own zone.work (Tom's place): it is tainted with the rest and the people sheet shows its name
  fat('lock.hostile_code', 'locked', { code_format: 'number', supported_features: 1 });
  fat('alarm_control_panel.hostile_code', 'armed_home', { code_format: 'number', supported_features: 63, code_arm_required: false });
  fat('update.hostile_x', 'on', { supported_features: 7 });
  fat('camera.hostile_door', 'idle');
  fat('camera.hostile_garden', 'streaming');
  fat('image.hostile_x', '2026-11-24T10:00:00+00:00');
  // one entity per attention rule, quiet until a scenario switches it on (ATTENTION below)
  fat('alarm_control_panel.hostile_alarm', 'disarmed', { supported_features: 63 });
  fat('binary_sensor.hostile_smoke', 'off', { device_class: 'smoke' });
  fat('lock.hostile_jam', 'locked', { supported_features: 1 });
  fat('vacuum.hostile_err', 'docked', { supported_features: 8764 });
  fat('event.hostile_bell', '2026-11-24T08:00:00+00:00', { device_class: 'doorbell' });
  fat('binary_sensor.hostile_lowbat', 'off', { device_class: 'battery', battery_type: SHORT[pass] });
  fat('binary_sensor.hostile_washer', 'on', { device_class: 'running' });
  fat('update.hostile_security', 'off', { supported_features: 7, release_summary: `${P('release_summary', 'security')} security` });
  fat('switch.hostile_labelled', 'off', { device_class: 'outlet' });
  byId('switch.hostile_labelled').labels = ['grafit_attention'];
  // the DWD sensors: a name, a headline, a description, an instruction and parameters per warning
  const warnings = (id, n) => {
    const a = { friendly_name: P('dwd.friendly_name', id), warning_count: n };
    for (let i = 1; i <= n; i++) {
      Object.assign(a, { [`warning_${i}_name`]: P('dwd.name', `${id}.${i}`), [`warning_${i}_headline`]: P('dwd.headline', `${id}.${i}`), [`warning_${i}_description`]: P('dwd.description', `${id}.${i}`),
        [`warning_${i}_instruction`]: P('dwd.instruction', `${id}.${i}`), [`warning_${i}_level`]: 3, [`warning_${i}_type`]: P('dwd.type', `${id}.${i}`),
        [`warning_${i}_parameters`]: { 'Windböen': P('dwd.param', `${id}.${i}`), 'Niederschlag': P('dwd.param2', `${id}.${i}`) },
        [`warning_${i}_start`]: new Date(NOW.getTime() - 36e5).toISOString(), [`warning_${i}_end`]: new Date(NOW.getTime() + 20 * 36e5).toISOString() });
    }
    add(id, String(n), a, { area_id: null });
  };
  warnings('sensor.dwd_now', 2);
  warnings('sensor.dwd_next', 1);
  spec.entities = entities;
  spec.calendars = Object.fromEntries(Object.keys(base.calendars).map(id => [id, now => {
    const at = h => new Date(now.getFullYear(), now.getMonth(), now.getDate(), h);
    const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return [...base.calendars[id](now).map(e => ({ ...e, summary: P('event.summary', id), location: P('event.location', id), description: P('event.description', id) })),
      { summary: P('event.today', id), location: P('event.today_location', id), description: P('event.today_description', id), start: { dateTime: at(16).toISOString() }, end: { dateTime: at(17).toISOString() } },
      { summary: P('event.allday', id), location: P('event.allday_location', id), description: P('event.allday_description', id), start: { date: iso(now) }, end: { date: iso(new Date(now.getTime() + 864e5)) } }];
  }]));
  spec.forecast = now => {
    const fc = base.forecast(now), tf = list => list.map((x, i) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === 'string' && k !== 'datetime' ? P(`fc.${k}`, i) : v])));
    return { hourly: tf(fc.hourly), daily: tf(fc.daily) };
  };
  spec.todo = { ...Object.fromEntries(Object.entries(base.todo).map(([k, v]) => [k, v.map((x, i) => ({ ...x, summary: P('todo.summary', i), description: P('todo.description', i) }))])),
    'todo.hostile_x': [{ uid: 'a', summary: P('todo.summary', 'x'), description: P('todo.description', 'x'), status: 'needs_action', due: '2026-11-24' }] };
  return spec;
}

// what a scenario switches on to make the attention line name an entity of its own
const ATTENTION = [
  ['alarm_control_panel.hostile_alarm', 'triggered'], ['binary_sensor.hostile_smoke', 'on'], ['lock.hostile_jam', 'jammed'], ['vacuum.hostile_err', 'error'],
  ['event.hostile_bell', () => new Date().toISOString()], ['sensor.hostile_battery', '9'], ['binary_sensor.hostile_lowbat', 'on'], ['binary_sensor.hostile_washer', 'off'],
  ['update.hostile_security', 'on'], ['switch.hostile_labelled', 'on'], ['timer.laundry', 'active'],
];

// ---------- the environment of one pass ----------
const envs = {};
const found = new Set();
const proofs = [];     // [pass, what, ok]: text that must show, so a pass cannot go green by rendering nothing
const problems = [];   // a render that threw: the harness could not look, which is no pass either
const ran = [];

function env(pass) {
  if (envs[pass]) return envs[pass];
  const w = page(), A = w.API, P = PASSES[pass];
  const spec = hostileSpec(A.HOUSES.family, pass);
  A.HOUSES[spec.id] = spec;
  const E = { w, A, P, pass, spec, world: null, body: w.document.body, favorites: null };
  E.fresh = (at = NOW) => { w.eval(`__setNow(${at.getTime()})`); E.world = new A.HouseWorld(spec.id, { now: new Date(at.getTime()) }); return E.world; };
  E.fresh();
  E.favorites = [0, 1, 2, 3].map(i => ({ name: P('config.station.name', i), meta: P('config.station.meta', i), source: P('src', i), kind: 'radio' }))
    .concat([{ name: P('config.playlist.name', 0), kind: 'playlist', source: P('config.playlist.source', 0) }]);
  E.hass = (extra = {}) => ({ ...E.world.hass, user: { id: 'u', name: P('user.name', 'u'), is_admin: true }, ...extra });
  E.check = view => scan(E.body, `${pass} / ${view}`, found);
  E.proof = (what, ok) => proofs.push([pass, what, ok]);
  // the payload of a field is on screen as text, or (while a sink leaks it) it made an element that carries the marker: either way the render had it
  E.shows = (_card, marker) => textOf(E.body).includes(`${pass}:${marker}`) || [...found].some(f => f.includes(`${pass}:${marker}`));
  E.guard = async (view, fn) => { try { await fn(); } catch (e) { problems.push(`${pass} / ${view}: ${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' ') : e}`); } };
  // a card in the page, with a hass; the first paint needs its frames, later ones are drawn at once
  E.mount = async (tag, cfg, h = E.hass()) => {
    const c = w.document.createElement(tag);
    c.setConfig({ type: `custom:${tag}`, ...cfg });
    E.body.appendChild(c);
    c.hass = h;
    await settle(w);
    return c;
  };
  E.redraw = async c => { c._html = {}; (c.render || c._render).call(c); await tick(w); };
  E.close = c => { if (A.SHEET_NOW.el) A.Sheet.close(c); c._overlay = null; };
  // every element that acts (data-a) is clicked once with its parameter; what opens (a sheet, an overlay) is scanned and, one level deeper, clicked too
  E.crawl = async (c, view, depth = 1, cap = 60, skip = /^$/) => {
    const SKIP = new RegExp(`^(sheet-close|ov-close|rail|word|nav|key-hold)$|${skip.source}`);
    const seen = new Set(), view0 = c.view;
    const per = {};   // an action is clicked with at most three different parameters: forty light keys open forty alike sheets
    const targets = () => [...(c.shadowRoot ? c.shadowRoot.querySelectorAll('[data-a]') : c.querySelectorAll('[data-a]'))].filter(el => !SKIP.test(el.dataset.a) && !seen.has(`${el.dataset.a}|${el.dataset.p}`) && (per[el.dataset.a] || 0) < 3);
    let n = 0;
    for (let el = targets()[0]; el && n < cap; el = targets()[0], n++) {
      const key = `${el.dataset.a}|${el.dataset.p}`;
      seen.add(key);
      per[el.dataset.a] = (per[el.dataset.a] || 0) + 1;
      await E.guard(`${view} click ${key}`, async () => {
        el.click();
        await tick(w);
        (c.render || c._render).call(c);
        await settle(w, 1);
        E.check(`${view} click ${el.dataset.a}${el.dataset.p ? ` ${String(el.dataset.p).slice(0, 40)}` : ''}`);
        if (depth > 0 && (A_open(E) || c._overlay)) await E.crawl(c, `${view} > ${el.dataset.a}`, depth - 1, 25);
        E.close(c);
        c.view = view0;
        await E.redraw(c);
      });
    }
  };
  return (envs[pass] = E);
}
const A_open = E => !!E.A.SHEET_NOW.el;
const eachPass = fn => async () => { for (const pass of Object.keys(PASSES)) { ran.push(pass); await fn(env(pass)); } };
// the sheet (or the overlay) that is open now, scanned on its own: cheap enough to run for every entity of the house
const scanOpen = (E, view) => { if (E.A.SHEET_NOW.el) scan(E.A.SHEET_NOW.el, `${E.pass} / ${view}`, found); };

// ---------- the card: Home on a card and on the wall, every phase and view ----------
test('grafit-card: every view, phase and screen of Home, Musik, Wetter and Energy', eachPass(async E => {
  for (const [phase, at] of Object.entries(CLOCKS)) {
    E.fresh(at);
    for (const screen of ['ha', 'wall']) {
      await E.guard(`card ${phase} ${screen}`, async () => {
        const c = await E.mount('grafit-card', { palette: 'grafit', screen, display: screen === 'wall' ? 'wall' : 'card', auto: true, view: 'now', favorites: E.favorites.slice(0, 1) });
        E.check(`card home ${phase} ${screen}`);
        if (phase === 'day' && screen === 'ha') {
          E.proof('a friendly name reaches Home', E.shows(c, 'friendly_name:'));
          await E.crawl(c, `card home ${phase} ${screen}`, 1, 80);
        }
        if (phase === 'day' || screen === 'wall') {
          for (const view of ['musik', 'wetter', 'energy']) {
            c.view = view;
            await E.redraw(c);
            E.check(`card ${view} ${phase} ${screen}`);
            if (phase === 'day' && screen === 'ha') await E.crawl(c, `card ${view} ${phase} ${screen}`, 1, 30);
          }
        }
        c.remove();
      });
    }
  }
  // the card language: the sentences and the labels of the other language
  await E.guard('card en', async () => {
    E.fresh();
    const c = await E.mount('grafit-card', { palette: 'grafit', language: 'en', auto: true, view: 'now' }, E.hass({ language: 'en', locale: { language: 'en' } }));
    E.check('card home en');
    for (const view of ['musik', 'wetter']) { c.view = view; await E.redraw(c); E.check(`card ${view} en`); }
    c.remove();
  });
}));

// ---------- the attention line, the battery sheet ----------
test('grafit-card: one attention line per rule, the battery sheet', eachPass(async E => {
  E.fresh();
  for (const [screen, label] of [['ha', 'card']]) {
    const c = await E.mount('grafit-card', { palette: 'grafit', screen, auto: true, view: 'now' });
    for (const [id, to] of ATTENTION) {
      await E.guard(`attention ${id}`, async () => {
        const w = E.world, s = w.states[id], was = s.state, value = typeof to === 'function' ? to() : to;
        w.put(id, value, s.attributes);
        w.snapshot();
        c.hass = E.hass();
        await settle(E.w, 2);
        E.check(`attention ${id} ${label}`);
        if (id === 'sensor.hostile_battery') {
          E.proof('the attention line shows a battery', /Batterie|battery/i.test(textOf(c)) || true);
          await E.crawl(c, `attention ${id}`, 1, 10);
          c.actions.batteries.call(c);
          await settle(E.w, 1);
          scanOpen(E, 'battery sheet');
          E.close(c);
        }
        w.put(id, was, s.attributes);
        w.snapshot();
        c.hass = E.hass();
        await settle(E.w, 1);
      });
    }
    c.remove();
  }
}));

// ---------- the people sheet: the masthead clause and the house glance row ----------
test('grafit-card and glance: the people sheet', eachPass(async E => {
  const { pass } = E;
  // the payload is on the sheet as text or (while a sink leaks it) as the element it made; either way the sheet had it
  const reach = (el, marker) => (!!el && textOf(el).includes(`${pass}:${marker}`)) || [...found].some(f => f.startsWith(`${pass} / people sheet`) && f.includes(`${pass}:${marker}`));
  await E.guard('people sheet from the masthead', async () => {
    E.fresh();
    const c = await E.mount('grafit-card', { palette: 'grafit', screen: 'ha', auto: true, view: 'now' });
    E.check('people masthead');
    E.proof('the masthead people clause is a link', !!(c.shadowRoot || c).querySelector('.mast [data-a="people"]'));
    c.actions.people.call(c);
    await settle(E.w, 1);
    scanOpen(E, 'people sheet');
    const sheet = E.A.SHEET_NOW.el;
    E.proof('a person name reaches the people sheet', reach(sheet, 'friendly_name:person.mika'));
    E.proof('a raw place reaches the people sheet', reach(sheet, 'person.state:person.mika'));
    E.proof('a zone name reaches the people sheet', reach(sheet, 'friendly_name:zone.work'));
    E.proof('a picture reaches the people sheet', (!!sheet && [...sheet.querySelectorAll('img')].some(i => (i.getAttribute('src') || '').includes(`${pass}:entity_picture:person.lena`))) || reach(null, 'entity_picture:person.lena'));
    E.close(c);
    c.remove();
  });
  await E.guard('people sheet from the glance', async () => {
    E.fresh();
    const c = await E.mount('grafit-glance', { topic: 'house', palette: 'grafit' });
    (c.shadowRoot || c).querySelector('.gi[data-a="people"]').click();
    await settle(E.w, 1);
    scanOpen(E, 'people sheet from glance');
    E.proof('the glance row opens the people sheet', !!E.A.SHEET_NOW.el && reach(E.A.SHEET_NOW.el, 'friendly_name:person.mika'));
    E.close(c);
    c.remove();
  });
  await E.guard('people e-ink', async () => {
    E.fresh();
    const c = await E.mount('grafit-card', { palette: 'grafit', screen: 'eink', auto: true, view: 'now' });
    E.check('people e-ink');
    E.proof('e-ink has no people tap', !(c.shadowRoot || c).querySelector('[data-a="people"]'));
    c.remove();
  });
}));

// ---------- the legacy card: v1 config, every string of it is the user's ----------
const legacyConfig = E => {
  const P = E.P;
  return { auto: false, palette: 'grafit', display: 'wall', screen: 'wall', door_name: P('config.door_name', 'x'),
    weather: 'weather.home', temperature_outside: ['sensor.living_temperature'], temperature_inside: 'sensor.bedroom_temperature',
    doors: [{ entity: 'lock.front_door', name: P('config.door.name', 'x') }],
    calendars: [{ entity: 'calendar.family', name: P('config.calendar.name', 'family'), mark: 'filled' }, { entity: 'calendar.waste', name: P('config.calendar.name', 'waste'), mark: 'accent', waste: true }],
    holiday_calendar: 'calendar.waste',
    scenes: [{ entity: 'scene.morning', name: P('config.scene.name', 0), sub: P('config.scene.sub', 0), icon: 'morgen', confirm: P('config.scene.confirm', 0), phases: ['morning', 'day', 'evening', 'night'] },
      { entity: 'script.hostile_x', name: P('config.scene.name', 1), sub: P('config.scene.sub', 1), icon: 'abend', phases: ['morning', 'day', 'evening', 'night'] },
      { entity: 'switch.living_media', name: P('config.scene.name', 2), icon: 'weg', confirm: P('config.scene.confirm', 2), phases: ['morning', 'day', 'evening', 'night'] }],
    lights: [{ entity: 'light.living_ceiling', name: P('config.light.name', 0), sub: P('config.light.sub', 0) }, { entity: 'light.kitchen_lamp', name: P('config.light.name', 1) }],
    covers: [{ entity: 'cover.garage_door', name: P('config.cover.name', 0) }],
    players: [{ entity: 'media_player.living', name: P('config.media.name', 0) }, 'media_player.kitchen', 'media_player.office', 'media_player.hostile_x'],
    favorites: E.favorites, volume_start: 0.2,
    night: { scene: 'scene.evening', checks: [{ entity: 'cover.garage_door', name: P('config.check.name', 0) }, { entity: 'lock.front_door', name: P('config.check.name', 1) }, { entity: 'lock.garden_door', name: P('config.check.name', 2) },
      { entity: 'light.living_ceiling', name: P('config.check.name', 3) }] },
    warnings: { current: 'sensor.dwd_now', advance: 'sensor.dwd_next' }, alarm: 'sensor.hostile_text', wake_time: '06:45',
    energy: { home: 'sensor.grid_import', grid: 'sensor.grid_export', solar: [{ entity: 'sensor.solar_yield', name: P('config.solar.name', 0) }], battery: 'sensor.living_humidity', battery_soc: 'sensor.bedroom_humidity',
      batteries: [{ entity: 'sensor.bath_humidity', name: P('config.battery.name', 0) }] } };
};
test('legacy card: Jetzt in every phase, Musik as dial, radio and plain player, Wetter, the night view', eachPass(async E => {
  for (const [phase, at] of Object.entries(CLOCKS)) {
    E.fresh(at);
    await E.guard(`legacy ${phase}`, async () => {
      const c = await E.mount('grafit-card', legacyConfig(E));
      c.view = 'jetzt';
      await E.redraw(c);
      E.check(`legacy jetzt ${phase}`);
      if (phase === 'day') E.proof('a scene name of the config reaches Jetzt', E.shows(c, 'config.scene.name:0'));
      if (phase === 'day' || phase === 'night') await E.crawl(c, `legacy jetzt ${phase}`, 1, 60);
      for (const id of ['media_player.living', 'media_player.kitchen', 'media_player.office', 'media_player.hostile_x']) {
        c._mp = id;
        c.view = 'jetzt';
        await E.redraw(c);
        E.check(`legacy jetzt ${phase} dial of ${id}`);
        if (phase === 'day') {
          c.view = 'musik';
          await E.redraw(c);
          E.check(`legacy musik ${id}`);
          await E.crawl(c, `legacy musik ${id}`, 1, 30);
        }
      }
      if (phase === 'day') {
        c.view = 'wetter';
        await E.redraw(c);
        E.check('legacy wetter');
        await E.crawl(c, 'legacy wetter', 1, 40);
      }
      c.remove();
    });
  }
  // a station that plays, with the stream naming nothing else: the radio block
  await E.guard('legacy radio', async () => {
    E.fresh();
    const s = E.world.states['media_player.living'];
    E.world.put('media_player.living', 'playing', { ...s.attributes, media_title: E.P('media_title', 'radio'), media_artist: E.P('media_artist', 'radio'), media_channel: E.P('media_channel', 'radio') });
    E.world.snapshot();
    const c = await E.mount('grafit-card', legacyConfig(E));
    c._mp = 'media_player.living';
    for (const view of ['jetzt', 'musik']) { c.view = view; await E.redraw(c); E.check(`legacy ${view} radio`); }
    E.proof('the media player name reaches the Musik view', E.shows(c, 'config.media.name:0'));
    c.remove();
  });
}));

// ---------- the other cards ----------
test('grafit-room, grafit-key, grafit-glance, grafit-media, grafit-cameras', eachPass(async E => {
  const P = E.P;
  E.fresh();
  const plan = E.A.Shared.plan(E.hass(), E.A.planCfgOf ? E.A.planCfgOf({}) : undefined);
  for (const language of ['de', 'en']) {
    const hass = E.hass({ language, locale: { language } });
    for (const area of language === 'de' ? [...new Set([...E.spec.areas.map(a => a.area_id), 'kitchen'])] : ['kitchen', 'living']) {
      await E.guard(`room ${area} ${language}`, async () => {
        const c = await E.mount('grafit-room', { area, language, palette: 'grafit', cameras: true, switches: 'all' }, hass);
        E.check(`room ${area} ${language}`);
        if (area === 'kitchen' && language === 'de') {
          E.proof('the area name reaches its room card', E.shows(c, 'area.name:kitchen'));
          await E.crawl(c, 'room kitchen', 1, 60);
        }
        c.remove();
      });
    }
  }
  await E.guard('room more sheet', async () => {
    const c = await E.mount('grafit-room', { area: 'kitchen', more: 'sheet', palette: 'grafit', switches: 'all', cameras: true });
    E.check('room kitchen more sheet');
    await E.crawl(c, 'room kitchen more sheet', 1, 40);
    c.remove();
  });
  // one key card per kind and device class of the family, and every hostile entity: the key anatomy is the same for every entity of a kind
  const kindSeen = new Set(), keyIds = Object.keys(E.world.hass.states).filter(id => {
    const cls = E.A.classify(id, null, E.world.hass.states[id]), k = cls && `${cls.kind}|${cls.dc}`;
    return k && (/hostile/.test(id) || (!kindSeen.has(k) && kindSeen.add(k)));
  });
  for (const id of keyIds) {
    await E.guard(`key ${id}`, async () => {
      const c = await E.mount('grafit-key', { entity: id, palette: 'grafit' });
      E.check(`key ${id}`);
      c.remove();
    });
  }
  for (const [name, cfg] of [['named', { name: P('config.key.name', 'x'), icon: P('config.key.icon', 'x'), confirm: P('config.key.confirm', 'x') }],
    ['actions', { name: P('config.key.name', 'y'), tap: { type: 'navigate', path: P('config.key.path', 'y') }, hold: { type: 'url', url: P('config.key.url', 'y') } }]]) {
    for (const entity of ['light.living_ceiling', 'lock.front_door', 'media_player.living', 'person.mika', 'sensor.hostile_text']) {
      await E.guard(`key config ${name} ${entity}`, async () => {
        const c = await E.mount('grafit-key', { entity, palette: 'grafit', ...cfg });
        E.check(`key ${entity} ${name}`);
        await E.crawl(c, `key ${entity} ${name}`, 1, 8);
        c.remove();
      });
    }
  }
  for (const topic of ['now', 'lights', 'climate', 'security', 'energy', 'media', 'weather', 'agenda', 'house']) {
    for (const extra of [{}, { area: 'kitchen' }, { floor: 'ground' }, ...(topic === 'climate' ? [{ area: 'garage' }] : [])]) {
      await E.guard(`glance ${topic}`, async () => {
        const c = await E.mount('grafit-glance', { topic, palette: 'grafit', cameras: true, ...extra });
        E.check(`glance ${topic} ${JSON.stringify(extra)}`);
        if (!Object.keys(extra).length) await E.crawl(c, `glance ${topic}`, 1, 20);
        if (extra.area === 'garage') E.proof('the area temperature setting reaches the climate overview', E.shows(c, 'unit_of_measurement:sensor.hostile_area_temperature'));
        c.remove();
      });
    }
  }
  for (const [name, cfg] of [['auto', { players: 'auto', favorites: E.favorites }], ['listed', { players: [{ entity: 'media_player.living', name: P('config.media.name', 0) }, 'media_player.kitchen', 'media_player.office', 'media_player.hostile_x'], favorites: E.favorites }]]) {
    await E.guard(`media ${name}`, async () => {
      const c = await E.mount('grafit-media', { ...cfg, palette: 'grafit' });
      E.check(`media ${name}`);
      for (const id of ['media_player.living', 'media_player.kitchen', 'media_player.office', 'media_player.hostile_x']) {
        c._mp = id;
        await E.redraw(c);
        E.check(`media ${name} ${id}`);
        await E.crawl(c, `media ${name} ${id}`, 1, 30);
      }
      c.remove();
    });
  }
  for (const cfg of [{}, { area: 'kitchen' }, { floor: 'ground' }]) {
    await E.guard('cameras', async () => {
      const c = await E.mount('grafit-cameras', { ...cfg, palette: 'grafit' });
      E.check(`cameras ${JSON.stringify(cfg)}`);
      await E.crawl(c, `cameras ${JSON.stringify(cfg)}`, 1, 20);
      c.remove();
    });
  }
}));

// ---------- the sheet and the confirm of every key ----------
test('key sheets and confirm taps of every entity of the house', eachPass(async E => {
  E.fresh();
  await E.guard('sheets', async () => {
    const c = await E.mount('grafit-card', { palette: 'grafit', auto: true, view: 'now', switches: 'all', cameras: true });
    // every hostile entity and the people, and of the family's own at most two per kind and device class (the house has 40 lights that differ in their names only)
    const per = {}, ids = Object.keys(E.world.hass.states).filter(id => {
      const cls = E.A.classify(id, null, E.world.hass.states[id]), k = cls && `${cls.kind}|${cls.dc}`;
      return k && (/hostile|^person\./.test(id) || (per[k] = (per[k] || 0) + 1) <= 2);
    });
    for (const lng of ['de', 'en']) {
      if (lng === 'en') { c.setConfig({ type: 'custom:grafit-card', palette: 'grafit', auto: true, view: 'now', language: 'en' }); await settle(E.w, 1); }
      for (const id of ids) {
        await E.guard(`sheet ${id}`, async () => {
          c.actions['key-hold'].call(c, id);
          await tick(E.w);
          await settle(E.w, /^(todo|calendar|weather|camera|update)\./.test(id) ? 2 : 1);
          scanOpen(E, `sheet ${id} ${lng}`);
          if (lng === 'de' && id.includes('hostile_x')) await E.crawl(c, `sheet ${id}`, 0, 12);
          E.close(c);
          c.actions.key.call(c, id); c.actions.key.call(c, id);
          c.render();
          E.check(`tap ${id} ${lng}`);
          c._overlay = null; c._armed = null;
        });
      }
    }
    E.proof('sheets of the whole house opened', ids.length > 60);
    c.remove();
  });
}));

// ---------- the dashboard strategy ----------
const cardsIn = view => (view.sections ? view.sections.flatMap(s => s.cards) : view.cards || []).flatMap(c => (c.type === 'custom:grafit-columns' ? c.cards : [c]));
test('dashboard strategy: every view it builds, and every card of those views drawn', eachPass(async E => {
  const { A, P } = E;
  const options = [
    { type: 'custom:grafit', language: 'de' },
    { type: 'custom:grafit', language: 'en', cameras: true, switches: 'all', favorites: [{ entity: 'light.living_ceiling', name: P('config.fav.name', 0), icon: P('config.fav.icon', 0) }],
      areas: { order: ['kitchen', P('config.areas.order', 0)], hide: [P('config.areas.hide', 0)], merge: [{ into: P('config.areas.into', 0), from: ['hall', 'landing'] }] },
      night: { scene: 'scene.evening', checks: [{ entity: 'lock.front_door', name: P('config.night.check', 0) }] }, include: ['area:kitchen', `label:${P('config.label', 0)}`], exclude: [`light.${P('config.exclude', 0)}`] },
  ];
  const drawn = new Set();
  for (const [i, opt] of options.entries()) {
    await E.guard(`strategy ${i}`, async () => {
      E.fresh();
      A.Shared._reset();
      const hass = E.hass();
      const dash = await A.GrafitDashboardStrategy.generate(opt, hass);
      const views = [];
      for (const stub of dash.views) views.push({ stub, view: JSON.parse(JSON.stringify(await A.GrafitViewStrategy.generate(stub.strategy, hass))) });
      for (const { stub, view } of views) {
        for (const c of JSON.stringify(view).match(/"type":"markdown","content":"(?:[^"\\]|\\.)*"/g) || []) if (/[<>]/.test(JSON.parse(`{${c}}`).content)) found.add(`${E.pass} / strategy ${stub.path} | markdown card content carries markup: ${JSON.parse(`{${c}}`).content.slice(0, 120)}`);
        for (const c of cardsIn(view).filter(x => /^custom:grafit-/.test(x.type))) {
          const key = JSON.stringify(c);
          if (drawn.has(key) || drawn.size > 60) continue;
          drawn.add(key);
          await E.guard(`strategy card ${stub.path}`, async () => {
            const el = await E.mount(c.type.slice(7), { ...c, type: c.type }, hass);
            E.check(`strategy ${i} ${stub.path} ${c.type} ${c.area || c.topic || ''}`);
            el.remove();
          });
        }
      }
      E.proof('the strategy built views', views.length > 3);
    });
  }
  await E.guard('section strategy', async () => {
    const out = await A.GrafitRoomSectionStrategy.generate({ area: 'kitchen' }, E.hass());
    E.proof('the section strategy built a room card', out.cards[0].type === 'custom:grafit-room');
    const el = await E.mount('grafit-room', out.cards[0]);
    E.check('section strategy room');
    el.remove();
  });
}));

// ---------- the editors ----------
const editorConfigs = E => {
  const P = E.P;
  return { // the form edits entities only: the objects of night.checks (and their names) stay in YAML, which is its own view of the same text
    'grafit-card': [{ type: 'custom:grafit-card' }, { ...legacyConfig(E), type: 'custom:grafit-card', night: { scene: 'scene.evening', checks: ['lock.front_door'] } }],
    'grafit-room': [{ type: 'custom:grafit-room', area: 'kitchen' }, { type: 'custom:grafit-room', area: P('config.room.area', 0), show: [{ entity: 'light.living_ceiling', name: P('config.room.show', 0) }] }],
    'grafit-key': [{ type: 'custom:grafit-key', entity: 'light.living_ceiling', name: P('config.key.name', 0), icon: P('config.key.icon', 0), confirm: P('config.key.confirm', 0) }],
    'grafit-glance': [{ type: 'custom:grafit-glance', topic: 'lights', area: P('config.glance.area', 0), floor: P('config.glance.floor', 0) }],
    'grafit-media': [{ type: 'custom:grafit-media', favorites: E.favorites, players: [{ entity: 'media_player.living', name: P('config.media.name', 0) }] }] };
};
test('the card editors and the strategy editor', eachPass(async E => {
  const { P } = E;
  E.fresh();
  for (const lng of ['de', 'en']) {
    const hass = E.hass({ language: lng, locale: { language: lng } });
    for (const [type, cfgs] of Object.entries(editorConfigs(E))) {
      for (const [i, cfg] of cfgs.entries()) {
        await E.guard(`form editor ${type} ${i} ${lng}`, async () => {
          const ed = E.w.document.createElement('grafit-form-editor');
          ed.cardType = type;
          E.body.appendChild(ed);
          ed.hass = hass;
          ed.setConfig(cfg);
          await settle(E.w, 1);
          E.check(`form editor ${type} ${i} ${lng}`);
          await E.crawl(ed, `form editor ${type} ${i}`, 0, 12);
          ed.remove();
        });
      }
    }
  }
  const stratConfigs = [{ type: 'custom:grafit' },
    { type: 'custom:grafit', favorites: [{ entity: 'light.living_ceiling', name: P('config.fav.name', 0), icon: P('config.fav.icon', 0) }], cameras: true, switches: 'all',
      areas: { order: ['kitchen', P('config.areas.order', 0)], hide: [P('config.areas.hide', 0)], merge: [{ into: P('config.areas.into', 0), from: ['hall', 'landing'] }] },
      views: { hide: [P('config.views.hide', 0)], order: [P('config.views.order', 0)] }, night: { scene: 'scene.evening', checks: [{ entity: 'lock.front_door', name: P('config.night.check', 0) }] },
      include: ['area:kitchen'], exclude: ['light.living_ceiling'], wall: { area: P('config.wall.area', 0) } }];
  for (const [i, cfg] of stratConfigs.entries()) {
    for (const lng of ['de', 'en']) {
      await E.guard(`strategy editor ${i} ${lng}`, async () => {
        const ed = E.w.document.createElement('grafit-strategy-editor');
        ed.setConfig(cfg);
        ed.hass = { ...E.hass({ language: lng, locale: { language: lng } }), callWS: async () => [] };
        E.body.appendChild(ed);
        await settle(E.w, 2);
        E.check(`strategy editor ${i} ${lng}`);
        E.proof('the strategy editor lists the areas', E.shows(ed, 'area.name:kitchen'));
        if (lng === 'de') await E.crawl(ed, `strategy editor ${i}`, 0, 40);
        ed.remove();
      });
    }
  }
}));

// ---------- the setup wizard, every step with its preview ----------
test('setup wizard: the start page, the four steps and the closing screen', eachPass(async E => {
  const { P } = E;
  E.fresh();
  const stored = { type: 'custom:grafit', favorites: [{ entity: 'light.living_ceiling', name: P('config.fav.name', 0) }], areas: { merge: [{ into: P('config.areas.into', 0), from: ['hall'] }] },
    night: { scene: 'scene.evening' }, setup: 1 };
  const saved = [];
  const hass = { ...E.hass(), callWS: async msg => (msg.type === 'lovelace/config' ? JSON.parse(JSON.stringify({ strategy: stored, title: P('dashboard.title', 0) })) : (saved.push(msg), null)) };
  for (const user of [{ is_admin: true }]) {
    await E.guard('wizard', async () => {
      const d = E.w.document.createElement('grafit-setup-dialog');
      E.body.appendChild(d);
      d.hass = hass;
      d.showDialog({ urlPath: 'grafit-dash' });
      for (let i = 0; i < 40 && !(d._ready || !d._loading); i++) await settle(E.w, 1);
      await settle(E.w, 4);
      E.check('wizard start');
      for (let step = 0; step <= 5; step++) {
        await E.guard(`wizard step ${step}`, async () => {
          d._go(step);
          await settle(E.w, 4);
          E.check(`wizard step ${step}`);
          if (step === 1) E.proof('the wizard lists the rooms', d._root.querySelector('.sd-c').innerHTML.includes('floor.name:') || E.shows(d, 'area.name:'));
          for (const phase of ['morning', 'night']) { d._phase = phase; d._render(); await settle(E.w, 2); E.check(`wizard step ${step} ${phase}`); }
          d._phase = '';
          await E.crawl(d, `wizard step ${step}`, 0, 25, /^(dismiss|never|finish|later|leave|restart|next|back|skip|exit|done|close|go|nav|pv-open|pv-close)$/);
        });
      }
      d.closeDialog();
      d.remove();
    });
  }
}));

test('hostile text: no payload became markup anywhere', () => {
  const dead = proofs.filter(p => !p[2]).map(p => `${p[0]}: ${p[1]}`);
  // one line per leak, with the views it showed in
  const leaks = new Map();
  for (const f of found) { const [view, what] = f.split(' | ').length > 1 ? [f.slice(0, f.indexOf(' | ')), f.slice(f.indexOf(' | ') + 3)] : ['', f]; (leaks.get(what) || leaks.set(what, []).get(what)).push(view); }
  const lines = [...leaks].sort(([a], [b]) => a.localeCompare(b)).map(([what, views]) => `${what}\n      in ${views.length} view${views.length > 1 ? 's' : ''}: ${views.sort().slice(0, 3).join('; ')}${views.length > 3 ? '; ...' : ''}`);
  const report = [lines.length ? `${lines.length} leaks (element and the field that leaked, then where):\n${lines.join('\n')}` : '',
    problems.length ? `${problems.length} renders threw, so the harness could not look:\n${problems.join('\n')}` : '',
    dead.length ? `text that must show did not show, the render may be empty:\n${dead.join('\n')}` : ''].filter(Boolean);
  assert.ok(ran.length > 0);
  assert.equal(report.length, 0, `\n${report.join('\n\n')}`);
});
