// grafit-glance: every topic renders for every demo household, scope, content rules, strings.
// Run: node --test tests/glance.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { loadSrc, stubContext } from './lib/load.mjs';

const HOUSE_FILES = ['longnames'];
const HOUSES = ['empty', 'studio', 'flat', 'family', 'estate', 'noareas', 'messy', 'us', 'v1', 'sensors'];
const TOPICS = ['now', 'lights', 'climate', 'security', 'energy', 'media', 'weather', 'agenda', 'house'];
const dir = new URL('../card/src/', import.meta.url);
const kindFiles = readdirSync(dir).filter(f => /^4[0-9]-kind/.test(f)).map(f => f.slice(0, -3));
const api = loadSrc(['00-util', '02-config', '06-glyphs', '07-demo-config', '08-demo', '08-demo-world', ...[...HOUSES, ...HOUSE_FILES].map(h => `08-house-${h}`),
  '10-data', '11-registry', '12-classify', '13-household', '17-reorder', '15b-battery', '15c-people', '16-sentence', '18-base', '40-key', '41-rail', ...kindFiles, '70-room', '71-glance'],
['HouseWorld', 'buildPlan', 'keyModel', 'glanceHtml', 'glRowHtml', 'GrafitGlance', 'normalizeGlance', 'missingKeys', 'GL_KEYS_MAX', 'GL_ROWS_MAX', 'GL_NOW_ROWS_MAX', 'glColumns', 'glKeyModels', 'glList', 't', 'plural'],
stubContext({ Intl, Date }));
const { t, plural } = api;

const NOW = new Date(2026, 10, 24, 10, 0);
const js = v => JSON.parse(JSON.stringify(v));
const NOEXTRAS = { labels: null, energy: null, display: null, degraded: [] };

async function world(id) {
  const w = new api.HouseWorld(id, { now: NOW }), hass = w.hass;
  const extras = { labels: await hass.callWS({ type: 'config/label_registry/list' }).catch(() => null), degraded: [],
    energy: await hass.callWS({ type: 'energy/get_prefs' }).catch(() => null), display: null };
  return { hass, plan: api.buildPlan(hass, extras, {}, NOW), w };
}
function ctxOf(hass, plan, cfg, lng = 'en') {
  const tt = (k, v) => t(k, v, lng), pp = (k, n, v) => plural(k, n, v, lng);
  const kctx = { hass, plan, lng, t: tt, plural: pp, fmt: null, now: NOW, size: { w: 'm' }, waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true };
  return { hass, cfg, plan, lng, t: tt, plural: pp, now: NOW, kctx };
}
const cfgOf = (topic, extra = {}) => api.GrafitGlance.normalize({ topic, ...extra });
const plain = h => h.replace(/<[^>]*>/g, '').replace(/[\u00A0\u202F]/g, ' ');
// forecast and events the way Shared hands them over
const DATA = {
  forecast: [{ datetime: '2026-11-24T12:00:00', condition: 'rainy', temperature: 9, templow: 4 }, { datetime: '2026-11-25T12:00:00', condition: 'sunny', temperature: 12, templow: 5 }],
};

test('every topic renders for every household and says something or the empty line', async () => {
  for (const id of HOUSES) {
    const { hass, plan, w } = await world(id);
    const data = { ...DATA, events: {}, todo: {} };
    for (const cal of plan.home.calendars) data.events[cal.entity] = await hass.callApi('GET', `calendars/${cal.entity}?start=${new Date(2026, 10, 24).toISOString()}&end=${new Date(2026, 11, 1).toISOString()}`);
    for (const topic of TOPICS) for (const lng of ['de', 'en']) {
      const html = api.glanceHtml(ctxOf(hass, plan, cfgOf(topic), lng), topic, data);
      assert.match(html, new RegExp(`^<section class="glance g-${topic}"`), `${id} ${topic}`);
      assert.ok(html.includes(t(`glance.title.${topic}`, undefined, lng)), `${id} ${topic} title`);
      assert.ok(!/undefined|NaN|\[object/.test(html), `${id} ${topic} ${lng}: ${html.slice(0, 300)}`);
      assert.ok(/class="g[lrkei]"|class="gr"|class="gk"/.test(html), `${id} ${topic} has content or the empty line`);
    }
    w.stop && w.stop();
  }
});

test('content: lights count, security closes, weather lead, agenda rows, house rows, energy rows', async () => {
  const fam = await world('family'), flat = await world('flat');
  const data = { events: {} };
  for (const cal of fam.plan.home.calendars) data.events[cal.entity] = await fam.hass.callApi('GET', `calendars/${cal.entity}?start=${new Date(2026, 10, 24).toISOString()}&end=${new Date(2026, 11, 1).toISOString()}`);
  const c = (w, topic, extra, data = {}) => api.glanceHtml(ctxOf(w.hass, w.plan, cfgOf(topic, extra)), topic, data);
  const lights = Object.values(flat.plan.entities).filter(e => e.kind === 'light');
  const on = lights.filter(e => flat.hass.states[e.id].state === 'on').length;
  assert.ok(c(flat, 'lights').includes(on ? `${on} of ${lights.length} lights on` : 'All lights are off.'));
  assert.match(c(fam, 'security'), /Everything is closed and locked|things? (is|are) open/);
  assert.match(plain(c(flat, 'weather', {}, DATA)), /Weather[^,]+, [\d,.]+ °C/);
  assert.match(c(flat, 'weather', {}, DATA), /Today|Tomorrow|Wed|Tue/);
  assert.match(c(fam, 'house'), /Locks/);
  assert.match(plain(c(fam, 'energy')), /Sola.*kWh.*Grid.*kWh/);
  assert.match(c(fam, 'media'), /class="gk"/);
  assert.match(plain(c(fam, 'agenda', {}, { events: data.events })), /Today · \d\d:\d\d/);
  assert.match(c(fam, 'agenda', {}, { events: data.events }), /Put out the recycling/);
  assert.match(c(fam, 'house'), /2 of 2 locked/);
});

test('lights: a group whose members are all unavailable does not count as on', async () => {
  const flat = await world('flat');
  const lights = Object.values(flat.plan.entities).filter(e => e.kind === 'light');
  const g = lights[0].id;
  const states = { ...flat.hass.states };
  for (const e of lights) states[e.id] = { ...states[e.id], state: 'off' };
  states[g] = { ...states[g], state: 'on', attributes: { ...states[g].attributes, entity_id: ['light.dead_a', 'light.dead_b'] } };
  states['light.dead_a'] = { entity_id: 'light.dead_a', state: 'unavailable', attributes: {} };
  states['light.dead_b'] = { entity_id: 'light.dead_b', state: 'unavailable', attributes: {} };
  const hass = { ...flat.hass, states };
  assert.ok(api.glanceHtml(ctxOf(hass, flat.plan, cfgOf('lights')), 'lights', {}).includes('All lights are off.'));
});

test('scope: an unknown area shows the empty line, a real area only its own lights', async () => {
  const { hass, plan } = await world('family');
  const html = (extra) => api.glanceHtml(ctxOf(hass, plan, cfgOf('lights', extra)), 'lights', {});
  assert.match(html({ area: 'nowhere' }), /class="ge"/);
  const area = plan.roomOrder.find(r => Object.values(plan.entities).some(e => e.kind === 'light' && e.area_id === r));
  const keys = [...html({ area }).matchAll(/data-p="(light\.[a-z0-9_]+)"/g)].map(m => m[1]);
  assert.ok(keys.length > 0);
  for (const k of keys) assert.equal(plan.entities[k].area_id, area);
  assert.ok(keys.length < [...html({}).matchAll(/data-p="(light\.[a-z0-9_]+)"/g)].length);
});

test('a glance mixes rooms: a one-word key name that lost its room gets the room back, a longer name stays short', async () => {
  const { hass, plan } = await world('family');
  const rid = plan.roomOrder.find(r => plan.rooms[r] && Object.values(plan.entities).some(e => e.kind === 'light' && e.area_id === r));
  const room = plan.rooms[rid];
  const light = Object.values(plan.entities).find(e => e.kind === 'light' && e.area_id === rid);
  const states = { ...hass.states,
    [light.id]: { ...hass.states[light.id], state: 'on', attributes: { ...hass.states[light.id].attributes, friendly_name: `${room.name} Licht` } } };
  const h = { ...hass, states };
  const name = html => { const m = new RegExp(`data-p="${light.id.replace('.', '\\.')}"[\\s\\S]*?class="kn"[^>]*>([^<]*)<`).exec(html); return m && m[1].replace(/\u00ad/g, ''); };
  const glance = api.glanceHtml(ctxOf(h, plan, cfgOf('lights')), 'lights', {});
  assert.equal(name(glance), `${room.name} Licht`, 'across rooms the room name comes back');
  const kctx = ctxOf(h, plan, cfgOf('lights')).kctx;
  assert.equal(api.keyModel(kctx, light.id).name, 'Licht', 'inside its own room the key keeps the short name');
});

test('keys beyond the cap collapse into +N', async () => {
  const { hass, plan } = await world('estate');
  const lights = Object.values(plan.entities).filter(e => e.kind === 'light');
  const states = Object.fromEntries(Object.entries(hass.states).map(([id, s]) => [id, id.startsWith('light.') ? { ...s, state: 'on' } : s]));
  const html = api.glanceHtml(ctxOf({ ...hass, states }, plan, cfgOf('lights')), 'lights', {});
  assert.ok(lights.length > api.GL_KEYS_MAX);
  assert.ok(html.includes(`<div class="gm">+${lights.length - api.GL_KEYS_MAX} more</div>`));
  assert.equal((html.match(/<button class="key /g) || []).length, api.GL_KEYS_MAX);
});

test('rows beyond the cap collapse into +N, open contacts read as open', async () => {
  const { hass, plan } = await world('estate');
  const html = api.glanceHtml(ctxOf(hass, plan, cfgOf('security')), 'security', {});
  assert.equal((html.match(/<button class="gi"/g) || []).length, api.GL_ROWS_MAX);
  assert.match(html, /<li class="gmore"><span class="gi gm">\+\d+ more<\/span><\/li>/);
  assert.ok(html.includes('aria-hidden="true"></i>Open</span>'));
});

test('no plan renders the empty line, never throws', () => {
  const html = api.glanceHtml({ hass: { states: {} }, cfg: cfgOf('now'), plan: null, lng: 'en', t: (k, v) => t(k, v, 'en'), plural: () => '', now: NOW }, 'now', {});
  assert.match(html, /class="ge"/);
});

test('element: config, grid, stub, watch set, card size', async () => {
  const { GrafitGlance } = api;
  assert.equal(GrafitGlance.normalize({ topic: 'agenda' }).topic, 'agenda');
  assert.throws(() => GrafitGlance.normalize({}), /topic/);
  assert.equal(js(GrafitGlance.GRID).columns, 12);
  assert.equal(js(GrafitGlance.GRID).min_columns, 6);
  assert.equal(GrafitGlance.getStubConfig().topic, 'now');
  const { hass, plan } = await world('family');
  const watch = new GrafitGlance().watch(ctxOf(hass, plan, cfgOf('lights')));
  assert.ok(watch.length > 0 && watch.every(id => id.startsWith('light.')));
  const climate = new GrafitGlance().watch(ctxOf(hass, plan, cfgOf('climate')));
  assert.ok(climate.includes('sensor.office_air_temperature') && climate.includes('sensor.office_air_humidity'), 'the hidden area setting sensors of the office are watched');
  assert.ok(!watch.includes('sensor.office_air_temperature'));
  const sizes = TOPICS.map(tp => GrafitGlance.cardSize(plan, cfgOf(tp)));
  assert.ok(sizes.every(n => n >= 3 && n <= 8), String(sizes));
  assert.equal(GrafitGlance.cardSize(null, cfgOf('now')), 3);
});

test('strings: both languages complete, German keeps its umlauts', () => {
  assert.deepEqual(js(api.missingKeys('de')), []);
  assert.deepEqual(js(api.missingKeys('en')), []);
  assert.equal(t('glance.nothing_playing', undefined, 'de'), 'Nichts läuft.');
});

test('glance.css: On now reads as a compact list, a title over its left aligned sentence; no word is cut anywhere', () => {
  const css = readFileSync(new URL('../card/glance.css', import.meta.url), 'utf8');
  assert.match(css, /\.glance\.g-now \.gv\{[^}]*text-align:start/);
  assert.match(css, /\.glance\.g-now \.gi\{[^}]*display:block/);
  assert.doesNotMatch(css, /anywhere/);
});

test('the Home on-now section has a one line head and its +N is the shared row under the list', () => {
  const css = readFileSync(new URL('../card/pages.css', import.meta.url), 'utf8');
  assert.match(css, /\.home \.on \.head\{[^}]*flex-wrap:nowrap/);
  assert.match(css, /\.home \.homemore\{[^}]*min-block-size:48px[^}]*border:1px solid var\(--line\)/);
  const src = readFileSync(new URL('../card/src/20-jetzt.js', import.meta.url), 'utf8');
  assert.match(src, /<section class="on"><div class="head"><span class="cap">\$\{ctx\.t\('nav\.on_now'\)\}<\/span><\/div>/);
});

test('glance css: rows centred at 48 px, one rhythm, values whole, label over value under 200 px, columns from 600 px, shared padding', () => {
  const css = readFileSync(new URL('../card/glance.css', import.meta.url), 'utf8');
  assert.match(css, /container:glance\/inline-size/);
  assert.doesNotMatch(css, /clamp\([^)]*vw/, 'no viewport units: the padding follows the container');
  assert.match(css, /\.glance\{[^}]*padding:16px/);
  assert.match(css, /@container glance \(max-width:299px\)\{\.glance\{padding:12px\}\}/);
  assert.match(css, /@container glance \(max-width:140px\)\{[^}]*padding:8px/);
  assert.match(css, /\.glance \.gi\{[^}]*align-items:center/);
  assert.match(css, /\.glance \.gi\{[^}]*min-block-size:48px;padding:10px 0;/);
  assert.doesNotMatch(css, /row-gap:8px/);
  assert.match(css, /\.glance \.gr li\{padding-block:4px/, 'taps are 8 px apart, the hairline runs through the gap');
  assert.match(css, /\.glance \.gv\{[^}]*flex:0 0 auto/);
  assert.match(css, /\.glance \.gv \.sg\{white-space:nowrap\}/);
  assert.doesNotMatch(css, /overflow-wrap:(anywhere|break-word)/);
  const narrow = css.match(/@container glance \(max-width:199px\)\{[\s\S]*?\n\}/);
  assert.ok(narrow, 'label over value under 200 px');
  assert.match(narrow[0], /\.glance \.gi\{[^}]*flex-direction:column/);
  assert.match(narrow[0], /\.glance \.gv\{[^}]*text-align:start/);
  const wide = css.match(/@container glance \(min-width:600px\)\{[\s\S]*?\n\}/);
  assert.match(wide[0], /repeat\(auto-fill,minmax\(min\(100%,260px\),1fr\)\)/);
  assert.match(wide[0], /column-gap:24px/);
});

test('glance key grid: columns that leave no single key in the last row, listed per key count', () => {
  assert.equal(api.glColumns(4), '2 4');
  assert.equal(api.glColumns(5), '3 5');
  assert.equal(api.glColumns(1), '');
  assert.ok(!api.glColumns(7).split(' ').includes('3'), '7 keys never 3 + 3 + 1');
});

test('glance row names reach the DOM whole: no soft hyphen, a word splits only when it does not fit (fitWords, data-hy)', () => {
  const html = api.glRowHtml({ name: 'Basementstoragecompartment', value: '18,5°C', entity: null });
  assert.match(html, /<span class="gn">Basementstoragecompartment<\/span>/);
});

// ---------- energy topic: one short name per source, total row, battery SoC, grid words, consumers ----------
const energyRows = (hass, plan, lng = 'en') => {
  const html = api.glanceHtml(ctxOf(hass, plan, cfgOf('energy'), lng), 'energy', {});
  return [...html.matchAll(/<li(?: class="(gsub)")?>.*?<span class="gn">(.*?)<\/span><span class="gv[^"]*">(.*?)<\/span>(?:<\/span>|<\/button>)/g)].map(m => ({ sub: !!m[1], name: m[2].replace(/&shy;|­/g, ''), value: plain(m[3]) }));
};
const withEnergy = (plan, patch) => ({ ...plan, home: { ...plan.home, energy: { ...plan.home.energy, ...patch } } });

test('energy: more than two plants get one Solar total row first, the plants indented below it', async () => {
  const { hass, plan, w } = await world('longnames');
  const rows = energyRows(hass, plan);
  const i = rows.findIndex(r => r.name === 'Solar');
  assert.ok(i >= 0 && rows[i].value === '249 W' && !rows[i].sub, JSON.stringify(rows));
  assert.deepEqual(rows.slice(i + 1, i + 4).map(r => r.sub), [true, true, true]);
  // two plants: no total row, the plants are plain rows
  const two = withEnergy(plan, { solar: plan.home.energy.solar.slice(0, 2) });
  assert.ok(energyRows(hass, two).filter(r => /Roof|east/.test(r.name)).every(r => !r.sub));
  assert.ok(!energyRows(hass, two).some(r => r.name === 'Solar'));
  w.stop && w.stop();
});

test('energy: a source name loses unit suffixes and repeated role words, the role is never doubled', async () => {
  const { hass, plan, w } = await world('longnames');
  const names = nm => energyRows(hass, withEnergy(plan, { solar: [{ id: 'sensor.power_solar', name: nm }, { id: 'sensor.power_solar_east', name: 'Dach' }] }), 'en')[0].name;
  assert.equal(names('SolarEdge PV-Produktion (W)'), 'SolarEdge');
  assert.equal(names('Balkonkraftwerk Solar'), 'Balkonkraftwerk');
  assert.equal(names('Balkonkraftwerk Leistung'), 'Balkonkraftwerk');
  assert.equal(names('Roof power (W)'), 'Roof');
  assert.equal(names('Solar'), 'Solar');   // nothing left to strip: the whole name stays, no second Solar
  const rows = energyRows(hass, withEnergy(plan, { solar: [{ id: 'sensor.power_solar', name: 'Dach' }, { id: 'sensor.power_solar_east', name: 'Garage' }] }));
  assert.deepEqual(rows.slice(0, 2).map(r => r.name), ['Solar Dach', 'Solar Garage']);
  w.stop && w.stop();
});

test('energy: one battery shows its state of charge and what it does, the grid says import or export', async () => {
  const { hass, plan, w } = await world('longnames');
  const e = plan.home.energy;
  const one = withEnergy(plan, { batteries: [e.batteries[0]] });
  hass.states[e.batteries[0].id] = { ...hass.states[e.batteries[0].id], state: '63' };
  const rows = energyRows(hass, one, 'de');
  const akku = rows.find(r => r.name === 'Akku');
  assert.match(akku.value, /^Ladestand 63 % · Liefert 1,2 kW$/);
  assert.equal(rows.find(r => r.name === 'Netz').value, 'Bezug 35 W');
  // charging and export
  hass.states[e.gridParts[0].id] = { ...hass.states[e.gridParts[0].id], state: '-6' };
  const flipped = withEnergy(one, { batteryParts: null, battery: 'sensor.battery_cellar_power', invBatt: true });
  const r2 = energyRows(hass, flipped, 'de');
  assert.equal(r2.find(r => r.name === 'Netz').value, 'Einspeisung 6 W');
  assert.match(r2.find(r => r.name === 'Akku').value, /Lädt 849 W$/);
  assert.ok(!JSON.stringify(r2).includes('ins Netz'));
  // several batteries: a total line with the power, one indented line per battery with its charge
  const many = energyRows(hass, plan);
  assert.deepEqual(many.filter(r => r.sub && /%$/.test(r.value)).map(r => r.value), ['Charge 63 %', 'Charge 74 %']);
  w.stop && w.stop();
});

test('energy: consumers show power from the same device, drop zeros, sort descending, strip the suffix', async () => {
  const { hass, plan, w } = await world('longnames');
  const html = api.glanceHtml(ctxOf(hass, plan, cfgOf('energy')), 'energy', {});
  const list = html.slice(html.indexOf('<h3', html.indexOf('<h3') + 1));   // from the consumers' head (the sources have one too)
  const items = [...list.matchAll(/<span class="gn">(.*?)<\/span><span class="gv">(.*?)<\/span>/g)].map(m => [m[1], plain(m[2])]);
  assert.deepEqual(items, [['TV socket', '120 W'], ['Fridge', '55 W'], ['Oven', '9 Wh']]);
  assert.ok(!/Consumption|0 Wh|Floor lamp|Pump/.test(list));
  // an English "Device" suffix goes like "Consumption"
  const fr = Object.keys(hass.states).find(k => /fridge_energy/.test(k));
  // no power sensor on the device: the energy sensor's own name is the label
  const h1 = { ...hass, entities: { ...hass.entities, [fr]: { ...hass.entities[fr], device_id: null } }, states: { ...hass.states, [fr]: { ...hass.states[fr], attributes: { ...hass.states[fr].attributes, friendly_name: 'Fridge Switch Device' } } } };
  const l1 = api.glanceHtml(ctxOf(h1, plan, cfgOf('energy'), 'de'), 'energy', {});
  assert.ok(/Fridge Switch</.test(l1.replace(/\u00ad|&shy;/g, '')) && !/Device/.test(l1), 'Device suffix stripped');
  // a voltage sensor on the same device, listed before the power sensor, is never read as watts
  const fridge = Object.values(hass.entities).find(x => x.device_id === 'dev_fridge');
  const volt = 'sensor.fridge_voltage';
  hass.states[volt] = { entity_id: volt, state: '231', attributes: { friendly_name: 'Fridge voltage', unit_of_measurement: 'V' } };
  const h2 = { ...hass, entities: { [volt]: { entity_id: volt, device_id: fridge.device_id }, ...hass.entities } };
  const l2 = api.glanceHtml(ctxOf(h2, plan, cfgOf('energy')), 'energy', {});
  assert.ok(plain(l2).includes('55 W') && !plain(l2).includes('231 W'), 'the power sensor, not the voltage');
  // at most six
  const ids = Array.from({ length: 9 }, (_, i) => `sensor.many_${i}`);
  ids.forEach((id, i) => { hass.states[id] = { entity_id: id, state: String(10 + i), attributes: { friendly_name: `Many ${i}`, unit_of_measurement: 'Wh' } }; });
  const big = withEnergy(plan, { consumers: ids });
  const rows = [...api.glanceHtml(ctxOf(hass, big, cfgOf('energy')), 'energy', {}).slice(html.indexOf('<h3')).matchAll(/class="gv">(\d+\u00A0Wh)</g)];
  assert.equal(rows.length, 6);
  w.stop && w.stop();
});

// ---------- honest content ----------
// a household of the flat with extra entities: registry rows and states, then a fresh plan
async function withEntities(id, extra, planCfg = {}) {
  const { hass, w } = await world(id);
  const first = Object.keys(hass.areas)[0];
  for (const [eid, state, attrs] of extra) {
    hass.states[eid] = { entity_id: eid, state, attributes: attrs || {}, last_changed: NOW.toISOString(), last_updated: NOW.toISOString() };
    hass.entities[eid] = { entity_id: eid, area_id: first, device_id: null, platform: 'demo', labels: [], hidden_by: null, entity_category: null, name: null, original_name: null };
  }
  const plan = api.buildPlan(hass, { labels: null, degraded: [], energy: null, display: null }, planCfg, NOW);
  return { hass, plan, w };
}
const camHouse = (planCfg) => withEntities('flat', [
  ['lock.hall_lock', 'locked', { friendly_name: 'Hall lock', supported_features: 1 }],
  ...Array.from({ length: 12 }, (_, i) => [`camera.cam_${i}`, 'idle', { friendly_name: `Camera ${i}` }])], planCfg);

test('D2: cameras are neither a key nor a row of the security glance unless listed or asked for', async () => {
  const { hass, plan } = await camHouse();
  assert.equal(Object.values(plan.entities).filter(e => e.kind === 'camera').length, 0, 'the plan drops cameras by default');
  const camPlan = (await camHouse({ cameras: true })).plan;
  assert.ok(Object.values(camPlan.entities).filter(e => e.kind === 'camera').length >= 12, 'cameras: true keeps them in the plan');
  const keys = h => [...h.matchAll(/data-p="([a-z_]+\.[a-z0-9_]+)"/g)].map(m => m[1]);
  const none = api.glanceHtml(ctxOf(hass, plan, cfgOf('security')), 'security', {});
  assert.ok(keys(none).includes('lock.hall_lock'));
  assert.ok(!keys(none).some(k => k.startsWith('camera.')), 'no camera key');
  const incPlan = (await camHouse({ include: cfgOf('security', { include: ['camera.cam_3'] }).include })).plan;   // at runtime the card's include reaches the plan
  const listed = api.glanceHtml(ctxOf(hass, incPlan, cfgOf('security', { include: ['camera.cam_3'] })), 'security', {});
  assert.deepEqual(keys(listed).filter(k => k.startsWith('camera.')), ['camera.cam_3']);
  const asked = api.glanceHtml(ctxOf(hass, camPlan, cfgOf('security', { cameras: true })), 'security', {});
  assert.ok(keys(asked).filter(k => k.startsWith('camera.')).length >= 10, 'listed by the cap of keys');
});

test('security: an open lock is a row, not also a key; a sensor fault has the alarm word, an open lock the signal LED', async () => {
  const { hass, plan } = await withEntities('flat', [
    ['lock.cellar', 'unlocked', { friendly_name: 'Cellar lock', supported_features: 1 }],
    ['lock.hall_lock', 'locked', { friendly_name: 'Hall lock', supported_features: 1 }],
    ['binary_sensor.smoke_fault', 'on', { friendly_name: 'Smoke fault', device_class: 'problem' }]]);
  const html = api.glanceHtml(ctxOf(hass, plan, cfgOf('security')), 'security', {});
  const rows = html.slice(0, html.indexOf('class="gk"'));
  assert.ok(rows.includes('data-p="lock.cellar"'));
  assert.ok(!html.slice(html.indexOf('class="gk"')).includes('lock.cellar'), 'not a key as well');
  assert.match(html, /gd-signal[^>]*><\/i>Open/);
  assert.match(html, /gv gv-alarm"><i class="gd gd-alarm"/);
});

test('topic views of the strategy: the glance is the overview, no key grid', async () => {
  const { hass, plan } = await world('family');
  const lit = o => api.glanceHtml(ctxOf(hass, plan, cfgOf('lights', o)), 'lights', {});
  assert.ok(lit({}).includes('class="gk"'));
  for (const origin of ['lights']) assert.ok(!lit({ _grafit_origin: origin }).includes('class="gk"'));
  assert.ok(lit({ _grafit_origin: 'lights' }).includes('class="gr"'), 'the list stays');
});

test('key grid: a name every key shares goes, the grid carries its key count and the columns without an orphan', async () => {
  const { hass, plan } = await withEntities('flat', ['a', 'b', 'c', 'd'].map(x => [`light.sp_${x}`, 'on', { friendly_name: `Brandlight ${x.toUpperCase()}${x}${x}` }]));
  const ids = ['a', 'b', 'c', 'd'].map(x => `light.sp_${x}`);
  const names = api.glKeyModels(ctxOf(hass, plan, cfgOf('lights')), ids).map(m => m.name);
  assert.ok(names.every(n => !/Brandlight/.test(n) && n.length), names.join('|'));
  const html = api.glanceHtml(ctxOf(hass, plan, cfgOf('lights')), 'lights', {});
  assert.match(html, /<div class="gk" style="--gk-n:\d+" data-ok="/);
});

test('house: state words, never the raw state; the plural of plants', async () => {
  const { hass, plan } = await world('family');
  const html = plain(api.glanceHtml(ctxOf(hass, plan, cfgOf('house'), 'de'), 'house', {}));
  assert.ok(!/disarmed|docked|armed_/.test(html), html);
  const one = api.glanceHtml(ctxOf(hass, plan, cfgOf('house'), 'de'), 'house', {});
  assert.equal(api.plural('glance.house.plants_thirsty', 1, undefined, 'de'), '1 braucht Pflege');
  assert.equal(api.plural('glance.house.plants_thirsty', 2, undefined, 'de'), '2 brauchen Pflege');
  assert.ok(one.length > 0);
});

test('house: low batteries are one row that opens the battery sheet, from the live list, plain on e-ink', async () => {
  const { hass, plan } = await world('sensors');
  const spaced = h => plain(h.replace(/<\/span>/g, ' ')).replace(/\s+/g, ' ').trim();
  const html = api.glanceHtml(ctxOf(hass, plan, cfgOf('house'), 'de'), 'house', {});
  const rows = html.match(/<li><button class="gi" data-a="batteries"[^>]*>.*?<\/button><\/li>/g) || [];
  assert.equal(rows.length, 1);
  assert.match(rows[0], /aria-haspopup="dialog"/);
  assert.equal(spaced(rows[0]), 'Batterien 5 schwach');
  assert.ok(!/data-a="sheet-more" data-p="[^"]*battery/.test(html));
  const live = { ...hass, states: { ...hass.states, 'sensor.office_motion_battery': { ...hass.states['sensor.office_motion_battery'], state: '80' } } };
  assert.equal(spaced(api.glanceHtml(ctxOf(live, plan, cfgOf('house'), 'de'), 'house', {}).match(/<li><button class="gi" data-a="batteries".*?<\/button>/)[0]), 'Batterien 4 schwach');
  const ink = api.glanceHtml({ ...ctxOf(hass, plan, cfgOf('house'), 'de'), screen: 'eink' }, 'house', {});
  assert.ok(!ink.includes('data-a="batteries"') && spaced(ink).includes('Batterien 5 schwach'));
  const fam = await world('family');
  assert.ok(!api.glanceHtml(ctxOf(fam.hass, fam.plan, cfgOf('house'), 'de'), 'house', {}).includes('Batterien'));
  const watch = new api.GrafitGlance().watch(ctxOf(hass, plan, cfgOf('house')));
  for (const id of ['binary_sensor.living_smoke_battery', 'sensor.office_motion_battery', 'sensor.cellar_window_battery', 'sensor.office_door_battery']) assert.ok(watch.includes(id), id);
  assert.equal(api.glRowHtml({ name: 'A', value: 'b', entity: 'light.x' }), '<li><button class="gi" data-a="sheet-more" data-p="light.x"><span class="gn">A</span><span class="gv">b</span></button></li>');
});

test('media: the subtitle counts playbacks, not players', async () => {
  assert.equal(api.plural('glance.playing_n', 1, undefined, 'de'), '1 Wiedergabe läuft');
  assert.equal(api.plural('glance.playing_n', 1, undefined, 'en'), '1 playing');
});

test('energy: plants that all produce nothing collapse into one total row', async () => {
  const { hass, plan, w } = await world('longnames');
  const zero = Object.fromEntries(plan.home.energy.solar.map(s => [s.id, { ...hass.states[s.id], state: '0' }]));
  const rows = energyRows({ ...hass, states: { ...hass.states, ...zero } }, plan, 'de');
  const solar = rows.filter(r => /^Solar$/.test(r.name));
  assert.equal(solar.length, 1);
  assert.equal(solar[0].value, 'Kein Ertrag');
  assert.ok(!rows.some(r => r.sub && /Roof|roof/.test(r.name)), 'no row per plant');
  w.stop && w.stop();
});

test('energy: two plants with the same short name get their device name', async () => {
  const { hass, plan, w } = await world('longnames');
  const [a, b] = plan.home.energy.solar;
  const two = withEnergy(plan, { solar: [{ id: a.id, name: 'Dach' }, { id: b.id, name: 'Dach' }] });
  hass.entities[a.id] = { ...hass.entities[a.id], device_id: 'dev_fridge' };
  hass.entities[b.id] = { ...hass.entities[b.id], device_id: 'dev_lamp' };
  const names = energyRows(hass, two).slice(0, 3).map(r => r.name).join('|');
  assert.match(names, /Dach \(Fridge\)/);
  assert.match(names, /Dach \(Floor lamp\)/);
  w.stop && w.stop();
});

test('agenda: a task list with nothing open is no row, an all-day event on several days is one row, no emoji', async () => {
  const { hass, plan } = await world('family');
  const cal = plan.home.calendars[0].entity;
  const day = d => new Date(2026, 10, d), iso = d => `2026-11-${d}`;
  const ev = d => ({ summary: '⚠️ Garden party', start: { date: iso(d) }, end: { date: iso(d + 1) } });
  const todo = Object.values(plan.entities).find(e => e.kind === 'todo');
  const data = { events: { [cal]: [ev(24), ev(25), ev(26)] }, todo: todo ? { [todo.id]: [] } : {} };
  const html = api.glanceHtml(ctxOf(hass, plan, cfgOf('agenda')), 'agenda', data);
  assert.equal((html.match(/Garden party/g) || []).length, 1, 'one row for three days');
  assert.ok(!/⚠/.test(html), 'no emoji');
  if (todo) assert.ok(!html.includes(todo.id), 'no row for a list with nothing open');
  assert.match(plain(html), /Today · All day/);
  assert.ok(!/Today, Tomorrow/.test(plain(html)), 'a recurring event reads Day · Time like the others, not a list of days');
  const timed = api.glanceHtml(ctxOf(hass, plan, cfgOf('agenda')), 'agenda', { events: { [cal]: [{ summary: 'Dentist', start: { dateTime: '2026-11-25T12:00:00' }, end: { dateTime: '2026-11-25T13:00:00' } }] } });
  assert.ok(timed.includes('Tomorrow\u00A0<span class="sg">· <span class="sv">12:00</span></span>'), 'the dot stays with the day, the time is one unit');
});

test('agenda: a lone connector sticks to the word before it, the title column is not balanced and wraps tight', async () => {
  const { hass, plan } = await world('family');
  const cal = plan.home.calendars[0].entity;
  const evs = ['Ofenwartung + Kaminkehrer (Auftrag 12345)', 'Oma-Opa-Tag + Übernachtung', 'Eltern & Kinder / Ausflug - Park · Wald'].map(summary => ({ summary, start: { dateTime: '2026-11-25T12:00:00' }, end: { dateTime: '2026-11-25T13:00:00' } }));
  const html = api.glanceHtml(ctxOf(hass, plan, cfgOf('agenda')), 'agenda', { events: { [cal]: evs } });
  for (const w of ['Ofenwartung\u00A0+ Kaminkehrer', 'Oma-\u2060Opa-\u2060Tag\u00A0+ Übernachtung', 'Eltern\u00A0&amp; Kinder\u00A0/ Ausflug\u00A0- Park\u00A0· Wald']) assert.ok(html.includes(w), w);
  const css = readFileSync(new URL('../card/glance.css', import.meta.url), 'utf8');
  assert.match(css, /\.glance:is\(\.g-agenda,\.g-security\) \.gn\{[^}]*text-wrap:wrap;[^}]*line-height:1\.25/);
});

test('agenda: a short hyphenated token never breaks after its hyphen, a long one stays breakable', async () => {
  const { hass, plan } = await world('family');
  const cal = plan.home.calendars[0].entity;
  const evs = ['Gartenarbeit 4-wl.', 'Send E-Mail', 'Kita-Opa-Wochenende', 'Mail-Server'].map(summary => ({ summary, start: { dateTime: '2026-11-25T12:00:00' }, end: { dateTime: '2026-11-25T13:00:00' } }));
  const html = api.glanceHtml(ctxOf(hass, plan, cfgOf('agenda')), 'agenda', { events: { [cal]: evs } });
  for (const w of ['4-\u2060wl.', 'E-\u2060Mail']) assert.ok(html.includes(w), w);
  for (const w of ['Kita-Opa-Wochenende', 'Mail-Server']) assert.ok(html.includes(w), `${w} stays plain`);
});

test('agenda: a trailing short token sticks to the word before it, a long last word stays free', async () => {
  const { hass, plan } = await world('family');
  const cal = plan.home.calendars[0].entity;
  const evs = ['Birchfield Garden schedule 1', 'Cellar inspection map'].map(summary => ({ summary, start: { dateTime: '2026-11-25T12:00:00' }, end: { dateTime: '2026-11-25T13:00:00' } }));
  const html = api.glanceHtml(ctxOf(hass, plan, cfgOf('agenda')), 'agenda', { events: { [cal]: evs } });
  assert.ok(html.includes('Garden schedule\u00A01'), 'number bound');
  assert.ok(html.includes('Cellar inspection\u00A0map'), 'short word bound');
  assert.ok(!html.includes('Birchfield\u00A0Garden'), 'earlier spaces stay breakable');
});

test('agenda: a parenthesised group of up to 14 characters never breaks inside, a longer one stays breakable', async () => {
  const { hass, plan } = await world('family');
  const cal = plan.home.calendars[0].entity;
  const evs = ['Oakfield heating service + underfloor heating (BV 91066)', 'Hedge trimming at the lower orchard (Auftrag 12345)'].map(summary => ({ summary, start: { dateTime: '2026-11-25T12:00:00' }, end: { dateTime: '2026-11-25T13:00:00' } }));
  const html = api.glanceHtml(ctxOf(hass, plan, cfgOf('agenda')), 'agenda', { events: { [cal]: evs } });
  assert.ok(html.includes('(BV\u00A091066)'), 'short group bound');
  assert.ok(html.includes('(Auftrag 12345)'), 'long group stays breakable');
});

test('energy rows: state words start in sentence case', async () => {
  const { hass, plan } = await world('family');
  for (const lng of ['de', 'en']) {
    const t = ctxOf(hass, plan, cfgOf('energy'), lng).t;
    for (const k of ['supplying', 'charging', 'idle', 'no_yield']) { const w = t(`glance.energy.${k}`, { w: '5 W' }); assert.equal(w[0], w[0].toUpperCase(), `${lng} ${k}`); }
  }
});

// every entity a glance shows (data-p, consumer power siblings included) is in the card's watch set; the plan arrives after the
// first render (energy prefs are async), and the watch set must follow it without a new hass object
test('watch set: every shown entity of every topic is watched, also when the plan arrives late', async () => {
  const data = { forecast: DATA.forecast, events: {}, todo: {} };
  for (const id of ['longnames', 'family']) for (const topic of TOPICS) {
    const { hass, plan } = await world(id);
    const el = new api.GrafitGlance();
    el._cfg = cfgOf(topic); el._hass = hass; el._started = true; el._wait = {}; el._failed = {};
    let now = { ...plan, home: { ...plan.home, energy: null } };
    el._replan = function () { this._plan = now; };
    el._feed = function () { this._gl = data; };
    Object.defineProperty(el, 'ctx', { get() { return ctxOf(hass, now, this._cfg); } });
    el._watchFor(hass);
    now = plan;
    el._ctx = null;
    const html = el.regions(el.ctx).body;
    const shown = new Set([...html.matchAll(/data-p="([^"]+)"/g)].map(m => m[1]));
    const missing = [...shown].filter(i => !el._watch.has(i));
    assert.deepEqual(missing, [], `${id} ${topic}`);
    el._feedStop();
  }
});

// the plan changes after a cached ctx was built (energy prefs arrive async): the watch set follows the new plan, not the cached ctx
test('watch set: a plan that arrives after the ctx was cached is watched at once', async () => {
  const { hass, plan } = await world('longnames');
  const el = new api.GrafitGlance();
  el._cfg = cfgOf('energy'); el._hass = hass; el._started = true;
  let now = { ...plan, home: { ...plan.home, energy: null } };
  el._replan = function () { this._plan = now; };
  Object.defineProperty(el, 'ctx', { get() { return this._ctx || (this._ctx = ctxOf(hass, this._plan, this._cfg)); } });
  el._watchFor(hass);
  now = plan;
  assert.equal(el._watchFor(hass), true);
  for (const id of plan.home.energy.consumers) assert.ok(el._watch.has(id), id);
  assert.ok(el._watch.has('sensor.tv_socket_power'));
});

// ---------- one rhythm for rows and keys, whole words at 84 px ----------
const css = f => readFileSync(new URL(`../card/${f}.css`, import.meta.url), 'utf8');
const rule = (sheet, sel) => (sheet.match(new RegExp(`${sel.replace(/[.[\]()+*?^$|\\]/g, '\\$&')}\\{([^}]*)\\}`)) || [])[1] || '';

test('rows and keys share one rhythm: same name weight and width axis, a row starts its text and its hairline at the card padding', () => {
  const g = css('glance'), k = css('keys');
  const kn = rule(k, '.key[data-a=key] .kn'), gn = rule(g, '.glance .gn');
  assert.equal(gn.match(/font-weight:(\d+)/)[1], kn.match(/font-weight:(\d+)/)[1], 'same name weight');
  assert.equal(gn.match(/font-variation-settings:([^;]+)/)[1], kn.match(/font-variation-settings:([^;]+)/)[1], 'same width axis');
  assert.match(rule(g, '.glance .gi'), /padding:10px 0;/, 'the tap box has no inline padding: the text sits on the hairline edge');
  assert.doesNotMatch(g, /--gi-pad/);
});

test('micro glance (84 px): the relative time of a key is dropped, the state word stays whole', () => {
  const g = css('glance'), micro = g.slice(g.indexOf('(max-width:140px)'), g.indexOf('/* wide, 600 px'));
  assert.match(micro, /\.glance \.gk \.ks \.sg\{display:none\}/);
  // the key model still carries the segment: the CSS, not the data, decides
});

test('the now list is capped with a +N row, its sentence is not pulled to a short last line', async () => {
  const { hass, plan } = await world('estate');
  const html = api.glanceHtml(ctxOf(hass, plan, cfgOf('now')), 'now', {});
  const rows = (html.match(/<li>/g) || []).length;
  assert.ok(rows <= api.GL_NOW_ROWS_MAX + 1);
  assert.match(html, /<li class="gmore"><span class="gi gm">\+\d+ more<\/span><\/li>/);
  assert.match(css('glance'), /\.glance\.g-now \.gv\{[^}]*text-wrap:wrap/);
});

test('energy sources are one list beside or above the consumers, a short list is one column, the light card has an edge', async () => {
  const { hass, plan } = await world('family');
  const html = api.glanceHtml(ctxOf(hass, plan, cfgOf('energy')), 'energy', {});
  const cols = html.match(/<div class="gcols">([\s\S]*?)<\/div><\/section>/);
  assert.ok(cols, 'energy has a columns block');
  const lists = cols[1].match(/<ul class="gr/g) || [];
  assert.ok(lists.length <= 2, `sources one list, consumers one list: ${lists.length}`);
  for (const id of ['studio', 'flat', 'family']) {
    const w2 = await world(id), sec = api.glanceHtml(ctxOf(w2.hass, w2.plan, cfgOf('lights')), 'lights', {});
    const n = (sec.match(/<ul class="gr[^"]*">[\s\S]*?<\/ul>/) || [''])[0].split('<li').length - 1;
    if (n) assert.equal(/<ul class="gr gshort">/.test(sec), n <= 6, `${id}: ${n} rows`);
  }
  const g = css('glance');
  assert.doesNotMatch(g, /gshort\{[^}]*max-inline-size/, 'a short list spans the card');
  assert.match(g, /\.glance \.gr\{[^}]*margin:0;/, 'row text and hairline start at the title edge');
});

test('security subtitle counts what is open and names the faults apart (no "things")', async () => {
  const lead = async (lng, extra) => {
    const { hass, plan } = await withEntities('flat', extra);
    return api.glanceHtml(ctxOf(hass, plan, cfgOf('security'), lng), 'security', {}).match(/<p class="gl">(.*?)<\/p>/)[1];
  };
  const three = [
    ['lock.cellar', 'unlocked', { friendly_name: 'Cellar lock', supported_features: 1 }],
    ['binary_sensor.door_a', 'on', { friendly_name: 'Door A', device_class: 'door' }],
    ['binary_sensor.pool_fault', 'on', { friendly_name: 'Pool probe', device_class: 'problem' }]];
  assert.equal(await lead('en', three), '2 open, 1 problem');
  assert.equal(await lead('de', three), '2 offen, 1 Problem');
  assert.equal(await lead('en', three.slice(0, 1)), '1 open');
  assert.equal(await lead('de', three.slice(2)), '1 Problem');
  assert.ok(!/Sache/.test(await lead('de', three)));
});

test('energy: the sources and the consumers each carry a head, so both columns start on one line', async () => {
  const { hass, plan } = await world('longnames');
  const html = api.glanceHtml(ctxOf(hass, plan, cfgOf('energy')), 'energy', {});
  const blocks = html.match(/<div class="gblock"><h3 class="gs">(.*?)<\/h3>/g) || [];
  assert.equal(blocks.length, 2);
  assert.match(blocks[0], /Right now/);
  assert.match(html.replace(/\s+/g, ' '), /<div class="gcols"><div class="gblock">.*<\/div><div class="gblock">/);
});

test('glance.css: the wide energy grid puts both heads in row 1 and both lists in row 2; the media +N row has a chevron and no inset', () => {
  const css = readFileSync(new URL('../card/glance.css', import.meta.url), 'utf8');
  assert.match(css, /\.gblock:first-child :is\(\.gs,\.gr\)\{grid-column:1\}/);
  assert.match(css, /\.gblock\+\.gblock :is\(\.gs,\.gr\)\{grid-column:2\}/);
  assert.match(css, /\.gs\{grid-row:1;/);
  const musik = readFileSync(new URL('../card/musik.css', import.meta.url), 'utf8');
  assert.match(musik, /\.v-media \.pmore\{[^}]*padding:0;/);   // a plain list row under the players: a framed key made the media card too tall
  assert.match(musik, /\.v-media \.pmore\[aria-label\]::after\{content:""/);
});

test('sibling keys of the security group drop their shared words but the last one (invented names)', async () => {
  const w = new api.HouseWorld('longnames', { now: NOW }), hass = w.hass;
  const names = { 'lock.front_door': 'Auto Nordwagen Front-Kofferraum', 'lock.cellar_door': 'Auto Nordwagen Kofferraum', 'cover.garage_drive': 'Garage Garagentor' };
  for (const [id, name] of Object.entries(names)) hass.states[id].attributes.friendly_name = name;
  const plan = api.buildPlan(hass, { labels: null, energy: null, display: null, degraded: [] }, {}, NOW);
  const ids = Object.keys(names), shown = api.glKeyModels(ctxOf(hass, plan, cfgOf('security')), ids).map(m => m.name);
  assert.deepEqual(js(shown), ['Nordwagen Front-Kofferraum', 'Nordwagen Kofferraum', 'Garage Garagentor']);
});

test('rows of one glance list drop their shared leading words but the last one (invented names)', () => {
  const rows = [{ name: 'Auto Nordwagen Front-Kofferraum', value: 'offen', entity: 'lock.a' }, { name: 'Auto Nordwagen Kofferraum', value: 'zu', entity: 'lock.b' }, { name: 'Garage', value: 'zu', entity: 'lock.c' }];
  const html = api.glList(rows, 0, k => k);
  assert.match(html, /<span class="gn">Nordwagen Front-Kofferraum<\/span>/);
  assert.match(html, /<span class="gn">Nordwagen Kofferraum<\/span>/);
  assert.match(html, /<span class="gn">Garage<\/span>/);
});

test('english: a glance in en formats every number the English way', async () => {
  for (const id of ['family', 'longnames']) {
    const { hass, plan } = await world(id);
    for (const topic of TOPICS) {
      const text = plain(api.glanceHtml(ctxOf(hass, plan, cfgOf(topic), 'en'), topic, {}));
      assert.ok(!/\d,\d{1,2}(?!\d)/.test(text) && !/(^|[^\d.,])\d{1,3}\.\d{3}(?!\d)/.test(text), `${id} ${topic}: ${text}`);
    }
  }
});

test('lights: a light group counts as its light members, so the lead and the rows agree with the group key', async () => {
  const { hass, plan } = await world('messy');
  const g = plan.entities['light.lounge_all'];
  assert.ok(g && g.group.length === 3, 'the messy house has a light group with three light members');
  const set = (states, id, state) => { states[id] = { entity_id: id, state, attributes: { ...(states[id] && states[id].attributes) } }; };
  const states = { ...hass.states };
  for (const id of ['light.lounge_bulb', 'light.reading_lamp', 'light.spot_table']) set(states, id, 'off');
  set(states, 'light.lounge_bulb', 'on'); set(states, 'light.reading_lamp', 'on');
  const h = { ...hass, states };
  const text = plain(api.glanceHtml(ctxOf(h, plan, cfgOf('lights')), 'lights', {}));
  const key = plain(api.keyModel(ctxOf(h, plan, cfgOf('lights')).kctx, g.id).state || '');
  assert.match(key, /2 of 3/, 'the group key counts members');
  const units = new Set(Object.values(plan.entities).filter(e => e.kind === 'light').flatMap(e => (e.group || []).filter(m => /^light\./.test(m)).length ? e.group.filter(m => /^light\./.test(m)) : [e.id]));
  const on = [...units].filter(id => states[id] && states[id].state === 'on').length;
  assert.ok(text.includes(`${on} of ${units.size} lights on`), `lead counts members once each: ${text.slice(0, 160)}`);
  assert.match(text, /Lounge[^0-9]*2 of 2/, 'the room row counts the group by its members');
});

test('agenda: a task list row says in words what is overdue or due today, no unexplained dot', async () => {
  const { hass, plan } = await world('family');
  const todo = Object.values(plan.entities).find(e => e.kind === 'todo');
  assert.ok(todo, 'the family house has a task list');
  const item = (n, due) => ({ uid: `u${n}`, summary: `Task ${n}`, status: 'needs_action', ...(due ? { due } : {}) });
  const row = (items, lng, name) => {
    if (name) hass.states[todo.id] = { ...hass.states[todo.id], attributes: { ...hass.states[todo.id].attributes, friendly_name: name } };
    const r = api.glanceHtml(ctxOf(hass, plan, cfgOf('agenda'), lng), 'agenda', { events: {}, todo: { [todo.id]: items } });
    return { html: r, text: plain(r) };
  };
  // NOW is 2026-11-24 10:00: a date before it is overdue, a date of that day (or a time later today) is due today
  const mixed = [item(1, '2026-11-20'), item(2, '2026-11-24'), item(3)];
  assert.match(row(mixed, 'en').text, /3 open · 1 overdue · 1 due today/);
  assert.match(row(mixed, 'de').text, /3 offen · 1 überfällig · 1 heute fällig/);
  assert.match(row([item(1, '2026-11-24T08:00:00')], 'en').text, /1 open · 1 overdue/, 'a time earlier today is overdue');
  assert.match(row([item(1, '2026-11-24T18:00:00')], 'en').text, /1 open · 1 due today/);
  const plainRow = row([item(1), item(2, '2026-12-01')], 'en');
  assert.match(plainRow.text, /2 open(?! ·)/, 'no due date and a future date add no words');
  assert.ok(!/gd-warn/.test(row([item(1)], 'en', '⚠️ Family').html), 'an emoji in the list name makes no dot');
});

test('energy: a flow of 1000 W or more is in kW like the Mix page, a consumer is named by its device, not by the energy sensor', async () => {
  const { hass, plan, w } = await world('longnames');
  hass.states['sensor.power_grid'] = { ...hass.states['sensor.power_grid'], state: '8899' };
  hass.states['sensor.tv_socket_power'] = { ...hass.states['sensor.tv_socket_power'], state: '6971' };
  hass.states['sensor.tv_socket_energy'] = { ...hass.states['sensor.tv_socket_energy'], attributes: { ...hass.states['sensor.tv_socket_energy'].attributes, friendly_name: 'Wall Connector Lifetime energy' } };
  const html = api.glanceHtml(ctxOf(hass, plan, cfgOf('energy'), 'de'), 'energy', {});
  assert.ok(plain(html).includes('8,9 kW'), 'grid in kW');
  assert.ok(!/8[.,]?899 W|6[.,]?971 W/.test(plain(html)), 'no thousands of watts');
  const list = html.slice(html.indexOf('<h3', html.indexOf('<h3') + 1));
  assert.match(plain(list), /TV socket7,0 kW|TV socket 7,0 kW/, 'device name with the live figure');
  assert.ok(!/Lifetime/.test(list), 'the energy sensor name is not the label of a power value');
  w.stop && w.stop();
});

test('security: every open row says the same word, a gate or garage door included', async () => {
  const { hass, plan } = await withEntities('flat', [
    ['cover.charge_flap', 'open', { friendly_name: 'Charge flap', device_class: 'door' }],
    ['binary_sensor.front_door', 'on', { friendly_name: 'Front door', device_class: 'door' }]]);
  hass.formatEntityState = st => (st.state === 'open' ? 'Geöffnet' : st.state);   // Home Assistant's own word for an open cover
  const rows = [...api.glanceHtml(ctxOf(hass, plan, cfgOf('security'), 'de'), 'security', {}).matchAll(/class="gv"><i class="gd gd-signal"[^>]*><\/i>([^<]*)</g)].map(m => m[1]);
  assert.ok(rows.length >= 2, JSON.stringify(rows));
  assert.deepEqual([...new Set(rows)], ['Offen'], JSON.stringify(rows));
});

test('house: the people row counts only persons with a known state, opens the people sheet, plain on e-ink', async () => {
  const { hass, plan } = await world('family');
  const spaced = h => plain(h.replace(/<\/span>/g, ' ')).replace(/\s+/g, ' ').trim();
  const row = h => (h.match(/<li>(?:<button class="gi" data-a="people"[^>]*>|<span class="gi">)<span class="gn">Personen.*?<\/li>/) || [''])[0];
  const html = api.glanceHtml(ctxOf(hass, plan, cfgOf('house'), 'de'), 'house', {});
  assert.match(row(html), /^<li><button class="gi" data-a="people" aria-haspopup="dialog">/);
  assert.equal(spaced(row(html)), 'Personen 2 von 3 zu Hause');
  const withState = (id, state) => ({ ...hass, states: { ...hass.states, [id]: { ...hass.states[id], state } } });
  const one = withState('person.lena', 'unavailable');
  assert.equal(spaced(row(api.glanceHtml(ctxOf(one, plan, cfgOf('house'), 'de'), 'house', {}))), 'Personen 1 von 2 zu Hause');
  const none = { ...hass, states: { ...hass.states } };
  for (const id of plan.home.persons) none.states[id] = { ...none.states[id], state: id === 'person.tom' ? 'unknown' : 'unavailable' };
  assert.equal(row(api.glanceHtml(ctxOf(none, plan, cfgOf('house'), 'de'), 'house', {})), '');
  const ink = api.glanceHtml({ ...ctxOf(hass, plan, cfgOf('house'), 'de'), screen: 'eink' }, 'house', {});
  assert.ok(!ink.includes('data-a="people"'));
  assert.equal(spaced(row(ink)), 'Personen 2 von 3 zu Hause');
  assert.equal(row(api.glanceHtml(ctxOf(hass, plan, cfgOf('house', { area: 'living' }), 'de'), 'house', {})), '');
});
