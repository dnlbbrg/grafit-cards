// Weather view: no empty rain axis on a dry day, a late-evening day chart with an hour axis and a named now line.
// Run: node --test tests/wetter-dry-day.test.mjs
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
const NOW = new Date(2026, 10, 25, 10, 20), LATE = new Date(2026, 10, 25, 21, 20);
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

const wet = i => (i >= 4 && i < 8 ? { precipitation: 1.5, precipitation_probability: 80 } : {});
test('the 24 hour chart shows the mm axis caption only when rain bars exist', () => {
  const dry = mk({ cfg: { weather: 'weather.house' } });
  assert.ok(!dry.blockDay(NOW, dry.win24(NOW), []).includes('>mm</span>'), 'dry: no orphan mm unit');
  const rainy = mk({ cfg: { weather: 'weather.house' }, fc: { hourly: Array.from({ length: 168 }, (_, i) => hour(i, wet(i))), daily: daily() } });
  assert.ok(rainy.blockDay(NOW, rainy.win24(NOW), []).includes('>mm</span>'), 'wet: the unit stays');
});

test('the day chart late in the evening labels every remaining hour and names the now line', () => {
  const c = mk({ cfg: { weather: 'weather.house' } });
  const h = c.wtDayHtml(c.week(LATE).cols[0], LATE);
  assert.ok(h.includes('class="wdc"'), 'a chart, not the empty text');
  assert.deepEqual([...h.matchAll(/class="hl"[^>]*>(\d+)</g)].map(m => +m[1]), [22, 23], 'an hour label per upcoming point (21 sits under the now line at 21:20)');
  assert.match(h, /class="hl nt"[^>]*>Jetzt</, 'the now line carries its name');
  const noon = c.wtDayHtml(c.week(NOW).cols[0], NOW);
  assert.match(noon, /class="hl nt"[^>]*>Jetzt</, 'a full chart names the now line too');
});

test('a dry 24 hour chart reserves no rain band: shorter plot, no bars, --rain 0', () => {
  const dry = mk({ cfg: { weather: 'weather.house' } }), rainy = mk({ cfg: { weather: 'weather.house' }, fc: { hourly: Array.from({ length: 168 }, (_, i) => hour(i, wet(i))), daily: daily() } });
  const d = dry.blockDay(NOW, dry.win24(NOW), []), r = rainy.blockDay(NOW, rainy.win24(NOW), []);
  const ph = h => +h.match(/--ph:(\d+)px/)[1];
  assert.match(d, /--rain:0px/);
  assert.ok(!d.includes('class="rb"'), 'no bar columns');
  assert.ok(ph(d) < ph(r), `dry plot ${ph(d)} is shorter than the wet one ${ph(r)}`);
  assert.match(r, /--rain:\d{2,}px/);
});

test('with a plot geometry the first mark after Jetzt keeps a full 3 hour gap', () => {
  const g = api.wtGeo({ w: 'l', contentW: 1000 });
  for (const h of [20, 21, 22, 23]) {
    const win = Array.from({ length: 25 }, (_, i) => ({ d: new Date(2026, 10, 25, h + i) }));
    const [, next] = api.wtAxis(win, 'de', g).filter(m => m.label);
    assert.ok(next.i >= 3, `now at ${h}: first mark at slot ${next.i}`);
  }
  const late = api.wtAxis(Array.from({ length: 25 }, (_, i) => ({ d: new Date(2026, 10, 25, 22 + i) })), 'de', g).filter(m => m.label);
  assert.equal(late[1].day, true, 'the day name moves on to the next 3 hour mark');
});
