// E-ink: rounding, refresh stamp, still route, ready signal (never when unauthenticated), css rules, strings.
// Run: node --test tests/eink.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadSrc } from './lib/load.mjs';

const E = loadSrc(['87-eink'], ['Eink', 'STRINGS', 'missingKeys', 'LANGS'], { URLSearchParams });
const { Eink } = E;
const at = (h, m) => new Date(2026, 10, 24, h, m, 30);
const user = { user: { id: 'u1', is_admin: false }, states: { 'light.a': { state: 'on' } } };

test('round: whole numbers, comma strings, junk gives null', () => {
  assert.equal(Eink.round(21.5), 22);
  assert.equal(Eink.round(21.4), 21);
  assert.equal(Eink.round('19,6'), 20);
  assert.equal(Eink.round('abc'), null);
  assert.equal(Eink.round(''), null);
  assert.equal(Eink.round(null), null);
  assert.equal(Eink.round(NaN), null);
});

test('stamp rounds down to the refresh step', () => {
  assert.equal(Eink.stamp(at(14, 37), 15), '14:30');
  assert.equal(Eink.stamp(at(14, 59), 30), '14:30');
  assert.equal(Eink.stamp(at(9, 5), 1), '09:05');
  assert.equal(Eink.stamp(at(23, 59), 60), '23:00');
  assert.equal(Eink.stamp(at(0, 14), 15), '00:00');
  assert.equal(Eink.stamp(at(14, 37), 0), '14:30');          // junk step falls back to 15
  assert.equal(Eink.stamp(at(14, 37), 'x'), '14:30');
});

test('label carries the stamp in both languages', () => {
  assert.equal(Eink.label(at(14, 37), 15, 'de'), 'Stand 14:30');
  assert.equal(Eink.label(at(14, 37), 15, 'en'), 'As of 14:30');
});

test('isStill reads the flag', () => {
  assert.equal(Eink.isStill('?grafit-screen=eink&grafit-still'), true);
  assert.equal(Eink.isStill('?grafit-screen=eink'), false);
  assert.equal(Eink.isStill(''), false);
  assert.equal(Eink.isStill(undefined), false);
});

test('authenticated needs a user and states', () => {
  assert.equal(Eink.authenticated(user), true);
  assert.equal(Eink.authenticated(null), false);
  assert.equal(Eink.authenticated({ states: user.states }), false);
  assert.equal(Eink.authenticated({ user: user.user, states: {} }), false);
  assert.equal(Eink.authenticated({ user: {}, states: user.states }), false);
});

test('signal sets grafit-ready only when still, loaded and authenticated', () => {
  const S = '?grafit-screen=eink&grafit-still';
  const doc = () => ({ title: 'Home' });
  let d = doc();
  assert.equal(Eink.signal(d, user, true, S), true);
  assert.equal(d.title, 'grafit-ready');
  d = doc(); assert.equal(Eink.signal(d, null, true, S), false); assert.equal(d.title, 'Home');            // login page
  d = doc(); assert.equal(Eink.signal(d, { states: user.states }, true, S), false); assert.equal(d.title, 'Home');
  d = doc(); assert.equal(Eink.signal(d, user, false, S), false); assert.equal(d.title, 'Home');           // data not in yet
  d = doc(); assert.equal(Eink.signal(d, user, true, '?grafit-screen=eink'), false); assert.equal(d.title, 'Home'); // not the still route
  assert.equal(Eink.signal(null, user, true, S), false);
});

test('eink.css: no motion, 2 px rules, weight 500, no colour', () => {
  const css = readFileSync(new URL('../card/eink.css', import.meta.url), 'utf8');
  assert.match(css, /animation:none !important/);
  assert.match(css, /transition:none !important/);
  assert.match(css, /border-width:2px/);
  assert.match(css, /font-weight:500/);
  assert.match(css, /max\(16px,1em\)/);
  assert.equal(/#[0-9a-f]{3,6}/gi.test(css.replace(/#(000|fff)\b/gi, '')), false, 'only black and white');
});

test('eink.css: nav links are on the 16 px floor (the Home nav sets 0.8 of the body size)', () => {
  const css = readFileSync(new URL('../card/eink.css', import.meta.url), 'utf8');
  assert.match(css, /\.nav a\)\{font-size:max\(16px,1em\) !important/);
});

test('strings complete in both languages', () => {
  for (const l of E.LANGS) assert.deepEqual([...E.missingKeys(l)], [], l);
});

test('eink.css: the v1 status wraps under the tabs and the underline stays inside the head', () => {
  const css = readFileSync(new URL('../card/eink.css', import.meta.url), 'utf8');
  assert.match(css, /\.v-jetzt \.status\{[^}]*flex-wrap:wrap/);
  assert.match(css, /\.nav \.ul\{bottom:0\}/);
});
