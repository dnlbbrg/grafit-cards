// Rail, dial and word row (contracts 10.2): markup, keyboard, snapping, drag with one release call.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const S = loadSrc(['41-rail'], ['railHtml', 'dialHtml', 'wordRowHtml', 'railKey', 'railDown', 'railSnap', 'missingKeys', 't'], stubContext());
const M = (o = {}) => ({ id: 'light.a', attr: 'brightness', min: 0, max: 100, step: 5, value: 60, text: '60 %', label: 'Lamp',
  call: { domain: 'light', service: 'turn_on', field: 'brightness_pct' }, ...o });
const key = (k, m) => S.railKey({ key: k }, m);

test('railHtml is a labelled slider with valuenow, range and localised valuetext', () => {
  const h = S.railHtml(M({ label: 'Lamp "A"', text: '60 %' }));
  for (const a of ['role="slider"', 'tabindex="0"', 'aria-valuenow="60"', 'aria-valuemin="0"', 'aria-valuemax="100"', 'aria-valuetext="60 %"', 'data-a="rail"', 'data-p="light.a"', '--v:60%'])
    assert.ok(h.includes(a), a);
  assert.ok(h.includes('aria-label="Lamp &quot;A&quot;"'));
});

test('railKey: arrows step, Page moves 10 percent of the range, Home and End jump, other keys are ignored', () => {
  const m = M();
  assert.equal(key('ArrowRight', m), 65);
  assert.equal(key('ArrowUp', m), 65);
  assert.equal(key('ArrowLeft', m), 55);
  assert.equal(key('ArrowDown', m), 55);
  assert.equal(key('PageUp', m), 70);
  assert.equal(key('PageDown', m), 50);
  assert.equal(key('Home', m), 0);
  assert.equal(key('End', m), 100);
  assert.equal(key('a', m), null);
  assert.equal(key('End', M({ value: 100 })), null);
  assert.equal(key('ArrowRight', M({ value: 98 })), 100);
});

test('railKey snaps to the step grid and keeps decimals clean', () => {
  const m = M({ attr: 'target', min: 7, max: 30, step: 0.5, value: 21.5 });
  assert.equal(key('ArrowRight', m), 22);
  assert.equal(key('PageUp', m), 24);
  assert.equal(key('ArrowLeft', M({ min: 0, max: 1, step: 0.1, value: 0.3 })), 0.2);
});

function fakeEl(w = 200, figClass = '.rail-fig', nTicks = 0) {
  const attrs = {}, css = {}, cls = new Set(), l = {};
  const fig = { textContent: '' };
  const ticks = Array.from({ length: nTicks }, () => { const c = new Set(); return { c, classList: { toggle: (k, on) => (on ? c.add(k) : c.delete(k)) } }; });
  return { attrs, css, cls, fig, ticks, l, dataset: { p: 'light.a' },
    getBoundingClientRect: () => ({ left: 100, width: w }),
    querySelector: sel => (sel.split(',').map(x => x.trim()).includes(figClass) ? fig : null),
    querySelectorAll: sel => (sel === '.tick' ? ticks : []),
    setAttribute: (k, v) => { attrs[k] = String(v); },
    style: { setProperty: (k, v) => { css[k] = v; } },
    classList: { add: c => cls.add(c), remove: c => cls.delete(c) },
    setPointerCapture() {},
    addEventListener: (n, f) => { l[n] = f; }, removeEventListener: n => { delete l[n]; } };
}
const owner = m => ({ calls: [], inv: 0, railModel: () => m, call(...a) { this.calls.push(a); }, invalidate() { this.inv++; } });

test('railDown: drag updates the DOM only, one service call on release', () => {
  const m = M(), o = owner(m), el = fakeEl();
  S.railDown(o, { button: 0, clientX: 150, pointerId: 1 }, el);
  assert.equal(o._drag, true);
  assert.equal(el.attrs['aria-valuenow'], '25');
  l(el, 'pointermove', { clientX: 250 });
  assert.equal(el.attrs['aria-valuenow'], '75');
  assert.equal(el.attrs['aria-valuetext'], '75 %');
  assert.equal(el.fig.textContent, '75 %');
  assert.equal(el.css['--v'], '75.00%');
  assert.equal(o.calls.length, 0);
  l(el, 'pointerup', {});
  assert.equal(JSON.stringify(o.calls), JSON.stringify([['light', 'turn_on', { entity_id: 'light.a', brightness_pct: 75 }]]));
  assert.equal(o._drag, false);
  assert.equal(Object.keys(el.l).length, 0);
});

test('railDown: the dial face updates its figure and lit ticks while dragging', () => {
  const o = owner(M()), el = fakeEl(200, '.dial-fig', 41);
  S.railDown(o, { button: 0, clientX: 150, pointerId: 1 }, el);
  l(el, 'pointermove', { clientX: 200 });
  assert.equal(el.fig.textContent, '50 %');
  assert.equal(el.ticks.filter(t => t.c.has('lit')).length, 21);
  l(el, 'pointermove', { clientX: 120 });
  assert.equal(el.ticks.filter(t => t.c.has('lit')).length, 5);
});

test('railDown: a cancelled gesture sends nothing and a release on the old value sends nothing', () => {
  const o = owner(M()), el = fakeEl();
  S.railDown(o, { button: 0, clientX: 160, pointerId: 1 }, el);
  l(el, 'pointercancel', {});
  assert.equal(o.calls.length, 0);
  assert.equal(o._drag, false);
  const el2 = fakeEl();
  S.railDown(o, { button: 0, clientX: 220, pointerId: 1 }, el2);   // 60 %
  l(el2, 'pointerup', {});
  assert.equal(o.calls.length, 0);
});

test('railDown: the owner can abort a drag without a call, secondary buttons and unknown rails are ignored', () => {
  const o = owner(M()), el = fakeEl();
  S.railDown(o, { button: 0, clientX: 150, pointerId: 1 }, el);
  o._dragAbort();
  assert.equal(o._drag, false);
  assert.equal(o.calls.length, 0);
  const o2 = owner(M()), el2 = fakeEl();
  S.railDown(o2, { button: 2, clientX: 150 }, el2);
  assert.equal(o2._drag, undefined);
  const o3 = owner(null);
  S.railDown(o3, { button: 0, clientX: 150 }, fakeEl());
  assert.equal(o3._drag, undefined);
});

function l(el, n, ev) { el.l[n](ev); }

test('dialHtml: target slider, minus and plus keys with labels, optional modes', () => {
  const modes = { label: 'Mode', action: 'hvac', id: 'climate.a', options: [{ value: 'heat', text: 'Heat', on: true }, { value: 'off', text: 'Off', on: false }] };
  const m = { id: 'climate.a', value: 21.5, current: 20.5, min: 7, max: 30, step: 0.5, unit: '°', low: undefined, high: undefined, modes, text: '21,5°' };
  const h = S.dialHtml({ ...m, lang: 'de' });
  for (const a of ['role="slider"', 'aria-valuenow="21.5"', 'aria-valuetext="21,5°"', 'aria-label="Zielwert"', 'aria-label="Weniger"', 'aria-label="Mehr"', 'data-d="-1"', 'data-d="1"', 'class="words"'])
    assert.ok(h.includes(a), a);
  assert.equal((h.match(/class="tick/g) || []).length, 41);
  assert.ok(!S.dialHtml({ ...m, modes: null, value: null, current: null }).includes('words'));
  assert.ok(S.dialHtml({ ...m, value: null }).includes('aria-valuenow="7"'));
});

test('dialHtml(m) alone gives localised labels from m.lang, English without it', () => {
  const m = { id: 'climate.a', value: 21, current: null, min: 7, max: 30, step: 0.5, unit: '°', modes: null, text: '21°' };
  for (const [lang, want] of [['de', ['Zielwert', 'Weniger', 'Mehr']], ['en', ['Target', 'Lower', 'Higher']], [undefined, ['Target', 'Lower', 'Higher']]]) {
    const h = S.dialHtml(lang ? { ...m, lang } : m);
    for (const w of want) assert.ok(h.includes(`aria-label="${w}"`), `${lang} ${w}`);
  }
});

test('wordRowHtml: words with aria-pressed, current marked, text escaped', () => {
  const h = S.wordRowHtml({ label: 'Mode', action: 'hvac', options: [{ value: 'a<b', text: 'A&B', on: true }, { value: 'off', text: 'Off', on: false }] });
  assert.ok(h.includes('class="word on"') && h.includes('aria-pressed="true"') && h.includes('aria-pressed="false"'));
  assert.ok(h.includes('data-p="a&lt;b"') && h.includes('A&amp;B'));
  assert.ok(!h.includes('chip'));
});

test('rail strings exist in both languages', () => {
  assert.equal(S.missingKeys('de').length, 0);
  for (const k of ['rail.less', 'rail.more', 'rail.target']) assert.ok(S.t(k, {}, 'de') && S.t(k, {}, 'en'), k);
});
