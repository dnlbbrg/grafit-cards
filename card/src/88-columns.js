// ---------- grafit-columns: a container card that lays its cards into columns by their measured heights ----------
// Why: HA's sections view puts every section on a CSS grid with auto rows, so a tall section (the Home card) beside short ones leaves a
// hole under each of them, and the size of the hole depends on a height nobody knows at generation. This card sits in one full-width
// section, measures itself and its children (observeSize) and places the children into as many columns as HA's own formula gives for
// its width (hui-sections-view.ts: columns = floor((width + gap) / (min width + gap))). Children keep their DOM order (the reading order) and
// are only moved with `position:absolute`, so a re-layout never disconnects a card. Config: { cards: [...], max_columns?: 4 }.
// `flow: true` (the user arranged the rooms) places the cards in list order (colFlow) instead of by height. Arrange mode (87b-arrange.js, read only
// through `typeof Arrange`): every room card gets a handle inside its box, the cards are moved with reorderAttach (layout free) and the container
// lays out again live. The boxes are never moved in the DOM; the handles are tabbed in reading order by a roving tabindex.
// Needs at call time: GBase (the repo's HTMLElement alias that also loads where there is no DOM; the class is an HTMLElement), observeSize,
// and while arranging Arrange, reorderAttach, orderMerge, orderWrite, STRINGS, lang.

const COL_KEY = 72;           // one key: a fresh assignment is adopted only when it lowers the spread of the column ends by more than this
const COL_NOW_GAP = 8;        // the gap of a grid section between the Home card and the glance under it
const COL_FIRST_MS = 400;     // the first layout waits this long at most for every child to report a height
const COL_EXACT = 20000;      // up to this many splits of the cards into columns are all tried, more are improved by moves and swaps
const COL_DEBOUNCE_MS = 800;  // a height change settles this long before the assignment is reconsidered
const COL_IDLE_MS = 2000;     // no card changes its column this long after a pointer was down on the container

// tops and column ends of an assignment: the items of a column in reading order, `gap` between them, COL_NOW_GAP from item 0 to the glance
function colLayout(hs, col, c, glance, gap) {
  const ends = Array(c).fill(0), last = Array(c).fill(-1), tops = [];
  hs.forEach((h, i) => {
    const k = col[i], g = last[k] < 0 ? 0 : last[k] === 0 && i === glance ? COL_NOW_GAP : gap;
    tops[i] = ends[k] + g;
    ends[k] = tops[i] + h;
    last[k] = i;
  });
  return { tops, ends };
}
const colSpread = ends => Math.max(...ends) - Math.min(...ends);

// Column of every item. Item 0 (the Home card) is always column 0. The others go tallest first into the column that ends first, the leftmost
// on a tie (LPT), so no column ends more than the tallest movable item plus one gap above another. The glance (index `glance`, -1 for none) stays
// under item 0 unless moving it lowers the spread of the ends by more than one key.
function colAssign(hs, c, glance = -1, gap = 24) {
  const pass = pin => {
    const col = Array(hs.length).fill(0), ends = Array(c).fill(0), used = Array(c).fill(0);
    const put = (i, k) => {
      ends[k] += (used[k] ? (i === glance && k === 0 ? COL_NOW_GAP : gap) : 0) + hs[i];
      used[k]++;
      col[i] = k;
    };
    put(0, 0);
    if (pin && glance > 0) put(glance, 0);
    const fixed = i => i === 0 || (pin && i === glance);
    const rest = hs.map((h, i) => i).filter(i => !fixed(i)).sort((a, b) => hs[b] - hs[a] || a - b);
    for (const i of rest) put(i, ends.indexOf(Math.min(...ends)));
    // LPT leaves up to the tallest card between the columns: single moves and swaps close it while they lower the spread (then the longest end)
    const cost = () => { const e = colLayout(hs, col, c, glance, gap).ends; return [colSpread(e), Math.max(...e)]; };
    const better = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
    let best = cost(), again = c > 1;
    // few cards: every split is tried (c ** n runs of colLayout) and the best is exact; more cards: moves and swaps below
    if (c > 1 && c ** rest.length <= COL_EXACT) {
      let top = col.slice();
      for (let code = 0, all = c ** rest.length; code < all; code++) {
        for (let x = code, j = 0; j < rest.length; j++, x = Math.floor(x / c)) col[rest[j]] = x % c;
        const now = cost();
        if (better(now, best)) { best = now; top = col.slice(); }
      }
      top.forEach((k, i) => { col[i] = k; });
      again = false;
    }
    while (again) {
      again = false;
      for (const i of rest) {
        const from = col[i];
        for (let k = 0; k < c; k++) {
          if (k !== from) { col[i] = k; const now = cost(); if (better(now, best)) { best = now; again = true; break; } col[i] = from; }
        }
        for (const j of rest) {
          if (j <= i || col[j] === col[i]) continue;
          [col[i], col[j]] = [col[j], col[i]];
          const now = cost();
          if (better(now, best)) { best = now; again = true; } else [col[i], col[j]] = [col[j], col[i]];
        }
        // one card for two: a tall card trades places with two shorter ones of the other column (a single swap cannot make that trade)
        for (const j of rest) for (const l of rest) {
          if (l <= j || col[j] !== col[l] || col[j] === col[i]) continue;
          const k = col[j], ci = col[i];
          col[i] = k; col[j] = col[l] = ci;
          const now = cost();
          if (better(now, best)) { best = now; again = true; } else { col[i] = ci; col[j] = col[l] = k; }
        }
      }
    }
    return { col, ends: colLayout(hs, col, c, glance, gap).ends };
  };
  const pinned = pass(true);
  if (c > 1 && glance > 0) {
    const free = pass(false);
    if (colSpread(pinned.ends) - colSpread(free.ends) > COL_KEY) return free;
  }
  return pinned;
}

// Column of every item in list order: item 0 (the Home card) and the glance under it in column 0, every other item into the column that ends
// first, the leftmost on a tie. Returns { col, ends } like colAssign.
function colFlow(hs, c, glance = -1, gap = 24) {
  const col = Array(hs.length).fill(0), ends = Array(c).fill(0), used = Array(c).fill(0);
  hs.forEach((h, i) => {
    const k = i === 0 || i === glance ? 0 : ends.indexOf(Math.min(...ends));
    ends[k] += (used[k] ? (i === glance && k === 0 ? COL_NOW_GAP : gap) : 0) + h;
    used[k]++;
    col[i] = k;
  });
  return { col, ends };
}

// The placement of a pointer drag that colFlow lays out again exactly, so the drop moves nothing. `seq` is the flow order (item indexes by
// list position, `fixed[p]` true for a pinned card), `want` the column every item should keep (the sticky columns of the drag), `hs` the heights
// by item, `lifted` the item under the pointer. colFlow puts every card into the column that ends first; when that column has no card of its
// own left, the last card of another column moves in (never the lifted one), and of those choices the one that moves the fewest cards to
// another column wins (searched, at most COL_EXACT steps). Returns { seq, col }: the new flow order and the column of every list position.
function colKeep(seq, fixed, hs, want, c, glance, gap, lifted) {
  const n = seq.length, lists = Array.from({ length: c }, () => []);
  seq.forEach((i, p) => { if (!fixed[p]) lists[want[i]].push(i); });
  const out = [], col = [], ends = Array(c).fill(0), used = Array(c).fill(0);
  let best = null, steps = COL_EXACT;
  const step = (p, cost) => {
    if ((best && cost >= best.cost) || (best && --steps < 0)) return;
    if (p === n) { best = { cost, seq: out.slice(), col: col.slice() }; return; }
    const m = p === 0 || p === glance ? 0 : ends.indexOf(Math.min(...ends)), tries = [];
    if (fixed[p]) tries.push([seq[p], -1]);
    else if (lists[m].length) tries.push([lists[m][0], m]);
    else {
      const tails = lists.map((l, j) => j).filter(j => lists[j].length && lists[j][lists[j].length - 1] !== lifted);
      const left = j => lists[j].reduce((s, i) => s + hs[i], 0);
      for (const j of tails.sort((a, b) => left(b) - left(a))) tries.push([lists[j][lists[j].length - 1], j]);
      // only the lifted card is left at a column end: the earliest card of the list order moves in, as colFlow would place it
      if (!tries.length) { const j = lists.map((l, j) => j).filter(j => lists[j].length).sort((a, b) => seq.indexOf(lists[a][0]) - seq.indexOf(lists[b][0]))[0]; tries.push([lists[j][0], j]); }
    }
    for (const [i, from] of tries) {
      const l = from < 0 ? null : lists[from], at = l ? l.indexOf(i) : -1, e = ends[m], u = used[m];
      if (l) l.splice(at, 1);
      ends[m] += (u ? (p === glance && m === 0 ? COL_NOW_GAP : gap) : 0) + hs[i];
      used[m]++;
      out.push(i); col.push(m);
      step(p + 1, cost + (want[i] !== m ? (i === lifted ? 1000 : 1) : 0));
      out.pop(); col.pop();
      ends[m] = e; used[m] = u;
      if (l) l.splice(at, 0, i);
    }
  };
  step(0, 0);
  return best;
}

const COL_ARR_CSS = `
.it{position:relative}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.it[data-m]{--arr-pad:56px;border-radius:var(--ha-card-border-radius,12px);outline:2px solid color-mix(in srgb,var(--primary-color,#03a9f4) 45%,transparent);
  cursor:grab;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.it[data-m]:hover{outline-color:color-mix(in srgb,var(--primary-color,#03a9f4) 70%,transparent)}
.it[data-arr=lifted]{z-index:3;cursor:grabbing;outline-color:var(--primary-color,#03a9f4);box-shadow:0 12px 32px rgb(0 0 0/.28)}
.arr-h{position:absolute;top:6px;right:6px;z-index:2;width:44px;height:44px;padding:2px;box-sizing:border-box;border:0;background:transparent;cursor:grab;touch-action:none}
.arr-h>span{display:flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:50%;background:var(--primary-color,#03a9f4);
  color:var(--text-primary-color,#fff);box-shadow:0 2px 6px rgb(0 0 0/.25)}
.arr-h:focus-visible{outline:none}
.arr-h:focus-visible>span{outline:2px solid var(--primary-text-color,#212121);outline-offset:2px}
`;
// the six square dots of the key grip in base.css (--arr-grip), so a room handle and a key read as the same handle
const COL_DRAG_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M7 3h4v4H7zM13 3h4v4h-4zM7 10h4v4H7zM13 10h4v4h-4zM7 17h4v4H7zM13 17h4v4h-4z"/></svg>';

class GrafitColumns extends GBase {
  constructor() {
    super();
    this._items = [];     // the item boxes, one per child, in config order
    this._kids = [];      // the child elements (null until created)
    this._hs = [];        // measured item heights
    this._col = null;     // column of every item
    this._c = 1;          // the column count in use (1 until the first layout)
    this._W = 0;
    this._gen = 0;
    this._ready = false;
    this._offs = [];
    this._kidOffs = [];
    this._down = false;
    this._upAt = -Infinity;
    this._flow = false;   // config `flow`: the cards stay in list order
    this._arr = false;    // arrange state
    this._ord = null;     // arrange: the ids of the movable cards in reading order
    this._rid = [];       // the movable id (the room's area) of every item, null for a pinned one
    this._pend = false;   // arrange: a changed order is pending in Arrange
    this._drag = false;   // arrange: a drag has changed the order and has not ended
    this._lift = null;    // arrange: the order when that drag began
    this._at = [];        // the last placement of every item, for the slide of the others
    this._colAt = null;   // the column of every item in the last placement
    this._stick = null;   // arrange: the column of every item while a drag has changed the order (the others keep theirs)
    this._keep = null;    // arrange: the flow order of the placement that drag shows (colKeep), which its drop stores
  }

  setConfig(raw) {
    if (!raw || !Array.isArray(raw.cards) || !raw.cards.length) throw new Error('grafit-columns needs a list of cards');
    this._max = Math.max(1, Math.floor(Number(raw.max_columns)) || 4);
    this._flow = raw.flow === true;
    this._origin = typeof raw._grafit_origin === 'string' && raw._grafit_origin !== '';
    this._stamp = !!raw._grafit_preview;   // the editor preview never arranges
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' }).innerHTML = '<style>:host{display:block;position:relative}.it{box-sizing:border-box}</style><style id="arr"></style>';
    }
    this._cards = raw.cards;
    this._build();
  }

  set hass(h) {
    this._hass = h;
    for (const el of this._kids) if (el) el.hass = h;
  }
  get hass() { return this._hass; }
  set preview(v) { this._preview = !!v; this._sync(); for (const el of this._kids) if (el) { el.preview = this._preview; el.editMode = this._preview; } }
  get preview() { return !!this._preview; }
  set editMode(v) { this.preview = v; }
  get editMode() { return this.preview; }
  get columns() { return this._c; }

  getGridOptions() { return { columns: 'full', rows: 'auto' }; }
  getCardSize() { return this.offsetHeight > 0 ? Math.ceil(this.offsetHeight / 50) : this._items.length; }

  // ----- children -----
  _build() {
    const gen = ++this._gen;
    this._unwatchKids();
    this._items.forEach(box => box.remove());
    Object.assign(this, { _items: [], _kids: [], _hs: [], _col: null, _ready: false, _c: 1, _rid: [], _ord: null, _at: [], _colAt: null, _stick: null, _keep: null });
    const seen = new Set();
    this._cards.forEach(conf => {
      const type = String((conf && conf.type) || '');
      const own = type.startsWith('custom:grafit-');
      if (!own && typeof window.loadCardHelpers !== 'function') return;   // a card of Home Assistant needs its helpers: without them it is skipped
      const box = document.createElement('div'), at = this._items.length;
      box.className = 'it';
      this.shadowRoot.append(box);
      this._items.push(box);
      // a room card with an area is movable (the loose devices, 'Ohne Raum', stay last); a second card of the same area is not (the id must be unique)
      const area = own && type === 'custom:grafit-room' && conf.area && typeof conf.area === 'string' && conf.area !== '_unassigned' && !seen.has(conf.area) ? conf.area : null;
      if (area) seen.add(area);
      this._rid.push(area);
      this._kids.push(null);
      this._hs.push(0);
      if (own) {
        let el;
        try { el = document.createElement(type.slice(7)); el.setConfig(conf); } catch (e) { el = this._fail(e); }
        this._adopt(box, at, el);
      } else {
        Promise.resolve(window.loadCardHelpers()).then(h => h.createCardElement(conf)).catch(e => this._fail(e))
          .then(el => { if (gen === this._gen) this._adopt(box, at, el); });
      }
    });
    if (this._connected) { this._watchKids(); this._ready = false; this._arm(); }
    this._sync();
  }

  // a child that fails shows its message, small, in place of the card: one broken card never takes the others down
  _fail(e) {
    const el = document.createElement('div');
    el.textContent = String((e && e.message) || e);
    el.style.cssText = 'padding:8px 12px;font-size:12px;opacity:.7';
    return el;
  }

  _adopt(box, at, el) {
    box.append(el);
    this._kids[at] = el;
    if (this._hass) el.hass = this._hass;
    if (this._preview) { el.preview = true; el.editMode = true; }
  }

  // ----- measuring -----
  connectedCallback() {
    if (this._connected) return;
    this._connected = true;
    const down = () => { this._down = true; }, up = () => { if (this._down) { this._down = false; this._upAt = performance.now(); } };
    this.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    this._offs.push(() => this.removeEventListener('pointerdown', down), () => window.removeEventListener('pointerup', up), () => window.removeEventListener('pointercancel', up));
    this._offs.push(observeSize(this, box => { this._W = box.w; this._dirty(); }));
    // arrange mode follows Arrange (a stub in tests) and the dashboard segment
    const sync = () => this._sync();
    window.addEventListener('location-changed', sync);
    window.addEventListener('popstate', sync);
    this._offs.push(() => window.removeEventListener('location-changed', sync), () => window.removeEventListener('popstate', sync));
    if (typeof Arrange !== 'undefined' && typeof Arrange.subscribe === 'function') this._offs.push(Arrange.subscribe(sync));
    this._W = this.clientWidth;
    this._watchKids();
    this._arm();
    this._sync();
    this._dirty();
  }

  disconnectedCallback() {
    this._connected = false;
    this._sync();
    this._offs.splice(0).forEach(f => f());
    this._unwatchKids();
    clearTimeout(this._firstT);
    clearTimeout(this._waitT);
    this._ready = false;
  }

  _watchKids() {
    this._items.forEach((box, i) => this._kidOffs.push(observeSize(box, b => {
      this._hs[i] = b.h;
      this._dirty();
      clearTimeout(this._waitT);
      this._waitT = setTimeout(() => this._rebalance(), COL_DEBOUNCE_MS);
    })));
  }
  _unwatchKids() { this._kidOffs.splice(0).forEach(f => f()); }

  // the first layout comes when every child has a height, or after COL_FIRST_MS; until then the items stack in one column
  _arm() {
    clearTimeout(this._firstT);
    this._firstT = setTimeout(() => { this._ready = true; this._dirty(); }, COL_FIRST_MS);
  }

  // one layout per batch of size callbacks, in the same frame (a microtask), so nothing is painted in between
  _dirty() {
    if (this._pend) return;
    this._pend = true;
    Promise.resolve().then(() => { this._pend = false; this._apply(); });
  }

  // the spacing of the sections view: a theme overrides it with the same variables HA reads
  _consts() {
    const cs = getComputedStyle(this), px = (name, d) => { const v = parseFloat(cs.getPropertyValue(name)); return v >= 0 ? v : d; };
    const narrow = typeof matchMedia === 'function' && matchMedia('(max-width: 600px)').matches;
    return { G: narrow ? px('--ha-view-sections-narrow-column-gap', 8) : px('--ha-view-sections-column-gap', 32),
      R: px('--ha-view-sections-row-gap', 24), minW: px('--ha-view-sections-column-min-width', 320) };
  }

  // index of the glance under the Home card, or -1: only the Jetzt an glance (another topic is a block of its own, e.g. energy or agenda)
  _glance() {
    const cfg = i => this._cards[i] || {}, type = i => String(cfg(i).type || '');
    return type(0) === 'custom:grafit-card' && type(1) === 'custom:grafit-glance' && cfg(1).topic === 'now' && this._items.length > 1 ? 1 : -1;
  }

  // the cards follow the list order: configured (`flow`), or arranged and not yet saved (a pending order, or a drag that changed it)
  _isFlow() { return this._flow || (this._arr && (this._pend || this._drag)); }

  // the item indexes in layout order: the list order, with the movable cards in the arranged order
  _seq() {
    const all = this._items.map((_, i) => i);
    if (!this._arr || !this._ord || !this._isFlow()) return all;
    const at = new Map(this._rid.map((id, i) => [id, i]));
    let k = 0;
    return all.map(i => (this._rid[i] ? at.get(this._ord[k++]) : i));
  }

  _apply() {
    if (!this._connected || !(this._W > 0)) return;
    if (!this._ready && this._hs.every(h => h > 0)) this._ready = true;
    const { G, R, minW } = this._consts(), W = this._W, gi = this._glance(), flow = this._isFlow();
    // a list of rooms (no Home card first) never has more columns than cards: a lone card or a pair fills the row, no empty third
    const fit = Math.min(this._max, Math.max(1, Math.floor((W + G) / (minW + G))));
    const c = String((this._cards[0] || {}).type) === 'custom:grafit-card' ? fit : Math.max(1, Math.min(fit, this._items.length));
    // arranging needs absolute places also in one column: the boxes stay where they are in the DOM, and the first move slides from them
    if ((c === 1 && !this._arr) || !this._ready) {
      this._items.forEach((box, i) => Object.assign(box.style, { position: this._arr ? 'relative' : 'static', left: '', top: '', width: '', marginTop: i ? `${i === gi ? COL_NOW_GAP : R}px` : '' }));
      this.style.height = '';
      this._c = 1;
      this._colAt = null;
      this._placed();
      return;
    }
    let seq = flow ? this._seq() : this._items.map((_, i) => i), hs = seq.map(i => this._hs[i]), col;
    // a drag that changed the order keeps the other cards in their columns as far as the flow can lay that out again: what the drop shows
    // is what the stored order shows, so a card moves to another column only where its own would end early (colKeep)
    if (this._stick && this._stick.length === this._items.length && c === this._c) {
      const lifted = this._items.findIndex(b => b.dataset.arr === 'lifted');
      const k = colKeep(seq, seq.map(i => !this._rid[i]), this._hs, this._stick, c, gi, R, lifted);
      seq = k.seq; hs = seq.map(i => this._hs[i]); col = k.col;
      this._keep = seq.filter(i => this._rid[i]).map(i => this._rid[i]);
    } else if (flow) col = colFlow(hs, c, gi, R).col;
    else if (c === 1) col = hs.map(() => 0);
    else {
      if (c !== this._c || !this._col) this._col = colAssign(this._hs, c, gi, R).col;   // another width: assign again at once
      col = this._col;
    }
    const { tops, ends } = colLayout(hs, col, c, gi, R), cw = (W - (c - 1) * G) / c, at = [];
    // a move while arranging slides, from where the card is on screen now (also mid slide)
    const flip = this._arr && this._flip && !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    const seen = flip ? this._items.map(b => b.getBoundingClientRect()) : null;
    this._colAt = [];
    seq.forEach((i, j) => {
      this._colAt[i] = col[j];
      at[i] = { x: col[j] * (cw + G), y: tops[j] };
      Object.assign(this._items[i].style, { position: 'absolute', left: `${at[i].x}px`, top: `${at[i].y}px`, width: `${cw}px`, marginTop: '' });
    });
    this.style.height = `${Math.max(...ends)}px`;
    this._c = c;
    // the reading order of a balanced layout is what the user saw: it is the order the first move starts from
    if (this._arr && !flow) this._ord = this._reading(at);
    if (seen) this._slide(seen, at);
    this._placed(at);
    this._flip = false;
    if (this._arr && typeof reorderRelayout === 'function') reorderRelayout();   // a lifted card or key stays under the pointer in this frame
    // the tab stop is the first room in reading order after this layout (another column can start higher), until the user focuses a handle
    if (this._arr && !this._rovSet) {
      const first = this._reading(at)[0];
      if (first !== undefined) { this._rov = first; this._decorate(); }
    }
  }

  // the movable ids of a placement in reading order: top first, then left
  _reading(at) {
    return this._rid.map((id, i) => (id ? i : -1)).filter(i => i >= 0).sort((a, b) => at[a].y - at[b].y || at[a].x - at[b].x).map(i => this._rid[i]);
  }

  // slide the cards whose place changed (not the lifted one, the pointer holds it) from their screen rect before the layout (`seen`); a card
  // mid slide starts from where it is, and its old slide (REORDER_FLIP, which reorderAttach measures without) is replaced, never snapped
  _slide(seen, next) {
    const moved = this._items.map((box, i) => {
      const a = this._at[i], b = next[i];
      return !!(a && b && box.dataset.arr !== 'lifted' && (a.x !== b.x || a.y !== b.y) && box.animate);
    });
    this._items.forEach((box, i) => { if (moved[i]) box.getAnimations().forEach(x => { if (x.id === REORDER_FLIP) x.cancel(); }); });
    const now = this._items.map((box, i) => (moved[i] ? box.getBoundingClientRect() : null));
    this._items.forEach((box, i) => {
      if (!moved[i]) return;
      const dx = seen[i].left - now[i].left, dy = seen[i].top - now[i].top;
      if (dx || dy) box.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { id: REORDER_FLIP, duration: 180, easing: 'cubic-bezier(.2,0,0,1)' });
    });
  }

  // after a layout: the space the bar needs and the handle labels
  _placed(next) {
    if (next) this._at = next;
    this._space();
    this._labels();
  }

  // a height changed some time ago: take a fresh assignment when it is clearly better and nobody is touching the cards
  _rebalance() {
    if (!this._connected || !this._ready || this._c < 2 || !this._col || this._isFlow()) return;
    const idle = this._down ? COL_IDLE_MS : Math.max(0, this._upAt + COL_IDLE_MS - performance.now());
    if (idle > 0) { this._waitT = setTimeout(() => this._rebalance(), idle); return; }
    const { R } = this._consts(), gi = this._glance(), next = colAssign(this._hs, this._c, gi, R);
    if (colSpread(colLayout(this._hs, this._col, this._c, gi, R).ends) - colSpread(next.ends) > COL_KEY) { this._col = next.col; this._apply(); }
  }

  // ----- arrange mode -----
  _boxOf(id) { return this._items[this._rid.indexOf(id)]; }
  _shown() { return this._rid.filter(Boolean); }
  _name(box) {
    const el = this._kids[this._items.indexOf(box)], title = el && el.shadowRoot && el.shadowRoot.querySelector('.rm-title');
    return (title && title.textContent.trim()) || this._rid[this._items.indexOf(box)] || '';
  }
  _say(text) { const r = this.shadowRoot && this.shadowRoot.querySelector('.live'); if (r) r.textContent = text; }
  _lng() { return lang(this._hass); }
  _str(k) { const l = this._lng(); return (STRINGS[l] && STRINGS[l][k]) ?? STRINGS.en[k] ?? ''; }   // the raw template: reorderAttach fills {name}

  // Arrange mode on or off for this container, and the order to show. Called on every Arrange change.
  _sync() {
    if (!this._cards || !this.shadowRoot) return;
    const A = typeof Arrange !== 'undefined' ? Arrange : null, seg = location.pathname.split('/')[1];
    const on = !!(A && A.on && this._connected && this._origin && !this._stamp && !this._preview && (A.seg ?? seg) === seg && this._shown().length);
    if (on !== this._arr) { this._arr = on; on ? this._enter() : this._leave(); }
    if (!on) return;
    const shown = this._shown(), cur = A.order('rooms', null, shown);
    this._pend = cur !== shown;
    this._drag = false;
    this._lift = null;
    this._stick = null;
    if (this._pend || this._flow) this._ord = orderMerge(cur, shown);
    this._decorate();
    this._apply();
  }

  _enter() {
    const sr = this.shadowRoot;
    sr.getElementById('arr').textContent = COL_ARR_CSS;
    const live = document.createElement('div'), help = document.createElement('span');
    live.className = 'live sr'; live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite');
    help.className = 'sr'; help.id = 'arr-help'; help.textContent = t('ui.drag_help', undefined, this._lng());
    sr.append(live, help);
    this._rov = null;
    this._rovSet = false;
    const tab = e => {
      const h = e.composedPath()[0];
      if (e.key !== 'Tab' || !h || !h.classList || !h.classList.contains('arr-h') || h.parentNode.dataset.arr === 'lifted') return;
      const order = this._ord || this._shown(), next = order[order.indexOf(h.dataset.rid) + (e.shiftKey ? -1 : 1)];
      if (next) { e.preventDefault(); this._boxOf(next).querySelector('.arr-h').focus(); }
    };
    const focus = e => { const h = e.composedPath()[0]; if (h && h.classList && h.classList.contains('arr-h')) { this._rov = h.dataset.rid; this._rovSet = true; this._decorate(); } };
    const menu = e => e.preventDefault();   // a long press on a handle or a card lifts it, no browser menu over it
    sr.addEventListener('keydown', tab);
    sr.addEventListener('focusin', focus);
    sr.addEventListener('contextmenu', menu);
    this._detach = [() => sr.removeEventListener('keydown', tab), () => sr.removeEventListener('focusin', focus), () => sr.removeEventListener('contextmenu', menu)];
    this._detach.push(reorderAttach(sr, {
      items: () => (this._ord || this._shown()).map(id => this._boxOf(id)),
      idOf: el => el.dataset.rid,
      labelOf: el => this._name(el),
      handleOf: el => el.querySelector('.arr-h'),
      layout: 'free', hold: 350, edge: () => (typeof Arrange !== 'undefined' && Arrange.edge ? Arrange.edge() : null),
      // a pointer drag keeps the other cards in their columns (_stick); a keyboard move steps through the list order, as it announces
      preview: (order, kind) => {
        const was = this._ord || [];
        if (!this._lift) { this._lift = was.slice(); this._stick = kind === 'ptr' && this._colAt ? this._colAt.slice() : null; }
        // the lifted card takes the column of the card whose place it took: the one before it after a move down the order, else the one after it
        const lifted = this._items.find(b => b.dataset.arr === 'lifted'), id = lifted && lifted.dataset.rid, j = order.indexOf(id);
        const by = j < 0 ? null : order[j > was.indexOf(id) ? j - 1 : j + 1];
        if (this._stick && by) this._stick[this._rid.indexOf(id)] = this._stick[this._rid.indexOf(by)];
        this._ord = order;
        this._drag = order.some((id, i) => id !== this._lift[i]);
        if (!this._drag) { this._lift = null; this._stick = null; }
        this._flip = true;
        this._apply();
      },
      // the drop of a pointer drag stores the flow order of the placement it showed (colKeep), which the flow lays out again exactly: no card moves
      commit: order => {
        const A = Arrange, full = A.order('rooms', null, (A.base && A.base.rooms) || this._shown());
        this._flip = true;   // before the commit: Arrange calls _sync at once
        A.commit('rooms', null, orderWrite(full, this._stick && this._keep ? this._keep : order));
        this._sync();
      },
      announce: text => this._say(text),
      t: k => this._str(k),
    }));
  }

  _leave() {
    (this._detach || []).splice(0).forEach(f => f());
    const sr = this.shadowRoot;
    sr.getElementById('arr').textContent = '';
    sr.querySelectorAll('.live, #arr-help, .arr-h').forEach(n => n.remove());
    this._items.forEach(box => { delete box.dataset.m; delete box.dataset.rid; box.style.touchAction = ''; });
    Object.assign(this, { _ord: null, _pend: false, _drag: false, _lift: null, _at: [], _stick: null, _keep: null });
    this.style.paddingBottom = '';
    this._apply();
  }

  // a handle inside every movable box (first in the DOM, so its keys come after it), one stop of the roving tabindex
  _decorate() {
    if (!this._arr) return;
    if (!this._rov || !this._rid.includes(this._rov)) this._rov = (this._ord || this._shown())[0];
    this._items.forEach((box, i) => {
      const id = this._rid[i];
      if (!id) return;
      box.dataset.m = '';
      box.dataset.rid = id;
      let h = box.querySelector(':scope > .arr-h');
      if (!h) {
        h = document.createElement('button');
        h.type = 'button';
        h.className = 'arr-h';
        h.dataset.rid = id;
        h.setAttribute('aria-describedby', 'arr-help');
        const role = this._str('arrange.role');
        if (role) h.setAttribute('aria-roledescription', role);
        h.innerHTML = `<span>${COL_DRAG_ICON}</span>`;
        box.prepend(h);
      }
      h.tabIndex = id === this._rov ? 0 : -1;
    });
  }
  _labels() {
    if (this._arr) this._items.forEach(box => { const h = box.querySelector(':scope > .arr-h'); if (h) h.setAttribute('aria-label', this._name(box)); });
  }

  // the bar covers the bottom of the dashboard: the last container leaves room for it (--grafit-arr-space, set by the bar)
  _space() {
    if (!this._arr) return;
    GrafitColumns.live.add(this);
    const px = parseFloat(getComputedStyle(this).getPropertyValue('--grafit-arr-space')) || 0, top = this.getBoundingClientRect().top;
    let last = true;
    for (const o of GrafitColumns.live) if (o !== this && o._arr && o.isConnected && o.getBoundingClientRect().top > top) last = false;
    this.style.paddingBottom = last && px ? `${px}px` : '';
  }
}
GrafitColumns.live = new Set();   // the containers that were in arrange mode (the last one on the page takes the bar's space)
