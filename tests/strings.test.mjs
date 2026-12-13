// German strings: every key the sources use exists, no German literal is left outside the strings files, the v1 sentence builders.
// Run: node --test tests/strings.test.mjs
import { test } from 'node:test';
import { stringsFiles } from './lib/load.mjs';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const dir = new URL('../card/src/', import.meta.url);
const files = readdirSync(dir).filter(f => f.endsWith('.js')).sort();
const read = f => readFileSync(new URL(f, dir), 'utf8');
const api = vm.runInNewContext(`${['03-i18n', ...stringsFiles('de')].map(n => read(`${n}.js`)).join('\n')}\n({ STRINGS, SENT, LEX, t, plural, DAYS })`, {});
const keys = new Set(Object.keys(api.STRINGS.de));
// the files that may hold German text: the strings files and the v1 demo household (contracts section 17, item 8)
const allowed = f => /^04-(strings|hyph)-/.test(f) || f === '07-demo-config.js' || f === '08-demo.js';
const code = f => read(f).split('\n').map(l => l.replace(/(^|\s)\/\/.*$/, '')).filter(l => !/^\s*\*/.test(l)).join('\n');

test('every key a source file asks for exists in STRINGS.de', () => {
  const NS = 'common|state|nav|picker|agenda|home|energy|media|night|wx|err|editor';
  const lit = new RegExp(`['"\`]((?:${NS})\\.[a-z0-9_.$\\{\\}]*)['"\`]`, 'g');
  const missing = [];
  const configPaths = new Set(['night.scene', 'night.checks', 'home.blocks', 'home.parts', 'home.wide', 'home.rooms']);   // config option names that look like keys
  for (const f of files.filter(f => !allowed(f))) {
    // every key-shaped literal in the file, not only on lines that call tDe or plural (keys can travel through variables and helpers)
    for (const [, k] of code(f).matchAll(lit)) {
      if (configPaths.has(k)) continue;
      if (k.includes('${')) { if (![...keys].some(x => x.startsWith(k.slice(0, k.indexOf('${'))))) missing.push(`${f}: ${k}`); }
      else if (!keys.has(k)) missing.push(`${f}: ${k}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('the keys that are built at run time exist', () => {
  const want = [1, 2, 3, 4].map(n => `wx.level_${n}`);
  for (const c of ['sunny', 'clear_night', 'partlycloudy', 'cloudy', 'fog', 'rainy', 'pouring', 'windy', 'windy_variant', 'snowy', 'snowy_rainy', 'hail', 'lightning', 'lightning_rainy', 'exceptional']) want.push(`wx.cond_${c}`);
  for (const w of ['rain', 'sleet', 'snow', 'hail']) want.push(`wx.wet_${w}`);
  for (const c of ['not_object', 'not_list', 'not_text', 'not_bool', 'not_enum', 'not_number', 'not_time', 'not_entity', 'wrong_domain', 'not_entity_or_object']) want.push(`err.${c}`);
  for (const [, key] of api.LEX.de.waste) want.push(key);
  assert.deepEqual(want.filter(k => !keys.has(k)), []);
});

test('a missing key gives an empty string, never the key name, and an unknown placeholder stays empty', () => {
  assert.equal(api.t('nav.does_not_exist', undefined, 'de'), '');
  assert.equal(api.t('agenda.span', { from: 'a' }, 'de'), 'a bis ');
  assert.equal(api.plural('agenda.count', 1, undefined, 'de'), '1 Termin');
  assert.equal(api.plural('agenda.count', 3, undefined, 'de'), '3 Termine');
});

test('no German literal is left outside the strings files', () => {
  const words = /\b(Heute|Morgen|Uhr|Termine?|Schlie(ß|ss)en|Abbrechen|Ganzt(ä|ae)gig|Trocken|Regen|Lautst(ä|ae)rke|Fehler|Gute Nacht|Hinweise?|Wetterdaten)\b|[äöüÄÖÜß]/;
  const hits = [];
  for (const f of files.filter(f => !allowed(f))) {
    code(f).split('\n').forEach((l, i) => { if (words.test(l)) hits.push(`${f}:${i + 1}: ${l.trim().slice(0, 80)}`); });
  }
  assert.deepEqual(hits, []);
});

test('the v1 weather sentence: rain, rain now, dry, dry and cold tomorrow, nothing to say', () => {
  const w = { tomorrow: false, fromNow: true, rainHour: null, rainNow: false, hi: 14, lo: 8, empty: false };
  const s = f => api.SENT.de.weather({ ...w, ...f });
  assert.equal(s({ rainHour: 15 }), 'Ab 15 Uhr Regen, bis 14°.');
  assert.equal(s({ rainHour: 15, tomorrow: true, hi: null }), 'Morgen ab 15 Uhr Regen.');
  assert.equal(s({ rainNow: true }), 'Gerade Regen, bis 14°.');
  assert.equal(s({}), 'Trocken, bis 14°.');
  assert.equal(s({ tomorrow: true, hi: null }), 'Morgen trocken.');
  assert.equal(s({ tomorrow: true, lo: 3 }), 'Morgen trocken, früh nur 3°.');
  assert.equal(s({ empty: true }), '');
});

test('the v1 weather summary takes the first two parts', () => {
  const s = f => api.SENT.de.weatherSummary({ warn: null, rain: null, tomorrow: null, ...f });
  assert.equal(s({ rain: { kind: 'ahead', wet: 'rain', first: '15', total: '2,5' }, tomorrow: { hi: '14°', lo: '8°' } }), 'Ab 15 Uhr Regen, zusammen 2,5 mm. Morgen bis 14°, früh 8°.');
  assert.equal(s({ warn: { day: 'Jetzt', name: 'Sturmböen', top: 'bis 70 km/h' }, rain: { kind: 'now', wet: 'snow', end: '18' }, tomorrow: { hi: '3°', lo: null } }), 'Jetzt Sturmböen bis 70 km/h. Schnee noch bis 18 Uhr.');
  assert.equal(s({ rain: { kind: 'dry', evening: true, last: '20' } }), 'Trocken bis morgen Abend.');
  assert.equal(s({ rain: { kind: 'dry', evening: false, last: '12' }, tomorrow: { hi: '9°', lo: null } }), 'Trocken bis morgen 12 Uhr. Morgen bis 9°.');
  assert.equal(s({}), '');
});

test('the German day and month names feed dateLong', () => {
  assert.equal(api.DAYS[0], 'Sonntag');
  assert.equal(api.LEX.de.months[2], 'März');
});

test('German nouns carry gender and count words follow it', () => {
  for (const k of Object.keys(api.STRINGS.de).filter(k => k.startsWith('noun.'))) assert.match(api.STRINGS.de[k].g, /^[mfn]$/, k);
  assert.equal(api.SENT.de.count(1, 'light'), 'Ein\u00A0Licht');
  assert.equal(api.SENT.de.count(1, 'door'), 'Eine\u00A0Tür');
  assert.equal(api.SENT.de.count(2, 'light'), 'Zwei\u00A0Lichter');
  assert.equal(api.SENT.de.count(12, 'window', { cap: false }), 'zwölf\u00A0Fenster');
  assert.equal(api.SENT.de.count(13, 'door'), '13\u00A0Türen');
});

test('attention: more counts items outside the list, list items beyond two are added once', () => {
  const item = (kind, name) => ({ prio: 1, kind, entity: null, vars: { name }, view: 'home' });
  const a = item('alarm', 'Rauch'), b = item('timer', 'Tee'), c = item('lock_jammed', 'Haustür');
  assert.equal(api.SENT.de.attention([a, b], 3), 'Alarm: Rauch. Tee ist fertig und 3 weitere.');
  assert.equal(api.SENT.de.attention([a, b, c], 0), 'Alarm: Rauch. Tee ist fertig und 1 weitere.');
  assert.equal(api.SENT.de.attention([a, b, c], 2), 'Alarm: Rauch. Tee ist fertig und 3 weitere.');
  assert.equal(api.SENT.de.attention([a], 0), 'Alarm: Rauch.');
  assert.equal(api.SENT.de.attention([], 4), '');
});

test('no German strategy or ui string has a comma next to "und"', () => {
  const bad = Object.entries(api.STRINGS.de).filter(([k, v]) => /^(strategy|ui)\./.test(k) && typeof v === 'string' && /,\s*und\b|\bund\s*,/i.test(v));
  assert.ok(Object.keys(api.STRINGS.de).some(k => k.startsWith('strategy.')), 'strategy strings are loaded');
  assert.deepEqual(bad, []);
});
