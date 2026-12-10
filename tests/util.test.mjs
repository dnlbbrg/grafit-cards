// v2 helpers in 00-util.js: attr, numOf, featureOn, phaseId, logical (robustness rules 1 to 4).
// Run: node --test tests/util.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../card/src/00-util.js', import.meta.url), 'utf8');
const { attr, numOf, featureOn, phaseId, logical, esc, numText, unitJoin, tempText, batteryLevel } = vm.runInNewContext(`${src}\n({ attr, numOf, featureOn, phaseId, logical, esc, numText, unitJoin, tempText, batteryLevel })`, {});

test('rule 1: attr never throws on a missing state or attribute', () => {
  for (const s of [undefined, null, {}, { attributes: null }, { attributes: {} }]) assert.equal(attr(s, 'x'), undefined);
  assert.equal(attr({ attributes: { x: 0 } }, 'x'), 0);
});

test('rule 2: numOf gives a finite number or null', () => {
  assert.equal(numOf('21.5'), 21.5);
  assert.equal(numOf(' -3 '), -3);
  assert.equal(numOf(0), 0);
  assert.equal(numOf('0'), 0);
  for (const v of ['unavailable', 'unknown', '', '  ', null, undefined, NaN, Infinity, true, {}, []]) assert.equal(numOf(v), null, String(v));
});

test('rule 3: missing supported_features is 0 and no bit is on', () => {
  assert.equal(featureOn(undefined, 1), false);
  assert.equal(featureOn({}, 1), false);
  assert.equal(featureOn({ attributes: { supported_features: 'unknown' } }, 1), false);
  const s = { attributes: { supported_features: 5 } };
  assert.equal(featureOn(s, 1), true);
  assert.equal(featureOn(s, 4), true);
  assert.equal(featureOn(s, 2), false);
  assert.equal(featureOn(s, 0), false);
  assert.equal(featureOn({ attributes: { supported_features: '5' } }, 4), true);
});

test('rule 4: text from HA is escaped and null never prints as text', () => {
  assert.equal(esc('<b>"x"</b>'), '&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
  assert.equal(esc(undefined), '');
  assert.equal(esc(null), '');
  assert.equal(esc(0), '0');
});

test('rule 4: attr hands a real list through untouched and reports a missing one as undefined', () => {
  const options = ['a', 'b'];
  assert.equal(attr({ attributes: { options } }, 'options'), options);
  for (const s of [undefined, null, {}, { attributes: {} }]) assert.equal(attr(s, 'options'), undefined);
  assert.equal(numOf(attr({ attributes: {} }, 'brightness')), null);
});

test('phaseId maps both spellings to English and anything else to null', () => {
  assert.equal(phaseId('morgen'), 'morning');
  assert.equal(phaseId('tag'), 'day');
  assert.equal(phaseId('abend'), 'evening');
  assert.equal(phaseId('nacht'), 'night');
  for (const p of ['morning', 'day', 'evening', 'night']) assert.equal(phaseId(p), p);
  for (const v of ['', 'noon', 'constructor', '__proto__', null, undefined, 3]) assert.equal(phaseId(v), null);
});

test('logical maps physical properties and passes others through', () => {
  assert.equal(logical('margin-left'), 'margin-inline-start');
  assert.equal(logical('padding-bottom'), 'padding-block-end');
  assert.equal(logical('left'), 'inset-inline-start');
  assert.equal(logical('max-width'), 'max-inline-size');
  assert.equal(logical('color'), 'color');
  assert.equal(logical('constructor'), 'constructor');
});

test('numText: a leading hyphen-minus of a number is the real minus, other hyphens stay', () => {
  assert.equal(numText('-3,5'), '\u22123,5');
  assert.equal(numText('-0'), '0');   // zero has no sign
  assert.equal(numText('21,5'), '21,5');
  assert.equal(numText('a-1'), 'a-1');
  assert.equal(numText('-x'), '-x');
  assert.equal(numText(-4), '\u22124');
});

test('unitJoin: narrow no-break space before degrees and percent, no-break space before other units, bare number without unit', () => {
  assert.equal(unitJoin('21,5', '°C'), '21,5\u202F°C');
  assert.equal(unitJoin('70', '°F'), '70\u202F°F');
  assert.equal(unitJoin('40', '%'), '40\u202F%');
  assert.equal(unitJoin('5', 'W'), '5\u00A0W');
  assert.equal(unitJoin('1,2', 'kWh'), '1,2\u00A0kWh');
  for (const u of [undefined, null, '']) assert.equal(unitJoin('7', u), '7');
});

test('tempText: "20,9 °C", the short "20,9°", a real minus and the unit given', () => {
  assert.equal(tempText(20.9), '20,9\u202F°C');
  assert.equal(tempText(20.94, '°C', { short: true }), '20,9°');
  assert.equal(tempText(-3, '°C'), '\u22123,0\u202F°C');
  assert.equal(tempText(68, '°F'), '68,0\u202F°F');
  assert.equal(tempText(20.9, '°C', { lng: 'en' }), '20.9\u202F°C');
});

test('watts and wattsText give the decimal separator of the language', () => {
  const { watts, wattsText } = vm.runInNewContext(`${src}\n({ watts, wattsText })`, {});
  assert.equal(wattsText(1400, 'de'), '1,4 kW');
  assert.equal(wattsText(1400, 'en'), '1.4 kW');
  assert.equal(wattsText(1400), '1,4 kW', 'German stays the default');
  assert.equal(wattsText(950.4, 'en'), '950 W');
  assert.deepEqual(JSON.parse(JSON.stringify(watts(-2500, 'en'))), { v: '2.5', u: 'kW' });
});

test('numText: a value that rounds to zero never shows a minus', () => {
  for (const z of ['-0', '-0,0', '-0.0', '-0,00']) assert.equal(numText(z), z.slice(1), z);
  assert.equal(tempText(-0.04), '0,0\u202F°C');
  assert.equal(tempText(-0.04, '°C', { short: true }), '0,0°');
  assert.equal(numText('-0,5'), '\u22120,5');
  assert.equal(numText('-10'), '\u221210');
  assert.equal(numText('-0,05 °C'), '\u22120,05 °C');
});

test('batteryLevel: a sensor reads 0..100, a binary sensor on is 0 and off is 100, everything else is null', () => {
  const st = (state, dc = 'battery') => ({ state, attributes: { device_class: dc } });
  assert.equal(batteryLevel('sensor.a', st('14.9')), 14.9);
  assert.equal(batteryLevel('sensor.a', st('0')), 0);
  assert.equal(batteryLevel('sensor.a', st('100')), 100);
  for (const v of ['-1', '101', 'unavailable', 'unknown', '', 'abc']) assert.equal(batteryLevel('sensor.a', st(v)), null, v);
  assert.equal(batteryLevel('binary_sensor.a', st('on')), 0);
  assert.equal(batteryLevel('binary_sensor.a', st('off')), 100);
  assert.equal(batteryLevel('binary_sensor.a', st('unavailable')), null);
  assert.equal(batteryLevel('sensor.a', st('5', 'temperature')), null);
  assert.equal(batteryLevel('lock.a', st('5')), null);
  assert.equal(batteryLevel('sensor.a', undefined), null);
});
