// The frame recorder of the arrange drag labs (arrange-drag-lab-browser.test.mjs, arrange-touch-scroll-lab-browser.test.mjs): a controller stand-in for
// Arrange, one entry per animation frame with the screen rect of every movable item, the order, the lifted id and the page scroll, and the per frame
// checks. The movable items are the room boxes of the first grafit-columns ('rooms'), the keys of one room card ('keys', area) or the keys of the
// Home card row ('home').
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from '../../tools/demo-lib.mjs';
import { openHa, generate, mountView } from './ha-sections.mjs';

export const FOLLOW_PX = 1, JUMP_PX = 40, STEP_PX = 2, FAST_PX = 30;
// a fast move whose order comes back to one of the last FAST_BACK orders, while the pointer goes one way, swings back and forth
export const FAST_BACK = 6;

export function buildBundle() {
  const bundle = join(mkdtempSync(join(tmpdir(), 'gc-lab-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  return bundle;
}

// runs in the page: the controller stand-in of arrange-columns-browser.test.mjs, and a recorder that logs one entry per animation frame
export function install() {
  Object.assign(Arrange, {
    on: true, phase: 'arranging', seg: location.pathname.split('/')[1], pending: { rooms: null, keys: {}, favorites: null }, base: null, log: [], subs: new Set(),
    order(kind, area, current) { return (kind === 'rooms' ? this.pending.rooms : kind === 'favorites' ? this.pending.favorites : this.pending.keys[area]) || current; },
    commit(kind, area, full) {
      this.log.push({ kind, area, full: full.slice() });
      if (kind === 'rooms') this.pending.rooms = full.slice(); else if (kind === 'favorites') this.pending.favorites = full.slice(); else this.pending.keys[area] = full.slice();
      this.subs.forEach(f => f());
    },
    subscribe(f) { this.subs.add(f); return () => this.subs.delete(f); },
    seed() {},
  });
  window.__cont = () => window.__ha.cards.find(e => e.tagName === 'GRAFIT-COLUMNS');
  window.__room = id => window.__cont()._kids.find(k => k && k.localName === 'grafit-room' && k._cfg && k._cfg.area === id);
  window.__home = () => window.__cont()._kids.find(k => k && k.localName === 'grafit-card');
  // the movable elements: the room boxes of the container, the keys of one room's grid, or the keys of the Home card row
  window.__items = (kind, area) => kind === 'rooms'
    ? [...window.__cont().shadowRoot.querySelectorAll('.it[data-rid]')]
    : [...((kind === 'home' ? window.__home().root.querySelector('.homekeys') : window.__room(area).root.querySelector('.rm-grid')) || {}).children || []].filter(n => n.dataset && n.dataset.rid);
  window.__ptr = { x: 0, y: 0 };
  window.__rec = { on: false, frames: [], cuts: [], phase: '', ev: { click: 0, pointercancel: 0, lift: 0 } };
  // the screen rects of the items that are not lifted; window capture runs before the reorder's handler, window bubble after it
  const snap = all => { const R = window.__rec, out = {}; for (const el of window.__items(R.kind, R.area)) if (all || el.dataset.arr !== 'lifted') { const r = el.getBoundingClientRect(); out[el.dataset.rid] = [r.left, r.top]; } return out; };
  let pre = null, preUp = null;
  // the release: no item moves on screen in its handler either, the dropped one included (its drop slide starts where the pointer held it)
  addEventListener('pointerup', () => { preUp = window.__rec.on ? snap(true) : null; }, true);
  addEventListener('pointerup', () => {
    const R = window.__rec;
    if (!R.on || !preUp) return;
    const post = snap(true);
    for (const [id, a] of Object.entries(post)) { const b = preUp[id], d = b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0; if (d > 0.5) R.cuts.push({ phase: R.phase, id, d, up: true }); }
    preUp = null;
  });
  addEventListener('pointerdown', e => { window.__ptr = { x: e.clientX, y: e.clientY }; }, true);
  addEventListener('pointermove', e => { window.__ptr = { x: e.clientX, y: e.clientY }; pre = window.__rec.on ? snap() : null; }, true);
  addEventListener('pointermove', () => {
    const R = window.__rec;
    if (!R.on || !pre) return;
    const post = snap();
    for (const [id, a] of Object.entries(post)) { const b = pre[id], d = b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0; if (d > 0.5) R.cuts.push({ phase: R.phase, id, d }); }
    pre = null;
  });
  // a click or a cancelled pointer while recording; a lift start is counted when an item gets data-arr=lifted
  for (const t of ['click', 'pointercancel']) addEventListener(t, () => { if (window.__rec.on) window.__rec.ev[t]++; }, true);
  let was = null, node = null, wasAny = false;
  // one entry; the loop takes one per frame, and a test takes one right after a card's render (window.__sample in a frame callback queued after
  // the render's), the state the frame shows when the render's callback runs before the loop's
  const sample = () => {
    const R = window.__rec;
    if (R.on) {
      const els = window.__items(R.kind, R.area), rects = {};
      let lifted = null, liftedEl = null;
      for (const el of els) {
        const r = el.getBoundingClientRect(), a = el.getAnimations().some(x => x.id === 'grafit-flip' && x.playState === 'running');
        // the slot: the rect without the slide's translate, and for the lifted item without the drag's translate and scale (origin at the centre)
        const up = el.dataset.arr === 'lifted', m = a || up ? new DOMMatrixReadOnly(getComputedStyle(el).transform) : { a: 1, d: 1, e: 0, f: 0 };
        const sx = r.left + r.width / 2 - m.e - r.width / m.a / 2, sy = r.top + r.height / 2 - m.f - r.height / m.d / 2;
        rects[el.dataset.rid] = [r.left, r.top, r.width, r.height, sx, sy, a ? 1 : 0];
        if (el.dataset.arr === 'lifted') { lifted = el.dataset.rid; liftedEl = el; }
      }
      if (lifted && lifted !== was) R.ev.lift++;
      // a lift anywhere: a room box, or a key in a room card or the Home row
      const any = !!window.__cont().shadowRoot.querySelector('[data-arr="lifted"]') || window.__cont()._kids.some(k => k && k.root && k.root.querySelector('[data-arr="lifted"]'));
      if (any && !wasAny) R.ev.any = (R.ev.any || 0) + 1;
      wasAny = any;
      // the lifted node is the same element the whole lift (a render that replaces it drops the lift under the finger)
      const same = !liftedEl || !node || liftedEl === node;
      if (liftedEl) node = liftedEl;
      was = lifted;
      const order = R.kind === 'rooms' ? (window.__cont()._ord || []).join() : els.map(e => e.dataset.rid).join();
      const sc = document.scrollingElement.scrollTop;
      R.frames.push({ ptr: { ...window.__ptr }, phase: R.phase, order, lifted, rects, sc, same });
    } else { was = null; node = null; wasAny = false; }
  };
  window.__sample = sample;
  const loop = () => { sample(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}

// pushes a new hass to every card with every light and cover switched (a scene), the way Home Assistant does on a state change; in the
// longnames house this changes the sentence of some rooms, so cards change height and the cards under them move. Returns the moved items.
export const hassUpdate = page => page.evaluate(async () => {
  const cont = window.__cont(), R = window.__rec, slot = () => Object.fromEntries(window.__items(R.kind, R.area).map(e => [e.dataset.rid, e.offsetTop + ',' + e.offsetHeight]));
  const was = slot();
  for (const k of cont._kids) {
    if (!k || !k._demo) continue;
    for (const [id, s] of Object.entries(k._demo.states)) {
      if (id.startsWith('light.')) k._demo.put(id, s.state === 'on' ? 'off' : 'on', s.attributes);
      if (id.startsWith('cover.')) k._demo.put(id, s.state === 'open' ? 'closed' : 'open', s.attributes);
    }
  }
  cont.hass = { ...window.__hass };
  await new Promise(r => setTimeout(r, 300));
  const now = slot();
  return Object.keys(now).filter(id => now[id] !== was[id]);
});

export const frame = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => r())));
export const phase = (page, p) => page.evaluate(p => { window.__rec.phase = p; }, p);
export async function rest(page, frames, name) {
  await phase(page, name);
  for (let i = 0; i < frames; i++) await frame(page);
}

// the per frame checks; returns the violations and the measures for the log
//   follow   the lifted item's centre stays within FOLLOW_PX of the pointer plus the grab offset (scrolled: the pointer is fixed on screen)
//   flicker  no order comes back while the pointer moves slowly one way, none changes while it rests, and a fast move does not return to one of
//            the last FAST_BACK orders (a swing back and forth)
//   jump     no other item moves more than JUMP_PX between two frames without a slide
//   node     the lifted element is never replaced
// Frames of the phase 'drop' (after the release) are held to the jump check only.
export function analyse(frames, liftedId) {
  const bad = [], m = { frames: frames.length, follow: 0, flicker: 0, jump: 0, unlifted: 0, swaps: 0, swing: 0 };
  const lifted = frames.filter(f => f.lifted);
  if (!lifted.length) return { bad: ['never lifted'], m };
  const f0 = lifted[0], r0 = f0.rects[liftedId], ox = r0[0] + r0[2] / 2 - f0.ptr.x, oy = r0[1] + r0[3] / 2 - f0.ptr.y;
  let prev = null, seq = [], at = [], lastPhase = '';
  const start = frames.indexOf(f0);
  let i = 0;
  const jumps = f => {
    if (prev) for (const [id, b] of Object.entries(f.rects)) {
      const a = prev.rects[id];
      if ((id === liftedId && f.phase !== 'drop') || !a) continue;
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d <= JUMP_PX || a[6] || b[6]) continue;
      m.jump = Math.max(m.jump, d);
      bad.push(`frame ${i} (${f.phase}): ${id} jumped ${d.toFixed(0)} px without a slide`);
    }
  };
  frames.slice(start).forEach((f, k) => {
    i = k;
    // after the drop only the slides are checked: the container may lay the cards out once more
    if (f.phase === 'drop') { jumps(f); prev = f; return; }
    if (f.lifted !== liftedId) { m.unlifted++; bad.push(`frame ${i} (${f.phase}): ${liftedId} is not lifted`); prev = f; return; }
    if (!f.same) bad.push(`frame ${i} (${f.phase}): the lifted node was replaced`);
    const r = f.rects[liftedId], ex = r[0] + r[2] / 2 - (f.ptr.x + ox), ey = r[1] + r[3] / 2 - (f.ptr.y + oy), e = Math.hypot(ex, ey);
    m.follow = Math.max(m.follow, e);
    if (e > FOLLOW_PX) bad.push(`frame ${i} (${f.phase}): lifted centre ${e.toFixed(1)} px off the pointer`);
    if (f.phase !== lastPhase) { seq = [f.order]; at = [i]; lastPhase = f.phase; } else if (seq[seq.length - 1] !== f.order) {
      m.swaps++;
      const fast = f.phase.startsWith('fast'), k = seq.lastIndexOf(f.order);
      if (f.phase.startsWith('rest') || (k >= 0 && !fast)) { m.flicker++; bad.push(`frame ${i} (${f.phase}): order ${f.phase.startsWith('rest') ? 'changed while the pointer rests' : 'came back'}: ${f.order}`); }
      else if (fast && k >= 0 && seq.length - k <= FAST_BACK && i - at[k] <= 3 * FAST_BACK) { m.swing++; bad.push(`frame ${i} (${f.phase}): a fast move swung back to the order of frame ${at[k]}: ${f.order}`); }
      seq.push(f.order); at.push(i);
    }
    jumps(f);
    prev = f;
  });
  m.follow = +m.follow.toFixed(1); m.jump = +m.jump.toFixed(0);
  return { bad, m };
}

// every order change of a lift: how many of the other items took another slot in that frame, how many of them another column (another x), and
// how many of those left a card behind them that stays (`deep`): a room column only hands its last cards to a column that would end early
// (88-columns.js colKeep), it never takes a card out from above another one
export function slotMoves(frames, liftedId) {
  const out = [];
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1], b = frames[i];
    if (!a.lifted || a.order === b.order) continue;
    let moved = 0;
    const hop = new Set();
    for (const [id, r] of Object.entries(b.rects)) {
      const q = a.rects[id];
      if (id === liftedId || !q) continue;
      if (Math.abs(r[4] - q[4]) > 0.5 || Math.abs(r[5] - q[5]) > 0.5) moved++;
      if (Math.abs(r[4] - q[4]) > 0.5) hop.add(id);
    }
    const deep = [...hop].filter(id => Object.entries(a.rects).some(([k, q]) => k !== liftedId && !hop.has(k)
      && Math.abs(q[4] - a.rects[id][4]) <= 0.5 && q[5] > a.rects[id][5] + 0.5)).length;
    out.push({ phase: b.phase, moved, hops: hop.size, deep });
  }
  return out;
}

export async function open(browser, bundle, { w, h = 2000, house = 'longnames', touch = false, view: name = 'home' }) {
  const page = await openHa(browser, { w, h, sidebar: 'none', bundle, touch });
  const view = await generate(page, { house, view: name });
  await page.evaluate(install);
  await mountView(page, view, 2500);
  page.__view = view;
  return page;
}

export const rectOf = (page, kind, area, id) => page.evaluate(([k, a, id]) => {
  const r = window.__items(k, a).find(e => e.dataset.rid === id).getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
}, [kind, area, id]);

export const report = (label, r) => {
  const head = `${label}: ${JSON.stringify(r.m)}${r.extra ? ' ' + r.extra : ''}, ${r.bad.length} violations`;
  console.log(head + (r.bad.length ? '\n  ' + r.bad.slice(0, 12).join('\n  ') + (r.bad.length > 12 ? `\n  ... ${r.bad.length - 12} more` : '') : ''));
  return head;
};
