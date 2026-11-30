// English strings: every key of the German table exists (and the other way round), the English sentence rules hold.
// Run: node --test tests/strings-en.test.mjs
import { test } from 'node:test';
import { stringsFiles } from './lib/load.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const here = new URL('../card/src/', import.meta.url);
const read = f => readFileSync(new URL(f, here), 'utf8');
const files = ['03-i18n', ...stringsFiles('de'), ...stringsFiles('en')].map(n => read(`${n}.js`));
const api = vm.runInNewContext(`${files.join('\n')}\n({ STRINGS, SENT, LEX, t, plural, missingKeys })`, {});
const { STRINGS, SENT, LEX, t, plural } = api;

test('every key of the German table exists in English and the other way round', () => {
  const de = Object.keys(STRINGS.de), en = Object.keys(STRINGS.en);
  assert.deepEqual(de.filter(k => !(k in STRINGS.en)), []);
  assert.deepEqual(en.filter(k => !(k in STRINGS.de)), []);
  assert.deepEqual([...api.missingKeys('de')], []);
});

test('values have the same shape and the same placeholders as the German ones', () => {
  const ph = v => [...new Set(String(typeof v === 'object' ? v.other : v).match(/\{\w+\}/g) || [])].sort();
  const bad = [];
  for (const [k, de] of Object.entries(STRINGS.de)) {
    const en = STRINGS.en[k];
    if (typeof en !== typeof de) { bad.push(`${k}: shape`); continue; }
    if (typeof de === 'object') { if (!en.one || !en.other) bad.push(`${k}: one/other`); }
    // wx.dwd_warnings etc. may drop {n} in one form only, compare the "other" forms
    if (ph(de).join() !== ph(en).join()) bad.push(`${k}: ${ph(de)} vs ${ph(en)}`);
  }
  assert.deepEqual(bad, []);
});

test('no English value is empty, German looking or carries a dash', () => {
  const stop = /\b(und|der|die|das|nicht|ist|mit|für|noch|bis|ab)\b|[äöüß]/i;
  const bad = [];
  const texts = [];
  for (const [k, v] of Object.entries(STRINGS.en)) for (const s of typeof v === 'object' ? Object.values(v) : [v]) texts.push([k, s]);
  for (const [k, s] of texts) {
    if (!s.trim()) bad.push(`${k}: empty`);
    if (stop.test(s)) bad.push(`${k}: German word in "${s}"`);
    if (/[—–]/.test(s)) bad.push(`${k}: dash`);
    if (/\s{2,}/.test(s)) bad.push(`${k}: double space`);
    if (/\bund,|, und\b/.test(s)) bad.push(`${k}: und`);
  }
  assert.deepEqual(bad, []);
});

test('LEX.en has the keys of LEX.de with the same types, waste keys exist', () => {
  for (const k of Object.keys(LEX.de)) {
    assert.ok(k in LEX.en, `LEX.en.${k}`);
    assert.equal(Object.prototype.toString.call(LEX.en[k]), Object.prototype.toString.call(LEX.de[k]), k);
  }
  assert.equal(LEX.en.days.length, 7);
  assert.equal(LEX.en.daysShort.length, 7);
  assert.equal(LEX.en.months.length, 12);
  assert.equal(LEX.en.compass.length, 8);
  for (const [re, key] of LEX.en.waste) { assert.equal(typeof re.test, "function"); assert.ok(STRINGS.en[key], key); }
  const kind = title => (LEX.en.waste.find(([re]) => re.test(title)) || [])[1];
  assert.equal(kind('General waste'), 'agenda.waste_residual');
  assert.equal(kind('Yellow bin'), 'agenda.waste_yellow');
  assert.equal(kind('Organic waste'), 'agenda.waste_biological');
  assert.equal(kind('Paper'), 'agenda.waste_paper');
  assert.ok(LEX.en.holiday.test('Bank holiday') && LEX.en.outdoor.test('Garden light') && !LEX.en.outdoor.test('About'));
});

test('weather sentences read as English and follow the sentence rules', () => {
  const base = { tomorrow: false, fromNow: true, rainHour: null, rainNow: false, hi: null, lo: null, empty: false };
  assert.equal(SENT.en.weather({ ...base, empty: true }), '');
  assert.equal(SENT.en.weather({ ...base, hi: 21 }), 'Dry, up to 21°.');
  assert.equal(SENT.en.weather({ ...base, rainNow: true, hi: 12 }), 'Raining now, up to 12°.');
  assert.equal(SENT.en.weather({ ...base, rainHour: 15, hi: 14 }), 'Rain from 15:00, up to 14°.');
  assert.equal(SENT.en.weather({ ...base, tomorrow: true, rainHour: 9 }), 'Rain tomorrow from 9:00.');
  assert.equal(SENT.en.weather({ ...base, tomorrow: true, lo: 3, hi: 8 }), 'Dry tomorrow, only 3° early.');
  assert.equal(SENT.en.weather({ ...base, tomorrow: true, lo: 9, hi: 18 }), 'Dry tomorrow, up to 18°.');
  const outs = [
    SENT.en.weatherSummary({ warn: { day: 'Today', name: 'Gusts', top: 'up to 70 km/h' }, rain: { kind: 'now', wet: 'rain', end: 17 }, tomorrow: { hi: 10, lo: 2 } }),
    SENT.en.weatherSummary({ warn: null, rain: { kind: 'ahead', wet: 'snow', first: 14, total: '3' }, tomorrow: { hi: 4, lo: null } }),
    SENT.en.weatherSummary({ warn: null, rain: { kind: 'dry', evening: true }, tomorrow: { hi: 20, lo: 11 } }),
    SENT.en.weatherSummary({ warn: null, rain: { kind: 'dry', evening: false, last: 11 }, tomorrow: null }),
    SENT.en.weatherSummary({ warn: null, rain: { kind: 'now', wet: 'hail', end: null }, tomorrow: null }),
  ];
  assert.deepEqual(outs, [
    'Today Gusts up to 70 km/h. Rain until 17:00.',
    'Snow from 14:00, 3 mm in total. Tomorrow up to 4.',
    'Dry until tomorrow evening. Tomorrow up to 20, 11 early.',
    'Dry until 11:00 tomorrow.',
    'Hail continues.',
  ]);
  for (const s of outs) {
    assert.doesNotMatch(s, /undefined|\{|\s{2}|[—–]|, und|und,|[äöüß]|\bund\b/i);
  }
});

test('t and plural answer in English', () => {
  assert.equal(t('state.open', undefined, 'en'), 'Open');
  assert.equal(plural('agenda.count', 1, undefined, 'en'), '1 event');
  assert.equal(plural('agenda.count', 3, undefined, 'en'), '3 events');
  assert.equal(plural('wx.dwd_warnings', 2, undefined, 'en'), 'DWD · 2 warnings');
});

const isRe = v => Object.prototype.toString.call(v) === '[object RegExp]';
test('the contract surface of section 4 exists in English', () => {
  for (const k of ['weather', 'weatherSummary', 'room', 'masthead', 'night', 'attention', 'agenda', 'count']) assert.equal(typeof SENT.en[k], 'function', `SENT.en.${k}`);
  for (const k of ['holiday', 'vacation', 'birthday', 'outdoor', 'bedroom', 'wholeHouse', 'tempExclude', 'appliances']) assert.ok(isRe(LEX.en[k]), `LEX.en.${k}`);
  assert.ok(Array.isArray(LEX.en.waste));
  assert.deepEqual(Object.keys(LEX.en.phaseWords), ['morning', 'day', 'evening', 'night', 'away']);
  assert.ok(Object.values(LEX.en.phaseWords).every(isRe));
  for (const id of ['grafit_hide', 'grafit_favorite', 'grafit_scene', 'grafit_morning', 'grafit_day', 'grafit_evening', 'grafit_night', 'grafit_main', 'grafit_night_check', 'grafit_attention', 'grafit_wall']) assert.ok(LEX.en.labels[id], id);
  const nouns = Object.keys(STRINGS.en).filter(k => k.startsWith('noun.'));
  assert.ok(nouns.length > 0);
  for (const k of nouns) { assert.deepEqual(Object.keys(STRINGS.en[k]).sort(), ['g', 'one', 'other'], k); assert.deepEqual(Object.keys(STRINGS.de[k]).sort(), ['g', 'one', 'other'], k); }
});

test('count, room, masthead, night, attention and agenda read as English and follow the sentence rules', () => {
  assert.equal(SENT.en.count(1, 'light'), 'One\u00A0light');
  assert.equal(SENT.en.count(2, 'light'), 'Two\u00A0lights');
  assert.equal(SENT.en.count(12, 'window', { cap: false }), 'twelve\u00A0windows');
  assert.equal(SENT.en.count(13, 'light'), '13\u00A0lights');
  const f = (key, rank, extra = {}) => ({ key, rank, ...extra });
  const plain = x => x.replace(/\u00A0/g, ' ');
  const room = plain(SENT.en.room([f('fan_on', 9), f('lights_on', 1, { n: 2 }), f('window_open', 2, { vars: { name: 'Window' } }), f('air_bad', 3), f('humidity', 4, { vars: { pct: 60 } })]));
  assert.equal(room, 'Two lights on. Window open. Air quality is poor.');
  assert.equal(SENT.en.room([]), '');
  assert.equal(plain(SENT.en.masthead([f('person_away', 1, { vars: { name: 'Sam' } }), f('persons_away', 2, { n: 3 }), f('waste_tomorrow', 3, { vars: { kind: 'paper' } })])), 'Sam is away. Three people away. Put out the paper bin.');
  assert.equal(SENT.en.night([f('all_closed', 1), f('alarm_at', 2, { vars: { time: '6:30' } })]), 'Everything is closed. Alarm at 6:30.');
  assert.equal(SENT.en.night([f('open', 1, { vars: { names: ['Door', 'Garage', 'Window'] } })]), 'Door, Garage and Window still open.');
  const item = (kind, name) => ({ prio: 1, kind, entity: null, vars: { name }, view: 'home' });
  assert.equal(SENT.en.attention([item('alarm', 'Smoke'), item('lock_jammed', 'Front door'), item('timer', 'Tea')], 2), 'Alarm: Smoke. Front door is jammed and 3 more.');
  assert.equal(SENT.en.attention([], 0), '');
  // more counts the items outside the list, the list items beyond two are added once
  assert.equal(SENT.en.attention([item('alarm', 'Smoke'), item('timer', 'Tea')], 3), 'Alarm: Smoke. Tea is done and 3 more.');
  assert.equal(SENT.en.attention([item('alarm', 'Smoke'), item('timer', 'Tea'), item('timer', 'Pie')], 0), 'Alarm: Smoke. Tea is done and 1 more.');
  assert.equal(SENT.en.attention([item('alarm', 'Smoke')], 0), 'Alarm: Smoke.');
  assert.equal(SENT.en.agenda([{ key: 'free_today', rank: 1 }, { key: 'nothing_tomorrow', rank: 2 }]), 'Free today. Nothing on tomorrow.');
  const all = [room, SENT.en.masthead([f('all_home', 1)]), SENT.en.attention([item('doorbell', 'Front')], 0)];
  for (const s of all) assert.doesNotMatch(s, /undefined|\{|\s{2}|[—–]|, und|und,|[äöüß]|\bund\b/i);
});
