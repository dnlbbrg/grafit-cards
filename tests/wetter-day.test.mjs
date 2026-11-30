// Wetter day popup: the week columns open it, paging keys, facts, hour chart, the short-day fallback.
// Run: node --test tests/wetter-day.test.mjs
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import { stringsFiles } from './lib/load.mjs';
import strict from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const assert = { ...strict, deepEqual: (a, b) => strict.equal(JSON.stringify(a), JSON.stringify(b)) };
const src = ['00-util', '02-config', '03-migrate', '03-i18n', ...stringsFiles('de'), '05-motion', '10-data', '20-jetzt', '47-wetter'].map(n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8')).join('\n');
const api = vm.runInNewContext(`${src}\n({ normalizeConfig, Data, Jetzt, Wetter })`,
  { document: {}, window: {}, console, setTimeout: () => 0, clearTimeout: () => {}, HTMLElement: class {}, customElements: { define() {}, get() {} } });

const HOUR = 36e5;
const NOW = new Date(2026, 9, 24, 10, 20);
const T0 = new Date(2026, 9, 24, 10, 0).getTime();
const SUN = { state: 'above_horizon', attributes: { next_rising: '2026-10-25T06:05:37+00:00', next_setting: '2026-10-24T16:11:03+00:00' } };
const s = (state, attributes = {}) => ({ state, attributes });
const hour = (i, o = {}) => ({ datetime: new Date(T0 + i * HOUR).toISOString(), condition: 'cloudy', temperature: 10 + Math.sin(i / 4) * 4, humidity: 60, precipitation: 0,
  precipitation_probability: i % 5 === 0 ? 70 : 0, wind_speed: 12, wind_gust_speed: 20 + (i === 30 ? 15 : 0), uv_index: 2, ...o });
const hourly = () => Array.from({ length: 168 }, (_, i) => hour(i));
const daily = () => Array.from({ length: 8 }, (_, k) => ({ datetime: new Date(2026, 9, 24 + k).toISOString(), condition: 'cloudy', temperature: 12 + k, templow: 5 + k, precipitation: 0.5, precipitation_probability: 40, wind_gust_speed: 30 }));
const mk = (fc = { hourly: hourly(), daily: daily() }, states = {}) => {
  const all = { 'sun.sun': SUN, ...states };
  return Object.assign(Object.create(null), api.Data, api.Wetter, {
    _cfg: api.normalizeConfig({ weather: 'weather.demo_kueste', warnings: { current: 'sensor.demo_warnung_aktuell', advance: 'sensor.demo_warnung_vorab' } }),
    fc, st: id => all[id], sv: id => (all[id] ? all[id].state : undefined), on() { return false; }, invalidate() {},
    outTemp: () => 11, hass: { config: { latitude: 52.3, longitude: 8.6 } }, open(m) { this.last = m; },
  });
};
const ts = (k) => new Date(2026, 9, 24 + k).getTime();

test('day columns carry the action and the timestamp', () => {
  const html = mk().blockWeek(NOW);
  for (let k = 0; k < 7; k++) assert.ok(html.includes(`data-a="wt-day" data-p="${ts(k)}"`), `column ${k}`);
  assert.ok(html.includes(`data-k="d-${ts(0)}"`));
});

test('the wt-day action opens the day by its numeric timestamp', () => {
  // WETTER_ACTIONS sits in the Wetter module: evaluate the action's own line
  const line = readFileSync(new URL('../card/src/47-wetter.js', import.meta.url), 'utf8').split('\n').find(l => l.trim().startsWith("'wt-day'("));
  assert.ok(line, 'action exists');
  const fn = vm.runInNewContext(`({ ${line.trim().replace(/,$/, '')} })`)['wt-day'];
  const calls = [];
  fn.call({ wtDayOpen: t => calls.push(t) }, String(ts(2)));
  assert.deepEqual(calls, [ts(2)]);
});

test('the day html shows facts, a drawn temperature curve and rain bars', () => {
  const c = mk();
  const col = c.week(NOW).cols[1];
  const h = c.wtDayHtml(col, NOW);
  for (const w of ['Regen', 'Wind', 'Feuchte', 'UV max', 'Aufgang', 'Untergang']) assert.ok(h.includes(`>${w}<`), w);
  assert.match(h, /<path class="ln draw" pathLength="1" d="M/);
  assert.match(h, /class="wda wipe"/);
  assert.match(h, /class="gy rbar" style="--i:\d+"/);
  assert.match(h, /Böen bis 35 km\/h/);
  assert.ok(!h.includes('Stundenwerte'));
  assert.ok(!h.includes('class="nl"'), 'no now marker on another day');
});

test('today starts at the current hour and carries a now marker', () => {
  const c = mk();
  const h = c.wtDayHtml(c.week(NOW).cols[0], NOW);
  assert.match(h, /class="nl"/);
  assert.match(h, /<path class="ln draw"/);
});

test('fewer than two hourly values: no chart, one quiet line; today says that no hours are left', () => {
  const hs = hourly().filter((_, i) => i < 1 || i >= 24);
  const c = mk({ hourly: hs, daily: daily() });
  const h = c.wtDayHtml(c.week(NOW).cols[0], NOW);
  assert.ok(h.includes('class="wdq"'));
  assert.ok(!h.includes('pathLength'));
  assert.ok(h.includes('>Regen<'), 'facts stay');
  assert.ok(h.includes('Keine weiteren Stunden heute'), 'today: none left');
  assert.ok(!h.includes('nicht genug'));
  const other = c.wtDayHtml(c.week(NOW).cols[2], NOW);
  assert.ok(!other.includes('wdq'), 'a later day with a whole day of values draws');
});

test('four hourly values left today still draw the chart', () => {
  const hs = hourly().filter((_, i) => i < 4 || i >= 24);
  const c = mk({ hourly: hs, daily: daily() });
  const h = c.wtDayHtml(c.week(NOW).cols[0], NOW);
  assert.ok(!h.includes('wdq') && h.includes('pathLength'));
});

test('open: the sheet names the day, the paging keys share the row, a lone key spans it', () => {
  const c = mk();
  c.wtDayOpen(ts(2), NOW);
  const o = c.last, nav = o.html.slice(o.html.indexOf('<div class="wdn">'));
  assert.equal(o.title, 'Montag, 26. Oktober');
  assert.ok(o.cap.length > 3, 'the sentence is the state line');
  assert.match(nav, new RegExp(`data-p="${ts(1)}"[^>]*><i>‹</i><span>Sonntag</span></button>`));
  assert.match(nav, new RegExp(`data-p="${ts(3)}"[^>]*><span>Dienstag</span><i>›</i></button>`));
  assert.ok(!nav.includes('sheet-close'), 'no second close key: the header X closes');
  assert.match(nav, /<\/button><\/div>$/);
  c.wtDayOpen(ts(0), NOW);
  assert.equal(c.last.title, 'Heute');
  // the first and the last day have one paging key and no empty cell: the css gives it the whole row
  assert.match(c.last.html, /<div class="wdn"><button[^>]*data-p="\d+"><span>Sonntag<\/span><i>›<\/i><\/button><\/div>/);
  c.wtDayOpen(ts(6), NOW);
  assert.match(c.last.html, /<div class="wdn"><button[^>]*><i>‹<\/i><span>[^<]+<\/span><\/button><\/div>/);
  c.last = null;
  c.wtDayOpen(ts(30), NOW);
  assert.equal(c.last, null);
});

test('day sheet css: the label and its chevron stay in one row, a lone paging key spans the row', () => {
  const css = readFileSync(new URL('../card/wetter.css', import.meta.url), 'utf8');
  assert.match(css, /\.sheet \.wdb span\{[^}]*white-space:nowrap/);
  assert.match(css, /\.sheet \.wdb i\{flex:none/);
  assert.match(css, /\.sheet \.wdn > \.wdb:only-child\{grid-column:1\/-1/);
});

test('the hour chart draws at phone width so its labels are not shrunk to 8 px', () => {
  const c = mk();
  const h = c.wtDayHtml(c.week(NOW).cols[1], NOW);
  const w = +h.match(/class="wdc" viewBox="0 0 (\d+) /)[1];
  assert.ok(w <= 400, `viewBox ${w} wide`);
  const css = readFileSync(new URL('../card/wetter.css', import.meta.url), 'utf8');
  const px = re => +css.match(re)[1];
  assert.ok(px(/\.sheet \.sh-body \.wdy \.hl\{font-size:(\d+)px/) >= 15, 'hour labels at least caption size');
  assert.ok(px(/\.sheet \.sh-body \.wdy \.tl\{font-size:(\d+)px/) >= 15);
});

test('only warnings that touch the day become rows', () => {
  const sensor = (name, start, end) => s('1', { warning_count: 1, warning_1_name: name, warning_1_level: 3, warning_1_start: start, warning_1_end: end, warning_1_parameters: {} });
  const c = mk(undefined, { 'sensor.demo_warnung_aktuell': sensor('STURMBÖEN', '2026-10-25T02:00:00+00:00', '2026-10-25T08:00:00+00:00'),
    'sensor.demo_warnung_vorab': sensor('FROST', '2026-10-28T02:00:00+00:00', '2026-10-28T08:00:00+00:00') });
  const cols = c.week(NOW).cols;
  const sun = c.wtDayHtml(cols[1], NOW), thu = c.wtDayHtml(cols[4], NOW), mon = c.wtDayHtml(cols[2], NOW);
  assert.ok(sun.includes('Sturmböen') && !sun.includes('Frost'));
  assert.ok(!mon.includes('wdw'));
  assert.ok(thu.includes('Frost') && !thu.includes('Sturmböen'));
});

test('every day of the week has its morning and evening night band', () => {
  const c = mk();
  for (let k = 0; k < 7; k++) {
    const bands = c.nightBands(ts(k), ts(k + 1));
    assert.equal(bands.length, 2, `day +${k}`);
    assert.ok(bands[0].from === ts(k) && bands[1].to === ts(k + 1), `day +${k} bands reach midnight`);
  }
});

test('day sheet css: the paging keys stay whole at the foot, the facts share one grid, the chart labels have no halo', () => {
  const css = readFileSync(new URL('../card/wetter.css', import.meta.url), 'utf8');
  assert.match(css, /\.sheet \.wdn\{[^}]*position:sticky;bottom:-4px[^}]*padding:\d+px 0 [1-9]\d*px/);
  assert.match(css, /\.sheet \.sh-body \.wdy \.wdf\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.ok(!/\.f:nth-child\(n\+4\)\{grid-column/.test(css), 'no second grid for the last row');
  assert.ok(!/\.wdy \.tl\{[^}]*(paint-order|stroke:var)/.test(css), 'no halo behind the value labels');
});

test('the chart value labels sit clear of their point: above the top, well below the bottom', () => {
  const c = mk();
  const h = c.wtDayHtml(c.week(NOW).cols[1], NOW);
  const pt = [...h.matchAll(/<text class="tl"[^>]* y="([\d.]+)">[^<]*<\/text><circle class="pt" cx="[\d.]+" cy="([\d.]+)"/g)].map(m => +m[1] - +m[2]);
  assert.equal(pt.length, 2);
  assert.ok(pt.some(d => d <= -12) && pt.some(d => d >= 26), `offsets ${pt}`);
});

test('the day chart box holds the hour axis and the value labels, with room below the axis', () => {
  // tomorrow falls steadily: the minimum sits on the last point of the day
  const t = i => 6 - (i - 14) * 0.3;
  const c = mk({ hourly: Array.from({ length: 168 }, (_, i) => hour(i, { temperature: t(i) })), daily: daily() });
  const h = c.wtDayHtml(c.week(NOW).cols[1], NOW);
  const vb = h.match(/class="wdc" viewBox="0 0 (\d+) (\d+)"/), H = +vb[2];
  const ys = cls => [...h.matchAll(new RegExp(`<text class="${cls}"[^>]* y="([\\d.]+)"`, 'g'))].map(m => +m[1]);
  const hl = ys('hl'), tl = ys('tl'), bl = +h.match(/class="bl"[^>]* y1="([\d.]+)"/)[1];
  assert.deepEqual([...h.matchAll(/class="hl"[^>]*>(\d+)</g)].map(m => +m[1]), [0, 3, 6, 9, 12, 15, 18, 21]);
  assert.equal(tl.length, 2);
  for (const y of hl) { assert.ok(y > bl + 14, 'axis text sits below the baseline'); assert.ok(y + 8 <= H, 'axis descenders stay inside the box'); }
  for (const y of tl) { assert.ok(y - 20 >= 0, 'value label top inside the box'); assert.ok(y + 8 <= H, 'value label bottom inside the box'); }
  assert.ok(H - Math.max(...hl) >= 12, 'air below the axis row');
});

test('day sheet: the plot spans the full width, labels stay inside, sun reads as two labelled values, no repeated icon', () => {
  const c = mk();
  const h = c.wtDayHtml(c.week(NOW).cols[1], NOW);
  const W = +h.match(/class="wdc" viewBox="0 0 (\d+) /)[1];
  assert.match(h, new RegExp(`class="bl" x1="0" x2="${W}"`), 'baseline runs edge to edge');
  const xs = cls => [...h.matchAll(new RegExp(`<text class="${cls}"[^>]* x="([\\d.]+)"`, 'g'))].map(m => +m[1]);
  for (const x of [...xs('hl'), ...xs('tl')]) assert.ok(x >= 10 && x <= W - 10, `label x ${x} inside`);
  for (const m of h.matchAll(/<svg x="(-?[\d.]+)" y="2" width="24"/g)) assert.ok(+m[1] >= 0 && +m[1] + 24 <= W, 'icon inside');
  assert.match(h, />Aufgang<\/span><span class="v"><b>\d+:\d\d<\/b>/);
  assert.match(h, />Untergang<\/span><span class="v"><b>\d+:\d\d<\/b>/);
  assert.ok(!h.includes('class="wdi"'), 'the condition icon lives in the sheet header only');
  const css = readFileSync(new URL('../card/wetter.css', import.meta.url), 'utf8');
  assert.match(css, /\.sheet \.sh-body \.wdy \.wdc\{margin-top:4px;margin-bottom:0\}/, 'the sheet body gap is the only gap before the keys');
});

test('weatherSentence prints a negative temperature with the true minus', () => {
  const neg = Array.from({ length: 8 }, (_, k) => ({ datetime: new Date(2026, 9, 24 + k).toISOString(), condition: 'snowy', temperature: -4, templow: -9, precipitation: 0, precipitation_probability: 0 }));
  const hrs = Array.from({ length: 168 }, (_, i) => hour(i, { temperature: -4, precipitation_probability: 0 }));
  const c = mk({ hourly: hrs, daily: neg });
  const text = c.weatherSentence(new Date(2026, 9, 25), { tomorrow: true }).text;
  assert.ok(text.includes('−4'), text);
  assert.ok(!/-\d/.test(text), text);
});
