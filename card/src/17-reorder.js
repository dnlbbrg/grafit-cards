// ---------- reorder: order merge and write rules plus one drag and keyboard primitive for lists, key grids and card columns ----------
// Pure parts (orderMerge, orderWrite, reorderMove, reorderTarget) and reorderAttach (Pointer Events plus keyboard, no
// ha-sortable, no HTML5 drag and drop). No HA dependency and no reference to the arrange controller: the callers pass
// everything in (arrange spec 4.1, 4.3, 6; the editor lists use it with layout 'list' and hold 0).

// a stored order read against the items that exist now: stored ids still present keep their place, every new id lands
// right after its nearest predecessor in `current` (index 0 without one), so nothing is ever dropped
function orderMerge(stored, current) {
  const cur = new Set(current), out = [], placed = new Set();
  for (const id of stored || []) if (cur.has(id) && !placed.has(id)) { out.push(id); placed.add(id); }
  current.forEach((id, i) => {
    if (placed.has(id)) return;
    let j = i - 1;
    while (j >= 0 && !placed.has(current[j])) j--;
    out.splice(j < 0 ? 0 : out.indexOf(current[j]) + 1, 0, id);
    placed.add(id);
  });
  return out;
}

// the new order of a subset written back into the full list: the subset's slots in `full` are refilled with `sub`
function orderWrite(full, sub) {
  const set = new Set(sub), out = full.slice();
  let k = 0;
  for (let i = 0; i < out.length; i++) if (set.has(out[i])) out[i] = sub[k++];
  return out;
}

// `order` with the item at `from` moved to index `to` (clamped)
function reorderMove(order, from, to) {
  const out = order.slice();
  if (from < 0 || from >= out.length) return out;
  const [x] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, x);
  return out;
}

// The index a lifted item takes for a pointer at `point` ({x, y}).
//   list: `rects` are the OTHER items in order; the answer is the number of them whose centre lies above the point.
//   grid: the same, row first, then column centres (an item is before the point when its row is above it or the point
//         is in its row right of its centre).
//   free: `rects` are ALL slots; the answer is the slot that holds the point, -1 in a gap or outside. Slots of different sizes move when the
//         order changes, so the caller acts only when the pointer itself enters another slot (see retarget), never on a slot that moved under it.
function reorderTarget(rects, point, layout) {
  if (layout === 'free') return rects.findIndex(r => point.x >= r.x && point.x < r.x + r.width && point.y >= r.y && point.y < r.y + r.height);
  const before = layout === 'grid'
    ? r => point.y > r.y + r.height || (point.y >= r.y && point.x > r.x + r.width / 2)
    : r => point.y > r.y + r.height / 2;
  return rects.filter(before).length;
}

// every attached root, so a nested movable (a key inside a room card) belongs to the innermost root that holds it
const REORDER_ROOTS = new Set();
// the re-measure of every running pointer lift: a container that lays its items out again by itself (a card grew) calls reorderRelayout()
// right after, so the lifted item stays under the pointer in that very frame
const REORDER_LIVE = new Set();
function reorderRelayout() { for (const f of REORDER_LIVE) f(); }
// the id of every slide animation (here and in grafit-columns): a slot is measured without it, and only it is replaced by a new slide
const REORDER_FLIP = 'grafit-flip';

// Makes the items of `root` movable and returns detach(). Options: items() movable elements in current order,
// idOf, labelOf, handleOf (focusable handle; may be the item), layout 'list'|'grid'|'free', cols() for grid,
// hold (ms a touch rests before a lift anywhere on an item, also on an item that is its own handle; 0 = only handles lift,
// and at once), slop (px a touch may move during the hold), drag (px a mouse moves before a press becomes a drag),
// preview(order, kind) live re-layout (free containers; kind 'ptr' or 'kb'), commit(order) once on a changed drop,
// announce(text), t(key) strings with {name} {i} {n}, edge() the viewport y where a bar over the bottom of the page begins (null: none), so the
// autoscroll zone sits above it and the lifted item stays in sight,
// still() true for Grafit's motion off. Touch needs `touch-action: none` on handles and `pan-y` on items (set inline here).
// shortcut: autoscroll is vertical only and the live reorder moves the lifted node inside its own parent, upgrade
// when a horizontal strip or a list spread over several parents has to be movable.
function reorderAttach(root, o) {
  const hold = o.hold ?? 350, slop = o.slop ?? 8, dragPx = o.drag ?? 4, layout = o.layout || 'list';
  const ownerDoc = root.ownerDocument || document;
  const ids = () => o.items().map(o.idOf);
  const calm = () => !!((o.still && o.still()) || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches));
  const say = (k, v) => o.announce && o.announce(String(o.t(k)).replace(/\{(\w+)\}/g, (m, n) => (v[n] ?? m)));
  const mine = e => {
    for (const n of e.composedPath()) { if (n === root) return true; if (REORDER_ROOTS.has(n)) return false; }
    return false;
  };
  const itemOf = e => { const p = e.composedPath(); return o.items().find(el => p.includes(el)); };
  const onHandle = (e, el) => { const h = o.handleOf(el); return !!h && e.composedPath().includes(h); };
  const rectOf = el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
  const prep = () => o.items().forEach(el => {
    const h = o.handleOf(el);
    if (h && h !== el) h.style.touchAction = 'none';
    if (hold > 0 && h !== el) el.style.touchAction = 'pan-y';
  });

  let pending = null, S = null, swallow = false;

  const scrollerOf = el => {
    for (let n = el.assignedSlot || el.parentNode || el.host; n; n = n.assignedSlot || n.parentNode || n.host) {
      if (n.nodeType !== 1) continue;
      const s = getComputedStyle(n);
      if (/auto|scroll|overlay/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return ownerDoc.scrollingElement;
  };

  const flips = el => (el.getAnimations ? el.getAnimations().filter(a => a.id === REORDER_FLIP) : []);
  // the slot of an item: its rect without a slide in flight (a slide is a pure translate, so its offset is the matrix's e and f)
  const slotOf = el => {
    const r = rectOf(el);
    if (flips(el).length) {
      const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
      r.x -= m.e; r.y -= m.f;
    }
    return r;
  };
  // (re)measure every slot with the lifted item's own transform cleared; the others keep sliding (a cancelled slide snaps)
  const measure = () => {
    S.item.getAnimations && S.item.getAnimations().forEach(a => a.cancel());
    const t = S.item.style.transform;
    S.item.style.transform = 'none';   // also no transform of a style sheet (a pressed key sits 2 px lower)
    S.slots = S.ids.map(id => slotOf(S.els.get(id)));
    S.item.style.transform = t;
    S.scM = S.sc;
    if (S.kind === 'ptr' && S.px !== undefined) S.aim = aimOf();
  };

  // put the lifted node (or the container, through preview) in `order`, FLIP the others from where they are on screen now
  const setOrder = order => {
    const was = new Map(S.ids.map((id, i) => [id, S.slots[i]]));
    S.ids = order;
    const before = new Map(order.map(id => [id, rectOf(S.els.get(id))]));
    const idx = order.indexOf(S.id);
    if (o.preview) o.preview(order, S.kind);
    else {
      const next = idx < order.length - 1 ? S.els.get(order[idx + 1]) : null;
      const anchor = next || S.els.get(order[idx - 1]);
      const par = anchor && anchor.parentNode;
      if (par) par.insertBefore(S.item, next || anchor.nextSibling);
    }
    measure();
    if (layout !== 'free' && !calm()) {
      order.forEach((id, i) => {
        const a = before.get(id), b = S.slots[i], w = was.get(id), el = S.els.get(id);
        if (id === S.id || !el.animate || (w.x === b.x && w.y === b.y)) return;
        flips(el).forEach(f => f.cancel());
        el.animate([{ transform: `translate(${a.x - b.x}px,${a.y - b.y}px)` }, { transform: 'none' }], { id: REORDER_FLIP, duration: 180, easing: 'cubic-bezier(.2,0,0,1)' });
      });
    }
    const handle = o.handleOf(S.item);
    if (S.kind === 'kb' && handle && S.item.getRootNode().activeElement !== handle) handle.focus({ preventScroll: true });
  };

  const begin = (item, kind, e) => {
    const els = new Map(o.items().map(el => [o.idOf(el), el]));
    const order = [...els.keys()], id = o.idOf(item);
    S = { kind, item, id, els, ids: order, ids0: order, sc: 0, scM: 0, pid: e && e.pointerId, tr: item.style.transition };
    item.dataset.arr = 'lifted';
    // a CSS transition of the item's transform (a key has a spring) would trail the pointer and blur the measure
    item.style.transition = 'none';
    measure();
    if (kind === 'ptr') {
      S.px = S.sx = e.clientX; S.py = S.sy = e.clientY;
      const r = S.slots[order.indexOf(id)];
      S.cx = r.x + r.width / 2; S.cy = r.y + r.height / 2;
      S.aim = layout === 'free' ? id : order.indexOf(id);   // the press was on the item: a lift that starts over a neighbour moves at once
      S.scroller = scrollerOf(root);
      REORDER_LIVE.add(S.relayout = () => { if (S) { measure(); follow(); } });
      try { (root.setPointerCapture ? root : item).setPointerCapture(e.pointerId); } catch (_) { /* synthetic pointer */ }
      if (navigator.vibrate) navigator.vibrate(10);
      follow();
      S.raf = requestAnimationFrame(tick);
    }
  };

  // the lifted item sticks to the pointer: translate from its natural slot centre (measured at S.scM) to the pointer
  const follow = () => {
    const r = S.slots[S.ids.indexOf(S.id)];
    const nx = r.x + r.width / 2, ny = r.y + r.height / 2 - (S.sc - S.scM);
    const dx = S.cx + (S.px - S.sx) - nx, dy = S.cy + (S.py - S.sy) - ny;
    S.item.style.transform = `translate(${dx}px,${dy}px)${calm() ? '' : ' scale(1.02)'}`;
  };
  const pointAt = () => ({ x: S.px, y: S.py + (S.sc - S.scM) });
  // where the pointer aims: free, the id of the slot under it (null in a gap); list and grid, the index among the others (their order does not
  // change when the lifted item moves). Every measure refreshes it without acting on it.
  const aimOf = () => {
    if (layout !== 'free') { const cur = S.ids.indexOf(S.id); return reorderTarget(S.slots.filter((_, i) => i !== cur), pointAt(), layout); }
    const i = reorderTarget(S.slots, pointAt(), 'free');
    return i < 0 ? null : S.ids[i];
  };
  // Only the pointer moving to another aim moves the item. After a move, items of different sizes lay out anew (masonry columns, a grid row
  // with a taller key), and the aim measured on the new slots under the resting pointer would often move the item straight back.
  const retarget = () => {
    const a = aimOf();
    if (a === S.aim) return;
    S.aim = a;
    const cur = S.ids.indexOf(S.id), at = layout === 'free' ? (a ? S.ids.indexOf(a) : cur) : a;
    if (at !== cur) { setOrder(reorderMove(S.ids, cur, at)); follow(); }
  };
  // the end of the scroll range without the lifted item: its translate stretches the range, so an autoscroll down to the end it sees would run
  // on past the content as long as the item is held at the edge
  const endOf = sc => {
    const t = S.item.style.transform;
    S.item.style.transform = 'none';
    const end = sc.scrollHeight - sc.clientHeight;
    S.item.style.transform = t;
    return end;
  };
  const tick = () => {
    if (!S || S.kind !== 'ptr') return;
    const sc = S.scroller, doc = sc === ownerDoc.scrollingElement;
    const top = doc ? 0 : sc.getBoundingClientRect().top, edge = o.edge ? o.edge() : null;
    const bottom = Math.min(doc ? innerHeight : sc.getBoundingClientRect().bottom, edge == null ? Infinity : edge);
    const depth = S.py < top + 56 ? -(top + 56 - S.py) : S.py > bottom - 56 ? S.py - (bottom - 56) : 0;
    if (depth) {
      const was = sc.scrollTop, step = Math.round(18 * Math.max(-56, Math.min(56, depth)) / 56);
      sc.scrollTop = step > 0 ? Math.min(was + step, Math.max(was, endOf(sc))) : was + step;
      const d = sc.scrollTop - was;
      if (d) { S.sc += d; follow(); retarget(); }
    }
    S.raf = requestAnimationFrame(tick);
  };

  // end of a lift: `ok` commits a changed order, otherwise the start order comes back
  const finish = ok => {
    const s = S;
    if (!s) return;
    if (s.raf) cancelAnimationFrame(s.raf);
    const held = s.item.style.transform, changed = s.ids.some((id, i) => id !== s.ids0[i]);
    if (!ok && changed) setOrder(s.ids0);
    S = null;
    REORDER_LIVE.delete(s.relayout);
    const final = ok ? s.ids : s.ids0;
    delete s.item.dataset.arr;
    s.item.style.transform = '';
    void getComputedStyle(s.item).transform;   // the reset lands before the transition comes back, so it does not trail the drop
    s.item.style.transition = s.tr;
    if (s.kind === 'ptr') {
      // a slide like the others (REORDER_FLIP), so a container that places the dropped item anew replaces it from where it is on screen
      if (held && !calm() && s.item.animate) s.item.animate([{ transform: held }, { transform: 'none' }], { id: REORDER_FLIP, duration: 180, easing: 'cubic-bezier(.2,0,0,1)' });
      try { (root.releasePointerCapture ? root : s.item).releasePointerCapture(s.pid); } catch (_) { /* not captured */ }
      swallow = true; setTimeout(() => { swallow = false; }, 50);
    } else {
      const h = o.handleOf(s.item);
      if (h) h.removeAttribute('aria-pressed');
    }
    const at = final.indexOf(s.id) + 1, name = o.labelOf(s.item);
    if (ok && changed) { o.commit(final); say('arrange.say_drop', { name, i: at, n: final.length }); }
    else if (!ok && s.kind === 'kb') say('arrange.say_cancel', { name, i: s.ids0.indexOf(s.id) + 1, n: final.length });
  };

  // ---- pointer ----
  const down = e => {
    if (S || pending || !mine(e) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const item = itemOf(e);
    if (!item) return;
    const handle = onHandle(e, item);
    if (hold === 0 && !handle) return;
    prep();
    pending = { item, x: e.clientX, y: e.clientY, pid: e.pointerId, type: e.pointerType };
    if (e.pointerType !== 'mouse') {
      // a separate grip lifts at once; an item that is its own handle (a key) waits for the hold like the rest of an item, so a swipe over it scrolls
      if (handle && (hold === 0 || o.handleOf(item) !== item)) { const p = pending; pending = null; begin(p.item, 'ptr', e); }
      else pending.timer = setTimeout(() => { const p = pending; pending = null; if (p) begin(p.item, 'ptr', { pointerId: p.pid, clientX: p.x, clientY: p.y }); }, hold);
    }
  };
  const move = e => {
    if (pending && e.pointerId === pending.pid) {
      const far = Math.hypot(e.clientX - pending.x, e.clientY - pending.y);
      if (pending.type === 'mouse') { if (far >= dragPx) { const p = pending; pending = null; begin(p.item, 'ptr', e); retarget(); } }
      else if (far > slop) { clearTimeout(pending.timer); pending = null; }
      return;
    }
    if (S && S.kind === 'ptr' && e.pointerId === S.pid) { S.px = e.clientX; S.py = e.clientY; follow(); retarget(); }
  };
  const up = e => {
    if (pending && e.pointerId === pending.pid) { clearTimeout(pending.timer); pending = null; return; }
    if (S && S.kind === 'ptr' && e.pointerId === S.pid) finish(true);
  };
  const cancel = e => {
    if (pending && e.pointerId === pending.pid) { clearTimeout(pending.timer); pending = null; return; }
    if (S && S.kind === 'ptr' && e.pointerId === S.pid) finish(false);
  };
  const touch = e => { if (S && S.kind === 'ptr' && e.cancelable) e.preventDefault(); };
  const click = e => { if (swallow) { e.stopPropagation(); e.preventDefault(); } };

  // ---- keyboard ----
  const stepOf = (key, n, cur) => {
    const cols = layout === 'grid' ? Math.max(1, o.cols()) : 1;
    if (key === 'Home') return 0;
    if (key === 'End') return n - 1;
    const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: layout === 'grid' ? -cols : -1, ArrowDown: layout === 'grid' ? cols : 1 }[key];
    return d === undefined ? null : Math.max(0, Math.min(n - 1, cur + d));
  };
  const lift = item => {
    begin(item, 'kb');
    const h = o.handleOf(item);
    if (h) h.setAttribute('aria-pressed', 'true');
  };
  const key = e => {
    if (!mine(e)) return;
    const item = itemOf(e);
    if (!item || !onHandle(e, item)) return;
    const name = o.labelOf(item), n = () => S.ids.length;
    if (S && S.kind === 'kb' && S.item === item) {
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) finish(true); return; }
      if (e.key === 'Escape') { e.preventDefault(); finish(false); return; }
      const cur = S.ids.indexOf(S.id), to = stepOf(e.key, n(), cur);
      if (to === null) return;
      e.preventDefault();
      if (to !== cur) { setOrder(reorderMove(S.ids, cur, to)); say('arrange.say_move', { name, i: to + 1, n: n() }); }
      return;
    }
    if (S) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (e.repeat) return;
      lift(item);
      say('arrange.say_lift', { name, i: S.ids.indexOf(S.id) + 1, n: n() });
    } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      lift(item);
      const cur = S.ids.indexOf(S.id), to = Math.max(0, Math.min(n() - 1, cur + (e.key === 'ArrowUp' ? -1 : 1)));
      if (to !== cur) setOrder(reorderMove(S.ids, cur, to));
      finish(true);
    }
  };
  const keyup = e => { if (mine(e) && e.key === ' ' && itemOf(e) && onHandle(e, itemOf(e))) e.preventDefault(); };
  const esc = e => { if (e.key === 'Escape' && S && S.kind === 'ptr') { e.preventDefault(); finish(false); } };
  const lost = e => { if (S && S.kind === 'ptr' && e.pointerId === S.pid) finish(false); };

  prep();
  REORDER_ROOTS.add(root);
  const on = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', cancel], ['lostpointercapture', lost],
    ['keydown', key], ['keyup', keyup]];
  on.forEach(([t, f]) => root.addEventListener(t, f));
  root.addEventListener('touchmove', touch, { passive: false });
  root.addEventListener('click', click, true);
  ownerDoc.addEventListener('keydown', esc, true);
  return function detach() {
    if (S) finish(false);
    if (pending) { clearTimeout(pending.timer); pending = null; }
    REORDER_ROOTS.delete(root);
    on.forEach(([t, f]) => root.removeEventListener(t, f));
    root.removeEventListener('touchmove', touch, { passive: false });
    root.removeEventListener('click', click, true);
    ownerDoc.removeEventListener('keydown', esc, true);
  };
}
