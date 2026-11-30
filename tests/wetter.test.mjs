// Wetter tab: warning parsing, time words, summary, hints, chart geometry, week columns, the empty state.
// Times are local Europe/Berlin on purpose: 25.10.2026 is the switch back from summer time (2 Uhr twice).
// Run: node --test tests/wetter.test.mjs
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import { stringsFiles } from './lib/load.mjs';
import strict from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// objects built inside the vm context have another prototype: compare their JSON
const assert = { ...strict, deepEqual: (a, b) => strict.equal(JSON.stringify(a), JSON.stringify(b)) };

const src = ['00-util', '02-config', '03-migrate', '03-i18n', ...stringsFiles(), '05-motion', '10-data', '20-jetzt', '47-wetter'].map(n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8')).join('\n');
const api = vm.runInNewContext(`${src}\n({ normalizeConfig, Data, Jetzt, Wetter, WeatherView, wtGeo, WT_G, SENT, wtValue, wtMain, wtSpan, wtInstr, wtParseWarnings, wtPath, wtBar, wtAxis, wtTitle, wtX, WT_N, wtNb, wtSun, wtBars })`,
  { document: {}, window: {}, console, setTimeout: () => 0, clearTimeout: () => {} });

const NOW = new Date(2026, 9, 24, 19, 20);          // Saturday evening, summer time still on
const T0 = new Date(2026, 9, 24, 19, 0).getTime();  // the current hour
const HOUR = 36e5;
const SUN = { state: 'below_horizon', attributes: { next_rising: '2026-10-25T06:05:37+00:00', next_setting: '2026-10-25T16:11:03+00:00' } };
const s = (state, attributes = {}) => ({ state, attributes });
const hour = (i, o = {}) => ({ datetime: new Date(T0 + i * HOUR).toISOString(), condition: 'cloudy', temperature: 14, humidity: 60, precipitation: 0, precipitation_probability: 0,
  pressure: 1010, uv_index: 0, wind_bearing: 230, wind_speed: 12, wind_gust_speed: 20, ...o });
// 168 calm hours; `over` maps hour index to overrides
const hourly = (over = {}) => Array.from({ length: 168 }, (_, i) => hour(i, over[i]));
const daily = (o = {}) => Array.from({ length: 8 }, (_, k) => ({ datetime: new Date(2026, 9, 24 + k).toISOString(), condition: 'cloudy', temperature: 12 + k, templow: 5 + k, precipitation: 0, precipitation_probability: 10, wind_gust_speed: 30, ...(o[k] || {}) }));
const warn = (n, w) => ({ [`warning_${n}_name`]: w.name, [`warning_${n}_level`]: w.level, [`warning_${n}_start`]: w.start, [`warning_${n}_end`]: w.end, [`warning_${n}_parameters`]: w.params || {},
  [`warning_${n}_description`]: w.text || '', [`warning_${n}_instruction`]: w.instruction || '' });
const dwd = (...ws) => s(String(ws.length), { warning_count: ws.length, ...Object.assign({}, ...ws.map((w, i) => warn(i + 1, w))) });
const STORM = { name: 'STURMBÖEN', level: 3, start: '2026-10-25T00:00:00+00:00', end: '2026-10-25T06:00:00+00:00', params: { Windrichtung: 'west', 'Böen': '55-70 [km/h]', 'Exponierte Böen': '~75 [km/h]' } };

const CFG = { weather: 'weather.demo_kueste', temperature_outside: ['sensor.demo_aussen'], warnings: { current: 'sensor.demo_warnung_aktuell', advance: 'sensor.demo_warnung_vorab' } };
const card = ({ fc = { hourly: hourly(), daily: daily() }, states = {}, extra = {} } = {}) => {
  const all = { 'sun.sun': SUN, 'weather.demo_kueste': s('cloudy', { visibility: 20, wind_speed: 12, wind_gust_speed: 20, wind_bearing: 230, humidity: 60, pressure: 1010 }), ...states };
  return Object.assign(Object.create(null), api.Data, api.Wetter, {
    statusItems: api.Jetzt.statusItems,
    _cfg: api.normalizeConfig(CFG), fc, st: id => all[id], sv(id) { return all[id] ? all[id].state : undefined; }, on(id) { return this.sv(id) === 'on'; },
    confirm(o) { this.last = o; }, invalidate() {}, ...extra,
  });
};

const sp = s => String(s).replace(/\u00A0/g, ' ');   // the summary binds numbers to their nouns (U+00A0); compare words

test('warning parameters read as German ranges, the first real parameter names the warning', () => {
  assert.deepEqual(api.wtValue('55-70 [km/h]'), { text: '55 bis 70 km/h', top: 'bis 70 km/h' });
  assert.equal(api.wtValue('<60 [km/h]').text, 'bis 60 km/h');
  assert.equal(api.wtValue('~75 [km/h]').text, 'um 75 km/h');
  assert.equal(api.wtMain(STORM.params).text, 'Böen 55 bis 70 km/h');
  assert.equal(api.wtMain({ Windrichtung: 'west', 'Exponierte Böen': '~75 [km/h]' }), null);
  assert.equal(api.wtMain({ Niederschlag: '20-30 [mm]' }).text, 'Niederschlag 20 bis 30 mm');
  assert.equal(api.wtTitle('STURMBÖEN'), 'Sturmböen');
  assert.deepEqual(api.wtInstr('Hinweis auf: \n · lose Dinge\n\nHandlungsempfehlungen: \n · sichern\n · z.B. Zelte'), { notes: ['lose Dinge'], todo: ['sichern', 'z.B. Zelte'] });
});

test('both DWD sensors merge, ended warnings go, duplicates fold, the rest sorts by start', () => {
  const later = { name: 'FROST', level: 1, start: '2026-10-26T01:00:00+00:00', end: '2026-10-26T06:00:00+00:00' };
  const ended = { name: 'NEBEL', level: 1, start: '2026-10-24T10:00:00+00:00', end: '2026-10-24T16:00:00+00:00' };
  const w = api.wtParseWarnings([dwd(later, ended), dwd(STORM, later), s('unavailable'), undefined], NOW);
  assert.deepEqual(w.map(x => x.name), ['STURMBÖEN', 'FROST']);
  assert.equal(w[0].title, 'Sturmböen');
  assert.equal(w[0].level, 3);
  assert.equal(w[0].main.text, 'Böen 55 bis 70 km/h');
  assert.equal(w[0].wind, true);
  assert.equal(w[1].wind, false);
  // the same name at another start is a different warning
  assert.equal(api.wtParseWarnings([dwd(STORM, { ...STORM, start: '2026-10-25T12:00:00+00:00', end: '2026-10-25T14:00:00+00:00' })], NOW).length, 2);
});

test('span words: Heute Nacht, the DST night, days, the cross-day span, running warnings and minutes', () => {
  const at = (d, h, m = 0) => new Date(2026, 9, d, h, m);
  assert.equal(api.wtSpan(at(24, 22), at(25, 7), NOW).text, 'Heute Nacht 22 bis 7 Uhr');
  assert.equal(api.wtSpan(at(25, 0), at(25, 7), NOW).text, 'Heute Nacht 0 bis 7 Uhr');
  assert.equal(api.wtSpan(at(25, 0), at(25, 7), NOW).day, 'Heute Nacht');
  // 2 Uhr summer time to 7 Uhr winter time: the labels are local hours
  const dst = api.wtParseWarnings([dwd(STORM)], NOW)[0];
  assert.equal(dst.span.text, 'Heute Nacht 2 bis 7 Uhr');
  const noon = new Date(2026, 9, 24, 11, 0);
  assert.equal(api.wtSpan(at(24, 15), at(24, 19), noon).text, 'Heute 15 bis 19 Uhr');
  assert.equal(api.wtSpan(at(25, 7), at(25, 19), noon).text, 'Morgen 7 bis 19 Uhr');
  assert.equal(api.wtSpan(at(26, 7), at(26, 19), noon).text, 'Mo 7 bis 19 Uhr');
  assert.equal(api.wtSpan(at(24, 14), at(25, 9), noon).text, 'Heute 14 bis morgen 9 Uhr');
  assert.equal(api.wtSpan(at(25, 1), at(25, 7), at(25, 3)).text, 'Bis 7 Uhr');
  assert.equal(api.wtSpan(at(25, 7, 30), at(25, 19), noon).text, 'Morgen 7:30 bis 19 Uhr');
  // a day span starting at 6 is not night
  assert.equal(api.wtSpan(at(25, 6), at(25, 18), NOW).text, 'Morgen 6 bis 18 Uhr');
});

test('the 24 hour window starts at the current hour and has 25 points', () => {
  const w = card().win24(NOW);
  assert.equal(w.length, 25);
  assert.equal(w[0].d.getTime(), T0);
  assert.deepEqual(card({ fc: { hourly: [], daily: [] } }).win24(NOW), []);
});

test('the summary names the strongest warning first, then rain, then the temperature, two sentences at most', () => {
  const states = { 'sensor.demo_warnung_aktuell': dwd(STORM) };
  const rain = Object.fromEntries([8, 9, 10, 11, 12, 13, 14].map(i => [i, { precipitation: 2, precipitation_probability: 90, condition: 'rainy', temperature: i === 14 ? 8 : 12 }]));
  const c = card({ fc: { hourly: hourly(rain), daily: daily({ 1: { temperature: 13 } }) }, states });
  const win = c.win24(NOW), warns = c.warnings(NOW);
  assert.equal(sp(c.summary(NOW, win, warns)), 'Heute Nacht Sturmböen bis 70 km/h. Ab 2 Uhr Regen, zusammen 14 mm.');
  assert.equal(sp(c.summary(NOW, win, [])), 'Ab 2 Uhr Regen, zusammen 14 mm. Morgen bis 13°, früh 12°.');
  assert.equal(c.rainCap(win, NOW), 'Regen <b>14 <span class="un">mm</span></b> · ab <b>2 Uhr</b>');
  // raining now: it says until when
  const wet = card({ fc: { hourly: hourly({ 0: { precipitation: 1, condition: 'rainy' }, 1: { precipitation: 1 }, 2: { precipitation: 1 }, 3: { precipitation: 1 } }), daily: daily() } });
  assert.equal(sp(wet.summary(NOW, wet.win24(NOW), []).split('. ')[0]), 'Regen noch bis 23 Uhr');
  assert.equal(wet.rainCap(wet.win24(NOW), NOW), 'Regen <b>bis 23 Uhr</b>');
  // dry
  const dry = card();
  assert.equal(sp(dry.summary(NOW, dry.win24(NOW), []).split('. ')[0]), 'Trocken bis morgen Abend');
  assert.equal(dry.rainCap(dry.win24(NOW), NOW), 'Trocken');
  assert.doesNotMatch(c.summary(NOW, win, warns), /[—–]/);
});

const hints = (over, opts = {}) => { const c = card({ fc: { hourly: hourly(over), daily: daily() }, ...opts }); return c.hints(NOW, c.win24(NOW), opts.warns || []); };
const byKey = (hs, k) => hs.find(h => h.k === k);

test('hint rules: frost, thunder, snow, gusts, rain, fog, UV, heat, laundry', () => {
  assert.deepEqual(hints({}).map(h => h.k), ['waesche']); // a calm day: only the laundry
  const frost = byKey(hints({ 10: { temperature: -2 } }), 'frost');
  assert.equal(frost.title, 'Frost heute Nacht');
  assert.equal(frost.sub, 'Bis \u22122° · Autoscheiben kratzen');
  assert.equal(byKey(hints({ 10: { temperature: 1 } }), 'bodenfrost').title, 'Bodenfrost möglich');
  assert.equal(byKey(hints({ 10: { temperature: 3 } }), 'bodenfrost'), undefined);
  assert.equal(byKey(hints({ 16: { condition: 'lightning-rainy' } }), 'gewitter').sub, 'Gegen 10 Uhr');
  assert.equal(byKey(hints({ 9: { condition: 'snowy' } }), 'schnee').sub, 'Ab 3 Uhr');
  const gust = byKey(hints({ 9: { wind_gust_speed: 65 } }), 'boen');
  assert.equal(gust.title, 'Lose Sachen sichern');
  assert.equal(gust.sub, 'Böen bis 65 km/h ab 3 Uhr');
  assert.equal(byKey(hints({ 9: { wind_gust_speed: 59 } }), 'boen'), undefined);
  assert.equal(byKey(hints({ 14: { precipitation: 1, precipitation_probability: 80, condition: 'rainy' } }), 'schirm').sub, 'Regen ab 8 Uhr');
  assert.equal(byKey(hints({ 14: { precipitation: 1, precipitation_probability: 80, condition: 'snowy' } }), 'schirm'), undefined);
  assert.equal(byKey(hints({ 2: { condition: 'fog' } }), 'nebel').sub, 'Sicht unter 1 km');
  assert.equal(byKey(hints({}, { states: { 'weather.demo_kueste': s('fog', { visibility: 0.6 }) } }), 'nebel').title, 'Nebel');
  assert.equal(byKey(hints({ 19: { uv_index: 7 } }), 'uv').sub, 'UV 7 gegen 13 Uhr');
  assert.equal(byKey(hints({ 19: { uv_index: 5 } }), 'uv'), undefined);
  assert.equal(byKey(hints({ 20: { temperature: 31 } }), 'hitze').sub, 'Bis 31° · Rollos mittags runter');
  assert.equal(byKey(hints({}), 'waesche').sub, 'Trocken bis 14 Uhr');
  assert.equal(byKey(hints({ 16: { precipitation: 1, precipitation_probability: 90 } }), 'waesche'), undefined);
  assert.equal(byKey(hints({ 13: { humidity: 95, wind_gust_speed: 20 }, 14: { humidity: 95 }, 15: { humidity: 95 }, 16: { humidity: 95 }, 17: { humidity: 95 }, 18: { humidity: 95 }, 19: { humidity: 95 } }), 'waesche'), undefined);
  assert.equal(byKey(hints({ 14: { wind_gust_speed: 52 } }), 'waesche'), undefined);
});

test('a DWD wind warning covers the gust hint; three rows at most, warnings first', () => {
  const states = { 'sensor.demo_warnung_aktuell': dwd(STORM) };
  const over = { 9: { wind_gust_speed: 70, temperature: -3, condition: 'snowy' }, 16: { condition: 'lightning' }, 19: { uv_index: 8 } };
  const c = card({ fc: { hourly: hourly(over), daily: daily() }, states });
  const win = c.win24(NOW), warns = c.warnings(NOW);
  assert.equal(c.hints(NOW, win, warns).some(h => h.k === 'boen'), false);
  assert.equal(c.hints(NOW, win, []).some(h => h.k === 'boen'), true);
  const n = c.notes(NOW, win, warns);
  assert.equal(n.warns.length + n.hints.length, 3);
  assert.deepEqual(n.hints.map(h => h.k), ['frost', 'gewitter']); // by urgency
  const none = c.notes(NOW, win, []);
  assert.equal(none.hints.length, 3);
  const three = ['A', 'B', 'C'].map((name, i) => ({ ...STORM, name, start: `2026-10-25T0${i}:00:00+00:00` }));
  const many = card({ fc: { hourly: hourly(over), daily: daily() }, states: { 'sensor.demo_warnung_aktuell': dwd(...three) } });
  const nm = many.notes(NOW, many.win24(NOW), many.warnings(NOW));
  assert.equal(nm.warns.length, 3);
  assert.equal(nm.hints.length, 0);
});

test('the temperature path has one M and n-1 C, keeps its shape when the window moves and never overshoots', () => {
  const pts = Array.from({ length: 25 }, (_, i) => [api.wtX(i), 100 - (i % 7) * 8 + (i > 12 ? 30 : 0)]);
  const d = api.wtPath(pts);
  assert.equal((d.match(/M/g) || []).length, 1);
  assert.equal((d.match(/C/g) || []).length, 24);
  const moved = api.wtPath(pts.map((p, i) => [p[0], pts[(i + 1) % 25][1]]));
  assert.equal((moved.match(/C/g) || []).length, 24);
  assert.equal((moved.match(/M/g) || []).length, 1);
  // control points stay between their two neighbours (monotone)
  const nums = d.replace(/[MC]/g, ' ').trim().split(/\s+/).map(Number);
  for (let i = 0; i < 24; i++) {
    const y0 = pts[i][1], y1 = pts[i + 1][1], c1 = nums[2 + i * 6 + 1], c2 = nums[2 + i * 6 + 3];
    assert.ok(c1 >= Math.min(y0, y1) - 0.2 && c1 <= Math.max(y0, y1) + 0.2 && c2 >= Math.min(y0, y1) - 0.2 && c2 <= Math.max(y0, y1) + 0.2, `segment ${i}`);
  }
});

test('rain bars: height by mm, at least 3 px from 30 percent, opacity by chance', () => {
  assert.equal(api.wtBar({ precipitation: 4, precipitation_probability: 100 }).px, 50);
  assert.equal(api.wtBar({ precipitation: 9, precipitation_probability: 100 }).px, 50);
  assert.equal(api.wtBar({ precipitation: 0.1, precipitation_probability: 30 }).px, 3);
  assert.equal(api.wtBar({ precipitation: 0.1, precipitation_probability: 20 }).px, 1.25);
  assert.equal(api.wtBar({ precipitation: 0, precipitation_probability: 90 }).px, 3);
  assert.equal(api.wtBar({ precipitation: 0, precipitation_probability: 20 }).px, 0);
  assert.equal(api.wtBar({ precipitation: 2, precipitation_probability: 100 }).op, 1);
  assert.equal(api.wtBar({ precipitation: 2, precipitation_probability: 0 }).op, 0.25);
});

test('axis labels: Jetzt first, the weekday at midnight, each label once, local hours across the DST night', () => {
  const win = card().win24(NOW);
  const axis = api.wtAxis(win);
  assert.deepEqual(axis.map(m => m.label), ['Jetzt', '21', 'So', '3', '6', '9', '12', '15', '18']);
  assert.deepEqual(axis.map(m => m.i), [0, 2, 5, 9, 12, 15, 18, 21, 24]); // 2 Uhr happens twice, so 3 Uhr is hour 9
  assert.equal(new Set(axis.map(m => m.label)).size, axis.length);
  assert.equal(axis[2].day, true);
});

test('the hour right after Jetzt gets no label, a midnight there hands the weekday to the next label', () => {
  const at = (h, m) => api.wtAxis(card().win24(new Date(2026, 9, 24, h, m))).map(x => x.label);
  assert.deepEqual(at(20, 8).slice(0, 3), ['Jetzt', 'So', '3']);   // 21 sits one slot after Jetzt: dropped
  const late = api.wtAxis(card().win24(new Date(2026, 9, 24, 23, 30)));
  assert.equal(late[1].label, 'So');                               // midnight is the next slot, the day name moves to 3 Uhr
  assert.equal(late[1].day, true);
  assert.ok(late[1].i >= 2);
  assert.ok(!late.some(x => x.label === '3'));
});

const rainy = () => card({ fc: { hourly: hourly({ 3: { precipitation: 2, precipitation_probability: 90 } }), daily: daily() } });
test('hour bars are keyed by their hour: moving the window drops the oldest and adds one at the right', () => {
  const keys = html => [...html.matchAll(/data-k="b-(\d+)"/g)].map(m => m[1]);
  const c = rainy();
  const a = keys(c.blockDay(NOW, c.win24(NOW), []));
  const later = new Date(NOW.getTime() + HOUR);
  const b = keys(c.blockDay(later, c.win24(later), []));
  assert.equal(a.length, 25);
  assert.equal(b.length, 25);
  assert.equal(a.slice(1).join(), b.slice(0, 24).join());
  assert.equal(String(T0), a[0]);
  assert.equal(String(T0 + 25 * HOUR), b[24]);
  // labels and axis ticks are keyed by hour too
  const html = c.blockDay(NOW, c.win24(NOW), []);
  assert.match(html, new RegExp(`data-k="a-${T0}"`));
  assert.match(html, /data-k="l-\d+"/);
});

test('week: seven columns from today, Heute, Morgen, weekday, one shared scale', () => {
  const c = card({ fc: { hourly: hourly(), daily: daily({ 3: { temperature: 20, templow: 2 }, 5: { temperature: 4, templow: -3 } }) } });
  const wk = c.week(NOW);
  assert.equal(wk.cols.length, 7);
  assert.deepEqual(wk.cols.map(x => x.label), ['Heute', 'Morgen', 'Mo', 'Di', 'Mi', 'Do', 'Fr']);
  assert.equal(wk.cols[0].date, '24.10.');
  assert.equal(wk.lo, -3);
  assert.equal(wk.hi, 20);
  assert.equal(wk.cols[3].top, 0);                                  // the highest high touches the top
  assert.equal(Math.round((wk.cols[5].top + wk.cols[5].h) * 1e6) / 1e6, 1); // the lowest low touches the bottom
  assert.equal(wk.cols[0].today, true);
  assert.equal(wk.cols[1].today, false);
  // days before today are dropped
  const past = [{ datetime: new Date(2026, 9, 23).toISOString(), temperature: 9, templow: 4 }, ...daily().slice(0, 7)];
  assert.equal(card({ fc: { hourly: hourly(), daily: past } }).week(NOW).cols[0].label, 'Heute');
});

test('a tapped warning opens the overlay with level, title, text and recommendations', () => {
  const c = card({ states: { 'sensor.demo_warnung_aktuell': dwd({ ...STORM, end: new Date(Date.now() + 864e5).toISOString(), text: 'Es treten Sturmböen auf.', instruction: 'Hinweis auf: \n · Äste\n\nHandlungsempfehlungen: \n · Fenster schließen' }) } });
  const w = c.warnings(NOW)[0];
  c.wtOpen(w.id);
  assert.equal(c.last.cap, 'DWD · Stufe 3 · Unwetterwarnung');
  assert.equal(c.last.title, 'Sturmböen');
  assert.equal(c.last.text, 'Es treten Sturmböen auf.');
  assert.deepEqual(c.last.list, ['Fenster schließen']);
  c.last = null;
  c.wtOpen('w-9-0-gone');
  assert.equal(c.last, null);
});

test('no forecast and no DWD: the skeleton shows, nothing throws, no NaN or undefined', () => {
  const gone = s('unavailable');
  const c = card({ fc: { hourly: [], daily: [] }, states: { 'weather.demo_kueste': gone, 'sensor.demo_warnung_aktuell': gone, 'sensor.demo_warnung_vorab': gone, 'sun.sun': undefined } });
  const v = c.viewWetter();
  assert.deepEqual(Object.keys(v), ['now', 'day24', 'notes', 'week']);
  const all = Object.values(v).join('');
  assert.match(v.day24, /Wetterdaten kommen gleich/);
  for (const k of ['now', 'day24', 'notes', 'week']) assert.match(v[k], /data-k="sk"/, k);
  assert.doesNotMatch(all, /NaN|undefined|null/);
  assert.equal(c.wtStatus().includes('undefined'), false);
  // a missing fc object altogether
  assert.doesNotThrow(() => card({ fc: undefined, states: { 'weather.demo_kueste': gone } }).viewWetter());
});

test('real data renders every block with its content and no placeholder noise', () => {
  const states = { 'sensor.demo_warnung_aktuell': dwd(STORM), 'weather.demo_kueste': s('windy', { temperature: 9.8, apparent_temperature: 5, humidity: 88, pressure: 1003, wind_speed: 38, wind_gust_speed: 62, wind_bearing: 225, visibility: 8.2 }) };
  const c = card({ fc: { hourly: hourly({ 9: { wind_gust_speed: 75 } }), daily: daily() }, states });
  const v = c.viewWetter(NOW);
  for (const k of ['now', 'day24', 'notes', 'week']) assert.match(v[k], /data-k="ok"/, k);
  assert.match(v.now, /Wind aus SW/);
  assert.match(v.now, /data-k="ic-windy"/);
  assert.match(v.notes, /Sturmböen/);
  assert.match(v.notes, /Heute Nacht 2 bis&nbsp;7&nbsp;Uhr/);
  assert.doesNotMatch(Object.values(v).join(''), /NaN|undefined|[—]/);
  // the header status: sunrise and sunset, the clock last
  assert.match(c.wtStatus(), /07:05[\s\S]*17:11[\s\S]*class="time"/);
});

test('a number never wraps away from its unit, sun times read 07:05', () => {
  assert.equal(api.wtNb('Ab 0 Uhr Regen, Böen bis 70 km/h, 3 mm, 40 %'), 'Ab&nbsp;0&nbsp;Uhr Regen, Böen bis&nbsp;70&nbsp;km/h, 3&nbsp;mm, 40&nbsp;%');
  // "Ab" and "bis" stay with their number: no "Ab" alone at a line end
  assert.equal(api.wtNb('Heute Starkregen. Ab 14 Uhr Regen.'), 'Heute Starkregen. Ab&nbsp;14&nbsp;Uhr Regen.');
  assert.equal(api.wtNb('Abends 3 mm'), 'Abends 3&nbsp;mm');
  assert.equal(api.wtNb('<b>'), '&lt;b&gt;');
  // the rain unit and a range stay on one line
  assert.equal(api.wtNb('Niederschlag 15 bis 25 l/m²'), 'Niederschlag 15&nbsp;bis&nbsp;25&nbsp;l/m²');
  assert.equal(api.wtSun(new Date(2026, 9, 25, 7, 5)), '07:05');
});

test("today's capsule spans the hours left and the measured value, even when the daily pair is inverted", () => {
  // Pirate Weather in the evening: "temperature" is the max of the hours left, "templow" can sit above it
  const c = card({ fc: { hourly: hourly(), daily: daily({ 0: { temperature: 8, templow: 11 } }) }, extra: { outTemp: () => 9 } });
  const t = c.week(NOW).cols[0];
  assert.equal(t.hi, 14);   // the hours left today (fixture: 14 °C)
  assert.equal(t.lo, 8);
  assert.ok(t.h > 0.2, `capsule height ${t.h}`);
});

test('warning bars: two bars at most, a third concurrent warning gets none', () => {
  const t0 = NOW.getTime(), w = (start, end) => ({ start: t0 + start * HOUR, end: t0 + end * HOUR });
  const bars = api.wtBars([w(0, 10), w(2, 12), w(3, 8), w(11, 14)], t0, t0 + 24 * HOUR);
  assert.deepEqual(bars.map(b => b.row), [0, 1, 0]);
});

test('a warning band spans only its own start to end inside the 24 h window, a rain warning included', () => {
  const t0 = NOW.getTime(), t1 = t0 + 24 * HOUR, W = 736, PAD = 18, x = t => PAD + (t - t0) / (t1 - t0) * (W - 2 * PAD);
  const RAIN = { name: 'STARKREGEN', level: 3, start: new Date(t0 + 5 * HOUR).toISOString(), end: new Date(t0 + 8 * HOUR).toISOString(), params: { Niederschlag: '15-25 [l/m2]' } };
  const OLD = { name: 'STURMBÖEN', level: 2, start: new Date(t0 - 6 * HOUR).toISOString(), end: new Date(t0 + 2 * HOUR).toISOString(), params: { Böen: '55-70 [km/h]' } };
  const LATE = { name: 'FROST', level: 1, start: new Date(t0 + 20 * HOUR).toISOString(), end: new Date(t0 + 40 * HOUR).toISOString() };
  const AFTER = { name: 'NEBEL', level: 1, start: new Date(t0 + 30 * HOUR).toISOString(), end: new Date(t0 + 33 * HOUR).toISOString() };
  const c = card({ fc: { hourly: hourly(), daily: daily() }, states: { 'sensor.demo_warnung_aktuell': dwd(RAIN, OLD, LATE, AFTER) } });
  const bars = api.wtBars(c.warnings(NOW), t0, t1);
  const by = n => bars.find(b => b.w.name === n);
  assert.equal(bars.length, 3);                     // a warning that starts after the window has no band
  assert.ok(Math.abs(by('STARKREGEN').x0 - x(t0 + 5 * HOUR)) < 0.01 && Math.abs(by('STARKREGEN').x1 - x(t0 + 8 * HOUR)) < 0.01);
  assert.ok(by('STARKREGEN').x1 - by('STARKREGEN').x0 < (W - 2 * PAD) / 4);
  assert.ok(Math.abs(by('STURMBÖEN').x0 - x(t0)) < 0.01);   // started before the window: clipped to its left edge
  assert.ok(Math.abs(by('FROST').x1 - x(t1)) < 0.01);       // ends after the window: clipped to its right edge
});

test('a rain warning keeps the model total out of the summary', () => {
  const RAIN = { name: 'STARKREGEN', level: 3, start: '2026-10-24T20:00:00+00:00', end: '2026-10-24T22:00:00+00:00', params: { Niederschlag: '15-25 [l/m2]' } };
  const rain = Object.fromEntries([2, 3, 4].map(i => [i, { precipitation: 2, precipitation_probability: 90, condition: 'rainy' }]));
  const c = card({ fc: { hourly: hourly(rain), daily: daily() }, states: { 'sensor.demo_warnung_aktuell': dwd(RAIN) } });
  const sum = c.summary(NOW, c.win24(NOW), c.warnings(NOW));
  assert.match(sum, /l\/m[²2]/);
  assert.doesNotMatch(sum, /zusammen/);
});

test('a long DWD title is cut to its event in the summary, so both sentences stay and the clamp hides nothing', () => {
  const LONG = { name: 'EXTREMES UNWETTER MIT ORKANARTIGEN BÖEN UND STARKREGEN', level: 4, start: '2026-10-24T17:00:00+00:00', end: '2026-10-25T06:00:00+00:00', params: { Böen: '110-140 [km/h]' } };
  const rain = Object.fromEntries([2, 3, 4].map(i => [i, { precipitation: 2, precipitation_probability: 90, condition: 'rainy' }]));
  const c = card({ fc: { hourly: hourly(rain), daily: daily() }, states: { 'sensor.demo_warnung_aktuell': dwd(LONG) } });
  const sum = c.summary(NOW, c.win24(NOW), c.warnings(NOW));
  assert.equal(sp(sum), 'Jetzt Extremes Unwetter bis 140 km/h. Ab 21 Uhr Regen, zusammen 6,0 mm.');
  assert.ok(sum.includes('21\u00A0Uhr') && sum.includes('6,0\u00A0mm'), 'a number never parts from its unit or noun');
  // a long name without a joint falls back to the level word
  const WORD = { ...LONG, name: 'DONAUDAMPFSCHIFFFAHRTSGESELLSCHAFTSKAPITAENSWARNUNG' };
  const w = card({ states: { 'sensor.demo_warnung_aktuell': dwd(WORD) } });
  assert.match(w.summary(NOW, w.win24(NOW), w.warnings(NOW)), /^Jetzt Extremes Unwetter bis 140\u00A0km\/h\./);
});

test('beside a rain warning the header and the day column call the sum the model figure', () => {
  const RAIN = { name: 'STARKREGEN', level: 3, start: '2026-10-24T20:00:00+00:00', end: '2026-10-24T22:00:00+00:00', params: { Niederschlag: '15-25 [l/m2]' } };
  const rain = Object.fromEntries([2, 3, 4].map(i => [i, { precipitation: 2, precipitation_probability: 90, condition: 'rainy' }]));
  const fc = { hourly: hourly(rain), daily: daily({ 0: { precipitation: 5.6 }, 3: { precipitation: 5.6 } }) };
  const c = card({ fc, states: { 'sensor.demo_warnung_aktuell': dwd(RAIN) } });
  const win = c.win24(NOW);
  assert.match(c.rainCap(win, NOW, c.warnings(NOW)), /^Regen Modell <b>6,0 <span class="un">mm<\/span><\/b>/);
  assert.equal(c.rainCap(win, NOW, []), 'Regen <b>6,0 <span class="un">mm</span></b> · ab <b>21 Uhr</b>');
  const week = c.blockWeek(NOW);
  assert.equal((week.match(/5,6 mm/g) || []).length, 2);
  assert.equal((week.match(/Modell 5,6 mm/g) || []).length, 1);
});

test('a rain warning that is not the strongest still keeps the model total out of the summary', () => {
  const RAIN = { name: 'STARKREGEN', level: 2, start: '2026-10-24T20:00:00+00:00', end: '2026-10-24T22:00:00+00:00', params: { Niederschlag: '15-25 [l/m2]' } };
  const rain = Object.fromEntries([2, 3, 4].map(i => [i, { precipitation: 2, precipitation_probability: 90, condition: 'rainy' }]));
  const c = card({ fc: { hourly: hourly(rain), daily: daily() }, states: { 'sensor.demo_warnung_aktuell': dwd(STORM, RAIN) } });
  const sum = c.summary(NOW, c.win24(NOW), c.warnings(NOW));
  assert.match(sum, /Sturmböen/);
  assert.doesNotMatch(sum, /zusammen/);
});

test('a day column on the 25 h day of the clock change owns its last hour for the model label', () => {
  const NOW2 = new Date(2026, 9, 25, 10, 0);
  const late = { name: 'STARKREGEN', level: 3, start: new Date(2026, 9, 25, 23, 30).toISOString(), end: new Date(2026, 9, 26, 3, 0).toISOString(), params: { Niederschlag: '15-25 [l/m2]' } };
  const fc = { hourly: hourly(), daily: daily({ 1: { precipitation: 5.6 }, 2: { precipitation: 5.6 } }) };
  const c = card({ fc, states: { 'sensor.demo_warnung_aktuell': dwd(late) } });
  const week = c.blockWeek(NOW2);
  assert.equal((week.match(/Modell 5,6 mm/g) || []).length, 2);
});

test('the pressure cell has two lines: the trend is the arrow, not a third line', () => {
  const c = card({ fc: { hourly: hourly(Object.fromEntries([1, 2, 3].map(i => [i, { pressure: 1005 }]))), daily: daily() } });
  const now = c.blockNow(NOW, c.win24(NOW), []);
  assert.doesNotMatch(now, /class="sb"/);
  assert.match(now, /aria-label="fällt stark"/);
});

// ---------- size classes: the chart geometry follows the layout state ----------
const SZ = (w, contentW) => ({ w, contentW });

test('without a layout state the chart keeps the l class values, WeatherView is the same object as Wetter', () => {
  assert.equal(api.WeatherView, api.Wetter);
  assert.deepEqual(api.wtGeo(undefined), { pw: 736, pad: 18, ph: 252, ty: 64, by: 168, rain: 50, gut: 52 });
  assert.deepEqual(api.wtGeo({ w: 'l' }), api.WT_G);
  assert.equal(api.wtX(24), 718);
});

test('every size class gets a plot that fits its column: one column below l, two from l', () => {
  const g = (w, cw) => api.wtGeo(SZ(w, cw));
  assert.deepEqual([g('xs', 320).pw, g('xs', 320).gut], [288, 0]);
  assert.equal(g('s', 400).pw, 368);
  assert.equal(g('m', 760).pw, 676);               // 760 - 32 - gutter 52
  assert.equal(g('l', 1280).pw, 1280 - 384 - 25 - 52);
  assert.equal(g('l', 900).pw, 900 - 320 - 25 - 52); // the now column never drops below 320
  assert.ok(g('xl', 1920).pw <= 1100 && g('xl', 1920).ph > g('l', 1280).ph);
  for (const w of ['xs', 's', 'm', 'l', 'xl']) { const q = g(w, 1000); assert.ok(q.ty < q.by && q.by < q.ph && q.rain < q.ph / 4, w); }
});

test('the 24 hour block draws on the plot width of its size class, no NaN, fewer labels when narrow', () => {
  const wide = card({ fc: { hourly: hourly({ 3: { precipitation: 2, precipitation_probability: 90 } }), daily: daily() }, extra: { _size: SZ('xl', 1920) } }).viewWetter(NOW).day24;
  const narrow = card({ fc: { hourly: hourly({ 3: { precipitation: 2, precipitation_probability: 90 } }), daily: daily() }, extra: { _size: SZ('xs', 320) } }).viewWetter(NOW).day24;
  assert.match(wide, /--pw:1[01]\d\d?px;--ph:300px/);
  assert.match(narrow, /--pw:288px;--ph:190px;--rain:38px;--gut:0px/);
  assert.match(narrow, /viewBox="0 0 288 190"/);
  assert.doesNotMatch(wide + narrow, /NaN|undefined/);
  const count = (h, k) => (h.match(new RegExp(`class="${k}"`, 'g')) || []).length;
  assert.ok(count(narrow, 'wk') <= count(wide, 'wk')); // both plots now keep a full 3 hour gap after Jetzt
  assert.ok((narrow.match(/class="vl"/g) || []).length <= 2 && (wide.match(/class="vl"/g) || []).length > 2);
});

test('a warning bar stays inside a narrow plot', () => {
  const b = api.wtBars([{ id: 'x', start: T0 + 2 * HOUR, end: T0 + 40 * HOUR }], T0, T0 + 24 * HOUR, api.wtGeo(SZ('xs', 320)));
  assert.ok(b[0].x1 <= 288 - 12 + 0.001 && b[0].x0 >= 12);
});

test('the summary sentence is built by SENT of the card language, German without one', () => {
  const states = { 'sensor.demo_warnung_aktuell': dwd(STORM) };
  const de = card({ states }).viewWetter(NOW).now.match(/<p class="sm">(.*?)<\/p>/)[1];
  const en = card({ states, extra: { lng: 'en' } }).viewWetter(NOW).now.match(/<p class="sm">(.*?)<\/p>/)[1];
  assert.match(de, /Sturmböen/);
  assert.notEqual(en, de);
  assert.match(en, /Dry/); // the DWD event name stays as DWD wrote it
  assert.doesNotMatch(en, /Trocken/);
});

test('day columns are buttons with the day action, so keyboard users reach the week', () => {
  const html = card().viewWetter(NOW).week;
  const cols = html.match(/<button type="button" class="dc[^"]*"[^>]*data-a="wt-day"[^>]*>/g) || [];
  assert.equal(cols.length, 7);
  assert.doesNotMatch(html, /<div class="dc/);
  assert.equal((html.match(/<button/g) || []).length, (html.match(/<\/button>/g) || []).length);
  const css = readFileSync(new URL('../card/wetter.css', import.meta.url), 'utf8');
  assert.match(css, /\.dc:focus-visible\{outline:2px solid/);
});

test('the weather main region is a labelled, focusable region with a 2 px ring (it scrolls on narrow cards)', () => {
  const shell = readFileSync(new URL('../card/src/90-element.js', import.meta.url), 'utf8');
  assert.match(shell, /<main class="wt" tabindex="0" role="region" aria-label="\$\{esc\(wtLabel\)\}">/);
  const css = readFileSync(new URL('../card/wetter.css', import.meta.url), 'utf8');
  assert.match(css, /\.v-wetter \.wt:focus-visible[^{]*\{outline:2px solid/);
});

test('the volume link in the now-playing strip shows the 2 px focus ring like other nav links', () => {
  const css = readFileSync(new URL('../card/pages.css', import.meta.url), 'utf8');
  assert.match(css, /\.np \.next > a:focus-visible[^{]*\{\s*outline:2px solid/);
});

test('visibility over 10 km is a number with a small unit like its neighbours, with no language word', () => {
  const c = card(), f = c.blockNow(NOW, c.win24(NOW), []).match(/data-k="f-sicht"[\s\S]*?<\/div>/)[0];
  assert.ok(f.includes('<span class="v"><b data-tw>&gt; 10</b><u>km</u></span>'), f);
});
