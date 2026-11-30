// ---------- arrange mode: the controller `Arrange`, the pure `arrangeApply`, the bar element and the dialog helper ----------
// Arrange (arrange spec 5, plan 4.6 and 4.8) is one module level singleton: the cards (18-base, 88-columns, the key containers) read it through
// `typeof Arrange` (on, seg, base, order, commit, subscribe), the bar (GrafitArrangeBar, defined by 99-register.js) draws it. Nothing is stored
// outside the strategy config and nothing is saved without "Speichern". A card that is movable carries no host attribute of its own here:
// grafit-columns marks its boxes `.it[data-m]`, a key container marks its keys `data-rid` (the controller does not know either).
// Needs at call time: Shared, shTimeout, planCfgOf, normalizeStrategy, orderWrite, CFG_ORDER_CAPS, ED_UI_CSS, edIcon, esc, lang, t.

const ARR_WS_MS = 10000;      // lovelace/config and lovelace/config/save answer within this or the save fails
const ARR_REGEN_MS = 3000;    // a saved dashboard that does not regenerate by itself is reloaded once after this
const ARR_POLL_MS = 250;
const ARR_UNDO_MS = 8000;     // the post-save undo and the bar's "Gespeichert." stay this long
const ARR_BAR_MAX = 720;
const ARR_EDGE = 8;   // the least gap to the window edge, the sections view's own card margin on a phone
const ARR_LEAF = /^grafit-(card|room|key|glance|media)$/;   // cards whose shadow root holds no further card
const ARR_NOTHING = /^(media|energy|weather|wand|agenda|system)$/;   // views without a movable item
const ARR_VIEW_TITLE = { wand: 'wall' };

const arrJson = v => JSON.parse(JSON.stringify(v));
const arrSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const arrObj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const arrMsg = e => String((e && (e.message || e.code)) || e || '');

// The config that is saved. Pure: a deep copy of the raw strategy with the pending orders written by the diff only rule (a list equal to the
// automatic one is deleted). `pending` is { rooms: string[]|null, keys: {area: string[]}, favorites: string[]|null }, each already a full list;
// `ctx.auto` the automatic orders { rooms, keys, favorites } from a plan without areas.order and layout.
// layout.flow stays true whenever rooms were saved, even when the order equals the automatic one (plan 4.3), so arranging back never makes the layout jump.
function arrangeApply(strategy, pending, ctx) {
  const next = arrJson(strategy || {}), p = pending || {}, auto = (ctx && ctx.auto) || {};
  const areas = arrObj(next.areas), layout = arrObj(next.layout), keys = arrObj(layout.keys);
  const cap = l => (Array.isArray(l) ? l : []).slice(0, CFG_ORDER_CAPS.ids);
  if (p.rooms) {
    const l = cap(p.rooms);
    if (arrSame(l, cap(auto.rooms))) delete areas.order; else areas.order = l;
    layout.flow = true;
  }
  for (const a of Object.keys(p.keys || {}).slice(0, CFG_ORDER_CAPS.areas)) {
    const l = cap(p.keys[a]);
    if (arrSame(l, cap((auto.keys || {})[a]))) delete keys[a]; else keys[a] = l;
  }
  if (p.favorites) {
    const row = cap(p.favorites);
    if (arrSame(row, cap(auto.favorites))) delete layout.favorites; else layout.favorites = row;
    // the explicit favourites keep their items and take the relative order of the row (arrange spec 4.5)
    if (Array.isArray(next.favorites)) {
      const idOf = f => (typeof f === 'string' ? f : f && f.id), ids = next.favorites.map(idOf), inRow = new Set(row);
      const byId = new Map();
      next.favorites.forEach((f, i) => { if (!byId.has(ids[i])) byId.set(ids[i], f); });
      const sub = row.filter((id, i) => ids.includes(id) && row.indexOf(id) === i);
      if (sub.length) next.favorites = orderWrite(ids, sub).map((id, i) => (inRow.has(id) ? byId.get(id) : next.favorites[i]));
    }
  }
  if (Object.keys(keys).length) layout.keys = keys; else delete layout.keys;
  if (Object.keys(layout).length) next.layout = layout; else delete next.layout;
  if (Object.keys(areas).length) next.areas = areas; else delete next.areas;
  return next;
}

// The full orders of a strategy: rooms (hidden ones keep their slot), the keys of every room, the six Home keys. `auto` clears the stored orders.
function arrangeOrders(hass, strategy, auto) {
  const pc = planCfgOf(normalizeStrategy(strategy));
  pc.areas = { ...pc.areas, hide: [], ...(auto ? { order: [] } : {}) };
  if (auto) pc.layout = { keys: {}, favorites: [], flow: false };
  const plan = Shared.plan(hass, pc, Shared.peekExtras());   // the extras the cards already read, never a new request
  if (!plan) return null;
  const rooms = plan.roomOrder.filter(id => id !== '_unassigned' && plan.rooms[id]);
  const keys = {}, names = {};
  for (const id of rooms) { keys[id] = plan.rooms[id].keys.slice(); names[id] = plan.rooms[id].name; }
  if (plan.rooms._unassigned) keys._unassigned = plan.rooms._unassigned.keys.slice();   // its keys can be reordered, the card itself is not in rooms
  return { rooms, keys, favorites: plan.home.keys.map(k => k.entity), names };
}

// the dialog HA opened the strategy editor in, found from an element inside it (never the create dialog), else null
function arrangeDialogOf(el) {
  let n = el;
  for (let i = 0; i < 12 && n; i++) {
    const r = n.getRootNode && n.getRootNode();
    const h = r && r !== n && r.host;
    if (!h) return null;
    if (h.localName === 'dialog-dashboard-strategy-editor') return h;
    n = h;
  }
  return null;
}

// closes that dialog through its public method; false when there is no such dialog or method (a future HA)
function arrangeCloseDialog(el) {
  const d = arrangeDialogOf(el);
  if (!d || typeof d.closeDialog !== 'function') return false;
  d.closeDialog();
  return true;
}

// every Grafit element of the page that belongs to a generated view, depth first in document order; visit(el) false does not descend
function arrDeep(visit) {
  const stack = [typeof document !== 'undefined' ? document.body : null];
  let n = 0;
  while (stack.length && n++ < 30000) {
    const e = stack.pop();
    if (!e || e.nodeType !== 1) continue;
    if (visit(e) === false) continue;
    const kids = [...(e.shadowRoot ? e.shadowRoot.children : []), ...e.children];
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  }
}
function arrCards() {
  const out = [];
  arrDeep(e => {
    if (e.localName && e.localName.startsWith('grafit-') && e._cfg && e._cfg.origin != null && !e._pv) out.push(e);
    return !ARR_LEAF.test(e.localName || '');
  });
  return out;
}
function arrFirstRect() {
  let hit = null;
  arrDeep(e => {
    if (hit) return false;
    if (e.localName === 'grafit-columns' || e.localName === 'grafit-card') { const r = e.getBoundingClientRect(); if (r.width > 0) { hit = r; return false; } }
    return !ARR_LEAF.test(e.localName || '');
  });
  return hit;
}

const Arrange = {
  on: false,          // arrange mode active (false again after a save, while the bar still shows "Gespeichert.")
  urlPath: null,      // url_path for the websocket (null = the default dashboard)
  seg: '',            // first path segment of the dashboard
  view: '',           // path of the open view ('home' without one)
  hass: null,
  raw: null,          // the strategy read at start
  base: null,         // { rooms, keys: {area: string[]}, favorites } effective full orders at start (a room's keys: the order its card showed first, see seed)
  seeded: {},         // areas whose key base was set from the shown order
  names: {},          // room names by area id, for the bar title
  pending: { rooms: null, keys: {}, favorites: null },
  undo: [],           // { kind, area, before } newest last
  phase: 'idle',      // idle | arranging | confirm-cancel | saving | saved | error
  error: '',
  prev: null,         // the strategy before the last save, for the post-save undo
  moved: false,       // something was dropped this session: the bar adds the "where" sentence
  subs: new Set(),
  bar: null,
  cards: arrCards,    // a test replaces it
  _timers: [],
  _off: [],

  subscribe(fn) { Arrange.subs.add(fn); return () => Arrange.subs.delete(fn); },
  _notify() { for (const fn of [...Arrange.subs]) { try { fn(Arrange); } catch (e) { sharedLog('arrange', e); } } },
  _later(fn, ms) { const id = setTimeout(fn, ms); Arrange._timers.push(id); return id; },
  _clear() { Arrange._timers.splice(0).forEach(id => clearTimeout(id)); },

  // read the raw config, check it and turn arrange mode on; { ok: true } or { ok: false, reason }
  async start({ hass } = {}) {
    const fail = k => ({ ok: false, reason: t('arrange.reason_' + k, undefined, lang(hass)) });
    if (!hass || !hass.user || hass.user.is_admin !== true) return fail('admin');
    const parts = String((typeof location !== 'undefined' && location && location.pathname) || '').split('/'), seg = parts[1] || '';
    const panel = hass.panels && hass.panels[seg];
    if (!panel || panel.component_name !== 'lovelace') return fail('not_grafit');
    if (Arrange.on) return { ok: true };
    const urlPath = seg === 'lovelace' ? null : seg;
    let raw;
    try { raw = await shTimeout(hass, { type: 'lovelace/config', url_path: urlPath, force: false }, ARR_WS_MS); } catch (e) { sharedLog('arrange-read', e); return fail('read'); }
    const s = raw && raw.strategy;
    if (!s || s.type !== 'custom:grafit') return fail('not_grafit');
    if (s.demo) return fail('demo');
    let orders = null;
    try { orders = arrangeOrders(hass, s, false); } catch (e) { sharedLog('arrange-plan', e); }
    if (!orders) return fail('read');
    Arrange._clear();
    Object.assign(Arrange, { on: true, hass, urlPath, seg, view: parts[2] || 'home', raw: arrJson(s), base: { rooms: orders.rooms, keys: orders.keys, favorites: orders.favorites },
      names: orders.names, seeded: {}, pending: { rooms: null, keys: {}, favorites: null }, undo: [], phase: 'arranging', error: '', prev: null, moved: false });
    Arrange._attach();
    Arrange._notify();
    if (Arrange.bar && Arrange.bar.focusTitle) Arrange.bar.focusTitle();
    return { ok: true };
  },

  _attach() {
    Arrange._off.splice(0).forEach(f => f());
    if (typeof window === 'undefined' || !window.addEventListener) return;
    const loc = () => {
      const p = String(location.pathname || '').split('/');
      Arrange.view = p[2] || 'home';
      Arrange._notify();
    };
    const key = e => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || String(e.key).toLowerCase() !== 'z' || !Arrange.on || Arrange.phase !== 'arranging') return;
      if (e.composedPath().some(n => n === Arrange.bar || (n.localName && n.localName.startsWith('grafit-')))) { e.preventDefault(); Arrange.undoLast(); }
    };
    window.addEventListener('location-changed', loc);
    window.addEventListener('popstate', loc);
    window.addEventListener('keydown', key);
    Arrange._off = [() => window.removeEventListener('location-changed', loc), () => window.removeEventListener('popstate', loc), () => window.removeEventListener('keydown', key)];
    if (!Arrange.bar && typeof document !== 'undefined') {
      Arrange.bar = document.createElement('grafit-arrange-bar');
      document.body.appendChild(Arrange.bar);
    }
  },

  // a user that is no longer an admin ends arrange mode
  update(hass) {
    if (!Arrange.phase || Arrange.phase === 'idle') return;
    Arrange.hass = hass || Arrange.hass;
    if (!hass || !hass.user || hass.user.is_admin !== true) Arrange.stop();
  },

  stop() {
    Arrange._clear();
    Arrange._off.splice(0).forEach(f => f());
    Object.assign(Arrange, { on: false, phase: 'idle', error: '', raw: null, base: null, seeded: {}, prev: null, pending: { rooms: null, keys: {}, favorites: null }, undo: [], moved: false });
    Arrange._notify();
    if (Arrange.bar) { Arrange.bar.remove(); Arrange.bar = null; }
    if (typeof document !== 'undefined' && document.documentElement) document.documentElement.style.removeProperty('--grafit-arr-space');
  },

  // the viewport y of the bar's top edge while it shows, else null: a drag autoscrolls above the bar, never under it (reorderAttach edge)
  edge() {
    const b = Arrange.bar, r = b && !b.hidden && b.isConnected ? b.getBoundingClientRect() : null;
    return r && r.height > 0 ? r.top : null;
  },

  // true when the open path is still this dashboard (the bar hides itself elsewhere)
  here() { return String((typeof location !== 'undefined' && location && location.pathname) || '').split('/')[1] === Arrange.seg; },

  // the order a card shows now: the pending one when set, else `current` itself (callers compare by identity)
  order(kind, area, current) {
    const p = Arrange.pending, v = kind === 'rooms' ? p.rooms : kind === 'favorites' ? p.favorites : p.keys[area];
    return v || current;
  },
  // a room card tells the order it shows when arranging starts (offline keys last, active first): that is the start of the arrangement, so a drag
  // back to the plan order is a change and undo returns to what was seen. Once per room: a later state change never moves the start.
  seed(area, ids) {
    const b = Arrange.base;
    if (!Arrange.on || Arrange.seeded[area] || !b || !b.keys || !b.keys[area] || b.keys[area].length !== ids.length) return;
    Arrange.seeded[area] = true;
    b.keys[area] = ids.slice();
  },
  _base(kind, area) { const b = Arrange.base || {}; return (kind === 'rooms' ? b.rooms : kind === 'favorites' ? b.favorites : (b.keys || {})[area]) || []; },
  _set(kind, area, list) {
    const p = Arrange.pending, v = arrSame(list, Arrange._base(kind, area)) ? null : list.slice();
    if (kind === 'rooms') p.rooms = v; else if (kind === 'favorites') p.favorites = v;
    else if (v) p.keys[area] = v; else delete p.keys[area];
  },
  // the number of containers whose order differs from the start
  changed() { const p = Arrange.pending; return (p.rooms ? 1 : 0) + (p.favorites ? 1 : 0) + Object.keys(p.keys).length; },

  commit(kind, area, full) {
    if (Arrange.phase !== 'arranging') return;
    Arrange.undo.push({ kind, area, before: Arrange.order(kind, area, Arrange._base(kind, area)).slice() });
    Arrange._set(kind, area, full);
    Arrange.moved = true;
    Arrange._notify();
  },
  undoLast() {
    if (Arrange.phase !== 'arranging') return;
    const u = Arrange.undo.pop();
    if (!u) return;
    Arrange._set(u.kind, u.area, u.before);
    Arrange._notify();
  },

  // Abbrechen: without changes it ends at once, with changes it asks first
  cancel() {
    if (Arrange.phase === 'saved') return Arrange.stop();
    if (Arrange.phase !== 'arranging' && Arrange.phase !== 'error') return;
    if (!Arrange.changed()) return Arrange.stop();
    Arrange.phase = 'confirm-cancel';
    Arrange._notify();
  },
  keep() { if (Arrange.phase === 'confirm-cancel') { Arrange.phase = 'arranging'; Arrange._notify(); } },
  discard() { if (Arrange.phase === 'confirm-cancel') Arrange.stop(); },

  // read the raw config again (another admin may have changed it), write what `make` builds from its strategy, then wait for the page to regenerate
  async _persist(make, keepPrev) {
    const A = Arrange, hass = A.hass;
    A.phase = 'saving'; A.error = '';
    A._clear();
    A._notify();
    try {
      const raw = await shTimeout(hass, { type: 'lovelace/config', url_path: A.urlPath, force: false }, ARR_WS_MS);
      if (!raw || !raw.strategy || raw.strategy.type !== 'custom:grafit') throw { message: t('arrange.reason_not_grafit', undefined, lang(hass)) };
      const old = arrJson(raw.strategy), next = make(raw.strategy);
      const seen = new Set(A.cards().map(c => c._cfg));
      await shTimeout(hass, { type: 'lovelace/config/save', url_path: A.urlPath, config: { ...raw, strategy: next } }, ARR_WS_MS);
      Object.assign(A, { phase: 'saved', on: false, prev: keepPrev ? old : null, pending: { rooms: null, keys: {}, favorites: null }, undo: [] });
      A._notify();
      A._regen(seen, 0);
      A._later(() => A.stop(), ARR_UNDO_MS);
    } catch (e) {
      sharedLog('arrange-save', e);
      A.phase = 'error';
      A.error = arrMsg(e);
      A._notify();
    }
  },
  // the panel regenerates by itself after a save (H6); a Grafit card with a new config shows it did, else the page reloads once (plan 4.8)
  _regen(seen, waited) {
    const A = Arrange;
    if (A.cards().some(c => !seen.has(c._cfg))) return;
    if (waited >= ARR_REGEN_MS) { try { location.reload(); } catch (e) { sharedLog('arrange-reload', e); } return; }
    A._later(() => A._regen(seen, waited + ARR_POLL_MS), ARR_POLL_MS);
  },

  save() {
    if (Arrange.phase !== 'arranging' && Arrange.phase !== 'error') return Promise.resolve();
    if (!Arrange.changed()) return Promise.resolve();
    const pend = { rooms: Arrange.pending.rooms, keys: { ...Arrange.pending.keys }, favorites: Arrange.pending.favorites };
    return Arrange._persist(strategy => {
      const auto = arrangeOrders(Arrange.hass, strategy, true);
      if (!auto) throw { message: t('arrange.reason_read', undefined, lang(Arrange.hass)) };
      // a saved key order stays even when it equals the plan order: the cards sort live (offline last) while no order is stored
      for (const a of Object.keys(pend.keys)) if (auto.keys) delete auto.keys[a];
      return arrangeApply(strategy, pend, { auto });
    }, true);
  },
  // within 8 s of a save: write the strategy from before it back
  undoSaved() {
    const prev = Arrange.prev;
    if (Arrange.phase !== 'saved' || !prev) return Promise.resolve();
    return Arrange._persist(() => arrJson(prev), false);
  },
};

try { if (typeof window !== 'undefined' && localStorage.getItem('grafit-debug') === '1') window.__grafitArrange = Arrange; } catch (e) { /* no storage: no debug hook */ }

const ARR_BAR_CSS = `:host{position:fixed;z-index:7;bottom:max(16px,calc(env(safe-area-inset-bottom) + 8px));display:block;box-sizing:border-box}
:host([hidden]){display:none}
.bar{box-sizing:border-box;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:var(--ge-s2) var(--ge-s4);align-items:center;padding:var(--ge-s3) var(--ge-s4);
background:var(--card-background-color,#fff);color:var(--primary-text-color);border:1px solid var(--divider-color,rgba(127,127,127,.3));border-radius:var(--ha-card-border-radius,12px);box-shadow:0 8px 32px rgb(0 0 0/.24)}
.bar.n{grid-template-columns:minmax(0,1fr)}
.tx{min-width:0}.tx>*{margin:0}.tx>*+*{margin-top:var(--ge-s1)}
.ttl{font-size:16px;line-height:24px;font-weight:600;outline:none}
.hp,.hk{font-size:13px;line-height:18px;font-weight:400;color:var(--ge-ink-2)}
.ttl.err{color:var(--ge-warn)}
.bt{display:flex;flex-wrap:wrap;gap:var(--ge-s2);align-items:center;justify-content:flex-end}`;

class GrafitArrangeBar extends HTMLElement {
  constructor() {
    super();
    this._kf = false;     // a movable item has keyboard focus: the keyboard line shows
    this._html = '';
    this._offs = [];
  }

  connectedCallback() {
    if (!this.shadowRoot) {
      const sr = this.attachShadow({ mode: 'open' });
      sr.innerHTML = `<style>${ED_UI_CSS}\n${ARR_BAR_CSS}</style><div class="bar" role="region" aria-labelledby="ttl"></div><span class="vh" id="arr-help"></span><div class="vh" role="status" aria-live="polite" id="live"></div>`;
      sr.addEventListener('click', e => this._click(e));
      sr.addEventListener('keydown', e => this._key(e));
    }
    const redo = () => this._render();
    this._offs.push(Arrange.subscribe(redo));
    const fin = e => {
      const n = e.composedPath()[0];
      let kb = false;
      try { kb = !!(n && n.matches && n.matches(':focus-visible') && (n.classList.contains('arr-h') || n.hasAttribute('data-rid')) && !this.contains(n) && n !== this); } catch (x) { kb = false; }
      if (kb !== this._kf) { this._kf = kb; this._render(); }
    };
    const fout = () => { if (this._kf) { this._kf = false; this._render(); } };
    document.addEventListener('focusin', fin, true);
    document.addEventListener('focusout', fout, true);
    window.addEventListener('resize', redo);
    this._offs.push(() => document.removeEventListener('focusin', fin, true), () => document.removeEventListener('focusout', fout, true), () => window.removeEventListener('resize', redo));
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => this._space());
      ro.observe(this.shadowRoot.querySelector('.bar'));
      this._offs.push(() => ro.disconnect());
    }
    this._render();
  }

  disconnectedCallback() { this._offs.splice(0).forEach(f => f()); }

  focusTitle() { const h = this.shadowRoot && this.shadowRoot.getElementById('ttl'); if (h) h.focus({ preventScroll: true }); }

  _lng() { return lang(Arrange.hass); }
  _viewTitle(lng) {
    const v = Arrange.view, id = ARR_VIEW_TITLE[v] || v;
    if (v.startsWith('room-')) return Arrange.names[v.slice(5)] || t('view.rooms', undefined, lng);
    return t(`view.${id}`, undefined, lng) || v;
  }

  _render() {
    const sr = this.shadowRoot, A = Arrange;
    if (!sr) return;
    const lng = this._lng(), T = (k, v) => t(k, v, lng), n = A.changed(), ph = A.phase;
    this.hidden = ph === 'idle' || !A.here();
    const b = (k, cls, label, dis, icon) => `<button type="button" class="${cls}" data-k="${k}"${dis ? ' disabled' : ''}>${icon || ''}${esc(label)}</button>`;
    let ttl = T('arrange.title', { view: this._viewTitle(lng) }) + (n ? T('arrange.changed_n', { n }) : ''), help = '', btns, err = false;
    if (ph === 'arranging' || ph === 'saving') {
      const none = ARR_NOTHING.test(A.view) && !A.changed();
      const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
      help = none ? T('arrange.nothing') : T(coarse ? 'arrange.help_touch' : 'arrange.help') + (A.moved ? ' ' + T('arrange.where') : '');
      const dis = ph === 'saving';
      if (dis) { ttl = T('arrange.saving'); help = ''; }
      btns = b('undoLast', 'tb', T('arrange.undo'), dis || !A.undo.length, edIcon('undo')) + b('cancel', 'tb', T('arrange.cancel'), dis) + b('save', 'bf', T('arrange.save'), dis || !n);
    } else if (ph === 'confirm-cancel') {
      ttl = T('arrange.discard_q');
      btns = b('keep', 'tb', T('arrange.keep')) + b('discard', 'bf warn', T('arrange.discard'));
    } else if (ph === 'saved') {
      ttl = T('arrange.saved');
      btns = A.prev ? b('undoSaved', 'tb', T('arrange.undo_saved')) : '';
    } else if (ph === 'error') {
      ttl = T('arrange.save_failed', { message: A.error });
      err = true;
      btns = b('save', 'bf', T('arrange.retry')) + b('cancel', 'tb', T('arrange.cancel'));
    } else btns = '';
    const keys = this._kf && ph === 'arranging' ? `<p class="hk">${esc(T('arrange.help_keys'))}</p>` : '';
    const html = `<div class="tx"><h2 class="ttl${err ? ' err' : ''}" id="ttl" tabindex="-1">${esc(ttl)}</h2>${help ? `<p class="hp">${esc(help)}</p>` : ''}${keys}</div><div class="bt">${btns}</div>`;
    const bar = sr.querySelector('.bar'), active = sr.activeElement && sr.activeElement.dataset ? sr.activeElement.dataset.k : null;
    if (html !== this._html) {
      this._html = html;
      bar.innerHTML = html;
      const live = sr.getElementById('live');
      if (live && ph !== 'arranging') live.textContent = ttl;
      sr.getElementById('arr-help').textContent = T('ui.drag_help');
      const el = active && bar.querySelector(`[data-k="${active}"]:not([disabled])`);
      if (el) el.focus({ preventScroll: true });
    }
    this._place();
  }

  // centred over the first Grafit card of the view (not the window), at least ARR_EDGE from the window edges, so on a phone it lines up with the cards
  _place() {
    if (this.hidden) return;
    const vw = document.documentElement.clientWidth || window.innerWidth, r = arrFirstRect();
    const w = Math.max(0, Math.min(ARR_BAR_MAX, r ? r.width : vw - 2 * ARR_EDGE, vw - 2 * ARR_EDGE));
    const left = r ? Math.max(ARR_EDGE, Math.min(r.left + r.width / 2 - w / 2, vw - ARR_EDGE - w)) : (vw - w) / 2;
    this.style.left = `${left}px`;
    this.style.width = `${w}px`;
    this.shadowRoot.querySelector('.bar').classList.toggle('n', w < 600);
    this._space();
  }

  // the room the last container leaves under its cards (88-columns reads --grafit-arr-space)
  _space() {
    const bar = this.shadowRoot && this.shadowRoot.querySelector('.bar');
    if (!bar || this.hidden) return;
    document.documentElement.style.setProperty('--grafit-arr-space', `${Math.ceil(bar.getBoundingClientRect().height) + 24}px`);
  }

  _click(e) {
    const el = e.target.closest && e.target.closest('button[data-k]');
    if (!el || el.disabled) return;
    const k = el.dataset.k;
    if (['undoLast', 'cancel', 'save', 'keep', 'discard', 'undoSaved'].includes(k)) Arrange[k]();
  }

  // Escape on the bar is Abbrechen (or "Weiter anordnen" in the question); a lifted handle handles its own Escape elsewhere
  _key(e) {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    if (Arrange.phase === 'confirm-cancel') Arrange.keep(); else Arrange.cancel();
  }
}
