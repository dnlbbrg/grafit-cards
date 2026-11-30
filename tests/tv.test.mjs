// TV focus navigation and OK-hold. Run: node --test tests/tv.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadSrc } from './lib/load.mjs';

// fake DOM: elements with a rect, attributes, region, focus and click; the root keeps listeners
function world(rows, screen = 'tv') {
  const timers = [];
  const ctx = { setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: id => { if (timers[id - 1]) timers[id - 1].dead = true; } };
  const api = loadSrc(['89-tv'], ['Tv', 'tvNext', 'tvFocusables', 'TV_HOLD_MS'], ctx);
  const root = { regions: [], listeners: {}, focused: null,
    addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }, removeEventListener(t, f) { this.listeners[t] = (this.listeners[t] || []).filter(x => x !== f); },
    querySelectorAll(sel) { return sel === '[data-r]' ? this.regions : this.regions.flatMap(r => r.items); } };
  const els = {};
  rows.forEach(([region, items]) => {
    const rg = { items: [], querySelectorAll() { return this.items; } };
    root.regions.push(rg);
    items.forEach(([id, l, t, role]) => {
      const el = { id, attrs: { tabindex: '0', ...(role ? { role } : {}) }, clicks: 0, dataset: { hold: id }, tagName: 'BUTTON',
        hasAttribute(k) { return k in this.attrs; }, getAttribute(k) { return this.attrs[k] ?? null; }, setAttribute(k, v) { this.attrs[k] = String(v); },
        getBoundingClientRect: () => ({ left: l, top: t, width: 100, height: 50 }),
        closest: () => el, focus() { root.focused = el; }, click() { this.clicks++; } };
      rg.items.push(el); els[id] = el;
    });
  });
  const holds = [];
  const card = { root, _screenNow: () => screen, actions: { 'key-hold'(id) { holds.push(id); } } };
  const off = api.Tv.tvAttach(card);
  const key = (type, k, target, extra = {}) => {
    const e = { key: k, target, prevented: false, stopped: false, defaultPrevented: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...extra };
    (root.listeners[type] || []).forEach(f => f(e));
    return e;
  };
  return { ...api, els, root, card, holds, timers, key, off };
}

// a tab line over two rows of keys
const GRID = [['nav', [['t1', 0, 0], ['t2', 200, 0]]], ['keys', [['a', 0, 100], ['b', 200, 100], ['c', 0, 200], ['d', 200, 200]]]];

test('arrows move the focus spatially across regions', () => {
  const w = world(GRID);
  assert.equal(w.key('keydown', 'ArrowDown', w.els.t1).prevented, true);
  assert.equal(w.root.focused, w.els.a);
  w.key('keydown', 'ArrowRight', w.els.a);
  assert.equal(w.root.focused, w.els.b);
  w.key('keydown', 'ArrowUp', w.els.b);
  assert.equal(w.root.focused, w.els.t2);
  w.key('keydown', 'ArrowDown', w.els.b);
  assert.equal(w.root.focused, w.els.d);
});

test('the focus wraps at every edge, staying in its row or column', () => {
  const w = world(GRID);
  assert.equal(w.tvNext(Object.values(w.els), w.els.b, 'right'), w.els.a);
  assert.equal(w.tvNext(Object.values(w.els), w.els.a, 'left'), w.els.b);
  assert.equal(w.tvNext(Object.values(w.els), w.els.d, 'down'), w.els.t2);
  assert.equal(w.tvNext(Object.values(w.els), w.els.t1, 'up'), w.els.c);
});

test('a lone element has nowhere to go and the key is left alone', () => {
  const w = world([['keys', [['a', 0, 0]]]]);
  assert.equal(w.key('keydown', 'ArrowRight', w.els.a).prevented, false);
});

test('left and right stay with a rail, up and down leave it', () => {
  const w = world([['keys', [['r', 0, 0, 'slider'], ['b', 200, 0], ['c', 0, 100]]]]);
  assert.equal(w.key('keydown', 'ArrowRight', w.els.r).prevented, false);
  w.key('keydown', 'ArrowDown', w.els.r);
  assert.equal(w.root.focused, w.els.c);
});

test('roving tabindex: one Tab stop per region, following the focus', () => {
  const w = world(GRID);
  w.key('keydown', 'ArrowRight', w.els.t1);
  const stops = ids => ids.map(i => w.els[i].attrs.tabindex).join('');
  assert.equal(stops(['t1', 't2']), '-10');
  assert.equal(stops(['a', 'b', 'c', 'd']), '0-1-1-1');
  w.key('keydown', 'ArrowRight', w.els.a);
  assert.equal(stops(['a', 'b', 'c', 'd']), '-10-1-1');
  assert.equal(stops(['t1', 't2']), '-10');   // the tab line remembers its stop
});

test('OK tapped clicks on release, OK held 0.8 s runs the hold action and no click', () => {
  const w = world(GRID);
  const d = w.key('keydown', 'Enter', w.els.a);
  assert.equal(d.prevented, true);
  assert.equal(w.els.a.clicks, 0);
  w.key('keyup', 'Enter', w.els.a);
  assert.equal(w.els.a.clicks, 1);
  assert.deepEqual(w.holds, []);
  assert.equal(w.timers[0].dead, true);

  w.key('keydown', 'Enter', w.els.b);
  w.key('keydown', 'Enter', w.els.b, { repeat: true });
  assert.equal(w.timers.length, 2);
  assert.equal(w.timers[1].ms, w.TV_HOLD_MS);
  assert.equal(w.TV_HOLD_MS, 800);
  w.timers[1].fn();
  assert.deepEqual(w.holds, ['b']);
  w.key('keyup', 'Enter', w.els.b);
  assert.equal(w.els.b.clicks, 0);
});

test('leaving the key mid hold cancels it', () => {
  const w = world(GRID);
  w.key('keydown', ' ', w.els.a);
  w.root.listeners.focusout.forEach(f => f({}));
  assert.equal(w.timers[0].dead, true);
  w.key('keyup', ' ', w.els.a);
  assert.equal(w.els.a.clicks, 0);
});

test('off the tv screen nothing is handled, and off removes the listeners', () => {
  const w = world(GRID, 'wall');
  assert.equal(w.key('keydown', 'ArrowRight', w.els.t1).prevented, false);
  assert.equal(w.key('keydown', 'Enter', w.els.a).prevented, false);
  const t = world(GRID);
  t.off();
  assert.equal(t.key('keydown', 'ArrowRight', t.els.t1).prevented, false);
});

test('tv focus is a 2 px or wider outline, not only a box-shadow (guard 15)', () => {
  const { TV_CSS } = loadSrc(['89-tv'], ['TV_CSS']);
  const rule = TV_CSS.split('@media')[0];
  const m = /outline:(\d+)px solid var\(--ink\)/.exec(rule);
  assert.ok(m && Number(m[1]) >= 2, rule);
  assert.ok(!/outline:none/.test(rule));
});

test('the music keys carry a 2 px focus outline on every screen', () => {
  const css = readFileSync(new URL('../card/musik.css', import.meta.url), 'utf8');
  for (const sel of ['button.key.btn', 'button.key[data-a=mp]', 'button.key[data-a=music-off]']) {
    const rule = css.split('\n').find(l => l.includes(sel + ':focus-visible'));
    assert.ok(rule && /outline:2px solid var\(--ink\)/.test(rule), sel);
  }
});
