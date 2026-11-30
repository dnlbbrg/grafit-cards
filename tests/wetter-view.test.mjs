// Weather view: the weather entity of the plan, the true minus, units, the axis, the day sheet's remaining hours, the fog icon.
// Run: node --test tests/wetter-view.test.mjs
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import { stringsFiles } from './lib/load.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = ['00-util', '02-config', '03-migrate', '03-i18n', ...stringsFiles(), '05-motion', '10-data', '20-jetzt', '47-wetter'].map(n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8')).join('\n');
const api = vm.runInNewContext(`${src}\n({ normalizeConfig, Data, Jetzt, Wetter, wtDeg, wtIcon, wtAxis, wtGeo, STRINGS })`,
  { document: {}, window: {}, console, setTimeout: () => 0, clearTimeout: () => {}, HTMLElement: class {}, customElements: { define() {}, get() {} } });

const HOUR = 36e5;
const NOW = new Date(2026, 10, 25, 10, 20);
const T0 = new Date(2026, 10, 25, 10, 0).getTime();
const SUN = { state: 'above_horizon', attributes: { next_rising: '2026-11-26T07:05:00+00:00', next_setting: '2026-11-25T15:11:00+00:00' } };
const s = (state, attributes = {}) => ({ state, attributes });
const hour = (i, o = {}) => ({ datetime: new Date(T0 + i * HOUR).toISOString(), condition: 'cloudy', temperature: -4 + Math.sin(i / 4) * 3, humidity: 60, precipitation: 0,
  precipitation_probability: 0, wind_speed: 12, wind_gust_speed: 20, uv_index: 0, ...o });
const hourly = () => Array.from({ length: 168 }, (_, i) => hour(i));
const daily = () => Array.from({ length: 8 }, (_, k) => ({ datetime: new Date(2026, 10, 25 + k).toISOString(), condition: 'cloudy', temperature: -1 + k, templow: -6 + k, precipitation: 0, precipitation_probability: 10, wind_gust_speed: 30 }));
const mk = ({ fc = { hourly: hourly(), daily: daily() }, cfg = {}, extra = {} } = {}) => {
  const all = { 'sun.sun': SUN, 'weather.house': s('cloudy', { temperature: -3, wind_speed: 10, humidity: 80, pressure: 1000, visibility: 10 }) };
  return Object.assign(Object.create(null), api.Data, api.Jetzt, api.Wetter, {
    _cfg: api.normalizeConfig(cfg), fc, st: id => all[id], sv: id => (all[id] ? all[id].state : undefined), on() { return false; }, invalidate() {},
    hass: { config: { latitude: 52.3, longitude: 8.6 }, states: all }, open(m) { this.last = m; }, ...extra,
  });
};
const ts = k => new Date(2026, 10, 25 + k).getTime();

test('the weather block reads the plan weather entity when the card has no weather option', () => {
  const plan = { home: { weather: 'weather.house', outdoor: [{ entity: 'weather.house', attr: 'temperature' }] } };
  const c = mk({ extra: { plan, _weatherId() { return this.plan.home.weather; } } });
  Object.defineProperty(c, 'ctx', { get() { return { plan: this.plan, hass: this.hass }; } });
  const html = c.blockNow(NOW, c.win24(NOW), []);
  assert.ok(!html.includes('class="sx sk"'), 'no skeleton while a weather entity exists');
  assert.ok(html.includes('−3°'), 'the outside temperature of the weather entity');
  assert.ok(html.includes('Vorhersage'), 'the weather entity own temperature is a forecast, not a measurement');
  assert.equal(c.wx().humidity, 80);
});

test('the skeleton shows only while no weather entity exists at all', () => {
  const c = mk({ extra: { st: () => undefined } });
  assert.ok(c.blockNow(NOW, c.win24(NOW), []).includes('class="sx sk"'));
});

test('every negative temperature uses the true minus: chart, strip, summaries, day sheet', () => {
  assert.equal(api.wtDeg(-4), '−4°');
  assert.equal(api.wtDeg(-0.2), '0°');
  const c = mk({ cfg: { weather: 'weather.house' } });
  const week = c.blockWeek(NOW), day = c.blockDay(NOW, c.win24(NOW), []);
  for (const [name, html] of [['week', week], ['day24', day], ['now', c.blockNow(NOW, c.win24(NOW), [])]]) {
    const text = html.replace(/<[^>]*>/g, ' ').replace(/\d+-\d+-\d+/g, '');
    assert.ok(text.includes('−'), `${name} has a true minus`);
    assert.doesNotMatch(text, /(^|[\s(>])-\d/, `${name} has no hyphen minus`);
  }
  c.wtDayOpen(ts(0), NOW);
  const sheet = (c.last.cap + c.last.html).replace(/<[^>]*>/g, ' ');
  assert.ok(sheet.includes('−'));
  assert.doesNotMatch(sheet, /(^|[\s(>])-\d/);
});

test('a unit in a caption is wrapped so the css keeps its case', () => {
  const c = mk({ cfg: { weather: 'weather.house' } });
  const wet = hourly().map((h, i) => (i === 3 ? { ...h, precipitation: 2, condition: 'rainy', precipitation_probability: 90 } : h));
  const cap = mk({ fc: { hourly: wet, daily: daily() }, cfg: { weather: 'weather.house' } });
  assert.match(cap.rainCap(cap.win24(NOW), NOW), /<span class="un">mm<\/span>/);
  const css = readFileSync(new URL('../card/wetter.css', import.meta.url), 'utf8');
  assert.match(css, /\.v-wetter \.un\{[^}]*text-transform:none/);
  assert.match(css, /\.v-wetter \.gt\.g1 \.cap\{[^}]*text-transform:none/);
  assert.match(c.blockDay(NOW, c.win24(NOW), []), /<span class="cap"[^>]*>°C<\/span>/);
});

test('the gust row has a caption with its unit and a value under every hour mark', () => {
  const c = mk({ cfg: { weather: 'weather.house' } });
  const html = c.blockDay(NOW, c.win24(NOW), []);
  assert.match(html, /<span class="wcap cap">Böen <span class="un">km\/h<\/span><\/span>/);
  assert.equal((html.match(/class="wk"/g) || []).length, (html.match(/class="tk[ "]/g) || []).length);
});

test('the fog icon is a cloud over mist lines, never bare lines', () => {
  const svg = api.wtIcon('fog');
  assert.ok(svg.includes('class="cb"'), 'a cloud');
  assert.equal((svg.match(/class="fg /g) || []).length, 2);
});

test('the day sheet keeps 3 or more remaining hours; fewer than three say no hour is left', () => {
  const late = new Date(2026, 10, 25, 22, 30);
  const hs = Array.from({ length: 30 }, (_, i) => hour(i, { datetime: new Date(new Date(2026, 10, 25, 20).getTime() + i * HOUR).toISOString() }));
  const c = mk({ fc: { hourly: hs, daily: daily() } });
  assert.ok(c.wtDayHtml(c.week(new Date(2026, 10, 25, 20, 30)).cols[0], new Date(2026, 10, 25, 20, 30)).includes('pathLength'), 'four hours left: the chart');
  assert.ok(c.wtDayHtml(c.week(new Date(2026, 10, 25, 21, 30)).cols[0], new Date(2026, 10, 25, 21, 30)).includes('pathLength'), 'three hours left: the chart');
  const two = c.wtDayHtml(c.week(late).cols[0], late);
  assert.ok(two.includes('class="wdq"') && !two.includes('pathLength'), 'two hours left: no chart, one quiet line');
  const later = new Date(2026, 10, 25, 23, 30);
  const h = c.wtDayHtml(c.week(later).cols[0], later);
  assert.ok(h.includes('class="wdq"') && h.includes('Keine weiteren Stunden heute'));
  const en = mk({ fc: { hourly: hs, daily: daily() } });
  en.hass.locale = { language: 'en' };
  assert.match(en.wtDayHtml(en.week(later).cols[0], later), /No further hours today/);
});

test('the axis never drops a single label: when "Jetzt" is crowded it keeps every second mark', () => {
  const g = api.wtGeo({ w: 's', contentW: 280 });
  // now at 22:00: midnight is two slots away, the day name is wider than the gap to "Jetzt"
  const win = Array.from({ length: 25 }, (_, i) => ({ d: new Date(2026, 10, 25, 22 + i) }));
  const bare = api.wtAxis(win, 'de');
  const fit = api.wtAxis(win, 'de', g);
  assert.ok(bare.some(m => m.i === 2), 'without geometry the mark at slot two stays');
  assert.ok(!fit.some(m => m.i === 2), 'with geometry the crowded mark has no tick at all');
  assert.ok(fit.every(m => m.label), 'no tick is left without a label');
  assert.ok(fit.slice(2).every((m, k) => m.i - fit[k + 1].i === 6), 'the remaining marks are 6 hours apart');
  assert.equal(fit[0].label, 'Jetzt');
  assert.ok(fit.filter(m => m.label).length >= 4, 'the later marks stay');
});

test('day sheet css: paging keys at equal widths, a lone key spans its row, a plain glyph in the head', () => {
  const css = readFileSync(new URL('../card/wetter.css', import.meta.url), 'utf8');
  assert.match(css, /\.sheet \.wdn > \.wdb:only-child\{grid-column:1\/-1\}/);
  assert.match(css, /\.sheet\[data-sheet="wt-day"\] \.sh-tile\{border:0;background:none/);
});

test('the new strings exist in both languages', () => {
  assert.ok(api.STRINGS.de['wx.no_hours_left'] && api.STRINGS.en['wx.no_hours_left']);
});
