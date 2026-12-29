// Jetzt view and the shared header: tab order with the weather icon last, and what fills an empty agenda.
// Run: node --test tests/jetzt.test.mjs
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import { stringsFiles, loadSrc, stubContext } from './lib/load.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = ['00-util', '02-config', '03-migrate', '03-i18n', ...stringsFiles('de'), ...stringsFiles('en'), '05-motion', '06-glyphs', '10-data', '20-jetzt', '47-wetter'].map(n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8')).join('\n');
const api = vm.runInNewContext(`${src}\n({ Data, Jetzt, Wetter, WT_ICO, evId, dateSpan, normalizeConfig, glyph, clipText })`,
  { document: {}, window: {}, console, setTimeout: () => 0, clearTimeout: () => {} });

const NOW = new Date(2026, 9, 24, 15, 20);          // Saturday afternoon
const TMR = new Date(2026, 9, 25);
const T0 = new Date(2026, 9, 24, 15, 0).getTime();
const s = (state, attributes = {}) => ({ state, attributes });
const SUN = s('above_horizon', { next_rising: '2026-10-25T06:05:37+00:00', next_setting: '2026-10-24T16:13:00+00:00' });
const hourly = (over = {}) => Array.from({ length: 48 }, (_, i) => ({ datetime: new Date(T0 + i * 36e5).toISOString(), condition: 'cloudy', temperature: 11,
  precipitation_probability: 0, ...(over[i] || {}) }));
const ev = (d, h, title, o = {}) => ({ start: new Date(2026, 9, d, h), end: new Date(2026, 9, d, h + 1), allDay: false, title, sub: '', src: 'privat', srcName: 'Privat', ...o });
const allDay = (d0, d1, title) => ({ start: new Date(2026, 9, d0), end: new Date(2026, 9, d1), allDay: true, title, sub: '', src: 'privat', srcName: 'Privat' });

// a card on demo ids: weather, sensors, one calendar, a media player
const CFG = { weather: 'weather.demo_kueste', temperature_outside: ['sensor.demo_aussen'], temperature_inside: 'sensor.demo_innen', door: 'binary_sensor.demo_haustuer',
  calendars: ['calendar.demo_familie'], media_player: 'media_player.demo_kueche', warnings: { current: 'sensor.demo_warnung_aktuell' } };
const WARN = 'sensor.demo_warnung_aktuell';
const card = ({ events = [], fc = { hourly: hourly(), daily: [] }, states = {}, extra = {}, cfg = CFG } = {}) => {
  const all = { 'sun.sun': SUN, 'weather.demo_kueste': s('rainy'), ...states };
  return Object.assign(Object.create(null), api.Data, api.Jetzt, api.Wetter, {
    _cfg: api.normalizeConfig(cfg), cal: { 'calendar.demo_familie': events }, fc, st: id => all[id], sv(id) { return all[id] ? all[id].state : undefined; }, on(id) { return this.sv(id) === 'on'; },
    outTemp: () => 11, fnum: () => 21, invalidate() {}, open(m) { this.last = m; }, ...extra,
  });
};
const deq = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));   // the vm's arrays have another prototype
const tabs = h => [...h.matchAll(/data-a="nav" data-p="(\w+)"/g)].map(m => m[1]);

test('the weather tab is last and shows only an icon of the sky now', () => {
  const h = card().header('wetter');
  assert.deepEqual(tabs(h), ['jetzt', 'musik', 'wetter']);
  const a = h.match(/<a class="([^"]*)" data-a="nav" data-p="wetter"([^>]*)>(.*?)<\/a>/);
  assert.equal(a[1], 'on ic');
  assert.match(a[2], /aria-label="Wetter"/);
  assert.match(a[3], /^<svg data-k="nav-wx-rainy-d" data-in="fade" data-out="fade" class="wi nv"/);
  assert.doesNotMatch(a[3], />Wetter</);
  assert.doesNotMatch(h, /nav-wt/);
});

test('a live DWD warning puts a breathing dot on the weather tab', () => {
  const w = s('1', { warning_count: 1, warning_1_name: 'STURMBÖEN', warning_1_level: 2, warning_1_start: '2026-10-24T10:00:00+00:00', warning_1_end: new Date(Date.now() + 864e5).toISOString() }); // header() reads the wall clock
  assert.match(card({ states: { [WARN]: w } }).header('jetzt'), /<span class="led alert" data-k="nav-wt"/);
});

test('nothing left today: tomorrow takes the agenda, no empty line', () => {
  const h = card({ events: [ev(24, 9, 'Vorbei'), ev(25, 10, 'Brunch')] }).agendaToday(NOW, TMR);
  assert.match(h, /Morgen<span class="wd"> · <b>Sonntag<\/b><\/span>/);
  assert.match(h, /Heute frei/);
  assert.match(h, /Brunch/);
  assert.doesNotMatch(h, /steht nichts/);
});

test('a list of all-day entries drops the empty time column, a mixed list keeps it', () => {
  const only = card({ events: [allDay(25, 26, 'Flohmarkt'), allDay(25, 27, 'Herbstferien')] }).agendaToday(NOW, TMR);
  assert.match(only, /<div class="rows nt" data-flip>/);
  const mixed = card({ events: [allDay(25, 26, 'Flohmarkt'), allDay(25, 27, 'Herbstferien'), ev(25, 10, 'Brunch'), ev(25, 14, 'Kino')] }).agendaToday(NOW, TMR);
  assert.match(mixed, /<div class="rows" data-flip>/);
});

test('today and tomorrow free: the coming week shows, a holiday week once', () => {
  const h = card({ events: [allDay(28, 29, 'Homeoffice'), ev(28, 14, 'Zahnarzt'), allDay(29, 32, 'Herbstferien'), ev(31, 9, 'Flohmarkt')] }).agendaToday(NOW, TMR);
  assert.match(h, /<span class="cap">Demnächst<\/span>/);
  assert.match(h, /<h2>Zahnarzt<\/h2><p>.*Mittwoch · 14:00 · Privat/);
  assert.equal(h.match(/<b>Herbstferien/g).length, 1);
  assert.match(h, /<span class="h">Sa<\/span><div><b>Flohmarkt/);
  assert.ok(h.indexOf('<b>Homeoffice') < h.indexOf('<b>Herbstferien') && h.indexOf('<b>Herbstferien') < h.indexOf('<b>Flohmarkt'), 'days in order, timed before all-day within a day');
});

test('a free week: the next hours outside fill the room, every second hour', () => {
  const h = card({ events: [ev(24, 9, 'Vorbei')], fc: { hourly: hourly({ 3: { precipitation_probability: 60, condition: 'rainy' } }), daily: [] } }).agendaToday(NOW, TMR);
  assert.match(h, /class="agenda hrs"/);
  assert.match(h, />Nächste Stunden</);
  assert.deepEqual([...h.matchAll(/<span class="h">(\d+) Uhr<\/span>/g)].map(m => +m[1]), [16, 18, 20, 22, 0, 2]);
  assert.match(h, /18 Uhr<\/span>.*?Regen 60&nbsp;%/);
  assert.match(h, /16 Uhr<\/span>.*?Trocken/);
});

test('no forecast yet: one quiet line instead of an empty block', () => {
  const h = card({ fc: { hourly: [], daily: [] } }).agendaToday(NOW, TMR);
  assert.match(h, /Heute steht nichts mehr an\./);
  assert.doesNotMatch(h, /hrs/);
});

test('evening without dinner or plans: the same fallback, labelled for tomorrow', () => {
  const h = card({ events: [ev(27, 18, 'Elternabend')] }).agendaAbend(new Date(2026, 9, 24, 19, 0), TMR);
  assert.match(h, /Demnächst/);
  assert.match(h, /Morgen frei/);
  assert.match(h, /Elternabend/);
});

test('an hour row opens the Wetter tab at that hour, the chart draws a rule through it', () => {
  const c = card();
  const h = c.agendaToday(NOW, TMR);
  const ts = new Date(T0 + 3 * 36e5).getTime();
  assert.match(h, new RegExp(`data-a="wt-hour" data-p="${ts}"`));
  const plain = c.blockDay(NOW, c.win24(NOW), []);
  assert.doesNotMatch(plain, /class="fo/);
  c._wtFocus = { ts, until: Infinity };
  const fo = c.blockDay(NOW, c.win24(NOW), []);
  assert.match(fo, new RegExp(`<div class="fo" data-k="fo-${ts}"`));
  assert.match(fo, /data-k="fo-cap"[^>]*><b>18 Uhr<\/b> · 11° · Trocken</);
  c._wtFocus = { ts, until: 0 };
  assert.doesNotMatch(c.blockDay(NOW, c.win24(NOW), []), /class="fo/, 'the rule goes after its minute');
});

test('a tapped agenda entry opens its details: when, where, the description as plain text', () => {
  const d = new Date(); d.setDate(d.getDate() + 3);
  const at = h => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h);
  const e = { start: at(14), end: at(15), allDay: false, title: 'Zahnarzt', sub: 'Praxis am Markt', src: 'privat', srcName: 'Privat',
    loc: 'Praxis am Markt', desc: '<p>Bitte <b>Karte</b>&nbsp;mitbringen</p>' };
  const c = card({ events: [e] });
  const row = c.spare(new Date(), 'Heute frei', '');
  const key = `privat|${api.evId(e)}`;
  assert.ok(row.includes(`data-a="ev-open" data-p="${key}"`));
  c.evOpen(key);
  assert.equal(c.last.title, 'Zahnarzt');
  assert.equal(c.last.cap, 'Privat');
  deq(c.last.rows.map(r => r.text), ['Datum', 'Zeit', 'Ort']);
  assert.equal(c.last.rows[1].fig, '14:00\u00A0bis\u00A015:00', 'one time range, joined so 15:00 never stands alone');
  assert.equal(c.last.rows[2].fig, 'Praxis am Markt');
  assert.match(c.last.html, /<p class="ev-txt">Bitte Karte mitbringen<\/p>/);
  assert.match(c.last.html, /class="sh-btn" data-a="sheet-close">Schließen</);
  assert.equal(c.last.glyph, api.glyph('calendar'), 'the head tile is the calendar glyph, never the generic square');
  assert.notEqual(c.last.glyph, api.glyph('generic'));
  c.last = null;
  c.evOpen('privat|nichts|0');
  assert.equal(c.last, null);
});

test('the detail sheet of a running entry says it runs, a later one does not', () => {
  const n = Date.now();
  const mk = (a, b) => ({ start: new Date(n + a), end: new Date(n + b), allDay: false, title: 'Hedge trimming', sub: '', src: 'privat', srcName: 'Privat', desc: '', loc: '' });
  const run = mk(-60000, 3600000), later = mk(7200000, 10800000);
  const c = card({ events: [run, later] });
  c.evOpen(`privat|${api.evId(run)}`);
  const status = c.last.rows.find(r => r.text === 'Status');
  assert.deepEqual([status.fig, status.dot], ['Läuft gerade', true], 'a label/value row with the accent dot, not a loose line');
  assert.doesNotMatch(c.last.html, /Läuft gerade/);
  c.evOpen(`privat|${api.evId(later)}`);
  assert.ok(!c.last.rows.some(r => r.text === 'Status'));
});

test('a multi-day entry reads as a span', () => {
  const d = new Date(); d.setDate(d.getDate() + 2);
  const day = n => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const e = { start: day(0), end: day(3), allDay: true, title: 'Herbstferien', sub: '', src: 'haus', srcName: 'Haus', desc: '', loc: '' };
  const c = card({ events: [e] });
  c.evOpen(`haus|${api.evId(e)}`);
  // a span within one month binds the day to "bis", across two months to its month: the date of the run decides which
  assert.match(c.last.rows[0].fig, /[ \u00A0]bis /, 'a span');
  assert.doesNotMatch(c.last.rows[0].fig, /\d\. /, 'no line break after a day number');
  assert.equal(c.last.rows.length, 1, 'a span has no time row');
});

test('a multi-day all-day date reads short in de and en, the month named once', () => {
  const span = (lang, a, b) => api.dateSpan({ hass: { language: lang } }, a, b);
  assert.equal(span('de', new Date(2026, 10, 26), new Date(2026, 10, 27)), 'Do. 26. bis Fr. 27. Nov.');
  assert.equal(span('en', new Date(2026, 10, 26), new Date(2026, 10, 27)), 'Thu 26 to Fri 27 Nov');
  assert.equal(span('en', new Date(2026, 9, 30), new Date(2026, 10, 2)), 'Fri 30 Oct to Mon 2 Nov');
  assert.equal(span('de', new Date(2026, 9, 30), new Date(2026, 10, 2)), 'Fr. 30. Okt. bis Mo. 2. Nov.');
});

test('a single all-day entry on the night the clocks go back stays one day', () => {
  const e = { start: new Date(2026, 9, 25), end: new Date(2026, 9, 26), allDay: true, title: 'Flohmarkt', sub: '', src: 'privat', srcName: 'Privat', desc: '', loc: '' };
  const c = card({ events: [e], extra: { evFind: () => ({ e, day: new Date(2026, 9, 25) }) } });
  c.evOpen('x');
  deq(c.last.rows.map(r => r.fig), ['Sonntag, 25.\u00A0Oktober', 'Ganztägig']);
});

test('rain within the hour takes the place of the indoor temperature in the header', () => {
  // the header reads the clock itself, so this forecast starts at the real hour
  const h0 = new Date(); h0.setMinutes(0, 0, 0);
  const fc = (over = {}) => ({ hourly: Array.from({ length: 6 }, (_, i) => ({ datetime: new Date(h0.getTime() + i * 36e5).toISOString(), precipitation_probability: 0, ...(over[i] || {}) })), daily: [] });
  const soon = card({ fc: fc({ 1: { precipitation_probability: 70, condition: 'rainy' } }) }).header('jetzt');
  assert.match(soon, /data-k="jetzt-rc"[^>]*><svg class="drop"[^]*?<\/svg>Regen</);
  // the hour after h0 read from the clock, not h0 + 1: on the autumn DST night 02 follows 02
  assert.match(soon, new RegExp(`data-k="jetzt-rv"[^>]*>ab ${new Date(h0.getTime() + 36e5).getHours()} Uhr<`));
  assert.doesNotMatch(soon, /Innen/);
  const c = card({ fc: fc({ 1: { precipitation_probability: 70 } }) });
  assert.equal(c.rainSoon(new Date(h0.getTime() + 2 * 36e5)), null, 'the wet hour itself is no longer \'soon\'');
  const already = card({ fc: fc({ 0: { precipitation_probability: 70 }, 1: { precipitation_probability: 70 } }) }).header('jetzt');
  assert.match(already, /Innen/, 'once it rains the sky says so itself');
  assert.match(card().header('jetzt'), /Innen/);
});

test('a timed entry across midnight names its start and end day', () => {
  const e = { start: new Date(2026, 9, 23, 18), end: new Date(2026, 9, 25, 10), allDay: false, title: 'Klassenfahrt', sub: '', src: 'accent', srcName: 'Ben', desc: '', loc: '' };
  const c = card({ extra: { evFind: () => ({ e, day: new Date(2026, 9, 24) }) } });
  c.evOpen('x');
  deq(c.last.rows.map(r => r.fig), ['Freitag, 23.\u00A0Oktober bis Sonntag, 25.\u00A0Oktober', 'Fr\u00A018:00\u00A0bis\u00A0So\u00A010:00']);
  const late = { ...e, start: new Date(2026, 9, 24, 20), end: new Date(2026, 9, 25, 0) };
  c.evFind = () => ({ e: late, day: new Date(2026, 9, 24) });
  c.evOpen('x');
  deq(c.last.rows.map(r => r.fig), ['Samstag, 24.\u00A0Oktober', '20:00\u00A0bis\u00A000:00'], 'ending at midnight stays one evening');
  c.evFind = () => ({ e: { ...e, start: new Date(2026, 9, 25, 20), end: new Date(2026, 9, 26, 0) }, day: new Date(2026, 9, 25) });
  c.evOpen('x');
  deq(c.last.rows.map(r => r.fig), ['Sonntag, 25.\u00A0Oktober', '20:00\u00A0bis\u00A000:00'], 'also on the 25 hour day');
});

test('evening: the first tonight entry shows its countdown like the day view', () => {
  const now = new Date(2026, 9, 24, 16, 30);
  const h = card({ events: [ev(24, 17, 'Elternabend')] }).agendaAbend(now, TMR);
  assert.match(h, /class="soon"/);
});

test('the header hides every pair whose source is not configured', () => {
  const none = card({ cfg: {} }).header('jetzt');
  assert.doesNotMatch(none, /Außen|Innen|Haustür/);
  assert.deepEqual(tabs(none), ['jetzt'], 'with nothing configured only the Jetzt tab is left');
  const door = card({ cfg: { door: 'binary_sensor.demo_haustuer', door_name: 'Garten' }, states: { 'binary_sensor.demo_haustuer': s('on') } }).header('jetzt');
  assert.match(door, />Garten</);
  assert.match(door, /data-k="jetzt-dv"[^>]*>Offen</);
  assert.doesNotMatch(door, /Außen/);
});

test('a scene shows its second line while it runs: Läuft for a script, An for a switch', () => {
  const cfg = { scenes: [{ entity: 'script.demo_guten_morgen', sub: 'Kaffee' }, { entity: 'input_boolean.demo_gaeste', sub: 'Besuch' }] };
  const idle = card({ cfg }).scenes('tag');
  assert.match(idle, /<p>Kaffee<\/p>/);
  assert.match(idle, /<p>Besuch<\/p>/);
  const run = card({ cfg, states: { 'script.demo_guten_morgen': s('on'), 'input_boolean.demo_gaeste': s('on') } }).scenes('tag');
  assert.match(run, /scene run"[^>]*data-p="0">.*?<\/span>Läuft<\/p>/);
  assert.match(run, /scene run"[^>]*data-p="1">.*?<\/span>An<\/p>/);
});


// ---------- Home blocks from the household plan (attention, lead, keys, Jetzt an, wall arrangements) ----------
const HOUSES = ['empty', 'studio', 'flat', 'family', 'estate', 'noareas', 'messy', 'us', 'v1', 'sensors'];
const H = loadSrc(['00-util', '02-config', '05-motion', '06-glyphs', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`),
  '10-data', '11-registry', '12-classify', '13-household', '17-reorder', '15-attention', '15b-battery', '15c-people', '16-sentence', '18-base', '20-jetzt', '40-key', '41-rail', '43-kind-light', '44-kind-cover',
  '45-kind-climate', '46-kind-security', '48-kind-misc', '49-kind-media', '84-layout'],
['HomeView', 'Jetzt', 'capEnd', 'sameName', 'subLine', 'srcCap', 'dateShort', 'glue', 'wholeDeg', 'Data', 'HouseWorld', 'buildPlan', 'sizeOf', 'homeTabs', 'homeReading', 'HOME_TAB_WORD', 'JETZT_ACTIONS', 'GrafitElement', 'STRINGS', 'missingKeys', 't', 'plural', 'tr'],
stubContext({ morph() {} }));
const js = v => JSON.parse(JSON.stringify(v));
const NOEXTRAS = { labels: null, energy: null, display: null, degraded: [] };
const HNOW = new Date(2026, 10, 24, 10, 0);
const planOf = (hass, cfg = {}) => H.buildPlan(hass, NOEXTRAS, cfg, HNOW);
// a RenderCtx of the base element, built by hand: this file tests the blocks, not the render pipeline
const rctx = (hass, plan, { lng = 'de', phase = 'day', w = 1280, h = 800, screen = 'wall', host = 'wall', now = HNOW } = {}) => {
  const tt = (k, v) => H.t(k, v, lng), size = H.sizeOf({ w, h, screen, host });
  return { hass, plan, lng, t: tt, plural: (k, n, v) => H.plural(k, n, v, lng), now, phase, size, screen, host,
    kctx: { hass, plan, lng, t: tt, plural: (k, n, v) => H.plural(k, n, v, lng), fmt: null, now, size, waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true } };
};
// the element side of the mixin: v1 agenda and weather parts are stubbed, the Home parts under test are real
const home = (plan, over = {}) => Object.assign(Object.create(null), H.HomeView, {
  plan, rainSoon: () => null, weatherSentence: () => ({ text: 'Mild.' }), outTemp: () => 11, holidayLike: () => false, energyBlock: () => '',
  agendaToday: () => '<section class="agenda"></section>', agendaAbend: () => '<section class="agenda"></section>', hoursOnly: () => '', open(m) { this.opened = m; }, ...over });
const world = id => new H.HouseWorld(id, { now: HNOW }).hass;
const lockPlan = (extra = {}) => ({ entities: { 'lock.door': { id: 'lock.door', kind: 'lock', labels: [], cfg: null } }, system: { lowBattery: [], securityUpdates: [] },
  views: [{ id: 'security', path: 'security', title: 'view.security', subview: false, adminOnly: false, folded: false }],
  home: { persons: [], weather: null, outdoor: [], indoor: null, calendars: [], keys: [], energy: null }, roomOrder: [], rooms: {}, ...extra });
const lockHass = state => ({ states: { 'lock.door': { entity_id: 'lock.door', state, attributes: { friendly_name: 'Haustür' }, last_changed: HNOW.toISOString() } }, entities: {} });

test('attention: a jammed lock becomes the sentence, a tap opens the security view; empty means no line', () => {
  const plan = lockPlan(), el = home(plan);
  const h = el.homeAttention(rctx(lockHass('jammed'), plan));
  assert.match(h, /^<a class="attn" data-k="attn" data-a="nav" data-p="security" href="security">/);
  assert.match(h, /Haustür/);
  assert.equal(home(plan).homeAttention(rctx(lockHass('locked'), plan)), '');
});

const batPlan = () => lockPlan({ entities: { 'sensor.door_battery': { id: 'sensor.door_battery', kind: 'battery', labels: [], cfg: null }, 'lock.door': { id: 'lock.door', kind: 'lock', labels: [], cfg: null } } });
const batHass = (lock = 'locked') => ({ states: { ...lockHass(lock).states, 'sensor.door_battery': { entity_id: 'sensor.door_battery', state: '6', attributes: { device_class: 'battery', friendly_name: 'Haustür Batterie' }, last_changed: HNOW.toISOString() } }, entities: {} });

test('attention: a battery line opens the battery sheet, plain text on e-ink, a lock before it keeps the link', () => {
  const plan = batPlan();
  const h = home(plan).homeAttention(rctx(batHass(), plan));
  assert.match(h, /^<a class="attn" data-k="attn" data-a="batteries" role="button" tabindex="0" aria-haspopup="dialog">/);
  assert.doesNotMatch(h, /href=|data-p=/);
  assert.match(h, /Batterie schwach: Haustür\./);
  const ink = home(plan).homeAttention(rctx(batHass(), plan, { screen: 'eink' }));
  assert.match(ink, /^<p class="attn" data-k="attn">/);
  assert.doesNotMatch(ink, /data-a/);
  assert.match(home(plan).homeAttention(rctx(batHass('jammed'), plan)), /^<a class="attn" data-k="attn" data-a="nav" data-p="security" href="security">/);
});

test('attention: only an alarm makes the band, and the line follows the language', () => {
  const plan = lockPlan({ entities: { 'alarm_control_panel.house': { id: 'alarm_control_panel.house', kind: 'alarm', labels: [], cfg: null } } });
  const hass = { states: { 'alarm_control_panel.house': { entity_id: 'alarm_control_panel.house', state: 'triggered', attributes: {} } }, entities: {} };
  assert.match(home(plan).homeAttention(rctx(hass, plan, { lng: 'en' })), /^<a class="attn band"/);
  const jam = lockPlan();
  assert.doesNotMatch(home(jam).homeAttention(rctx(lockHass('jammed'), jam, { lng: 'en' })), /band| ist | und /);
});

test('attention: re-read at most every 30 s, then fresh', () => {
  const plan = lockPlan(), el = home(plan);
  const first = el.homeAttention(rctx(lockHass('jammed'), plan));
  const t = ms => new Date(HNOW.getTime() + ms);
  assert.equal(el.homeAttention(rctx(lockHass('locked'), plan, { now: t(10000) })), first);
  assert.equal(el.homeAttention(rctx(lockHass('locked'), plan, { now: t(31000) })), '');
});

test('attention: at night with every opening closed the line says so, with one open it does not', () => {
  const plan = lockPlan();
  assert.match(home(plan).homeAttention(rctx(lockHass('locked'), plan, { phase: 'night' })), />Alles zu\.<\/p>/);
  assert.doesNotMatch(home(plan).homeAttention(rctx(lockHass('unlocked'), plan, { phase: 'night' })), /Alles zu/);
  assert.equal(home(plan).homeAttention(rctx(lockHass('locked'), plan, { phase: 'day' })), '');
});

test('shell: one region per block, the attention region is a polite live region', () => {
  const sh = home(lockPlan()).homeShell();
  for (const k of ['head', 'masthead', 'attn', 'lead', 'keys', 'on', 'also', 'foot']) assert.match(sh, new RegExp(`data-r="${k}"`));
  assert.match(sh, /data-r="attn" aria-live="polite"/);
});

test('keys: the plan keys of the phase, capped by rows and per-row with a "+N" cell', () => {
  const hass = world('sensors'), plan = planOf(hass), el = home(plan);
  const c = rctx(hass, plan);
  const refs = el.homeKeyRefs(c);
  assert.ok(refs.length >= 4, 'the sensors house has several keys');
  assert.ok(refs.every(k => !k.phases || !k.phases.length || k.phases.includes('day')));
  const all = el.homeKeys(c, 99);
  assert.equal((all.match(/data-a="key"/g) || []).length, refs.length);
  assert.doesNotMatch(all, /homemore/);
  const narrow = { ...c, size: { ...c.size, perRow: [2, 2] } };    // two per row: one row holds two cells
  const capped = el.homeKeys(narrow, 1);
    assert.match(capped, new RegExp(`class="homemore"[^>]*>\\+${refs.length - 2} weitere<`));   // the +N row stands under the grid, it takes no key place
  assert.equal((capped.match(/data-a="key"/g) || []).length, 2);
  assert.equal((el.homeKeys(narrow, 2).match(/data-a="key"/g) || []).length, Math.min(4, refs.length));
  assert.equal(el.homeKeys(rctx(hass, { ...plan, home: { ...plan.home, keys: [] } }), 2), '');
});

test('keys: a phase script of another phase stays out', () => {
  const plan = lockPlan({ home: { ...lockPlan().home, keys: [{ entity: 'scene.a', phases: ['evening'] }, { entity: 'scene.b', phases: null }] } });
  const hass = { states: { 'scene.a': { entity_id: 'scene.a', state: 'x', attributes: {} }, 'scene.b': { entity_id: 'scene.b', state: 'x', attributes: {} } }, entities: {} };
  const el = home(plan);
  assert.deepEqual(js(el.homeKeyRefs(rctx(hass, plan, { phase: 'day' })).map(k => k.entity)), ['scene.b']);
  assert.deepEqual(js(el.homeKeyRefs(rctx(hass, plan, { phase: 'evening' })).map(k => k.entity)), ['scene.a', 'scene.b']);
});

test('Jetzt an: one line per area with something on, "+N" past the rows, each line opens its room', () => {
  const hass = world('family'), plan = planOf(hass), el = home(plan), c = rctx(hass, plan);
  const list = el.homeOnList(c);
  for (const r of list) assert.ok(plan.rooms[r.id] && r.text && !/undefined|\{/.test(r.text), r.id);
  if (!list.length) return assert.equal(el.homeOn(c, list, 4), '');
  const h = el.homeOn(c, list, 1);
  assert.match(h, /<section class="on">.*Aktuell im Haus/);
  assert.equal((h.match(/class="row"/g) || []).length, 1);
  assert.match(h, /<a class="row" data-k="on-[^"]*" data-a="nav" data-p="room-[^"]*" href="room-/);
  if (list.length > 1) assert.match(h, new RegExp(`class="homemore"[^>]*>\\+${list.length - 1} weitere<`));
  assert.equal(el.homeOn(c, list, 0), '');
});

test('Jetzt an: in English the caption is English', () => {
  const hass = world('family'), plan = planOf(hass), el = home(plan), c = rctx(hass, plan, { lng: 'en' });
  const list = el.homeOnList(c);
  if (list.length) assert.match(el.homeOn(c, list, 2), /Around the house/);
});

test('the Auch line lists the folded views, a view without a title is skipped', () => {
  const plan = lockPlan({ views: [{ id: 'energy', path: 'energy', title: 'nav.energy', folded: true }, { id: 'system', path: 'system', title: 'nav.system', folded: true },
    { id: 'x', path: 'x', title: 'view.nothing_here', folded: true }, { id: 'rooms', path: 'rooms', title: 'nav.rooms', folded: false }] });
  const h = home(plan).homeAlso(rctx(lockHass('locked'), plan));
  assert.match(h, /Auch:.*>Energie<\/a><a data-a="nav" data-p="system" href="system">Haus<\/a>/);
  assert.doesNotMatch(h, /rooms|nothing/);
  assert.equal(home(lockPlan()).homeAlso(rctx(lockHass('locked'), lockPlan())), '');
});

test('wall tabs: five at most, the fifth is Mehr when views are left, sub-views and admin views never show', () => {
  const v = (id, o = {}) => ({ id, path: id, title: `view.${id}`, subview: false, adminOnly: false, folded: false, ...o });
  const six = { views: ['home', 'rooms', 'lights', 'climate', 'media', 'weather'].map(id => v(id)).concat([v('wall', { subview: true }), v('system', { adminOnly: true })]) };
  const r = js(H.homeTabs(six));
  assert.deepEqual(r.tabs.map(x => x.id), ['home', 'rooms', 'lights', 'climate']);
  assert.deepEqual(r.more.map(x => x.id), ['media', 'weather']);
  assert.deepEqual(js(H.homeTabs({ views: six.views.slice(0, 5) })).more, []);
  const plan = lockPlan({ ...six, home: lockPlan().home });
  const head = home(plan).homeHead(rctx(lockHass('locked'), plan));
  assert.deepEqual([...head.matchAll(/data-a="nav" data-p="(\w+)"/g)].map(m => m[1]), ['home', 'rooms', 'lights', 'climate']);
  assert.match(head, /<a data-a="more" href="#more">Mehr<\/a>/);
  assert.match(head, /<a class="on" data-a="nav" data-p="home" href="home" aria-current="page">Jetzt<\/a>/);
  assert.equal(home(plan).homeHead(rctx(lockHass('locked'), plan, { host: 'card', screen: 'ha' })), '');
});

test('"Mehr" opens one sheet with the views that did not fit', () => {
  const v = (id) => ({ id, path: id, title: `view.${id}`, subview: false, adminOnly: false, folded: false });
  const plan = lockPlan({ views: ['home', 'rooms', 'lights', 'climate', 'media', 'weather'].map(v) }), el = home(plan, { t: (k) => H.t(k, undefined, 'de') });
  H.JETZT_ACTIONS.more.call(el);
  assert.equal(el.opened.title, 'Mehr');
  assert.match(el.opened.html, /data-p="media" href="media">Musik<.*data-p="weather" href="weather">Wetter</);
});

test('outdoor temperature: median of the plan readings, else the weather entity', () => {
  const plan = lockPlan({ home: { ...lockPlan().home, weather: 'weather.w', outdoor: [{ entity: 'sensor.a', attr: null }, { entity: 'sensor.b', attr: null }, { entity: 'sensor.c', attr: null }] } });
  const st = (id, state, attributes = {}) => [id, { entity_id: id, state, attributes }];
  const hass = { states: Object.fromEntries([st('sensor.a', '10'), st('sensor.b', '14'), st('sensor.c', '12'), st('weather.w', 'sunny', { temperature: 30 })]), entities: {} };
  assert.equal(home(plan).homeOutdoor(rctx(hass, plan)), 12);
  const none = { ...plan, home: { ...plan.home, outdoor: [] } };
  assert.equal(home(none).homeOutdoor(rctx(hass, none)), 30);
  assert.equal(H.homeReading(hass, { entity: 'sensor.zz', attr: null }), null);
});

test('masthead: clock block with the weather sentence and the household sentence', () => {
  const hass = world('family'), plan = planOf(hass), el = home(plan, { clockBlock: (now, inner) => `<section class="clock">${inner}</section>` });
  const h = el.homeMasthead(rctx(hass, plan));
  assert.match(h, /<div class="wx"><div class="t" data-tw>/);
  assert.doesNotMatch(h, /undefined|\{/);
});

test('lead: rows below the first entry follow the fill, night leaves the lead to the night view', () => {
  const plan = lockPlan({ home: { ...lockPlan().home, calendars: [{ entity: 'calendar.x' }] } });
  const seen = [];
  const el = home(plan, { agendaToday() { seen.push(this.agendaRows()); return '<section class="agenda"></section>'; } });
  assert.match(el.homeLead(rctx(lockHass('locked'), plan), 1), /agenda/);
  assert.match(el.homeLead(rctx(lockHass('locked'), plan), 0), /agenda/);
  assert.deepEqual(seen, [1, 0]);
  assert.equal(el.homeRows, null, 'the fill result does not leak into the v1 view');
  assert.equal(el.homeLead(rctx(lockHass('locked'), plan, { phase: 'night' }), 3), '');
});

test('lead: without a calendar the next hours stand in', () => {
  const plan = lockPlan();
  assert.equal(home(plan, { hoursOnly: () => '<section class="agenda hrs"></section>' }).homeLead(rctx(lockHass('locked'), plan), 3), '<section class="agenda hrs"></section>');
});

test('energy: the plan energy wins over the v1 config, and a card without a plan keeps the v1 source', () => {
  const e = { home: 'sensor.h', solar: [], batteries: [] };
  assert.equal(home({ home: { energy: e } }).homeEnergy(), e);
  const v1 = Object.assign(Object.create(null), H.HomeView, { _cfg: { energy: { v1: true } } });
  assert.deepEqual(js(v1.homeEnergy()), { v1: true });
});

// the five ratios of the screen matrix plus the 1080p TV: what stays follows the rank order and the must blocks never go
const RATIOS = [[1280, 800], [1424, 800], [1280, 960], [800, 1280], [768, 1024], [1920, 1080]];
const HAVE = { attn: true, lead: true, keys: 12, on: 6, also: true, foot: true };
test('fill: masthead, attention and the first key row always stay, nothing overflows at the five ratios', () => {
  const hass = world('family'), plan = planOf(hass), el = home(plan);
  for (const [w, h] of RATIOS) {
    const c = rctx(hass, plan, { w, h });
    const fit = el.homeFit(c, HAVE);
    assert.equal(fit.overflow, false, `${w}x${h}`);
    assert.ok(fit.keyRows >= 1, `${w}x${h}`);
    assert.ok(fit.lead != null, `${w}x${h} lead stays`);
  }
});

test('fill: a lower block is never shown while a higher one is cut', () => {
  const hass = world('family'), plan = planOf(hass), el = home(plan);
  for (const [w, h] of [...RATIOS, [1280, 500], [800, 700], [1024, 480], [600, 400]]) {
    const fit = el.homeFit(rctx(hass, plan, { w, h }), HAVE);
    const order = [fit.lead != null, fit.keyRows === 2, fit.on > 0, fit.also, fit.foot];   // rank 3, 4, 5, 6, 9
    const firstCut = order.indexOf(false);
    if (firstCut >= 0) assert.ok(order.slice(firstCut).every(x => !x), `${w}x${h}: ${order}`);
  }
});

test('fill: a card host takes its height from the content and shows everything', () => {
  const hass = world('family'), plan = planOf(hass), el = home(plan);
  const fit = el.homeFit(rctx(hass, plan, { w: 400, h: null, host: 'card', screen: 'ha' }), HAVE);
  assert.deepEqual(js(fit), { lead: 3, keyRows: 2, on: 3, also: true, foot: true, overflow: false });
});

test('fill: a short wall drops the lower ranks first, a taller one keeps them', () => {
  const hass = world('family'), plan = planOf(hass), el = home(plan);
  const HAVE_FEW = { ...HAVE, keys: 6, on: 2 };            // one key row at 1920 wide, two areas on
  const short = el.homeFit(rctx(hass, plan, { w: 1280, h: 560 }), HAVE_FEW), tall = el.homeFit(rctx(hass, plan, { w: 1920, h: 1080 }), HAVE_FEW);
  assert.equal(short.foot, false);
  assert.equal(tall.foot, true);
  assert.ok(tall.on >= short.on);
});

test('regions: every demo household renders without undefined, throws or empty must blocks', () => {
  for (const id of HOUSES) {
    const hass = world(id), plan = planOf(hass), el = home(plan);
    for (const phase of ['morning', 'evening', 'night']) {
      const r = el.homeRegions(rctx(hass, plan, { phase }));
      for (const [k, html] of Object.entries(r)) assert.ok(!/undefined|\[object|NaN/.test(html), `${id} ${phase} ${k}`);
      assert.match(r.masthead, /class="clock"/, `${id} ${phase}`);
      if (phase === 'night') assert.equal(r.lead, '');
    }
  }
});

test('strings: the nav namespace is complete in both languages and free of dashes', () => {
  assert.deepEqual(js(H.missingKeys('en')), []);
  for (const lng of ['de', 'en']) for (const k of ['nav.also', 'nav.more', 'nav.on_now', 'nav.rooms', 'nav.lights', 'nav.climate', 'nav.security', 'nav.energy', 'nav.agenda', 'nav.system']) {
    const v = H.STRINGS[lng][k];
    assert.ok(typeof v === 'string' && v && !/[—–]/.test(v), `${lng} ${k}`);
  }
  for (const w of Object.values(H.HOME_TAB_WORD)) assert.ok(H.STRINGS.de[w], w);
});

test('pages.css: the three wall arrangements are grids of fr tracks, no media queries and no px positions', () => {
  const css = readFileSync(new URL('../card/pages.css', import.meta.url), 'utf8');
  const from = css.indexOf('/* ---------- Home from the plan'), to = css.indexOf('/* ---------- Musik');
  const block = css.slice(from, to);
  for (const shape of ['wide', 'square', 'tall']) assert.match(block, new RegExp(`\\[data-shape=${shape}\\] \\.home\\{grid-template-columns:`));
  assert.doesNotMatch(block, /@media/);
  assert.doesNotMatch(block, /position:\s*(absolute|fixed)/);
  assert.doesNotMatch(block.replace(/var\([^)]*\)/g, 'var()'), /grid-template-(columns|rows):[^;}]*\b\d+px/);   // a px fallback inside var() is no position
  assert.doesNotMatch(block, /\.a-(1610|169|43)/);
});


// ---------- wall fit from rendered heights, acting elements, page boxes (fixes) ----------
const HAVE_FEW = { ...HAVE, keys: 6, on: 3 };
test('fill: the masthead lines are counted, a long sentence costs the lower ranks their place', () => {
  const hass = world('family'), plan = planOf(hass), el = home(plan);
  const c = rctx(hass, plan, { w: 1280, h: 960 });
  const short = el.homeFit(c, { ...HAVE_FEW, wx: 'Mild.', mast: 'Alle sind zu Hause.' });
  const long = el.homeFit(c, { ...HAVE_FEW, wx: 'Regen bis in den Abend, danach wird es etwas kühler. '.repeat(2), mast: 'Tom ist unterwegs und die Abholung ist morgen früh.' });
  assert.equal(short.on, 2);
  assert.equal(long.on, 1);
  assert.equal(long.overflow, false);
});

test('fill: a masthead without weather and sentence needs less room than one with both', () => {
  const hass = world('family'), plan = planOf(hass), el = home(plan);
  const c = rctx(hass, plan, { w: 1024, h: 1000 });
  assert.equal(el.homeFit(c, { ...HAVE_FEW, wx: 'Mild.', mast: 'Alle sind zu Hause.' }).keyRows, 1);
  assert.equal(el.homeFit(c, { ...HAVE_FEW, wx: null, mast: '' }).keyRows, 2);
});

test('fill: a masthead taller than the screen reports the overflow instead of hiding it', () => {
  const hass = world('family'), plan = planOf(hass), el = home(plan);
  const fit = el.homeFit(rctx(hass, plan, { w: 1280, h: 560 }), { ...HAVE_FEW, wx: 'Regen bis in den Abend, danach wird es etwas kühler. '.repeat(2), mast: 'Tom ist unterwegs und die Abholung ist morgen früh.' });
  assert.equal(fit.overflow, true);
});

test('keys per row: a box too narrow for two touch boxes holds one key, a wider one at least two', () => {
  const hass = world('family'), plan = planOf(hass), el = home(plan);
  const narrow = rctx(hass, plan, { w: 136, h: 248, host: 'panel', screen: 'ha' });
  assert.equal(el.homeKeyCols(narrow), 1, 'a panel of 136 px: 72 px inside the padding');
  const wide = rctx(hass, plan, { w: 280, h: 600, host: 'panel', screen: 'ha' });
  assert.ok(el.homeKeyCols(wide) >= 2, 'two keys fit in 216 px');
  assert.equal(el.homeKeyCols(rctx(hass, plan, { w: 179, h: null, host: 'card', screen: 'ha' })), 1, 'a card at 200 % page zoom: 115 px inside the padding');
});

test('keys per row: a wall keeps 9.5 body sizes per key, a card follows the size step', () => {
  const hass = world('family'), plan = planOf(hass), el = home(plan);
  for (const [w, h] of [[1280, 800], [1024, 768], [1280, 960], [800, 1280], [1024, 1000]]) {
    const c = rctx(hass, plan, { w, h }), cols = el.homeKeyCols(c), b = c.size.body;
    const inner = c.size.shape === 'square' ? (w - 64 - b * 1.8) / 2 : w - 64;
    assert.ok(cols >= 2 && cols <= c.size.perRow[1], `${w}x${h}: ${cols}`);
    assert.ok(cols === 2 || cols * b * 9.5 <= inner + b * 0.6 + 1, `${w}x${h}: ${cols} keys of ${b * 9.5} in ${inner}`);
  }
  const card = rctx(hass, plan, { w: 390, h: null, host: 'card', screen: 'ha' });
  assert.equal(el.homeKeyCols(card), card.size.perRow[1]);
  assert.match(el.homeKeys(rctx(hass, plan, { w: 1280, h: 800 }), 1), /<div class="homekeys" style="--per-row:\d+(;--fill:\d+)?">/);
});

test('acting elements: every data-a of the Home regions sits on a button, a link with an href or a keyboard reachable role=button link', () => {
  const bad = [];
  for (const id of HOUSES) {
    const hass = world(id), plan = planOf(hass), el = home(plan);
    for (const phase of ['morning', 'evening']) for (const host of ['wall', 'card']) {
      const r = el.homeRegions(rctx(hass, plan, { phase, host, screen: host === 'wall' ? 'wall' : 'ha', h: host === 'wall' ? 800 : null }));
      for (const [k, html] of Object.entries(r)) for (const m of html.matchAll(/<(\w+)\b([^>]*\bdata-a="[^"]*"[^>]*)>/g)) {
        const [, tag, attrs] = m;
        if (!(tag === 'button' || (tag === 'a' && (/\bhref="/.test(attrs) || (/\brole="button"/.test(attrs) && /\btabindex="0"/.test(attrs)))))) bad.push(`${id} ${phase} ${host} ${k}: <${tag} ${attrs.slice(0, 60)}>`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('acting elements: agenda entries are buttons, tabs and links carry an href and the current tab says so', () => {
  const tpl = card({ events: [ev(24, 17, 'Chor'), ev(24, 18, 'Essen'), ev(25, 9, 'Zahnarzt')] });
  for (const h of [tpl.agendaToday(NOW, TMR), tpl.agendaAbend(new Date(2026, 9, 24, 19, 0), TMR)]) {
    assert.match(h, /<button type="button" class="first"/);
    assert.doesNotMatch(h, /<div class="(row|first)"/);
    assert.equal((h.match(/<button /g) || []).length, (h.match(/<\/button>/g) || []).length);
  }
  const head = card().header('jetzt');
  assert.match(head, /<a class="on" data-a="nav" data-p="jetzt" href="jetzt" aria-current="page">/);
  assert.match(head, /<a class="ic" data-a="nav" data-p="wetter" href="wetter" aria-label="Wetter">/);
});

test('links: a plain click on a tab is the card\'s action and the browser keeps its hands off, a modified click is the browser\'s', () => {
  const ran = [], self = { actions: { nav: p => ran.push(p) }, _armed: null };
  const mk = tag => ({ tagName: tag, dataset: { a: 'nav', p: 'x' }, hasAttribute: n => n === 'href' && tag === 'A' });
  const click = (el, extra = {}) => { const e = { target: { closest: () => el }, button: 0, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...extra }; H.GrafitElement.prototype._onClick.call(self, e); return e; };
  assert.equal(click(mk('A')).defaultPrevented, true);
  assert.equal(click(mk('BUTTON')).defaultPrevented, false);
  assert.deepEqual(ran, ['x', 'x'], 'the plain click on a link and on a button both run the action');
  for (const extra of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) assert.equal(click(mk('A'), extra).defaultPrevented, false);
  assert.equal(ran.length, 2, 'a modified click never runs the action');
});

test('pages.css: the Home owns the screen box, a region is a box, an outline shows on focus, the colon is text', () => {
  const css = readFileSync(new URL('../card/pages.css', import.meta.url), 'utf8');
  assert.match(css, /\.screen\.v-home\{display:block;grid-template-rows:none\}/);
  assert.match(css, /\.home > \.rg\{display:block;/);
  assert.match(css, /\.nav a:focus-visible[^{]*\.home \.homemore:focus-visible[^{]*\{\s*outline:2px solid var\(--ink\)/);
  assert.match(css, /\.digits i\{color:var\(--gr\)\}/);
  assert.doesNotMatch(css, /\.digits\{[^}]*margin:0 0 0 calc/);
  assert.match(css, /\.nav a \+ a\{margin-left:8px\}/);
  assert.match(css, /row-gap:0/);
  assert.match(css, /\.home > \.rg:not\(:empty\):not\(\[data-r=head\]\)\{margin-top:/);
});

test('pages.css: the flexible row is one track and the wide lead takes no height of its own', () => {
  const css = readFileSync(new URL('../card/pages.css', import.meta.url), 'utf8');
  assert.match(css, /\[data-shape=wide\] \.home\{[^}]*grid-template-rows:auto auto auto minmax\(0,1fr\) auto auto auto auto;[^}]*"masthead lead" "attn lead" "fill lead"/);
  assert.match(css, /\[data-shape=wide\] \.home > \[data-r=lead\]\{height:0;min-height:100%\}/);
});


// ---------- measured fit on wall and panel (the estimate is the start, the render is the judge) ----------
test('measured fit: the ladder drops the lowest rank first and ends on the must blocks', () => {
  const el = home(lockPlan());
  let f = { lead: 2, keyRows: 2, on: 2, also: true, foot: true }, steps = [];
  for (let n = el.homeStepDown(f); n; n = el.homeStepDown(f)) { f = n; steps.push(`${f.foot ? 'F' : '-'}${f.also ? 'A' : '-'}${f.on}${f.keyRows}${f.lead}`); }
  assert.deepEqual(steps, ['-A222', '--222', '--122', '--022', '--012', '--011', '--010', '--01null']);
  assert.equal(el.homeStepDown({ lead: null, keyRows: 1, on: 0, also: false, foot: false }), null);
});

test('measured fit: asked-for steps come off the estimate, a new situation starts from the estimate again, the floor is known', () => {
  const el = home(lockPlan()), est = { lead: 1, keyRows: 1, on: 1, also: false, foot: false };
  assert.deepEqual(js(el.homeCutFit(est, 'a')), est);
  assert.equal(el._cutFloor, false);
  el._homeCut = 2;
  assert.deepEqual(js(el.homeCutFit(est, 'a')), { lead: 0, keyRows: 1, on: 0, also: false, foot: false }, 'two steps: the "on" row, then one lead row');
  el._homeCut = 9;
  const floor = el.homeCutFit(est, 'a');
  assert.equal(floor.lead, null);
  assert.equal(el._cutFloor, true, 'nothing is left to drop');
  assert.deepEqual(js(el.homeCutFit(est, 'b')), est, 'other size or texts: the cut starts at zero');
  assert.equal(el._homeCut, 0);
});

test('measured fit: the Home renders again with one more step while it is cut, stops at the floor, and leaves cards and other views alone', () => {
  const mk = (over = {}) => {
    const el = home(lockPlan(), { ctx: { host: 'wall', size: { contentH: 800 } }, renders: 0, left: 3, _cutFloor: false,
      screenEl: { querySelector: s => (s === ':scope > .home' ? { querySelectorAll: () => [], toggleAttribute() {}, hasAttribute: () => false, setAttribute() {} } : null), classList: { contains: () => false }, querySelectorAll: () => [] },
      homeClipped() { return this.left > 0; }, render() { this.renders++; this.left--; if (this.renders === (this.floorAt || 99)) this._cutFloor = true; }, ...over });
    return el;
  };
  const a = mk(); a.homeSettle();
  assert.deepEqual([a.renders, a._homeCut], [3, 3], 'one step per render until nothing is cut');
  const b = mk({ left: 99, floorAt: 2 }); b.homeSettle();
  assert.equal(b.renders, 2, 'the floor ends the loop');
  const c = mk({ ctx: { host: 'card', size: { contentH: null } } }); c.homeSettle();
  assert.equal(c.renders, 0, 'a card takes its height from the content');
  const d = mk({ screenEl: { querySelector: () => null, classList: { contains: () => false }, querySelectorAll: () => [] } }); d.homeSettle();
  assert.equal(d.renders, 0, 'Musik, Wetter and Nacht are not measured here');
  const e = mk({ left: 3 }); e._settling = true; e.homeSettle();
  assert.equal(e.renders, 0, 'a render inside the loop does not start another loop');
});

test('measured fit: the measurement sees every animation at its end and leaving nodes out of the layout, then puts both back', () => {
  const anim = (t, end) => ({ currentTime: t, effect: { getComputedTiming: () => ({ endTime: end }) } });
  const arriving = anim(0, 380), looping = anim(120, Infinity), leaving = { _gone: true, style: { display: 'block' } };
  const seen = [];
  const el = home(lockPlan(), { screenEl: { getAnimations: () => [arriving, looping], querySelectorAll: () => [leaving, { style: {} }] } });
  const box = { get scrollHeight() { seen.push([arriving.currentTime, looping.currentTime, leaving.style.display]); return 500; }, clientHeight: 400 };
  assert.equal(el.homeClipped([box]), true);
  assert.deepEqual(seen, [[0, 120, 'block'], [380, 120, 'none']], 'first as it stands, then at the end state only because it was cut');
  assert.deepEqual([arriving.currentTime, looping.currentTime, leaving.style.display], [0, 120, 'block']);
  assert.equal(el.homeClipped([{ scrollHeight: 401, clientHeight: 400 }]), false, 'one pixel of rounding is no cut');
});

test('measured fit v1: energy, then controls, then the agenda go, the scenes stay as the key row', () => {
  const cfg = { calendars: ['calendar.demo_familie'], scenes: [{ entity: 'script.demo_guten_morgen', sub: 'Kaffee' }], lights: ['light.demo_stehlampe'] };
  const c = card({ cfg, events: [ev(24, 17, 'Chor')], extra: { lowerLeft: () => '<div class="lights-left"></div>', energyBlock: () => '<footer class="energy"></footer>', holidayLike: () => false,
    lightsBlock: () => '<div class="lights"></div>', size: { contentW: 1280, contentH: 800 } } });
  const at = n => { c._v1Cut = n; c._v1Sig = '1280|800|tag'; return c.viewJetzt('tag'); };
  const r0 = at(0), r1 = at(1), r2 = at(2), r3 = at(3);
  assert.ok(r0.energy && r0.controls && r0.agenda && r0.scenes);
  assert.deepEqual([!!r1.energy, !!r1.controls, !!r1.agenda, !!r1.scenes], [false, true, true, true]);
  assert.deepEqual([!!r2.energy, !!r2.controls, !!r2.agenda, !!r2.scenes], [false, false, true, true]);
  assert.deepEqual([!!r3.energy, !!r3.controls, !!r3.agenda, !!r3.scenes], [false, false, false, true]);
  assert.equal(c._cutFloor, true);
  c._v1Sig = 'other';
  c.size = { contentW: 1024, contentH: 768 };
  assert.ok(c.viewJetzt('tag').energy, 'a new size starts with everything');
  assert.equal(c._v1Cut, 0);
});

test('v1 acting elements: scenes and the light and cover keys are buttons', () => {
  const cfg = { scenes: [{ entity: 'script.demo_guten_morgen', sub: 'Kaffee' }], lights: ['light.demo_stehlampe'], cover: 'cover.demo_rollo' };
  const c = card({ cfg, states: { 'cover.demo_rollo': s('open', { current_position: 100 }), 'light.demo_stehlampe': s('on', { brightness: 128 }) },
    extra: { waiting: () => false, nameOf: (id, n) => n || id } });
  const html = c.scenes('tag') + c.lightsBlock();
  assert.doesNotMatch(html, /<div[^>]*data-a="(scene|light|rollo)"/);
  for (const a of ['scene', 'light', 'rollo']) assert.match(html, new RegExp(`<button type="button" class="[^"]*"[^>]* data-a="${a}"`));
  assert.equal((html.match(/<button /g) || []).length, (html.match(/<\/button>/g) || []).length);
});

test('pages.css: tabs, rows and scenes keep 8 px, the head wraps instead of overlapping, the v1 band follows the clock', () => {
  const css = readFileSync(new URL('../card/pages.css', import.meta.url), 'utf8');
  assert.match(css, /^\.rows > \.row \+ \.row\{margin-top:8px\}/m);
  assert.match(css, /button\.scene \+ button\.scene\{[^}]*margin-top:8px/);
  assert.match(css, /:is\(\.home,\.v-nacht\) \.slot\{flex:0 1 auto;/);
  assert.match(css, /:is\(\.home,\.v-nacht\) \.status\{[^}]*flex-wrap:wrap/);
  assert.match(css, /\.screen\[data-host=wall\]\.v-jetzt \.digits\{font-size:var\(--clock,200px\)\}/);
  assert.match(css, /\.screen:has\(> \[data-r=controls\]:empty\)\{--hc:0px\}/);
  assert.match(css, /\.screen:has\(> \[data-r=energy\]:empty\)\{--he:0px\}/);
  assert.match(css, /\.home \.wx \.t\{[^}]*line-height:1\.1/);
  assert.match(css, /\.home \.homekeys \.key\[data-a=key\] \.kn\{white-space:normal/);
  assert.match(css, /\.top > \.nav,\.top > \.nav a,\.top > \.slot\{height:71px\}/);
});

// ---------- round 2: guards 2, 3, 5, 7, 9 on the Home and the wall shell ----------
test('keys: a phase no key belongs to shows all keys, so a plan with keys never renders without a key row', () => {
  const plan = lockPlan({ home: { ...lockPlan().home, keys: [{ entity: 'scene.a', phases: ['evening'] }, { entity: 'scene.b', phases: ['morning'] }] } });
  const hass = { states: { 'scene.a': { entity_id: 'scene.a', state: 'x', attributes: {} }, 'scene.b': { entity_id: 'scene.b', state: 'x', attributes: {} } }, entities: {} };
  assert.deepEqual(js(home(plan).homeKeyRefs(rctx(hass, plan, { phase: 'day' })).map(k => k.entity)), ['scene.a', 'scene.b']);
  assert.deepEqual(js(home(plan).homeKeyRefs(rctx(hass, plan, { phase: 'evening' })).map(k => k.entity)), ['scene.a']);
});

test('wall: a house with nothing to say still has a sentence under the clock and a status line', () => {
  const plan = lockPlan(), el = home(plan), hass = lockHass('locked');
  const parts = el.homeMastParts(rctx(hass, plan, { phase: 'day' }));
  assert.equal(parts.mast, 'Guten Tag.');
  assert.match(el.homeMasthead(rctx(hass, plan, { phase: 'day' })), /<p class="mast">Guten Tag\.<\/p>/);
  assert.equal(el.homeMastParts(rctx(hass, plan, { phase: 'morning', lng: 'en' })).mast, 'Good morning.');
  const m = el.homeHeadModel(rctx(hass, plan));
  assert.deepEqual(js(m.status), [{ k: 'dc', cap: 'Heute', val: 'Dienstag' }]);
  assert.match(el.homeHead(rctx(hass, plan)), /<span class="cap" data-k="dc">Heute<\/span><b data-tw>Dienstag<\/b>/);
});

test('wall: the greeting and the weekday give way to the weather, the readings and the cards', () => {
  const plan = lockPlan({ home: { ...lockPlan().home, weather: 'weather.x', indoor: { entity: 'sensor.in' } } });
  const hass = { states: { 'sensor.in': { entity_id: 'sensor.in', state: '21', attributes: {} } }, entities: {} };
  const el = home(plan);
  assert.equal(el.homeMastParts(rctx(hass, plan)).mast, '');
  assert.deepEqual(js(el.homeHeadModel(rctx(hass, plan)).status.map(x => x.k)), ['ic']);
  assert.equal(el.homeMastParts(rctx(lockHass('locked'), lockPlan(), { host: 'card', w: 380, h: 0 })).mast, '', 'a card keeps its masthead as it was');
});

test('strings: the greeting words exist in both languages', () => {
  for (const lng of ['de', 'en']) for (const p of ['morning', 'day', 'evening', 'night']) assert.ok(H.STRINGS[lng][`nav.greet_${p}`], `${lng} ${p}`);
  assert.deepEqual(js(H.missingKeys('de')), []);
  assert.deepEqual(js(H.missingKeys('en')), []);
});

test('the volume link of the now playing block is a link, not a bare span', () => {
  const musik = readFileSync(new URL('../card/src/30-musik.js', import.meta.url), 'utf8');
  assert.match(musik, /<a data-a="nav" data-p="musik" href="musik">\$\{this\.tt\('media\.volume'\)\}<\/a>/);
  assert.doesNotMatch(musik, /<span data-a="nav"/);
});

test('pages.css round 2: a card never clips, glyphs and the colon keep 3:1, narrow columns wrap instead of scrolling', () => {
  const css = readFileSync(new URL('../card/pages.css', import.meta.url), 'utf8');
  assert.match(css, /\.screen\[data-host=card\] \.home :is\(\.tx,\.attn[^{]*\)\{white-space:normal;overflow:visible;text-overflow:clip/);
  assert.match(css, /\.screen\[data-host=card\] \.home :is\(\.attn,\.first \.tt\)\{display:block;-webkit-line-clamp:unset\}/);
  assert.match(css, /\.scene > \.chev\{fill:var\(--gr\)\}/);
  assert.match(css, /\.sw \.led:not\(\.on\)\{border-color:var\(--gr\)\}/);
  assert.match(css, /\.nav \.wi\.nv \.cb\{fill:none\}/);
  assert.match(css, /@keyframes colon-soft\{50%\{opacity:\.7\}\}/);
  assert.match(css, /\.screen\.v-jetzt\[data-w=xs\] \.nav\{flex-wrap:wrap/);
  assert.match(css, /\.home \.date\{[^}]*flex-wrap:wrap/);
  assert.match(css, /minmax\(min\(100%,calc\(var\(--body,16px\) \* 11\)\),1fr\)/);
  assert.match(css, /@container \(max-width:150px\)\{[^@]*?\.f-compact \.kn\{grid-area:4\/1\/5\/5\}/);
  assert.match(css, /\.np \.next > a\[data-a\]\{color:inherit/);
  assert.match(css, /\.screen\[data-host=card\] \.home :is\(\.first p,\.row small\)\{flex-wrap:wrap/);
  assert.match(css, /\.screen\.v-nacht\{grid-template-rows:auto 420px minmax\(0,1fr\)\}/);
});


// ---------- micro form, agenda captions, numbers ----------
test('a calendar named like the entry or its own heading is not repeated; a line never starts with a dangling dot', () => {
  assert.equal(H.sameName('Werktage', 'Werktage'), true);
  assert.equal(H.sameName('Werktage Kalender', 'werktage'), true);
  assert.equal(H.sameName('Familie', 'Elternabend'), false);
  const e = { title: 'Werktage', srcName: 'Werktage', src: 'filled', allDay: true, sub: 'Feiertag' }, v = { lng: 'de' };
  const line = H.subLine(v, e);
  assert.doesNotMatch(line, /Werktage/);
  assert.doesNotMatch(line, /^<span class="tx"> ?·|· ?<\/span>/);
  assert.doesNotMatch(H.srcCap(e), /class="cap"/);
  assert.match(H.subLine(v, { ...e, title: 'Müll' }), /Werktage<\/span> · <span class="sg">/);
});

test('the micro date reads "Di 24." and the masthead figure uses the real minus', () => {
  const d = new Date(2026, 10, 24, 12, 0);
  assert.equal(H.dateShort({ lng: 'de' }, d), 'Di 24.');
  assert.match(H.dateShort({ lng: 'en' }, d), /^(Tue 24|24 Tue)$/);
  assert.equal(H.wholeDeg(-1.2), '\u22121');
  assert.equal(H.wholeDeg(8.4), '8');
});

test('numbers keep their unit and the last word of a description keeps its neighbour', () => {
  assert.equal(H.glue('Rollos halb zu. Lampe auf 67 %. Zwei Lichter an.'), 'Rollos halb zu. Lampe auf 67\u202F%. Zwei Lichter\u00A0an.');
  assert.equal(H.t('agenda.minutes', { n: 109 }, 'de'), '109\u00A0Min');
  assert.equal(H.t('agenda.minutes', { n: 5 }, 'en'), '5\u00A0min');
});

test('the count of an agenda head splits into number and word', () => {
  assert.equal(H.capEnd('2 Termine'), '<span class="cap cnt">2<span class="cw"> Termine</span></span>');
});

test('pages.css: the Home card forms by container width, no overflow-wrap:anywhere anywhere', () => {
  const css = readFileSync(new URL('../card/pages.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /overflow-wrap:\s*anywhere/);
  assert.match(css, /\.screen:has\(> \.home\)\{container:home\/inline-size\}/);
  assert.match(css, /@container home \(max-width:140px\)/);
  assert.match(css, /@container home \(max-width:259px\)/);
  assert.match(css, /@container home \(min-width:760px\)\{[^@]*minmax\(320px,1fr\)/);
  assert.match(css, /@container home \(min-width:1040px\)\{[^@]*repeat\(auto-fill,minmax\(220px,1fr\)\)/);
  assert.match(css, /\.home \.also a\{[^}]*min-height:48px/);
});

// ---------- wall and panel head, tall wall, micro rank order ----------
const pagesCss = () => readFileSync(new URL('../card/pages.css', import.meta.url), 'utf8');
const block = (css, head) => { const i = css.indexOf(head); assert.ok(i >= 0, head); let d = 0, j = css.indexOf('{', i); const from = j; for (; j < css.length; j++) { if (css[j] === '{') d++; else if (css[j] === '}' && --d === 0) break; } return css.slice(from, j + 1); };

test('micro form: the masthead and the agenda are never cut while keys stay whole (guard 7), they take the lines they need', () => {
  const micro = block(pagesCss(), '@container home (max-width:140px)');
  assert.doesNotMatch(micro, /\.wx p\{[^}]*text-overflow:ellipsis/, 'the weather sentence wraps, an ellipsis is a cut rank 1 block');
  assert.doesNotMatch(micro, /\.row b\{[^}]*line-clamp/, 'a clamped agenda title is a cut one');
  assert.match(micro, /\.wx\{[^}]*grid-template-columns:minmax\(0,1fr\)/);
  assert.match(micro, /\.agenda \.head > \.cap\{[^}]*font-size:12px[^}]*line-height:1\.25/);
  assert.match(micro, /\.agenda \.head > \.cap:first-child::after\{display:none\}/);
});

test('wall head: the tab row scrolls and snaps with a fade at the edge that has more, the status pairs start on the content edge', () => {
  const css = pagesCss();
  assert.match(css, /:is\(\.home,\.v-nacht\) > \[data-r=head\] \.nav\{[^}]*overflow-x:auto[^}]*scroll-snap-type:x proximity/);
  assert.match(css, /:is\(\.home,\.v-nacht\) > \[data-r=head\] \.nav\{[^}]*mask-image:linear-gradient\(to right,transparent,#000 var\(--nav-l\)/);
  assert.match(css, /:is\(\.home,\.v-nacht\) > \[data-r=head\] \.nav a\{flex:none;scroll-snap-align:start\}/);
  assert.doesNotMatch(css, /nav-fade/);
  assert.match(css, /\.home > \[data-r=head\] \.slot\{margin-left:0;padding-left:0\}/);
});

test('wall and panel: keys follow content on a tall screen, 16 px gutter under the divider, 14 px key names, KW and weather on their baselines', () => {
  const css = pagesCss();
  const tall = block(css, '.screen:is([data-host=wall],[data-host=panel])[data-shape=tall] .home{');
  assert.match(tall, /grid-template-rows:none;align-content:start/);
  assert.doesNotMatch(tall, /1fr\)\s+auto/, 'no fr row between the alert and the keys');
  assert.match(css, /\[data-shape=tall\] \.home > \[data-r=lead\]\{display:block;overflow:visible\}/);
  assert.match(css, /\.home \.agenda\{padding-left:calc\(var\(--body,16px\) \* 1\.2\);border-left:1px solid var\(--line\);margin-bottom:16px\}/);
  assert.match(css, /\[data-host=panel\]\) \.home \.homekeys \.key\[data-a=key\] \.kn\{font-size:max\(14px,1em\)\}/);
  assert.match(css, /\.home \.date\{[^}]*row-gap:calc\(var\(--body,16px\) \* \.3\)/);
  assert.match(css, /\.home \.wx\{[^}]*align-items:baseline/);
  assert.doesNotMatch(css, /\.homemore\{[^}]*dashed/, 'dashed means offline only');
});

// ---------- Auch row, head edges, section gap, keys at content height ----------
test('Auch row: one baseline, a 4 px disc with the same room on both sides, 8 px between the boxes', () => {
  const css = pagesCss();
  assert.match(css, /\.home \.also,\.screen\[data-host=card\] \.home \.also\{[^}]*align-items:baseline;gap:0 8px;/);
  assert.match(css, /\.home \.also \.cap\{[^}]*line-height:48px\}/, 'the label line box is the links line box, so the baselines meet');
  assert.match(css, /\.home \.also a\{[^}]*min-width:48px;min-height:48px;line-height:48px;padding:0\}/, 'no side padding: it would unbalance the room around the dot');
  const dot = /\.home \.also a \+ a::before\{([^}]*)\}/.exec(block(css, '@container home (min-width:150px)'));
  assert.ok(dot, 'the separator');
  assert.match(dot[1], /width:4px;height:4px;margin-right:8px;border-radius:50%;vertical-align:middle/);
  assert.doesNotMatch(dot[1], /content:"\\00b7"/, 'the glyph sat on the baseline, the disc is centred on the x-height');
});

test('the week caption ends where the head count does, the section heads have one gap above', () => {
  const css = pagesCss();
  assert.match(css, /\.home \.date\{padding-right:0\}/);
  assert.match(css, /\.home > \.rg\[data-r=on\]:not\(:empty\)\{margin-top:calc\(var\(--body,16px\) \* 1\.8\)\}/);
  assert.match(css, /\.home > \.rg\[data-r=also\]:not\(:empty\)\{margin-top:8px\}/);
});

test('keys keep their content height: the region and its rows never take spare height of a card box', () => {
  const css = pagesCss();
  assert.match(css, /\.home \.homekeys\{align-content:start;grid-auto-rows:auto\}/);
  assert.match(css, /\.home > \[data-r=keys\]\{align-self:start\}/);
  assert.match(css, /\.screen\[data-host=card\] \.home \.homekeys \.key\[data-a=key\],\.frame\[data-fixed\] \.home \.homekeys \.key\[data-a=key\]\{min-block-size:48px\}/);
});

test('the detail close button is a key: same radius, edge and press shadow, never a pill', () => {
  const css = readFileSync(new URL('../card/pages.css', import.meta.url), 'utf8');
  const rule = css.match(/\.sheet \.sh-btn\{[^}]*\}/)[0];
  assert.match(rule, /border-bottom:3px solid var\(--edge\)/);
  assert.match(rule, /border-radius:10px/);
  assert.doesNotMatch(rule, /999px/);
  assert.match(css, /\.sheet \.sh-btn:active\{border-bottom-width:1px/);
});

test('a clipped description ends in one ellipsis, never after a full stop or comma', () => {
  const full = 'Vorschlag von Haustechnik (Frau Muster, 04164 9099-4372). Dauer ca. 4 Stunden. Bitte Zugang freihalten.';
  const cut = api.clipText(full, t => t.length <= 80);
  assert.equal(cut, 'Vorschlag von Haustechnik (Frau Muster, 04164 9099-4372). Dauer ca. 4 Stunden…');
  assert.equal(api.clipText('Eins, zwei, drei vier', t => t.length <= 12), 'Eins, zwei…');
  assert.equal(api.clipText(full, () => true), full);                 // what fits stays as it is
  assert.equal(api.clipText('Langwort Langwort', () => false), '…');  // nothing fits: the bare ellipsis
});

test('the two-line clamp of the Home card belongs to the agenda, the "Jetzt an" rows wrap whole (rank 5 is never cut at 170 px)', () => {
  const css = pagesCss();
  assert.match(css, /\.screen\[data-host=card\] \.home \.agenda :is\(\.row small,\.first p\) \.tx\{display:-webkit-box;-webkit-line-clamp:2/);
  assert.doesNotMatch(css, /\.screen\[data-host=card\] \.home :is\(\.row small,\.first p\) \.tx\{display:-webkit-box/);
});

test('a row of state-less keys takes the row form together, a name that needs more than two lines takes key columns off down to one, a state word keeps the tiles', () => {
  const css = pagesCss();
  assert.match(css, /\.home \.homekeys \.key\[data-a=key\]\[data-row\] \.kn\{grid-area:1\/2\/-1\/5/);
  assert.match(css, /\.home \.homekeys \.key\[data-a=key\]:only-child\{grid-column:1\/-1\}/);
  assert.doesNotMatch(css, /--fill[,);]/);
  const key = (state, lines) => {
    const attrs = new Set(), kn = { scrollHeight: 14 * lines };
    return { attrs, toggleAttribute: (a, on) => (on ? attrs.add(a) : attrs.delete(a)), hasAttribute: a => attrs.has(a),
      querySelector: q => (q === '.ks' ? { textContent: state } : /data-(hy|bw)/.test(q) ? null : kn), kn };   // no name carries a word break mark here
  };
  // fewer columns make the names whole: the mock has the long name drop to two lines at `fixAt` columns or fewer
  const run = (keys, fixAt, cols = 2, host = 'wall') => {
    const set = {}, g = { style: { setProperty: (p, v) => { set[p] = v; if (p === '--per-row' && v <= fixAt) keys.forEach(k => { k.kn.scrollHeight = 28; }); }, removeProperty: p => { delete set[p]; } },
      querySelector: () => null, querySelectorAll: () => keys, removeAttribute: () => {}, setAttribute: () => {} };
    const el = { querySelectorAll: () => [g] };
    vm.runInNewContext(`${src}\nfitWords = () => {};\nJetzt.homeRowKeys.call({ ctx: { host: '${host}' }, homeKeyCols: () => ${cols} }, el)`, { getComputedStyle: () => ({ lineHeight: '14px' }), el, document: {}, window: {}, console, setTimeout: () => 0, clearTimeout: () => {} });
    return { row: keys.map(k => k.attrs.has('data-row')), per: set['--per-row'] ?? null };
  };
  assert.deepEqual(run([key('', 1), key('', 2)], 0), { row: [true, true], per: 2 });
  assert.deepEqual(run([key('', 1), key('', 3)], 1), { row: [true, true], per: 1 });
  assert.deepEqual(run([key('', 1), key('', 3)], 0), { row: [false, false], per: 1 });
  assert.deepEqual(run([key('', 1), key('Aus', 1)], 0), { row: [false, false], per: 2 });
  // three columns, the names fit two: three keys in two columns, the lone last one keeps its column width
  assert.deepEqual(run([key('', 1), key('', 3), key('', 1)], 2, 3), { row: [true, true, true], per: 2 });
  // a card keeps one try: straight to one column, the tile form only if one column does not fit either
  assert.deepEqual(run([key('', 1), key('', 3)], 1, 3, 'card'), { row: [true, true], per: 1 });
  assert.deepEqual(run([key('', 1), key('', 3)], 2, 3, 'card'), { row: [true, true], per: 1 });
  assert.deepEqual(run([key('', 1), key('', 3)], 0, 3, 'card'), { row: [false, false], per: 1 });
  assert.deepEqual(run([key('', 1), key('', 2)], 0, 3, 'card'), { row: [true, true], per: 3 });
});

test('measured fit: a cut agenda at its smallest first unstacks the phone hero, and only then is dropped', () => {
  const attrs = new Set(), cuts = new Map();
  const homeEl = { querySelectorAll: () => [], toggleAttribute: (n, on) => { on ? attrs.add(n) : attrs.delete(n); }, hasAttribute: n => attrs.has(n), setAttribute: n => attrs.add(n) };
  const el = home(lockPlan(), { ctx: { host: 'wall', size: { contentH: 800 } }, renders: 0, _cutFloor: false, _homeSig: 's', _homeCuts: cuts, _homeTop: true, _homeFit: { lead: 0 },
    screenEl: { querySelector: s => (s === ':scope > .home' ? homeEl : null), classList: { contains: () => false }, querySelectorAll: () => [] },
    homeClipped() { return !attrs.has('data-flat'); }, render() { this.renders++; } });
  el.homeSettle();
  assert.deepEqual([attrs.has('data-flat'), el.renders], [true, 0], 'unstacked, nothing dropped');
  assert.equal(cuts.get('f|s'), 1, 'remembered for the situation');
});

// ---------- the people clause of the masthead opens the people sheet ----------
test('masthead: the people clause is the one link, the paragraph reads like the sentence, plain text on e-ink', () => {
  const hass = world('family'), plan = planOf(hass), el = home(plan);
  const text = h => h.match(/<p class="mast">(.*?)<\/p>/)[1].replace(/<[^>]*>/g, '').replace(/&#39;/g, "'");
  for (const lng of ['de', 'en']) {
    const ctx = rctx(hass, plan, { lng, phase: 'day' }), parts = el.homeMastParts(ctx), html = el.homeMasthead(ctx);
    assert.ok(parts.mastPeople, 'the family has a people clause');
    assert.equal((html.match(/<a class="mast-pp" data-a="people" role="button" tabindex="0" aria-haspopup="dialog">/g) || []).length, 1);
    assert.equal(html.match(/<a class="mast-pp"[^>]*>(.*?)<\/a>/)[1], parts.mastPeople);
    assert.equal(text(html), parts.mast);
    const ink = el.homeMasthead(rctx(hass, plan, { lng, phase: 'day', screen: 'eink' }));
    assert.ok(!ink.includes('data-a="people"') && !ink.includes('mast-pp'));
    assert.equal(text(ink), parts.mast);
  }
});

test('masthead: the greeting and parts without a people clause stay plain text', () => {
  const plan = lockPlan(), el = home(plan), hass = lockHass('locked');
  assert.match(el.homeMasthead(rctx(hass, plan, { phase: 'day' })), /<p class="mast">Guten Tag\.<\/p>/);
  const parts = el.homeMastParts(rctx(hass, plan, { phase: 'day' }));
  assert.equal(parts.mastPeople, '');
  const fam = world('family'), fp = planOf(fam), fe = home(fp), ctx = rctx(fam, fp);
  assert.match(fe.homeMasthead(ctx, { o: 5, wx: null, mast: 'Plain & simple.' }), /<p class="mast">Plain &amp; simple\.<\/p>/);
});

test('masthead: fewer than two known persons have no people clause', () => {
  const hass = world('family');
  hass.states['person.mika'] = { ...hass.states['person.mika'], state: 'unavailable' };
  hass.states['person.tom'] = { ...hass.states['person.tom'], state: 'unknown' };
  const plan = planOf(world('family')), el = home(plan), ctx = rctx(hass, plan, { phase: 'day' });
  assert.equal(el.homeMastParts(ctx).mastPeople, '');
  assert.ok(!el.homeMasthead(ctx).includes('data-a="people"'));
});
