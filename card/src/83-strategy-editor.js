// ---------- strategy editor (contracts §16, spec §9.1): <grafit-strategy-editor> for the dashboard dialog ----------
// Every input is a ha-form. Every change goes through stratEdSet, which writes only the difference from auto (C2).
// Built on the shared design system (82a-editor-ui.js), the shared drag primitive (17-reorder.js) and the shared preview (82b-editor-preview.js).

// ha-form field name -> path in the strategy config
const STRAT_ED_PATH = { palette: 'palette', font: 'font', language: 'language', switches: 'switches', cameras: 'cameras',
  wall_view: 'wall.view', wall_dim_after: 'wall.dim_after', wall_area: 'wall.area', night_scene: 'night.scene', eink_refresh: 'eink.refresh' };
const STRAT_ED_NARROW = 760;      // editor width in px below which the preview is a closed panel instead of a column
const STRAT_ED_GROUP_CAP = 20;     // spec 9.1: beyond this a group with a rule switch shows the switch, not the rows
const STRAT_ED_ROW_CAP = 100;      // rows drawn at most while a search is active
// reasons whose entity can be forced through `include`
const STRAT_ED_SHOWABLE = ['category', 'exclude', 'domain', 'switch_rule', 'camera_rule', 'group_member', 'device_dup', 'area_hidden'];
const STRAT_ED_RULE = { switch_rule: ['switches', 'all'], camera_rule: ['cameras', true] };
// the views of the editor's own panels: which preview view and screen an opened panel shows (plan 3.8)
const STRAT_ED_FOLLOW = { home: ['home', 'phone'], rooms: ['rooms', 'phone'], favs: ['home', 'phone'], eink: ['home', 'phone'] };

const stratEdList = v => (Array.isArray(v) ? v.slice() : typeof v === 'string' && v ? [v] : []);
// a URL as spans that never break inside, with a break chance only after "/" or "?"
const stratEdBreak = (u, at) => String(u).split(at).map(x => `<span class="nb">${esc(x)}</span>`).join('<wbr>');
const stratEdUrl = u => stratEdBreak(u, /(?<=[/?])/);
const stratEdId = v => (typeof v === 'string' ? v : v && typeof v === 'object' ? v.entity || v.id || '' : '');
const stratEdSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// the config with `path` set to `value`; empty or default values delete the key and emptied parents
function stratEdSet(raw, path, value) {
  const next = JSON.parse(JSON.stringify(raw));
  const def = edGet(normalizeStrategy({}), path);
  const drop = value == null || value === '' || (Array.isArray(value) && !value.length) || (!Array.isArray(value) && JSON.stringify(value) === JSON.stringify(def));
  edPut(next, path, drop ? undefined : value);
  return next;
}

// ---- QR code: byte mode, level L, versions 1 to 6 (up to 134 bytes), fixed mask 0 ----
// shortcut: no mask penalty search and no version above 6, a longer address shows no code; upgrade if a code fails to scan
const QR_EXP = [], QR_LOG = [];
(() => { let x = 1; for (let i = 0; i < 255; i++) { QR_EXP[i] = x; QR_LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } for (let i = 255; i < 512; i++) QR_EXP[i] = QR_EXP[i - 255]; })();
const QR_MUL = (a, b) => (a && b ? QR_EXP[QR_LOG[a] + QR_LOG[b]] : 0);
// [data codewords, ec codewords per block, blocks] per version, level L
const QR_VER = [null, [19, 7, 1], [34, 10, 1], [55, 15, 1], [80, 20, 1], [108, 26, 1], [136, 18, 2]];

function qrEc(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) {
    const g = new Array(gen.length + 1).fill(0);
    gen.forEach((c, j) => { g[j] ^= c; g[j + 1] ^= QR_MUL(c, QR_EXP[i]); });
    gen = g;
  }
  const r = new Array(n).fill(0);
  for (const b of data) {
    const f = b ^ r.shift();
    r.push(0);
    if (f) for (let i = 0; i < n; i++) r[i] ^= QR_MUL(gen[i + 1], f);
  }
  return r;
}

// rows of booleans (true = dark) for `text`, or null when it does not fit version 6
function qrMatrix(text) {
  const bytes = [...unescape(encodeURIComponent(String(text)))].map(c => c.charCodeAt(0));
  const v = [1, 2, 3, 4, 5, 6].find(k => bytes.length <= QR_VER[k][0] - 2);
  if (!v) return null;
  const [dataCw, ecLen, blocks] = QR_VER[v];
  const bits = [];
  const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  put(4, 4); put(bytes.length, 8); bytes.forEach(b => put(b, 8));
  for (let i = 0; i < 4 && bits.length < dataCw * 8; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const cw = [];
  for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; cw.length < dataCw; pad ^= 0xec ^ 0x11) cw.push(pad);
  const per = dataCw / blocks, parts = [], ecs = [];
  for (let b = 0; b < blocks; b++) { const d = cw.slice(b * per, (b + 1) * per); parts.push(d); ecs.push(qrEc(d, ecLen)); }
  const all = [];
  for (let i = 0; i < per; i++) parts.forEach(p => all.push(p[i]));
  for (let i = 0; i < ecLen; i++) ecs.forEach(e => all.push(e[i]));

  const size = 17 + 4 * v;
  const mod = Array.from({ length: size }, () => new Array(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => { if (x >= 0 && y >= 0 && x < size && y < size) { mod[y][x] = dark; fn[y][x] = true; } };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 4); }
  }
  if (v >= 2) { const c = size - 7; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(c + dx, c + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }
  // format bits: level L (01) and mask 0 (000), BCH(15,5)
  let rem = 0b01000;
  rem <<= 10;
  let f = rem;
  for (let i = 14; i >= 10; i--) if ((f >> i) & 1) f ^= 0x537 << (i - 10);
  const fmtBits = (rem | f) ^ 0x5412, fb = i => ((fmtBits >> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) set(8, i, fb(i));
  set(8, 7, fb(6)); set(8, 8, fb(7)); set(7, 8, fb(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, fb(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, fb(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, fb(i));
  set(8, size - 8, true);
  let k = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
        if (fn[y][x]) continue;
        const dark = k < all.length * 8 && ((all[k >> 3] >> (7 - (k & 7))) & 1) === 1;
        k++;
        mod[y][x] = dark !== ((x + y) % 2 === 0);
      }
    }
  }
  return mod;
}

// an inline SVG of the code with a 4 module quiet zone, drawn in the text colour
function qrSvg(text) {
  const m = qrMatrix(text);
  if (!m) return '';
  let d = '';
  m.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += `M${x + 4} ${y + 4}h1v1h-1z`; }));
  const n = m.length + 8;
  return `<svg class="qr" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

// editor-only rules; every margin, padding and gap is 0, auto or a var(--ge-s*) of the shared scale (tests/strategy-editor-design-browser.test.mjs)
const STRAT_ED_CSS = `:host{display:block;container-type:inline-size}
.lay{display:block}.main,.pvcol{min-width:0}
@container (min-width:760px){.lay{display:grid;grid-template-columns:minmax(0,1fr) 360px;column-gap:var(--ge-s5);align-items:start}.pvcol{position:sticky;top:0;align-self:start}}
.intro{padding:0 0 var(--ge-s4)}.intro>*{margin:0}.intro>*+*{margin-top:var(--ge-s1)}
.fs{font-size:16px;line-height:24px;font-weight:400;color:var(--ge-ink)}
.intro .li .t{color:var(--ge-ink-2)}.intro .bad .li .t{color:var(--ge-warn)}
.acts{margin:var(--ge-s2) 0 var(--ge-s4)}.acts[data-fail] .li:first-child .s{color:var(--ge-warn)}
.cn{margin:var(--ge-s2) 0 var(--ge-s4);font-size:14px;line-height:20px;color:var(--ge-ink-2)}
.hp{margin:0;font-size:12px;line-height:16px;font-weight:400;color:var(--ge-ink-2)}.warn{color:var(--ge-warn)}
.pvh{display:flex;align-items:center;justify-content:space-between;min-height:40px;margin:0 0 var(--ge-s2)}.pvt{font-size:16px;line-height:24px;font-weight:500}
.wsw{display:flex;gap:var(--ge-s4)}.wsw button{font:inherit;font-size:14px;line-height:20px;font-weight:400;margin:0;padding:var(--ge-s2) 0;border:0;border-radius:0;background:none;color:var(--ge-ink-2);cursor:pointer}
.wsw button[aria-pressed=true]{color:var(--ge-ink);font-weight:500}.wsw button[aria-pressed=true] .w{text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:6px}
.wsw button:focus-visible{outline:2px solid var(--ge-accent);outline-offset:2px}
.pvv{margin:0 0 var(--ge-s2);font-size:12px;line-height:16px;color:var(--ge-ink-2);min-height:16px}
.mgw{container-type:inline-size}.mgw>*{margin:0}.mgw>*+*{margin-top:var(--ge-s4)}
.mg2{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--ge-s4)}
@container (min-width:480px){.mg2{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}}
.mgb{display:flex;justify-content:flex-end;gap:var(--ge-s2)}.mgb .tb[data-a=merge-add]:not(:disabled){font-weight:600}
details.sub{margin:0}details.sub>summary{list-style:none;cursor:pointer}details.sub>summary::-webkit-details-marker{display:none}details.sub>summary::marker{content:''}
details.sub>summary:hover{background:var(--ge-hover)}details.sub>summary:focus-visible{outline:2px solid var(--ge-accent);outline-offset:-2px}
.chv{display:block;width:20px;height:20px;margin:0 var(--ge-s2)}.chv svg{display:block;width:20px;height:20px;fill:var(--ge-ink-2);transition:transform 150ms cubic-bezier(.4,0,.2,1)}
details.sub[open]>summary .chv svg{transform:rotate(180deg)}
@media (prefers-reduced-motion:reduce){.chv svg{transition:none}}
.subb>.hp{margin:var(--ge-s1) 0 var(--ge-s2)}
[data-hl]>*+*{margin-top:var(--ge-s2)}[data-hl]>*{margin-bottom:0}
.li.mre{display:flex;justify-content:center}
.stps{margin:0;padding:0;list-style:none;counter-reset:s}.stps li{display:grid;grid-template-columns:24px minmax(0,1fr);font-size:14px;line-height:20px}.stps li+li{margin-top:var(--ge-s2)}
.stps li::before{counter-increment:s;content:counter(s);font-weight:500;color:var(--ge-ink-2)}
.eurl{display:grid;row-gap:var(--ge-s2);justify-items:start}.eurl>*{margin:0}
.eurl .url{font:400 13px/18px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--ge-ink)}.url .nb{white-space:nowrap}
.ft{margin:var(--ge-s4) 0 0;box-shadow:none}`;

class GrafitStrategyEditor extends GBase {
  constructor() {
    super();
    this._raw = { type: 'custom:grafit' };
    this._cfg = null;
    this._hass = null;
    this._extras = undefined;
    this._screen = 'phone';    // preview screen: 'phone' or 'wall'
    this._pvView = 'home';     // preview view id: follows the panel being edited
    this._viewTouched = '';    // the view row touched last in Ansichten
    this._pvLine = '';         // the preview's view line as the last build reported it
    this._q = '';              // Ausgeblendet: search text
    this._more = {};           // Ausgeblendet: extra rows revealed per reason
    this._opened = {};         // panels the viewer opened, by data-r (a render rebuilds the DOM)
    this._subOpen = {};        // Ausgeblendet: reason groups the viewer opened
    this._draft = { into: '', from: [] };   // the merge form, kept until both fields are set
    this._mergeOpen = false;
    this._confirm = false;     // the reset button was tapped once
    this._forms = {};
    this._last = {};
    this._detach = [];         // the drag primitive's detach functions, run before every re-render
    this._demo = { key: null, hass: null };
    this._root = typeof this.attachShadow === 'function' ? this.attachShadow({ mode: 'open' }) : null;
    if (this._root) {
      this._root.addEventListener('click', e => this._click(e));
      this._root.addEventListener('value-changed', e => this._valueChanged(e));
      this._root.addEventListener('toggle', e => this._toggled(e), true);
      if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (this._narrow() !== this._narrowSeen) this.render(); }).observe(this);
    }
  }

  setConfig(config) {
    this._raw = config && typeof config === 'object' ? JSON.parse(JSON.stringify(config)) : { type: 'custom:grafit' };
    this._normalize();
    // a dashboard being created has no wall view yet: the tablet block starts off (a saved dashboard keeps the default)
    if (!this._seeded && !this._base().known && Object.keys(this._raw).every(k => k === 'type')) {
      this._seeded = true;
      this._raw = stratEdSet(this._raw, 'wall.view', false);
      this._normalize();
      this.dispatchEvent(new CustomEvent('config-changed', { detail: { config: this._raw }, bubbles: true, composed: true }));
    }
    // the config the dialog opened with: "Anordnen" is refused while the editor differs from it (closing the dialog would drop the edits)
    if (this._orig === undefined) this._orig = JSON.stringify(this._raw);
    this.render();
  }
  set hass(h) {
    const first = !this._hass, old = this._hass;
    this._hass = h;
    if (this._pv) this._pv.setHass(h);
    if (first) this._fetchExtras();
    const same = old && h && old.entities === h.entities && old.areas === h.areas && old.devices === h.devices && old.floors === h.floors && old.language === h.language;
    if (first || !same) this.render(); else this._wire();
  }
  get hass() { return this._hass; }
  connectedCallback() { this._last = {}; this.render(); }
  disconnectedCallback() {
    this._detach.splice(0).forEach(f => f());
    if (this._pv) { this._pv.destroy(); this._pv = null; }
  }

  _normalize() {
    try { this._cfg = normalizeStrategy(this._raw); this._bad = false; } catch (e) { this._cfg = normalizeStrategy({}); this._bad = true; }
  }
  _fetchExtras() {
    const h = this._hass;
    if (!h) return;
    Promise.resolve(Shared.extras(h)).then(x => { if (this._hass === h) { this._extras = x; this.render(); } }, () => {});
  }

  // diff-only write: nothing is dispatched when `next` equals the current config
  _write(next) {
    if (JSON.stringify(next) === JSON.stringify(this._raw)) return;
    this._raw = next;
    this._normalize();
    this.dispatchEvent(new CustomEvent('config-changed', { detail: { config: next }, bubbles: true, composed: true }));
    this.render();
  }
  _put(path, value) { this._write(stratEdSet(this._raw, path, value)); }
  _dirty() { return JSON.stringify(this._raw) !== this._orig; }

  get lng() { return lang(this._hass, this._cfg); }
  _hassNow() {
    const c = this._cfg;
    if (!c.demo) return this._hass;
    if (this._demo.key !== c.demo) this._demo = { key: c.demo, hass: stratHass(this._hass, c) };
    return this._demo.hass;
  }
  // plans: the real one, and "full" ones with hide and merge (and optionally order) cleared, so hidden rows stay listed
  _plan(over) {
    const h = this._hassNow();
    if (!h) return null;
    const pc = planCfgOf(this._cfg);
    pc.views = { ...pc.views, hide: [], ...(over && over.views) };
    pc.areas = { ...pc.areas, hide: [], merge: [], ...(over && over.areas) };
    return Shared.plan(h, over ? pc : planCfgOf(this._cfg), this._extras || undefined);
  }

  // ----- render -----
  render() {
    if (!this._root || !this._cfg) return;
    if (!this._styled) { this._styled = true; this._root.innerHTML = `<style>${ED_UI_CSS}${STRAT_ED_CSS}</style><div class="vh" role="status" aria-live="polite" data-say></div><div data-b></div>`; }
    const h = this._hassNow();
    if (!h) { this._region('body', ''); return; }
    const plan = this._plan(), full = this._plan({});
    if (!plan || !full) return;
    this._forms = {};
    this._full = full;
    const lng = this.lng, T = (k, v) => t(k, v, lng), P = (k, n, v) => plural(k, n, { ...v, c: this._n(n) }, lng);
    const ctx = { plan, full, T, P, h, lng };
    this._narrowSeen = this._narrow();
    const wallOn = this._cfg.wall.view !== false;
    if (!wallOn && this._screen === 'wall') this._setPv(this._pvView === 'wall' ? 'home' : this._pvView, 'phone', true);
    const panels = [this._pnViews(ctx), this._pnHome(ctx), this._pnRooms(ctx), this._pnFavs(ctx), this._pnWall(ctx), this._pnLook(ctx), this._pnHidden(ctx), this._pnEink(ctx)].join('');
    const pvPanel = this._narrowSeen ? edPanel('preview', T('strategy.preview'), '', this._pvBody(T, true), !!this._opened.preview) : '';
    const side = this._narrowSeen ? '' : `<div class="pvcol">${this._pvBody(T, false)}</div>`;
    const html = `${edDragHelp(lng)}<div class="lay"><div class="main">${this._intro(ctx)}${this._actions(ctx)}${pvPanel}${panels}${this._footer(ctx)}</div>${side}</div>`;
    const changed = this._region('body', html);
    this._wire();
    if (changed) { this._mountStage(); this._sort(); this._refocusHandle(); }
    this._pvLineSet();
    this._preview();
  }
  // under 760 px the preview is a closed panel; unmeasured (0) counts as wide
  _narrow() { const w = this.clientWidth; return w > 0 && w < STRAT_ED_NARROW; }
  _n(n) { return new Intl.NumberFormat(this.lng).format(n); }
  _region(name, html) {
    if (this._last[name] === html) return false;
    if (name === 'body') this._detach.splice(0).forEach(f => f());
    this._last[name] = html;
    const el = this._root.querySelector('[data-b]');
    if (el) el.innerHTML = html;
    return true;
  }
  _say(text) { const el = this._root && this._root.querySelector('[data-say]'); if (el) el.textContent = text; }
  // ha-form elements get their properties after every render
  _wire() {
    if (!this._root) return;
    for (const el of this._root.querySelectorAll('[data-form]')) {
      const f = this._forms[el.dataset.form];
      if (!f) continue;
      el.hass = this._hassNow();
      el.schema = f.schema; el.data = f.data; el.computeLabel = f.label; el.computeHelper = f.helper;
    }
  }

  // the three lists of the editor sort by their handles through the shared primitive (plan 3.7)
  _sort() {
    const lng = this.lng, T = (k, v) => t(k, v, lng);
    for (const listEl of this._root.querySelectorAll('.ls[data-list]')) {
      const listId = listEl.dataset.list;
      this._detach.push(reorderAttach(listEl, {
        items: () => [...listEl.querySelectorAll('.li[data-k]:not(.off):not(.empty)')].filter(r => r.querySelector('.hd')),
        idOf: el => el.dataset.k,
        labelOf: el => el.dataset.name,
        handleOf: el => el.querySelector('.hd'),
        layout: 'list', hold: 0,
        commit: order => this._reorder(listId, order),
        announce: text => this._say(text),
        t: T,
      }));
    }
  }
  // `order`: the ids of the movable rows of one list in their new order. Every write deletes its key when it equals the automatic order
  _reorder(listId, order) {
    const a = this._root.activeElement, row = a && a.classList && a.classList.contains('hd') && a.closest('.li[data-k]');
    this._refocus = row ? { list: listId, k: row.dataset.k } : null;
    if (listId === 'views') {
      const ids = this._plan({}).views.filter(v => v.id !== 'wall').map(v => v.id);
      const auto = this._plan({ views: { order: [] } }).views.filter(v => v.id !== 'wall').map(v => v.id);
      const out = orderWrite(ids, order);
      this._put('views.order', stratEdSame(out, auto) ? null : out);
    } else if (listId === 'home') {
      const blocks = this._cfg.homeView.blocks;
      this._write(this._homeSet('blocks', order.concat(blocks.filter(b => !order.includes(b))), CFG_HOME_DEFAULT.blocks));
    } else if (listId.startsWith('rooms:')) {
      const full = this._plan({}), ids = full.roomOrder.filter(x => x !== '_unassigned' && full.rooms[x]);
      const auto = this._plan({ areas: { order: [] } }), autoIds = auto.roomOrder.filter(x => x !== '_unassigned' && auto.rooms[x]);
      const out = orderWrite(ids, order);
      this._put('areas.order', stratEdSame(out, autoIds) ? null : out);
    } else if (listId === 'favs') {
      const favs = stratEdList(this._raw.favorites), next = order.map(i => favs[Number(i)]);
      let raw = stratEdSet(this._raw, 'favorites', next);
      // the row order of the arrange mode follows the same move (arrange spec 4.5)
      const lf = edGet(raw, 'layout.favorites');
      if (Array.isArray(lf) && lf.length) { const ids = next.map(stratEdId); raw = stratEdSet(raw, 'layout.favorites', orderWrite(lf, ids.filter(id => lf.includes(id)))); }
      this._write(raw);
    }
  }
  _refocusHandle() {
    const want = this._refocus;
    if (!want) return;
    this._refocus = null;
    for (const list of this._root.querySelectorAll('.ls[data-list]')) {
      if (list.dataset.list !== want.list) continue;
      const row = [...list.querySelectorAll('.li[data-k]')].find(r => r.dataset.k === want.k), hd = row && row.querySelector('.hd');
      if (hd) hd.focus({ preventScroll: true });
    }
  }

  // ----- preview (edPreview, plan 3.8): the stage lives outside the rendered markup and is put into its slot after every render -----
  _mountStage() {
    const slot = this._root.querySelector('[data-slot]');
    if (!slot) return;
    if (!this._stage) { this._stage = document.createElement('div'); this._stage.setAttribute('data-pv', ''); }
    slot.replaceWith(this._stage);
  }
  _pvBody(T, inPanel) {
    const wallOn = this._cfg.wall.view !== false;
    const words = wallOn ? `<div class="wsw" role="group" aria-label="${esc(T('strategy.preview'))}">${['phone', 'wall'].map(m => `<button type="button" data-a="mode" data-k="${m}" aria-pressed="${this._screen === m}"><span class="w">${esc(T(`strategy.mode_${m}`))}</span></button>`).join('')}</div>` : '';
    const title = inPanel ? '' : `<span class="pvt">${esc(T(wallOn ? 'strategy.preview' : 'strategy.pv_head_phone'))}</span>`;
    const head = title || words ? `<div class="pvh">${title}${words}</div>` : '';
    return `${head}<p class="pvv" data-pvv></p><div data-slot></div>`;
  }
  _viewName(id) {
    const T = (k, v) => t(k, v, this.lng), full = this._full;
    if (String(id).startsWith('room-')) { const r = full && full.rooms[String(id).slice(5)]; return (r && r.name) || id; }
    return T(`strategy.view_${id}`) || id;
  }
  _pvLineSet() {
    const r = this._root, T = (k, v) => t(k, v, this.lng);
    const line = this._pvLine || T(this._cfg.demo ? 'strategy.pv_view_demo' : 'strategy.pv_view', { view: this._viewName(this._pvView) });
    const el = r.querySelector('[data-pvv]');
    if (el) el.textContent = line;
    const ps = r.querySelector('details[data-r="preview"] .ps');
    if (ps) ps.textContent = this._pvView === 'wall' ? T('strategy.mode_wall') : `${T(`strategy.mode_${this._screen}`)} · ${this._viewName(this._pvView)}`;
  }
  // the preview follows the view and screen the editor sets; only the preview changes, never a form
  _setPv(view, screen, quiet) {
    this._pvView = view; this._screen = screen; this._pvLine = '';
    if (quiet) return;
    for (const b of this._root.querySelectorAll('[data-a="mode"]')) b.setAttribute('aria-pressed', String(b.dataset.k === screen));
    this._pvLineSet();
    this._preview();
  }
  _preview() {
    if (!this._hass || !this._stage || !this._stage.isConnected) return;
    if (!this._pv || this._pvNarrow !== this._narrowSeen) {
      if (this._pv) this._pv.destroy();
      this._pvNarrow = this._narrowSeen;
      this._pv = edPreview(this._stage, { hass: this._hass, mode: 'scroll', t: (k, v) => t(k, v, this.lng), height: this._narrowSeen ? 'min(60dvh,520px)' : undefined });
    }
    const T = (k, v) => t(k, v, this.lng), pv = this._pv;
    pv.update({ raw: this._raw, view: this._pvView, screen: this._screen, extras: this._extras || undefined, name: this._viewName(this._pvView) }).then(r => {
      if (!r || r.stale || pv !== this._pv) return;
      this._pvLine = r.fallback ? r.note : T(this._cfg.demo ? 'strategy.pv_view_demo' : 'strategy.pv_view', { view: this._viewName(r.view) });
      this._pvLineSet();
    });
  }
  // an opened panel shows what it edits (plan 3.8, editor spec 7.1)
  _follow(id) {
    const wallOn = this._cfg.wall.view !== false;
    if (id === 'views') this._setPv(this._viewTouched || 'home', 'phone');
    else if (id === 'wall') { if (wallOn) this._setPv('wall', 'wall'); }
    else if (id === 'hidden') this._setPv(this._pvShown || (this._pvView === 'wall' ? 'home' : this._pvView), 'phone');
    else if (STRAT_ED_FOLLOW[id]) this._setPv(STRAT_ED_FOLLOW[id][0], STRAT_ED_FOLLOW[id][1]);
  }
  _toggled(e) {
    const d = e.target, ds = d && d.dataset;
    if (!ds) return;
    if (ds.r) {
      const was = !!this._opened[ds.r];
      this._opened[ds.r] = d.open;
      if (d.open && !was) this._follow(ds.r);
    } else if (ds.sub) this._subOpen[ds.sub] = d.open;
  }

  _form(id, schema, data, inner = '') {   // every label and helper is drawn by the field block: the form carries only the field (inner: the text a search box shows while empty)
    this._forms[id] = { schema, data, label: () => inner, helper: () => '' };
    return `<ha-form data-form="${id}"></ha-form>`;
  }
  _fb(label, id, field, data, helper, T) { return edFieldBlock({ label, form: this._form(id, [field], data), helper, fallback: T('ui.controls_missing') }); }
  _formData(names) {
    const d = {};
    for (const n of names) { const v = edGet(this._cfg, STRAT_ED_PATH[n]); d[n] = v == null ? '' : v; }
    return d;
  }
  // lock: the last visible one of a list stays on, its eye is aria-disabled and says why (a header or a Home is never empty)
  _eye(act, k, name, off, T, lock) {
    const label = lock || T(off ? 'strategy.show_n' : 'strategy.hide_n', { name });
    return `<button type="button" class="ib" data-a="${act}" data-k="${esc(k)}" aria-label="${esc(label)}" title="${esc(label)}"${lock ? ' aria-disabled="true"' : ''}>${edIcon(off ? 'eyeOff' : 'eye')}</button>`;
  }
  // the config with home.<key> set; equal to the default or null deletes the key (and an emptied home). An empty list is kept: `rooms: []` and `parts: []` are choices
  _homeSet(key, value, def) {
    const next = JSON.parse(JSON.stringify(this._raw));
    edPut(next, `home.${key}`, value == null || stratEdSame(value, def) ? undefined : value);
    return next;
  }
  _tb(act, text, extra = '') { return `<button type="button" class="tb" data-a="${act}"${extra}>${esc(text)}</button>`; }

  // ----- intro and the actions block -----
  _intro({ plan, T, P, lng }) {
    const bc = plan.counts.byKind || {}, c = plan.counts, out = [];
    const line = (text, btn) => edRow({ title: text, trailing: btn, one: true, nosort: true, wrap: true, lng });
    const assign = this._tb('nav', T('strategy.assign_areas'), ' data-k="/config/areas"');
    if (plan.synthetic || !c.rooms) out.push(line(T('strategy.no_areas'), assign));
    else {
      const kinds = [bc.light ? P('strategy.found_lights', bc.light) : '', bc.cover ? P('strategy.found_covers', bc.cover) : '', bc.climate ? P('strategy.found_climate', bc.climate) : '',
        c.weather ? T('strategy.found_weather') : '', c.calendars ? P('strategy.found_calendars', c.calendars) : ''].filter(Boolean).join(', ');
      const vars = { rooms: P('strategy.found_rooms', c.rooms), floors: P('strategy.floors_n', c.floors), kinds };
      out.push(`<p class="fs">${esc(T(c.floors > 1 ? 'strategy.found_sentence' : 'strategy.found_sentence_one_floor', vars).replace(/,\s*\.$/, '.'))}</p>`);
    }
    if (c.unassignedDevices > 0) out.push(line(P('strategy.found_unassigned', c.unassignedDevices), plan.synthetic || !c.rooms ? '' : assign));
    if ((plan.degraded || []).includes('labels')) out.push(line(T('strategy.degraded_labels')));
    if (this._cfg.demo) out.push(line('', this._tb('demo-off', T('strategy.demo_off'))));
    else if (Object.keys(plan.entities).length < 3) out.push(line('', this._tb('demo-on', T('strategy.demo_on'))));
    if (this._bad) out.push(`<div class="bad">${line(T('strategy.bad_config'))}</div>`);
    return `<div class="intro">${out.join('')}</div>`;
  }

  // "Anordnen" only inside the strategy editor dialog of an admin, outside demo mode, with a known dashboard path (arrange spec 2.1)
  _canArrange(h) {
    return typeof Arrange !== 'undefined' && typeof arrangeDialogOf === 'function' && !!arrangeDialogOf(this) && !!(h.user && h.user.is_admin === true) && !this._cfg.demo && this._base().known;
  }
  _actions({ h, T, lng }) {
    if (!this._base().known) return `<p class="cn">${esc(T('strategy.create_note'))}</p>`;
    const rows = [];
    if (this._canArrange(h)) {
      const dirty = this._dirty(), sub = dirty ? T('arrange.entry_dirty') : this._arrFail || this._arrNote || '';
      rows.push(edRow({ title: T('arrange.entry_row'), sub, trailing: this._tb('arrange', T('arrange.entry_button'), dirty || this._arrBusy ? ' disabled' : ''), nosort: true, wrap: true, lng }));
    }
    rows.push(edRow({ title: T('strategy.rerun_row'), sub: this._rerun ? T('strategy.rerun_note') : '', trailing: this._rerun ? '' : this._tb('rerun', T('strategy.rerun')), nosort: true, wrap: true, lng }));
    return `<div class="ls acts"${this._arrFail && !this._dirty() ? ' data-fail' : ''}>${rows.join('')}</div>`;
  }

  // ----- panels -----
  _viewSummary(id, plan, P) {
    const bc = plan.counts.byKind || {}, c = plan.counts;
    if (id === 'rooms') return P('strategy.found_rooms', c.rooms);
    if (id === 'lights') return P('strategy.found_lights', bc.light || 0);
    if (id === 'climate') return P('strategy.found_climate', bc.climate || 0);
    if (id === 'agenda') return P('strategy.found_calendars', c.calendars);
    return '';
  }

  _pnViews({ plan, full, T, P, lng }) {
    const ids = full.views.filter(v => v.id !== 'wall').map(v => v.id);
    const hide = stratEdList(edGet(this._raw, 'views.hide'));
    const isOff = id => hide.includes(id), nameOf = id => T(`strategy.view_${id}`) || id;
    const shown = ids.filter(id => !isOff(id)), last = shown.length === 1 ? T('strategy.views_last') : '';
    const row = id => {
      const off = isOff(id), title = nameOf(id);
      // the Home row says so while it is the first view, which is where the dashboard opens
      return edRow({ k: id, title, sub: edRowSub('view', { title, home: id === 'home' && shown[0] === 'home', summary: this._viewSummary(id, plan, P) }, lng), trailing: this._eye('view-hide', id, title, off, T, !off && last), handle: true, off, lng });
    };
    const summary = T('strategy.views_summary', { shown: this._n(shown.length), all: this._n(ids.length), names: shown.slice(0, 3).map(nameOf).join(', ') });
    return edPanel('views', T('strategy.views'), summary, `<p class="hp">${esc(T('strategy.views_help'))}</p><div class="ls" data-list="views">${shown.concat(ids.filter(isOff)).map(row).join('')}</div>${last ? `<p class="hp">${esc(last)}</p>` : ''}`, !!this._opened.views);
  }

  // why a Home block cannot show in this house: the reason (text), or '' when it can (the same tests as vwHomeBlock)
  _homeWhy(plan, T) {
    const kinds = Object.values(plan.entities).map(pe => pe.kind), en = plan.home.energy;
    return {
      main: '', now: '',
      weather: plan.home.weather ? '' : T('strategy.home_e_weather'),
      energy: en && en.src !== 'words' ? '' : T('strategy.home_e_energy'),
      agenda: kinds.some(k => k === 'calendar' || k === 'todo') ? '' : T('strategy.home_e_agenda'),
      media: kinds.some(k => k === 'player' || k === 'tv') ? '' : T('strategy.home_e_media'),
      rooms: vwHomeRooms({ plan, cfg: this._cfg }).length ? '' : T('strategy.home_e_rooms'),
    };
  }
  _pnHome({ plan, T, P, lng }) {
    const hv = this._cfg.homeView, why = this._homeWhy(plan, T), nameOf = id => T(`strategy.home_b_${id}`);
    const live = CFG_HOME_BLOCKS.filter(id => !why[id]), on = hv.blocks.filter(id => live.includes(id));
    const parts = hv.parts.filter(p => p !== 'energy' || plan.home.energy);
    const lock = on.length === 1 ? T('strategy.home_last') : '';
    const shownIds = new Set(vwHomeRooms({ plan, cfg: this._cfg })), floor = vwHomeFloor(plan);
    const row = id => {
      const title = nameOf(id), isOn = on.includes(id);
      if (why[id]) return edRow({ k: id, title, sub: why[id], empty: true, lng });
      const w = hv.wide.includes(id), wl = T('strategy.home_wide');
      const wide = `<button type="button" class="ib${w ? ' on' : ''}" data-a="home-wide" data-k="${id}" aria-pressed="${w}" aria-label="${esc(wl)}" title="${esc(wl)}">${edIcon('arrowExpand')}</button>`;
      return edRow({ k: id, title, sub: id === 'main' && isOn && !parts.length ? T('strategy.home_main_off') : T(`strategy.home_s_${id}`), trailing: wide + this._eye('home-block', id, title, !isOn, T, isOn && lock), handle: true, off: !isOn, lng });
    };
    const rows = on.concat(live.filter(id => !on.includes(id)), CFG_HOME_BLOCKS.filter(id => why[id])).map(row).join('');
    const sw = p => edSwitchRow({ label: T(`strategy.home_p_${p}`), form: this._form(`home_part_${p}`, [{ name: 'on', selector: { boolean: {} } }], { on: hv.parts.includes(p) }) });
    const card = on.includes('main') ? `<div class="gh">${esc(T('strategy.home_group_card'))}</div>${CFG_HOME_PARTS.filter(p => p !== 'energy' || plan.home.energy).map(sw).join('')}` : '';
    // the rooms with content by floor (the sub line names the floor when there are several), the eyes show the automatic choice until one is tapped
    const fls = plan.floors.filter(f => f.rooms.some(id => vwHomeRoom(plan, id))), many = fls.length > 1;
    const rooms = fls.map(f => f.rooms.filter(id => vwHomeRoom(plan, id)).map(id => {
      const r = plan.rooms[id], off = !shownIds.has(id);
      const sub = [many && f.name, edRowSub('room', { title: r.name, n: r.keys.length, merged: [] }, lng)].filter(Boolean).join(' · ');
      return edRow({ k: id, title: r.name, sub, trailing: this._eye('home-room', id, r.name, off, T), nosort: true, off, lng });
    }).join('')).join('');
    const wallRoom = plan.home.wallArea && vwCamRoom(plan, plan.home.wallArea);
    const auto = !floor ? T('strategy.home_rooms_auto_all') : wallRoom && floor.rooms.includes(wallRoom) ? T('strategy.home_rooms_auto_wall', { floor: floor.name }) : T('strategy.home_rooms_auto', { floor: floor.name });
    const reset = hv.rooms ? `<div>${this._tb('home-rooms-auto', T('strategy.home_rooms_reset'))}</div>` : '';
    const body = `<div class="gh">${esc(T('strategy.home_group_blocks'))}</div><p class="hp">${esc(T('strategy.home_help'))}</p><div class="ls" data-list="home">${rows}</div>${card}`
      + `<div class="gh">${esc(T('strategy.home_group_rooms'))}</div><p class="hp">${esc(hv.rooms ? T('strategy.home_rooms_help_set') : auto)}</p>${rooms ? `<div class="ls">${rooms}</div>` : ''}${reset}`;
    const roomsName = hv.rooms ? this._n(shownIds.size) : floor ? floor.name : this._n(shownIds.size);
    const summary = on.filter(id => id !== 'main' || parts.length).map(id => id === 'rooms' ? T('strategy.home_summary_rooms', { rooms: roomsName }) : nameOf(id)).join(', ');
    return edPanel('home', T('strategy.home'), summary, body, !!this._opened.home);
  }

  _pnRooms({ plan, full, h, T, P, lng }) {
    if (full.synthetic) return '';
    const hide = stratEdList(edGet(this._raw, 'areas.hide'));
    const merge = this._cfg.areas.merge;
    const name = id => (full.rooms[id] && full.rooms[id].name) || (h.areas && h.areas[id] && h.areas[id].name) || id;
    const many = full.floors.length > 1, empties = [];
    const blocks = full.floors.map(fl => {
      const all = fl.rooms.filter(id => id !== '_unassigned' && full.rooms[id]);
      const list = all.filter(id => full.rooms[id].keys.length);
      for (const id of all) if (!full.rooms[id].keys.length) empties.push(edRow({ title: name(id) + (many && fl.name ? ` (${fl.name})` : ''), one: true, empty: true, lng }));
      if (!list.length) return '';
      const row = id => {
        const r = full.rooms[id], m = merge.find(x => x.into === id), off = hide.includes(id);
        return edRow({ k: id, title: r.name, sub: edRowSub('room', { title: r.name, n: r.keys.length, merged: m ? m.from.map(name) : [] }, lng), trailing: this._eye('room-hide', id, r.name, off, T), handle: true, off, lng });
      };
      const rows = list.filter(id => !hide.includes(id)).concat(list.filter(id => hide.includes(id))).map(row).join('');
      return `${many && fl.name ? `<div class="gh">${esc(fl.name)}</div>` : ''}<div class="ls" data-list="rooms:${esc(fl.floor_id || '')}">${rows}</div>`;
    }).join('');
    const empty = empties.length ? `<div class="gh">${esc(T('strategy.rooms_empty_group'))}</div><div class="ls">${empties.join('')}</div>` : '';
    const done = merge.map(m => edRow({ title: T('strategy.merge_row', { from: m.from.map(name).join(', '), into: name(m.into) }), trailing: this._tb('merge-undo', T('strategy.merge_undo'), ` data-k="${esc(m.into)}"`), one: true, nosort: true, wrap: true, lng })).join('');
    let form;
    if (this._mergeOpen) {
      const ready = this._draft.into && this._draft.from.length;
      form = `<div class="mgw"><div class="mg2">${this._fb(T('strategy.f_merge_from'), 'merge_from', { name: 'merge_from', selector: { area: { multiple: true } } }, { merge_from: this._draft.from }, '', T)}`
        + `${this._fb(T('strategy.f_merge_into'), 'merge_into', { name: 'merge_into', selector: { area: {} } }, { merge_into: this._draft.into }, '', T)}</div>`
        + `<div class="mgb">${this._tb('merge-cancel', T('strategy.cancel'))}${this._tb('merge-add', T('strategy.merge_add'), ready ? '' : ' disabled')}</div></div>`;
    } else form = `<div>${this._tb('merge-open', T('strategy.merge_open'))}</div>`;
    const fl = plan.counts.floors;
    let summary = T(fl > 1 ? 'strategy.rooms_summary' : 'strategy.rooms_summary_flat', { shown: this._n(plan.counts.rooms), floors: P('strategy.floors_n', fl) });
    if (merge.length) summary += T('strategy.summary_merged', { c: this._n(merge.length) });
    return edPanel('rooms', T('strategy.rooms'), summary, `<p class="hp">${esc(T('strategy.rooms_help'))}</p>${blocks}${empty}`
      + `<div class="gh">${esc(T('strategy.merge_title'))}</div><p class="hp">${esc(T('strategy.merge_help'))}</p>${done ? `<div class="ls">${done}</div>` : ''}${form}`, !!this._opened.rooms);
  }

  _favLabel() {
    const l = typeof LEX !== 'undefined' && LEX[this.lng] && LEX[this.lng].labels;
    return (l && l.grafit_favorite) || LEX.en.labels.grafit_favorite;
  }
  _pnFavs({ h, T, lng }) {
    const favs = stratEdList(this._raw.favorites);
    const ents = h.entities || {}, devs = h.devices || {}, areas = h.areas || {};
    const rows = favs.map((f, i) => {
      const id = stratEdId(f), at = (h.states && h.states[id] && h.states[id].attributes) || {}, e = ents[id] || {};
      const aid = e.area_id || (e.device_id && devs[e.device_id] && devs[e.device_id].area_id) || '', area = aid && areas[aid] ? areas[aid].name : '';
      // the "Room: " prefix of a friendly name is the area, which the secondary line already shows
      const ha = String(at.friendly_name || id).replace(/^[^:]{1,40}:\s+/, ''), own = f && typeof f === 'object' && f.name ? String(f.name) : '';
      const title = own || ha, label = T('strategy.remove_n', { name: title });
      const remove = `<button type="button" class="ib" data-a="fav-remove" data-i="${i}" aria-label="${esc(label)}" title="${esc(label)}">${edIcon('close')}</button>`;
      return edRow({ k: String(i), title, sub: edRowSub('fav', { title, domain: id.split('.')[0], outlet: at.device_class === 'outlet', area, name: own, haName: ha }, lng), trailing: remove, handle: favs.length > 1, lng });
    });
    const add = this._fb(T('strategy.f_entity'), 'favadd', { name: 'entity', default: T('strategy.f_entity_placeholder'),
      selector: { entity: { filter: [{ domain: ['scene', 'script', 'light', 'switch', 'input_boolean', 'automation', 'button', 'fan', 'cover'] }] } } }, { entity: '' }, T('strategy.favorites_help'), T);
    const list = favs.length ? `<div class="ls" data-list="favs">${rows.join('')}</div>` : `<p class="hp">${esc(T('strategy.favorites_label_hint', { label: this._favLabel() }))}</p>`;
    const summary = favs.length ? plural('strategy.favs_summary', favs.length, { c: this._n(favs.length) }, lng) : T('strategy.favs_none');
    return edPanel('favs', T('strategy.favorites'), summary, `${list}${add}`, !!this._opened.favs);
  }

  _pnWall({ plan, full, h, T, lng }) {
    const on = this._cfg.wall.view !== false;
    const sel = {
      wall_view: { boolean: {} }, wall_area: { area: {} }, night_scene: { entity: { filter: [{ domain: ['scene', 'script'] }] } },
      wall_dim_after: { number: { min: 0, max: 1440, step: 1, mode: 'box', unit_of_measurement: T('strategy.minutes') } },
    };
    const sw = edSwitchRow({ label: T('strategy.f_wall_view'), helper: T('strategy.h_wall_view'), form: this._form('wall', [{ name: 'wall_view', selector: sel.wall_view }], this._formData(['wall_view'])) });
    // an empty entity picker would read "Entität auswählen" (V1): its placeholder is the item default of a non-required item (V2)
    const fb = (id, name, helper, data) => this._fb(T(`strategy.f_${name}`), id, name === 'night_scene' ? { name, default: T('strategy.f_night_placeholder'), selector: sel[name] } : { name, selector: sel[name] }, data || this._formData([name]), helper, T);
    const room = id => (full.rooms[id] && full.rooms[id].name) || (h.areas && h.areas[id] && h.areas[id].name) || '';
    let summary = T('strategy.wall_summary_off'), body = sw;
    if (on) {
      const auto = this._autoNight(plan, h, T);
      this._autoNightId = auto ? auto.id : '';
      const helper = this._cfg.night.scene ? T('strategy.h_night_purpose') : auto ? T('strategy.auto_value', { value: auto.name }) : T('strategy.h_night_empty');
      const base = this._base(), wall = `${base.url}/wand`;
      const addr = base.known
        ? `<div data-copy="${esc(wall)}" data-key="wall">${edAddress({ url: wall, qr: qrSvg(wall), copied: this._copied === 'wall', text: T('strategy.wall_address'), lng })}</div>`
        : `<p class="hp">${esc(T('strategy.wall_address_unknown'))}</p>`;
      body = `${sw}${fb('wallarea', 'wall_area', T('strategy.h_wall_area'))}${fb('night', 'night_scene', helper, { night_scene: this._cfg.night.scene || (auto ? auto.id : '') })}${fb('walldim', 'wall_dim_after', T('strategy.h_wall_dim_after'))}${addr}`;
      const dim = this._cfg.wall.dim_after, rn = room(this._cfg.wall.area) || T('strategy.wall_no_room');
      summary = dim ? T('strategy.wall_summary_on', { room: rn, n: this._n(dim) }) : T('strategy.wall_summary_never', { room: rn });
    }
    return edPanel('wall', T('strategy.wall_summary'), summary, body, !!this._opened.wall);
  }
  // the scene Grafit picks by itself: its id and a name without colons ("Scene (Room)" from "Room: Scene")
  _autoNight(plan, h, T) {
    const id = plan.home.night && plan.home.night.scene;
    const st = id && h.states && h.states[id], fn = st && st.attributes && st.attributes.friendly_name;
    if (!fn) return null;
    const m = /^([^:]+):\s*(.+)$/.exec(fn);
    return { id, name: m ? T('strategy.auto_value_area', { name: m[2].replace(/:\s*/g, ' '), area: m[1].trim() }) : fn.replace(/:\s*/g, ' ') };
  }
  _pnEink({ T, lng }) {
    if (this._cfg.wall.view === false) return '';
    const still = `${this._base().url}/home?grafit-screen=eink&grafit-still`;
    const refresh = this._cfg.eink.refresh;
    const field = { name: 'eink_refresh', selector: { number: { min: 1, max: 1440, step: 1, mode: 'box', unit_of_measurement: T('strategy.minutes') } } };
    const body = `<p class="hp">${esc(T('strategy.eink_url'))}</p><div class="eurl" data-copy="${esc(still)}" data-key="still"><span class="url">${stratEdUrl(still)}</span>${this._tb('copy', T(this._copied === 'still' ? 'ui.copied' : 'ui.copy'))}</div>`
      + `<ol class="stps"><li>${esc(T('strategy.eink_user'))}</li><li>${esc(T('strategy.eink_token'))}</li><li>${esc(T('strategy.eink_screen'))}</li></ol>`
      + this._fb(T('strategy.f_eink_refresh'), 'eink', field, this._formData(['eink_refresh']), T('strategy.h_eink_refresh'), T);
    return edPanel('eink', T('strategy.eink_summary'), refresh ? T('strategy.eink_on', { n: this._n(refresh) }) : T('strategy.eink_off'), body, !!this._opened.eink);
  }
  // the dashboard address: origin plus the first path segment (not on the create dialog)
  _base() {
    const loc = typeof location !== 'undefined' ? location : { origin: '', pathname: '/' };
    const seg = String(loc.pathname || '/').split('/')[1];
    const known = !!seg && seg !== 'config';
    return { known, url: `${loc.origin || ''}/${known ? seg : '<dashboard>'}` };
  }

  _pnLook({ T, lng }) {
    const opt = (k, vals) => vals.map(v => ({ value: v, label: T(`strategy.o_${k}_${v}`) }));
    // a select that always has a value is required: HA then draws no clear icon that would do nothing
    const sel = (name, vals) => ({ name, required: true, selector: { select: { mode: 'dropdown', options: opt(name, vals) } } });
    const fb = (s, helper) => this._fb(T(`strategy.f_${s.name}`), `look_${s.name}`, s, this._formData([s.name]), helper, T);
    const cams = edSwitchRow({ label: T('strategy.f_cameras'), helper: T('strategy.h_cameras'), form: this._form('look_cameras', [{ name: 'cameras', selector: { boolean: {} } }], this._formData(['cameras'])) });
    const body = [sel('palette', ['auto', 'grafit', 'ha', 'phases']), sel('font', ['archivo', 'ha']), sel('language', ['auto', 'de', 'en']), sel('switches', ['auto', 'outlets', 'all'])]
      .map(s => fb(s, T(`strategy.h_${s.name}`))).join('') + cams;
    return edPanel('look', T('strategy.look'), edLook(this._raw, lng), body, !!this._opened.look);
  }

  // name, area and the one-line reason of every hidden entity, filtered by the search text (name, entity id, room)
  _hiddenRows(plan, h) {
    const ents = h.entities || {}, devs = h.devices || {}, areas = h.areas || {};
    const q = this._q.trim().toLowerCase();
    return plan.hidden.map(x => {
      const e = ents[x.entity_id] || {}, st = h.states && h.states[x.entity_id];
      const aid = e.area_id || (e.device_id && devs[e.device_id] && devs[e.device_id].area_id) || '';
      const name = (st && st.attributes && st.attributes.friendly_name) || e.name || e.original_name || x.entity_id;
      return { id: x.entity_id, reason: x.reason, name, area: aid, areaName: aid && areas[aid] ? areas[aid].name : '' };
    }).filter(r => !q || `${r.name} ${r.id} ${r.areaName}`.toLowerCase().includes(q));
  }
  _hiddenList(plan, h) {
    const lng = this.lng, T = (k, v) => t(k, v, lng);
    const rows = this._hiddenRows(plan, h), filtering = !!this._q.trim();
    const groups = new Map();
    rows.forEach(r => { if (!groups.has(r.reason)) groups.set(r.reason, []); groups.get(r.reason).push(r); });
    const out = [];
    for (const [reason, list] of groups) {
      const head = plural(`strategy.reason_${reason}`, list.length, { c: this._n(list.length), label: this._labelName() }, lng);
      const rule = STRAT_ED_RULE[reason];
      if (list.length > STRAT_ED_GROUP_CAP && !filtering && rule) {
        // too many to list: the group's row carries the rule that shows them all
        const on = edGet(this._cfg, rule[0]) === rule[1];
        out.push(edRow({ title: head, trailing: on ? '' : this._tb('rule', T('strategy.rule_all'), ` data-k="${reason}"`), one: true, nosort: true, wrap: true, lng }));
        continue;
      }
      const cap = (filtering ? STRAT_ED_ROW_CAP : STRAT_ED_GROUP_CAP) + (this._more[reason] || 0), rest = list.length - cap;
      const items = list.slice(0, cap).map(r => this._hiddenRow(r, T, lng)).join('')
        + (rest > 0 ? `<div class="li one nosort mre">${this._tb('more', plural('strategy.more_n', Math.min(rest, STRAT_ED_ROW_CAP), { c: this._n(Math.min(rest, STRAT_ED_ROW_CAP)) }, lng), ` data-k="${reason}"`)}</div>` : '');
      const why = reason === 'restored' ? `<p class="hp">${esc(T('strategy.restored_help'))}</p>` : '';
      out.push(`<details class="sub" data-sub="${reason}"${filtering || this._subOpen[reason] ? ' open' : ''}><summary class="li one nosort wrap"><div class="tx"><span class="t">${esc(head)}</span></div><div class="tr"><span class="chv">${edIcon('chevronDown')}</span></div></summary><div class="subb">${why}<div class="ls">${items}</div></div></details>`);
    }
    return out.join('') || `<p class="hp">${esc(T('strategy.hidden_none'))}</p>`;
  }
  _hiddenRow(r, T, lng) {
    let act = '';
    if (r.reason === 'label' || r.reason === 'ha_hidden') {
      const full = T(`strategy.undo_${r.reason}`, { label: this._labelName() });
      act = `<button type="button" class="ib" data-a="nav" data-k="/config/entities" title="${esc(full)}" aria-label="${esc(full)}">${edIcon('openInNew')}</button>`;
    } else if (STRAT_ED_SHOWABLE.includes(r.reason)) {
      const full = T('strategy.show_n', { name: r.name });
      act = `<button type="button" class="ib" data-a="show" data-k="${esc(r.id)}" title="${esc(full)}" aria-label="${esc(full)}">${edIcon('eyeOff')}</button>`;
    }
    // the entity id lives in the tooltip and the search, never in the row
    return edRow({ title: r.name, sub: r.areaName || T('strategy.no_area'), trailing: act, nosort: true, off: !act, lng }).replace('<div class="li', `<div title="${esc(r.id)}" class="li`);
  }
  _labelName() {
    const l = typeof LEX !== 'undefined' && LEX[this.lng] && LEX[this.lng].labels;
    return (l && l.grafit_hide) || LEX.en.labels.grafit_hide;
  }
  _pnHidden({ plan, h, T, P, lng }) {
    const search = edFieldBlock({ label: T('strategy.search'), form: this._form('hsearch', [{ name: 'q', selector: { text: { type: 'search' } } }], { q: this._q }, T('strategy.search_hint')), fallback: T('ui.controls_missing') });
    return edPanel('hidden', T('strategy.hidden_title'), P('strategy.hidden', plan.hidden.length), `<p class="hp">${esc(T('strategy.hidden_help'))}</p>${search}<div data-hl>${this._hiddenList(plan, h)}</div>${this._labelTip(h, T)}`, !!this._opened.hidden);
  }
  _labelTip(h, T) {
    const admin = !(h.user && h.user.is_admin === false);
    const ex = this._extras;
    const names = new Map((ex && Array.isArray(ex.labels) ? ex.labels : []).map(l => [l.label_id, l.name]));
    const exists = [...names.keys()].some(id => grafitLabel(id, names) === 'grafit_hide');
    const state = this._labelState === 'created' ? `<p class="hp">${esc(T('strategy.label_created'))}</p>` : this._labelState === 'failed' ? `<p class="hp warn">${esc(T('strategy.label_failed'))}</p>` : '';
    const btn = admin && !exists && this._labelState !== 'created' ? `<div>${this._tb('label-create', T('strategy.label_create'))}</div>` : '';
    return `<div class="lt"><p class="hp">${esc(T('strategy.label_hint', { label: this._labelName() }))}</p>${btn}${state}</div>`;
  }

  // the one reset: the first tap asks, the second within 5 seconds writes the bare config (the setup marker stays)
  _footer({ T }) {
    return `<div class="li one nosort ft"><div class="tx"></div><div class="tr"><button type="button" class="tb${this._confirm ? ' warn' : ''}" data-a="reset-all">${esc(T(this._confirm ? 'strategy.reset_confirm' : 'strategy.reset_all'))}</button></div></div>`;
  }

  // ----- events -----
  // the search narrows only the list: no render, so the field keeps its focus
  _refreshHidden() {
    const h = this._hassNow(), plan = this._plan();
    const box = this._root && this._root.querySelector('[data-hl]');
    if (box && plan && h) box.innerHTML = this._hiddenList(plan, h);
    this._last.body = null;   // the next full render rebuilds with the search text in its form
  }
  _valueChanged(e) {
    const el = e.target, id = el && el.dataset && el.dataset.form;
    if (!id) return;
    e.stopPropagation();
    const value = (e.detail && e.detail.value) || {};
    if (id === 'favadd') {
      if (value.entity) this._put('favorites', stratEdList(this._raw.favorites).concat(value.entity));
    } else if (id.startsWith('home_part_')) {
      const p = id.slice(10), cur = this._cfg.homeView.parts, on = value.on === true;
      if (CFG_HOME_PARTS.includes(p) && cur.includes(p) !== on) this._write(this._homeSet('parts', CFG_HOME_PARTS.filter(x => (x === p ? on : cur.includes(x))), CFG_HOME_DEFAULT.parts));
    } else if (id === 'hsearch') {
      this._q = typeof value.q === 'string' ? value.q : '';
      this._refreshHidden();
    } else if (id === 'merge_from' || id === 'merge_into') {
      const into = id === 'merge_into' ? (typeof value.merge_into === 'string' ? value.merge_into : '') : this._draft.into;
      const from = stratEdList(id === 'merge_from' ? value.merge_from : this._draft.from).filter(x => x !== into);
      this._draft = { into, from };
      const add = this._root.querySelector('[data-a="merge-add"]');
      if (add) add.disabled = !(into && from.length);
    } else {
      let next = this._raw;
      for (const name of Object.keys(value)) {
        const path = STRAT_ED_PATH[name];
        if (!path) continue;
        const cur = edGet(this._cfg, path), v = value[name];
        if (name === 'night_scene' && !cur && v === this._autoNightId) continue;   // the shown automatic choice is not a setting
        if ((cur == null ? '' : cur) !== (v == null ? '' : v)) next = stratEdSet(next, path, name === 'wall_dim_after' || name === 'eink_refresh' ? (v === '' ? null : Number(v)) : v);
      }
      this._write(next);
    }
  }
  _click(e) {
    const el = e.target && e.target.closest ? e.target.closest('[data-a]') : null;
    const row = e.target && e.target.closest ? e.target.closest('[data-list="views"] .li[data-k]') : null;
    if (row && row.dataset.k !== 'wall') { this._viewTouched = row.dataset.k; if (this._opened.views) this._setPv(row.dataset.k, 'phone'); }
    if (!el || el.getAttribute('aria-disabled') === 'true') return;
    const act = this._acts[el.dataset.a];
    if (act) act.call(this, el.dataset.k, el);
  }
}
GrafitStrategyEditor.prototype._acts = {
  // only the preview changes: no render, so no form is rebuilt and nothing can look like an edit
  mode(k) { this._setPv(k === 'wall' ? 'wall' : this._pvView === 'wall' ? 'home' : this._pvView, k === 'wall' ? 'wall' : 'phone'); },
  nav(k) { history.pushState(null, '', k); window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } })); },
  'demo-on'() { this._put('demo', 'flat'); },
  'demo-off'() { this._put('demo', null); },
  'view-hide'(k) {
    const hide = stratEdList(edGet(this._raw, 'views.hide'));
    this._put('views.hide', hide.includes(k) ? hide.filter(x => x !== k) : hide.concat(k));
  },
  'home-block'(k) {
    const hv = this._cfg.homeView, blocks = hv.blocks;
    this._write(this._homeSet('blocks', blocks.includes(k) ? blocks.filter(x => x !== k) : blocks.concat(k), CFG_HOME_DEFAULT.blocks));
  },
  'home-wide'(k) {
    const wide = this._cfg.homeView.wide;
    this._write(this._homeSet('wide', wide.includes(k) ? wide.filter(x => x !== k) : wide.concat(k), []));
  },
  // the first tap writes the whole list as it stands (the eyes showed the automatic choice), later taps change it
  'home-room'(k) {
    const plan = this._plan(), env = { plan, cfg: this._cfg }, cur = vwHomeRooms(env), base = this._cfg.homeView.rooms || cur;
    this._write(this._homeSet('rooms', cur.includes(k) ? base.filter(a => vwCamRoom(plan, a) !== k) : base.concat(k), null));
  },
  'home-rooms-auto'() { this._write(this._homeSet('rooms', null, null)); },
  'room-hide'(k) {
    const hide = stratEdList(edGet(this._raw, 'areas.hide'));
    this._put('areas.hide', hide.includes(k) ? hide.filter(x => x !== k) : hide.concat(k));
  },
  'merge-open'() { this._mergeOpen = true; this.render(); },
  'merge-cancel'() { this._mergeOpen = false; this._draft = { into: '', from: [] }; this.render(); },
  'merge-add'() {
    const { into, from } = this._draft;
    if (!into || !from.length) return;
    const cur = Array.isArray(edGet(this._raw, 'areas.merge')) ? this._raw.areas.merge : [];
    const old = cur.find(m => m && m.into === into);
    this._draft = { into: '', from: [] };
    this._mergeOpen = false;
    this._put('areas.merge', cur.filter(m => !m || m.into !== into).concat({ into, from: [...new Set([...(old ? stratEdList(old.from) : []), ...from])] }));
    this.render();
  },
  'merge-undo'(k) {
    const cur = Array.isArray(edGet(this._raw, 'areas.merge')) ? this._raw.areas.merge : [];
    this._put('areas.merge', cur.filter(m => !m || m.into !== k));
  },
  'fav-remove'(k, el) { this._put('favorites', stratEdList(this._raw.favorites).filter((x, i) => i !== Number(el.dataset.i))); },
  copy(k, el) {
    const box = el.closest('[data-copy]');
    if (!box) return;
    try { navigator.clipboard.writeText(box.dataset.copy); } catch (e) { sharedLog('strategy-editor-copy', e); }
    this._copied = box.dataset.key;
    this.render();
  },
  rerun() { this._rerun = true; this._put('setup', undefined); this.render(); },
  async arrange() {
    if (this._arrBusy || this._dirty()) return;
    const T = (k, v) => t(k, v, this.lng);
    this._arrBusy = true; this._arrFail = ''; this._arrNote = '';
    try {
      const r = await Arrange.start({ hass: this._hass });
      if (!r || !r.ok) this._arrFail = T('arrange.start_failed', { reason: (r && r.reason) || '' });
      else if (!arrangeCloseDialog(this)) this._arrNote = T('arrange.close_dialog');
    } catch (e) { sharedLog('strategy-editor-arrange', e); this._arrFail = T('arrange.start_failed', { reason: '' }); }
    this._arrBusy = false;
    this.render();
  },
  'reset-all'() {
    clearTimeout(this._confirmTimer);
    if (this._confirm) {
      this._confirm = false;
      // the setup marker survives: a reset never starts the wizard again by itself
      const out = { type: this._raw.type };
      if (this._raw.setup != null) out.setup = this._raw.setup;
      this._write(out);
      this.render();
      return;
    }
    this._confirm = true;
    this._confirmTimer = setTimeout(() => { this._confirm = false; this.render(); }, 5000);
    this.render();
  },
  more(k) { this._more[k] = (this._more[k] || 0) + STRAT_ED_ROW_CAP; this._refreshHidden(); },
  rule(k) { const r = STRAT_ED_RULE[k]; if (r) this._put(r[0], r[1]); },
  show(k) {
    // the preview follows to the room of the device that was shown again
    const h = this._hassNow(), e = (h.entities || {})[k] || {}, aid = e.area_id || (e.device_id && (h.devices || {})[e.device_id] && h.devices[e.device_id].area_id) || '';
    this._pvShown = aid && this._full && this._full.rooms[aid] ? `room-${aid}` : 'home';
    if (this._opened.hidden) this._setPv(this._pvShown, 'phone', true);
    const exc = stratEdList(edGet(this._raw, 'exclude'));
    if (exc.includes(k)) { this._put('exclude', exc.filter(x => x !== k)); return; }
    const inc = stratEdList(edGet(this._raw, 'include'));
    if (!inc.includes(k)) this._put('include', inc.concat(k));
  },
  'label-create'() {
    const h = this._hass;
    Promise.resolve(h.callWS({ type: 'config/label_registry/create', name: this._labelName(), icon: 'mdi:eye-off-outline' }))
      .then(() => { this._labelState = 'created'; }, e => { sharedLog('strategy-editor-label', e); this._labelState = 'failed'; })
      .then(() => this.render());
  },
};
