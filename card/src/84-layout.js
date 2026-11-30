// ---------- layout: size classes, screen detection, viewport box, rank fill (contracts section 8) ----------
// Fluid everywhere: real CSS px, no canvas, no transform. Classes come from content width and height, set as
// attributes on .screen by applyLayout; CSS selects on them.

const W_CLASSES = [['xs', 0], ['s', 360], ['m', 600], ['l', 900], ['xl', 1440]];
const H_CLASSES = [['s', 0], ['m', 640], ['l', 960]];
const SIZE = {
  xs: { clock: 44, body: 15, key: 48, perRow: [2, 2] }, s: { clock: 56, body: 16, key: 56, perRow: [2, 3] },
  m: { clock: 80, body: 17, key: 64, perRow: [3, 4] }, l: { clock: 112, body: 19, key: 72, perRow: [4, 6] },
  xl: { clock: 144, body: 22, key: 84, perRow: [6, 8] } };
const WALL_CLOCK = { s: 144, m: 200, l: 240 };
const SCREENS = ['ha', 'wall', 'tv', 'eink'];
// content width under which two columns of a screen no longer hold whole labels (the longest word of the night view, "Paketabholung", needs about 330 px): one column
const ONE_COL_BELOW = 720;

// the last class whose lower bound is at or below px; a value on a boundary belongs to the upper class
const classOf = (table, px) => table.reduce((hit, [id, from]) => (px >= from ? id : hit), table[0][0]);
const widthClass = px => classOf(W_CLASSES, Number(px) || 0);
const heightClass = px => (px > 0 && Number.isFinite(px) ? classOf(H_CLASSES, px) : null);
function shapeOf(w, h) {
  if (!(w > 0) || !(h > 0)) return 'flow';
  if (w < W_CLASSES[1][1]) return 'tall';   // under the s class two columns never fit, whatever the height: one stack
  const r = h / w;
  return r < 0.8 ? 'wide' : r <= 1.25 ? 'square' : 'tall';
}
const oneUp = wClass => { const i = W_CLASSES.findIndex(c => c[0] === wClass); return W_CLASSES[Math.min(W_CLASSES.length - 1, Math.max(0, i) + 1)][0]; };

// shortcut: the default digit measure is 2.6 em for "00:00", upgrade by passing the real measure of 86b-fit
function wallClock(hClass, contentW, digitsWidth = px => px * 2.6) {
  const steps = [240, 200, 144].filter(px => WALL_CLOCK[hClass] >= px);
  const step = steps.find(px => digitsWidth(px) <= 0.75 * contentW);
  return step ?? SIZE[widthClass(contentW)].clock;
}

function sizeOf({ w, h, screen = 'ha', host = 'card' } = {}) {
  const wc = widthClass(w), hc = heightClass(h);
  const wall = host === 'wall' || screen === 'wall' || screen === 'tv';
  const base = SIZE[wall ? oneUp(wc) : wc];
  let clock = SIZE[wc].clock, body = base.body;
  if (wall && hc) clock = wallClock(hc, w);
  // e-ink has no spare height: its 16 px text floors and weight 500 make every block taller than the estimate, so on a short
  // screen the clock keeps the plain width step and the attention line stays inside the screen
  if (screen === 'eink' && hc === 's') clock = SIZE[wc].clock;
  if (screen === 'tv') { clock = Math.round(clock * 1.12); body = Math.round(body * 1.12); }
  return { w: wc, h: hc, shape: shapeOf(w, h), screen, host, clock, body, key: base.key, perRow: base.perRow.slice(),
    cols: w > 0 && w < ONE_COL_BELOW ? 1 : 2, contentW: w, contentH: hc ? h : null };
}

// ---------- screen detection (spec 6.5) ----------
// remembers ?grafit-screen= per device; ?grafit-screen=auto forgets it. Returns the screen to use or null.
function rememberScreen(search, storage) {
  const v = new URLSearchParams(search || '').get('grafit-screen');
  const fromUrl = SCREENS.includes(v) ? v : null;
  try {
    if (v === 'auto') storage.removeItem('grafit-screen');
    else if (fromUrl) storage.setItem('grafit-screen', fromUrl);
    const stored = storage.getItem('grafit-screen');
    return SCREENS.includes(stored) ? stored : null;
  } catch { return fromUrl; }
}
const TV_AGENT = /smart-?tv|tizen|web0s|webos|android ?tv|googletv|bravia|aftm|crkey|hbbtv/i;
function detectScreen(cfgScreen = 'auto', env = undefined) {
  const e = env || {};
  const g = typeof window === 'undefined' ? {} : window;
  const matchMedia = e.matchMedia || (g.matchMedia ? q => g.matchMedia(q) : null);
  const mq = q => { try { return !!matchMedia(q).matches; } catch { return false; } };
  const storage = e.storage || (() => { try { return localStorage; } catch { return null; } })();
  const search = e.search ?? (typeof location === 'undefined' ? '' : location.search);
  const ua = e.userAgent ?? (typeof navigator === 'undefined' ? '' : navigator.userAgent);
  const set = rememberScreen(search, storage || {});
  if (set) return set;
  if (SCREENS.includes(cfgScreen)) return cfgScreen;
  if ((mq('(hover: none)') && mq('(pointer: none)')) || TV_AGENT.test(ua || '')) return 'tv';
  if (mq('(monochrome)') || mq('(update: slow)')) return 'eink';
  return 'ha';
}

// ---------- viewport box (spec 6.4) ----------
// visualViewport > 100dvh > innerHeight, minus safe-area insets, 1:1. The probe sits in `root` (the shadow root) so env()
// resolves where the card lives; HA's viewport-fit=cover (probed) makes the insets live on notched devices.
function viewportBox(root) {
  const insets = { top: 0, right: 0, bottom: 0, left: 0 };
  const win = typeof window === 'undefined' ? {} : window;
  const vv = win.visualViewport;
  let dvh = null;
  // read before the probe goes in: the visual viewport size forces a layout, and a probe added or removed would make it a second one
  const vw = vv ? { w: vv.width, h: vv.height, x: vv.offsetLeft, y: vv.offsetTop } : null;
  const host = root || (typeof document === 'undefined' ? null : document.body);
  if (host && typeof document !== 'undefined' && typeof getComputedStyle === 'function') {
    const p = document.createElement('div');
    // the dvh height is only read without a visual viewport: reading it forces a layout on every call
    const dvhOk = !vv && typeof CSS !== 'undefined' && CSS.supports && CSS.supports('height', '100dvh');
    p.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;box-sizing:content-box;width:0;padding:0;' +
      (dvhOk ? 'height:100dvh;' : '') +
      'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);';
    try {
      host.appendChild(p);
      const cs = getComputedStyle(p);
      for (const k of Object.keys(insets)) insets[k] = parseFloat(cs['padding' + k[0].toUpperCase() + k.slice(1)]) || 0;
      if (dvhOk) dvh = parseFloat(cs.height) || null;
    } catch { /* no probe: insets stay 0 */ } finally { p.remove(); }
  }
  const W = vw ? vw.w : (win.innerWidth || 0);
  const H = vw ? vw.h : (dvh ?? (win.innerHeight || 0));
  const x = (vw ? vw.x : 0) + insets.left, y = (vw ? vw.y : 0) + insets.top;
  return { x, y, w: Math.max(0, W - insets.left - insets.right), h: Math.max(0, H - insets.top - insets.bottom), insets };
}

// ---------- rank fill (spec 4.1, 6.3) ----------
// Lower rank number = more important. 'must' blocks always stay. Once a block is cut, no lower-ranked block is shown.
function fillByRank(blocks, height) {
  const order = blocks.map((b, i) => [b, i]).sort((a, b) => a[0].rank - b[0].rank || a[1] - b[1]).map(x => x[0]);
  if (!(height > 0)) return { shown: order.map(b => ({ id: b.id, h: b.h })), dropped: [], overflow: false };
  let left = height - order.filter(b => b.must).reduce((s, b) => s + b.h, 0);
  const shown = [], dropped = [];
  let cut = false;
  for (const b of order) {
    if (b.must) { shown.push({ id: b.id, h: b.h }); continue; }
    const fit = cut ? null : [b.h, ...(b.shrink || []).slice().sort((p, q) => q - p)].find(h => h <= left);
    if (fit === undefined || fit === null) { cut = true; dropped.push(b.id); } else { left -= fit; shown.push({ id: b.id, h: fit }); }
  }
  return { shown, dropped, overflow: left < 0 };
}

// ---------- observer and attributes ----------
// one ResizeObserver per page; engines without it use window resize and orientationchange (engine baseline F1)
const layoutWatch = { ro: null, cbs: new Map(), fallback: false };
function observeSize(el, cb) {
  const w = layoutWatch;
  const fire = (node, box) => (w.cbs.get(node) || []).slice().forEach(f => f(box));
  const poll = () => w.cbs.forEach((_, node) => fire(node, { w: node.clientWidth, h: node.clientHeight }));
  if (typeof ResizeObserver === 'function') {
    if (!w.ro) w.ro = new ResizeObserver(entries => entries.forEach(en => fire(en.target, { w: en.contentRect.width, h: en.contentRect.height })));
    w.ro.observe(el);
  } else if (!w.fallback && typeof window !== 'undefined') {
    w.fallback = true;
    window.addEventListener('resize', poll);
    window.addEventListener('orientationchange', poll);
  }
  if (!w.cbs.has(el)) w.cbs.set(el, []);
  w.cbs.get(el).push(cb);
  if (typeof ResizeObserver !== 'function') cb({ w: el.clientWidth, h: el.clientHeight });
  return () => {
    const list = (w.cbs.get(el) || []).filter(f => f !== cb);
    if (list.length) { w.cbs.set(el, list); return; }
    w.cbs.delete(el);
    if (w.ro) w.ro.unobserve(el);
  };
}

function applyLayout(screenEl, state) {
  let changed = false;
  const attr = (k, v) => {
    if (v == null) { if (screenEl.getAttribute(k) !== null) { screenEl.removeAttribute(k); changed = true; } return; }
    if (screenEl.getAttribute(k) !== String(v)) { screenEl.setAttribute(k, v); changed = true; }
  };
  const prop = (k, v) => { if (screenEl.style.getPropertyValue(k) !== String(v)) { screenEl.style.setProperty(k, v); changed = true; } };
  attr('data-w', state.w); attr('data-h', state.h); attr('data-shape', state.shape); attr('data-screen', state.screen);
  attr('data-host', state.host); attr('data-clock', state.clock); attr('data-cols', state.cols);
  prop('--clock', state.clock + 'px'); prop('--body', state.body + 'px'); prop('--key-h', state.key + 'px');
  prop('--per-row', state.perRow[1]);
  return changed;
}
