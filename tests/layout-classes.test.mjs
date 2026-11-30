import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const NAMES = ['W_CLASSES', 'SIZE', 'widthClass', 'heightClass', 'shapeOf', 'oneUp', 'wallClock', 'sizeOf', 'detectScreen',
  'rememberScreen', 'viewportBox', 'fillByRank', 'observeSize', 'applyLayout'];
const load = (extra = {}) => loadSrc(['84-layout'], NAMES, stubContext(extra));
const L = load();
const J = x => JSON.parse(JSON.stringify(x));   // vm realm arrays are not reference-equal to ours

test('widthClass: boundaries belong to the upper class', () => {
  const at = [[0, 'xs'], [359, 'xs'], [360, 's'], [599, 's'], [600, 'm'], [899, 'm'], [900, 'l'], [1439, 'l'], [1440, 'xl'], [4000, 'xl']];
  for (const [px, c] of at) assert.equal(L.widthClass(px), c, String(px));
});

test('heightClass: null when unknown, boundaries upper', () => {
  for (const px of [null, undefined, 0, -5, NaN]) assert.equal(L.heightClass(px), null);
  assert.deepEqual([639, 640, 959, 960].map(L.heightClass), ['s', 'm', 'm', 'l']);
});

test('shapeOf: 0.8 and 1.25 are square, unknown height is flow', () => {
  assert.equal(L.shapeOf(1280, 800), 'wide');      // 0.625
  assert.equal(L.shapeOf(1000, 800), 'square');    // 0.8
  assert.equal(L.shapeOf(800, 1000), 'square');    // 1.25
  assert.equal(L.shapeOf(800, 1280), 'tall');
  assert.equal(L.shapeOf(800, null), 'flow');
  assert.equal(L.shapeOf(280, 248), 'tall');       // a narrow box is one column even when its ratio is square
  assert.equal(L.shapeOf(360, 360), 'square');
  assert.equal(L.shapeOf(0, 500), 'flow');
});

test('oneUp stops at xl', () => {
  assert.deepEqual(['xs', 's', 'm', 'l', 'xl'].map(L.oneUp), ['s', 'm', 'l', 'xl', 'xl']);
});

test('wallClock: step by height, lower step when digits pass 75 percent of the width, else the data-w clock', () => {
  assert.equal(L.wallClock('m', 1280), 200);
  assert.equal(L.wallClock('l', 1920), 240);
  assert.equal(L.wallClock('s', 1024), 144);
  assert.equal(L.wallClock('l', 800), 200);    // 240 * 2.6 = 624 > 600, 200 * 2.6 = 520
  assert.equal(L.wallClock('l', 640), 144);    // 200 * 2.6 = 520 > 480, 144 * 2.6 = 374
  assert.equal(L.wallClock('l', 480), 56);     // below 144: SIZE.s
  assert.equal(L.wallClock('m', 1000, px => px * 3), 200);
  assert.equal(L.wallClock(null, 1280), 112);
});

test('sizeOf: card host uses the data-w row', () => {
  const s = L.sizeOf({ w: 700, h: null, screen: 'ha', host: 'card' });
  assert.equal(s.w, 'm'); assert.equal(s.h, null); assert.equal(s.shape, 'flow');
  assert.deepEqual(J([s.clock, s.body, s.key, s.perRow, s.contentW, s.contentH]), [80, 17, 64, [3, 4], 700, null]);
});

test('sizeOf: wall takes body and key one class up and the wall clock step', () => {
  const s = L.sizeOf({ w: 1280, h: 800, screen: 'wall', host: 'wall' });
  assert.equal(s.w, 'l'); assert.equal(s.h, 'm'); assert.equal(s.shape, 'wide');
  assert.deepEqual(J([s.clock, s.body, s.key, s.perRow]), [200, 22, 84, [6, 8]]);
  const p = L.sizeOf({ w: 800, h: 1280, screen: 'wall', host: 'wall' });
  assert.equal(p.shape, 'tall'); assert.equal(p.clock, 200);   // 240 px digits would pass 75 percent of 800
});

test('sizeOf: one column under 720 px of content, two from there; an unmeasured width keeps two', () => {
  const cols = w => L.sizeOf({ w, h: 800, screen: 'wall', host: 'wall' }).cols;
  assert.deepEqual([cols(390), cols(696), cols(719.5), cols(720), cols(1280), cols(0), cols(undefined)], [1, 1, 1, 2, 2, 2, 2]);
  const el = fakeEl();
  L.applyLayout(el, L.sizeOf({ w: 390, h: 844, screen: 'wall', host: 'wall' }));
  assert.equal(el.attrs['data-cols'], '1');
});

test('sizeOf: e-ink on a short screen keeps the plain width step of the clock', () => {
  const s = L.sizeOf({ w: 800, h: 480, screen: 'eink', host: 'wall' });
  assert.equal(s.h, 's'); assert.equal(s.clock, 80);
  assert.equal(L.sizeOf({ w: 800, h: 480, screen: 'wall', host: 'wall' }).clock, 144);   // other screens keep the wall step
  assert.equal(L.sizeOf({ w: 1072, h: 1448, screen: 'eink', host: 'wall' }).clock, 240);
});

test('sizeOf: tv scales clock and body by 1.12', () => {
  const s = L.sizeOf({ w: 1920, h: 1080, screen: 'tv', host: 'wall' });
  assert.deepEqual([s.clock, s.body, s.key], [Math.round(240 * 1.12), Math.round(22 * 1.12), 84]);
});

test('detectScreen: tv, eink, ha by media and agent', () => {
  const mm = on => q => ({ matches: on.includes(q) });
  const env = o => ({ search: '', storage: { getItem: () => null, setItem() {}, removeItem() {} }, userAgent: '', ...o });
  assert.equal(L.detectScreen('auto', env({ matchMedia: mm(['(hover: none)', '(pointer: none)']) })), 'tv');
  assert.equal(L.detectScreen('auto', env({ matchMedia: mm(['(hover: none)']) })), 'ha');
  assert.equal(L.detectScreen('auto', env({ matchMedia: mm([]), userAgent: 'Mozilla/5.0 (Linux; Tizen 6.0) SmartTV' })), 'tv');
  assert.equal(L.detectScreen('auto', env({ matchMedia: mm(['(monochrome)']) })), 'eink');
  assert.equal(L.detectScreen('auto', env({ matchMedia: mm(['(update: slow)']) })), 'eink');
  assert.equal(L.detectScreen('auto', env({ matchMedia: mm([]) })), 'ha');
  assert.equal(L.detectScreen('wall', env({ matchMedia: mm(['(monochrome)']) })), 'wall');
  assert.equal(L.detectScreen('auto', env({ matchMedia() { throw new Error('x'); } })), 'ha');
  assert.equal(L.detectScreen(undefined, env({})), 'ha');
});

test('rememberScreen: stores the URL value, reads it back, auto forgets, bad storage is guarded', () => {
  const mem = {};
  const storage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; }, removeItem: k => { delete mem[k]; } };
  assert.equal(L.rememberScreen('?grafit-screen=eink', storage), 'eink');
  assert.equal(L.rememberScreen('', storage), 'eink');
  assert.equal(L.rememberScreen('?grafit-screen=bogus', storage), 'eink');
  assert.equal(L.rememberScreen('?grafit-screen=auto', storage), null);
  assert.equal(L.rememberScreen('', storage), null);
  const bad = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() {} };
  assert.equal(L.rememberScreen('?grafit-screen=tv', bad), 'tv');
  assert.equal(L.rememberScreen('', bad), null);
});

test('detectScreen: the remembered URL screen wins over the config', () => {
  const mem = { 'grafit-screen': 'tv' };
  const storage = { getItem: k => mem[k] ?? null, setItem() {}, removeItem() {} };
  assert.equal(L.detectScreen('wall', { search: '', storage, userAgent: '', matchMedia: () => ({ matches: false }) }), 'tv');
});

function boxCtx({ vv, innerHeight = 700, dvh = null, pad = {} }) {
  const probe = { style: {}, appendChild() {}, remove() {} };
  const root = { appendChild() {} };
  return {
    root,
    ctx: {
      window: { visualViewport: vv, innerWidth: 1000, innerHeight, addEventListener() {} },
      document: { createElement: () => probe, body: root },
      getComputedStyle: () => ({ paddingTop: (pad.top ?? 0) + 'px', paddingRight: (pad.right ?? 0) + 'px', paddingBottom: (pad.bottom ?? 0) + 'px',
        paddingLeft: (pad.left ?? 0) + 'px', height: dvh == null ? '' : dvh + 'px' }),
      CSS: { supports: () => dvh != null },
    },
  };
}

test('viewportBox: visualViewport minus insets', () => {
  const { ctx, root } = boxCtx({ vv: { width: 800, height: 600, offsetLeft: 0, offsetTop: 10 }, pad: { top: 20, bottom: 34, left: 5, right: 5 }, dvh: 650 });
  const b = load(ctx).viewportBox(root);
  assert.deepEqual({ ...b, insets: { ...b.insets } }, { x: 5, y: 30, w: 790, h: 546, insets: { top: 20, right: 5, bottom: 34, left: 5 } });
});

test('viewportBox: without visualViewport the dvh probe wins over innerHeight, then innerHeight', () => {
  const a = boxCtx({ vv: undefined, dvh: 640, innerHeight: 700, pad: { bottom: 40 } });
  assert.equal(load(a.ctx).viewportBox(a.root).h, 600);
  const b = boxCtx({ vv: undefined, innerHeight: 700 });
  const r = load(b.ctx).viewportBox(b.root);
  assert.deepEqual([r.w, r.h], [1000, 700]);
});

const blocks = [
  { id: 'rooms', rank: 6, h: 200 }, { id: 'mast', rank: 1, h: 300, must: true }, { id: 'keys', rank: 4, h: 150, must: false },
  { id: 'lead', rank: 3, h: 250, shrink: [120, 180] }, { id: 'media', rank: 7, h: 15 },
];

test('fillByRank: fills by rank, never shows a lower rank under a cut one', () => {
  const r = L.fillByRank(blocks, 900);
  assert.deepEqual(J(r.shown.map(b => b.id)), ['mast', 'lead', 'keys', 'rooms']);
  assert.deepEqual(J(r.dropped), ['media']);
  assert.equal(r.overflow, false);
  const small = L.fillByRank(blocks, 500);     // 300 must, 200 left: lead shrinks to 180, keys (150) no longer fits, rest cut
  assert.deepEqual(J(small.shown), [{ id: 'mast', h: 300 }, { id: 'lead', h: 180 }]);
  assert.deepEqual(J(small.dropped), ['keys', 'rooms', 'media']);
});

test('fillByRank: must blocks stay and report overflow, unknown height shows all', () => {
  const r = L.fillByRank(blocks, 200);
  assert.deepEqual(J(r.shown.map(b => b.id)), ['mast']);
  assert.equal(r.overflow, true);
  assert.equal(L.fillByRank(blocks, null).shown.length, 5);
  assert.equal(L.fillByRank(blocks, null).overflow, false);
  assert.deepEqual(J(L.fillByRank([], 100)), { shown: [], dropped: [], overflow: false });
});

function fakeEl() {
  const attrs = {}, props = {};
  return { attrs, props, getAttribute: k => (k in attrs ? attrs[k] : null), setAttribute: (k, v) => { attrs[k] = String(v); }, removeAttribute: k => { delete attrs[k]; },
    style: { getPropertyValue: k => props[k] ?? '', setProperty: (k, v) => { props[k] = String(v); } }, clientWidth: 321, clientHeight: 123 };
}

test('applyLayout: sets the attributes and tokens, true only when something changed', () => {
  const el = fakeEl();
  const st = L.sizeOf({ w: 1280, h: 800, screen: 'wall', host: 'wall' });
  assert.equal(L.applyLayout(el, st), true);
  assert.deepEqual(el.attrs, { 'data-w': 'l', 'data-h': 'm', 'data-shape': 'wide', 'data-screen': 'wall', 'data-host': 'wall', 'data-clock': '200', 'data-cols': '2' });
  assert.deepEqual([el.props['--clock'], el.props['--body'], el.props['--key-h'], el.props['--per-row']], ['200px', '22px', '84px', '8']);
  assert.equal(L.applyLayout(el, st), false);
  assert.equal(L.applyLayout(el, L.sizeOf({ w: 1280, h: null, screen: 'wall', host: 'wall' })), true);
  assert.equal('data-h' in el.attrs, false);
  assert.equal(el.attrs['data-shape'], 'flow');
});

test('observeSize: without ResizeObserver it reports once and on window resize, disposer stops it', () => {
  const handlers = {};
  const W = load({ window: { addEventListener: (n, f) => { handlers[n] = f; }, removeEventListener() {} } });
  const el = fakeEl(), seen = [];
  const off = W.observeSize(el, b => seen.push(b));
  assert.deepEqual(J(seen), [{ w: 321, h: 123 }]);
  el.clientWidth = 400;
  handlers.resize();
  handlers.orientationchange();
  assert.deepEqual(J(seen.at(-1)), { w: 400, h: 123 });
  assert.equal(seen.length, 3);
  off();
  handlers.resize();
  assert.equal(seen.length, 3);
});

test('observeSize: one shared ResizeObserver, contentRect goes to the callback', () => {
  let made = 0, cbFn; const watched = new Set();
  class RO { constructor(f) { made++; cbFn = f; } observe(e) { watched.add(e); } unobserve(e) { watched.delete(e); } }
  const W = load({ ResizeObserver: RO });
  const a = fakeEl(), b = fakeEl(), seenA = [], seenB = [];
  const offA = W.observeSize(a, x => seenA.push(x)), offB = W.observeSize(b, x => seenB.push(x));
  assert.equal(made, 1);
  cbFn([{ target: a, contentRect: { width: 700, height: 500 } }]);
  assert.deepEqual(J(seenA), [{ w: 700, h: 500 }]); assert.deepEqual(J(seenB), []);
  offA(); offB();
  assert.equal(watched.size, 0);
});
