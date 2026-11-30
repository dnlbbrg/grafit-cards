// The day phase: phase sensor, night entity until morning, time rule with boundary minutes.
// Run: node --test tests/phase.test.mjs
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import { stringsFiles } from './lib/load.mjs';
import assert from 'node:assert/strict';
// values made inside the vm have another Object prototype: compare them as plain JSON
const same = (a, b, m) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, m);
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = ['00-util', '02-config', '03-migrate', '03-i18n', ...stringsFiles('de')].map(n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8')).join('\n');
const { normalizeConfig: norm, phaseByTime, phaseOf } = vm.runInNewContext(`${src}\n({ normalizeConfig, phaseByTime, phaseOf })`, {});
const at = (h, m = 0, d = 24) => new Date(2026, 9, d, h, m);
const s = (state, extra = {}) => ({ state, attributes: {}, ...extra });

test('the time rule changes exactly on the boundary minutes', () => {
  const c = norm({});
  const rows = [[0, 0, 'nacht'], [4, 59, 'nacht'], [5, 0, 'morgen'], [9, 59, 'morgen'], [10, 0, 'tag'], [16, 59, 'tag'],
    [17, 0, 'abend'], [22, 59, 'abend'], [23, 0, 'nacht'], [23, 59, 'nacht']];
  for (const [h, m, want] of rows) assert.equal(phaseByTime(c, at(h, m)), want, `${h}:${m}`);
});

test('phase_times move the boundaries', () => {
  const c = norm({ phase_times: { morning: '06:30', day: '11:00', evening: '18:15', night: '21:00' } });
  assert.equal(phaseByTime(c, at(6, 29)), 'nacht');
  assert.equal(phaseByTime(c, at(6, 30)), 'morgen');
  assert.equal(phaseByTime(c, at(18, 14)), 'tag');
  assert.equal(phaseByTime(c, at(18, 15)), 'abend');
  assert.equal(phaseByTime(c, at(21, 0)), 'nacht');
});

test('the phase sensor wins, with German and English values', () => {
  const c = norm({ phase_entity: 'sensor.p' });
  const map = { morgen: 'morgen', tag: 'tag', abend: 'abend', nacht: 'nacht', morning: 'morgen', day: 'tag', evening: 'abend', night: 'nacht' };
  for (const [v, want] of Object.entries(map)) assert.equal(phaseOf(c, { 'sensor.p': s(v) }, at(12)), want, v);
});

test('a phase sensor with another state falls back to the time rule', () => {
  const c = norm({ phase_entity: 'sensor.p' });
  assert.equal(phaseOf(c, { 'sensor.p': s('unavailable') }, at(12)), 'tag');
  assert.equal(phaseOf(c, {}, at(18)), 'abend');
  assert.equal(phaseOf(c, undefined, at(18)), 'abend');
});

test('the night entity holds night until the next morning time', () => {
  const c = norm({ night_entity: 'input_boolean.n' });
  const on = since => ({ 'input_boolean.n': s('on', { last_changed: since.toISOString() }) });
  // switched on at 21:30: evening is night, 04:59 still, 05:00 is morning again
  assert.equal(phaseOf(c, on(at(21, 30)), at(21, 45)), 'nacht');
  assert.equal(phaseOf(c, on(at(21, 30)), at(4, 59, 25)), 'nacht');
  assert.equal(phaseOf(c, on(at(21, 30)), at(5, 0, 25)), 'morgen');
  // switched on at 02:00: night ends the same morning at 05:00
  assert.equal(phaseOf(c, on(at(2, 0)), at(4, 59)), 'nacht');
  assert.equal(phaseOf(c, on(at(2, 0)), at(5, 0)), 'morgen');
  // off: the time rule
  assert.equal(phaseOf(c, { 'input_boolean.n': s('off') }, at(21, 45)), 'abend');
});

test('the night entity without last_changed counts from the evening to the morning', () => {
  const c = norm({ night_entity: 'input_boolean.n' });
  const st = { 'input_boolean.n': s('on') };
  assert.equal(phaseOf(c, st, at(12)), 'tag');
  assert.equal(phaseOf(c, st, at(17)), 'nacht');
  assert.equal(phaseOf(c, st, at(4, 59)), 'nacht');
});

test('the phase sensor beats the night entity', () => {
  const c = norm({ phase_entity: 'sensor.p', night_entity: 'input_boolean.n' });
  const st = { 'sensor.p': s('tag'), 'input_boolean.n': s('on', { last_changed: at(21).toISOString() }) };
  assert.equal(phaseOf(c, st, at(22)), 'tag');
});
