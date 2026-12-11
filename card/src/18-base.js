// ---------- GrafitElement: the base of every card (contracts section 13) ----------
// Watch set, render scheduling, theme and language hooks, events, grid plumbing. Subclasses fill the hooks
// (normalize, watch, shell, regions, cardSize, GRID); the HA interface below is final.
// Needs at call time (not at load time): Shared, planCfgOf, phaseOf, paletteOf, applyTheme, observeSize, sizeOf, demoSwitch,
// demoWorld, keyModel, runAction, actionOf, railKey, railDown, Sheet, moreInfo, morph, fmt, localeOf.
const GBase = typeof HTMLElement === 'undefined' ? class {} : HTMLElement;

const BASE_ARM_MS = 3000;     // a confirm tap stays armed this long
const BASE_HOLD_MS = 500;     // press and hold opens the sheet
const BASE_FAIL_MS = 3000;    // a failed service call marks its key this long
const BASE_WAIT_MS = 8000;    // an optimistic key waits at most this long for the new state
const BASE_PHASE_TIMES = { morgen: 300, tag: 600, abend: 1020, nacht: 1380 }; // the v1 defaults, when no plan is there yet
const BASE_REGION = k => `<div class="rg" data-r="${k}"></div>`;

// plan.home.phases (minutes after midnight, English ids) in the shape the v1 phaseOf reads; the result is an English id
// pin: a phase id the editor preview shows instead of the real time of day; honoured only on a preview card (the caller passes it only then)
function basePhase(plan, cfg, states, now, pin) {
  if (pin && ['morning', 'day', 'evening', 'night'].includes(pin)) return pin;
  const p = plan && plan.home && plan.home.phases;
  const pc = p && p.times
    ? { phaseEntity: p.entity, nightEntity: p.night_entity, phaseTimes: { morgen: p.times.morning, tag: p.times.day, abend: p.times.evening, nacht: p.times.night } }
    : { phaseEntity: cfg && cfg.phaseEntity, nightEntity: cfg && cfg.nightEntity, phaseTimes: (cfg && cfg.phaseTimes) || BASE_PHASE_TIMES };
  return phaseId(phaseOf(pc, states, now)) || 'day';
}

// spec 10.4: an explicit choice wins; auto is reduced on a reduced-motion setting, a weak device or a slow first render
function baseMotion(pref, screen, slow) {
  if (pref === 'full' || pref === 'reduced' || pref === 'off') return pref;
  if (screen === 'eink') return 'off';
  const nav = typeof navigator === 'undefined' ? {} : navigator;
  let quiet = false;
  try { quiet = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* no matchMedia */ }
  return quiet || nav.deviceMemory <= 2 || nav.hardwareConcurrency <= 4 || slow ? 'reduced' : 'full';
}

class GrafitElement extends GBase {
  constructor() {
    super();
    this._gen = 0;           // world generation: a demo switch bumps it, results of an older one are dropped
    this._html = {};         // last HTML per region
    this._wait = {};         // entity id -> since (ms) for keys that wait for their new state
    this._failed = {};       // entity id -> until (ms)
    this._timers = new Set();
    this._watch = new Set(['sun.sun']);
    this._demoKey = null;
    this._arr = false;       // arrange state: the card is inert and shows its move affordances (_arrSync)
  }

  // ----- HA interface -----
  setConfig(raw) {
    this._cfg = this.constructor.normalize(raw);
    this._pv = !!(raw && raw._grafit_preview);   // set by edPreview on every card it draws; the normalisers do not carry it
    this._pvPhase = this._pv && raw._grafit_phase ? String(raw._grafit_phase) : '';   // the phase the setup preview pins; only a preview card honours it
    this._ctx = null;
    this._screen = null;
    this._arrSync();
    if (!this._connected || !this._hass) return;
    if (this._started) { this._watchFor(this._hass); this.invalidate(); } else this._start();
  }

  // The real hass is kept in _real. In demo the card gets the world's hass instead, so no code path below sees the real one.
  set hass(h) {
    this._real = h;
    if (typeof Arrange !== 'undefined' && Arrange.on) Arrange.update(h);   // a user who loses admin rights ends arrange mode
    const sw = demoSwitch(h, this._cfg), key = sw ? sw.variant : null;
    if (key !== this._demoKey) { this._demoSwitch(sw, h); return; }
    this._setHass(this._demo ? this._demo.sync(h) : h);
  }
  get hass() { return this._hass; }

  // set by hui-card; editMode is the alias of old frontends
  set preview(v) { this._setProp('_preview', !!v); }
  get preview() { return !!this._preview; }
  set editMode(v) { this.preview = v; }
  get editMode() { return this.preview; }
  set layout(v) { this._setProp('_layout', v); }
  get layout() { return this._layout; }
  _setProp(k, v) {
    if (this[k] === v) return;
    this[k] = v;
    this._ctx = null;
    if (this._started) this.invalidate();
  }

  // the rendered height in units of 50 px once there is one (HA's masonry view places by it), the estimate of the class before
  getCardSize() {
    const h = this._rendered ? this.offsetHeight : 0;
    return h > 0 ? Math.max(1, Math.ceil(h / 50)) : this.constructor.cardSize(this.plan, this._cfg, this.size);
  }
  getGridOptions() { return { ...this.constructor.GRID }; }

  connectedCallback() {
    if (this._connected) return;
    this._connected = true;
    this._mount();
    for (const [type, fn] of [['click', e => this._onClick(e)], ['pointerdown', e => this._onDown(e)],
      ['keydown', e => this._onKey(e)], ['contextmenu', e => this._onMenu(e)]]) {
      this.root.addEventListener(type, fn);
      this._offs.push(() => this.root.removeEventListener(type, fn));
    }
    this._arrWatch();
    this._offs.push(Shared.onPlan(() => { this._planDirty = true; if (this._started) this._watchFor(this._hass); this.invalidate(); }));
    this._offs.push(observeSize(this.screenEl, box => { if (this._lay(box)) { this._resized = true; this.invalidate(); } fitWords(this.screenEl); }));
    if (document.fonts) {   // a font that loads late changes every width: fit the words again (per attach, _offs is cleared on detach)
      const refit = () => fitWords(this.screenEl);
      document.fonts.addEventListener('loadingdone', refit);
      this._offs.push(() => document.fonts.removeEventListener('loadingdone', refit));
      document.fonts.ready.then(() => { if (this._connected) refit(); });
    }
    if (this._demo) this._demo.start(h => this._setHass(h));
    if (this._hass && this._cfg) this._start();
  }

  disconnectedCallback() {
    this._connected = false;
    this._started = false;
    this._offs.splice(0).forEach(f => f());
    this._timers.forEach(id => clearTimeout(id));
    this._timers.clear();
    if (this._raf) { cancelAnimationFrame(this._raf); this._raf = null; }
    if (this._demo) this._demo.stop();
    this._holdOff && this._holdOff();
    this._wTime = null;
    this.stopped();
  }

  // ----- subclass hooks -----
  static cardSize() { return 1; }
  static get GRID() { return {}; }
  watch() { return []; }
  regions() { return {}; }
  shell() { return ''; }
  layoutChanged(state) { const o = this._size; return !o || o.w !== state.w || o.h !== state.h || o.shape !== state.shape; }
  hostKind() { return 'card'; }       // 85-host answers 'panel' or 'wall' for grafit-card
  demoId(sw) { return sw.house; }     // grafit-card answers 'v1' for `demo: true` (contracts section 17, item 6)
  railModel() { return null; }        // the rail under a key event; the sheet module answers it
  started() {}
  stopped() {}

  // ----- services for subclasses -----
  get lng() { return lang(this._hass, this._cfg); }
  get size() { return this._size || sizeOf({ screen: this._screenNow(), host: this.hostKind() }); }
  t(key, vars) { return t(key, vars, this.lng); }
  plural(key, n, vars) { return plural(key, n, vars, this.lng); }

  // the plan, from the shared store; recomputed when the config or a registry object changes (never per state change)
  get plan() { this._replan(this._hass); return this._plan || null; }
  _replan(h) {
    const cfg = this._cfg;
    if (!h || !cfg) return;
    if (this._planDirty === false && this._pCfg === cfg && this._pEnt === h.entities && this._pDev === h.devices && this._pAr === h.areas && this._pFl === h.floors) return;
    Object.assign(this, { _planDirty: false, _pCfg: cfg, _pEnt: h.entities, _pDev: h.devices, _pAr: h.areas, _pFl: h.floors });
    this._plan = Shared.plan(h, planCfgOf(cfg));
  }

  get ctx() {
    if (this._ctx) return this._ctx;
    const hass = this._hass, cfg = this._cfg, plan = this.plan, lng = lang(hass, cfg), now = new Date();
    const phase = basePhase(plan, cfg, hass && hass.states, now, this._pvPhase), screen = this._screenNow(), host = this.hostKind();
    const size = this.size, tt = (k, v) => t(k, v, lng), pp = (k, n, v) => plural(k, n, v, lng);
    const persons = (plan && plan.home && plan.home.persons) || [];
    const f = typeof fmt === 'function' && typeof localeOf === 'function' ? fmt(localeOf(hass, lng)) : null;
    const dark = !!(hass && hass.themes && hass.themes.darkMode);
    return (this._ctx = {
      hass, cfg, plan, lng, t: tt, plural: pp, fmt: f, now, phase, size, screen, host, demo: !!this._demoKey,
      palette: paletteOf(cfg && cfg.palette, { host: this._mode || host, screen, phase, dark }), // the mount kind, not the sizing kind: a grid card keeps the HA look
      kctx: { hass, plan, lng, t: tt, plural: pp, fmt: f, now, size, waiting: id => !!this._wait[id], confirming: id => this.armed(id),
        failed: id => (this._failed[id] || 0) > Date.now(),
        anyoneHome: !persons.length || persons.some(id => hass.states[id] && hass.states[id].state === 'home') },
    });
  }

  invalidate() {
    if (this._raf || !this._started) return;
    this._raf = requestAnimationFrame(() => { this._raf = null; this.render(); });
  }

  call(domain, service, data) {
    if (this._arr) return Promise.resolve();   // last line of defence: an arranged card never acts on the house
    const gen = this._gen, ids = [].concat((data && data.entity_id) || []);
    ids.forEach(id => { this._wait[id] = Date.now(); this._later(BASE_WAIT_MS, () => { if (this._wait[id]) { delete this._wait[id]; this.invalidate(); } }); });
    this.invalidate();
    return Promise.resolve(this._hass.callService(domain, service, data)).catch(() => {
      if (gen !== this._gen) return;
      ids.forEach(id => { delete this._wait[id]; this._failed[id] = Date.now() + BASE_FAIL_MS; });
      this._later(BASE_FAIL_MS, () => this.invalidate());
      this.invalidate();
    });
  }

  open(model) { if (!this._arr) Sheet.open(this, model); }
  closeSheet() { Sheet.close(this); }

  // confirm tap: the first tap arms the key, the second one on the same key inside 3 s runs
  arm(id, tKey) {
    this._armed = { id, tKey, until: Date.now() + BASE_ARM_MS };
    this._later(BASE_ARM_MS, () => { if (this._armed && this._armed.until <= Date.now()) { this._armed = null; this.invalidate(); } });
    this.invalidate();
  }
  armed(id) { const a = this._armed; return a && a.id === id && a.until > Date.now() ? a.tKey : null; }

  // ----- render pipeline -----
  render() {
    if (!this.screenEl || !this._hass || !this._cfg || this._drag) return;
    const t0 = Date.now(), first = !this._rendered;
    this._ctx = null;
    const ctx = this.ctx;
    this._decorate(ctx);
    const shell = this.shell(ctx);
    if (shell !== this._shell) {
      // the sheet layer outlives a shell change
      const ov = this.screenEl.querySelector('[data-r="ov"]'), ovHtml = this._html.ov;
      this.screenEl.innerHTML = shell + (/data-r="ov"/.test(shell) ? '' : BASE_REGION('ov'));
      this._html = {};
      if (ov) { this.screenEl.querySelector('[data-r="ov"]').replaceWith(ov); this._html.ov = ovHtml; }
      this._shell = shell;
    }
    let painted = false;
    // a render that follows a size change (rotation, column resize) re-lays out what is already there: nothing fades in
    // again and leaving nodes go at once, so no pale keys and no ghost text over the new layout
    const was = MORPH_STILL, still = was || !!this._resized;   // the wall host sets it around its own render (85-host fit)
    this._resized = false;
    MORPH_STILL = still;
    try {
      for (const [k, html] of Object.entries(this.regions(ctx) || {})) {
        if (this._html[k] === html) continue;
        painted = true;
        const el = this.screenEl.querySelector(`[data-r="${k}"]`);
        if (!el) continue;
        morph(el, html, still || this._html[k] === undefined);   // a region's first HTML mounts quietly (no key animation, spec 10.4)
        this._html[k] = html;
      }
    } finally { MORPH_STILL = was; }
    this._rendered = true;
    if (typeof batteryFollow === 'function') batteryFollow(this);
    if (typeof peopleFollow === 'function') peopleFollow(this);
    if (painted) fitWords(this.screenEl);
    // a render that moves a lifted key (lines above its row changed) re-measures the lift now, so the key stays under the pointer in this very
    // frame and not only after the container's next layout or the next pointer move
    if (painted && this._arr && typeof reorderRelayout === 'function') reorderRelayout();
    if (first && Date.now() - t0 > 50) { this._slow = true; this._decorate(ctx); }
  }

  // attributes of .screen that follow the context; every write is skipped when nothing changed
  _decorate(ctx) {
    const el = this.screenEl, s = this._size;
    if (!s || s.screen !== ctx.screen || s.host !== ctx.host) this._lay({ w: s ? s.contentW : el.clientWidth, h: s && s.contentH ? s.contentH : el.clientHeight });
    const set = (k, v) => { if (el.getAttribute(k) !== v) el.setAttribute(k, v); };
    // the card element is the one surface in sections and masonry (theme.css); a Host-mounted grafit-card keeps its own, and so does a v1
    // card (its canvas paints it). The plan Home in card mode is its own host element: it takes the surface like every other Grafit card.
    if (!this.host || (this.host === this && ctx.cfg.auto !== false)) {
      // only a palette whose --bg is the HA card colour in this profile shares that surface: phases evening and night, and a
      // day palette on a dark profile (or dark on a light one), draw their own --bg on the .screen instead
      const dark = !!(ctx.hass.themes && ctx.hass.themes.darkMode), pal = ctx.palette;
      const own = pal === 'ha' || pal === 'grafit-eink' || (pal === 'grafit-day' && !dark) || (pal === 'grafit-dark' && dark);
      // and only when its ink reads on that colour: a loud theme (purple card, dark ink) makes the .screen draw the palette's own --bg
      const sf = ctx.host === 'card' && own && (pal === 'ha' || themeInkReads(pal, (haTokens(this) || {})['--bg'])) ? pal : null;
      if (this.getAttribute('data-surface') !== sf) { if (sf) this.setAttribute('data-surface', sf); else this.removeAttribute('data-surface'); }
    }
    set('lang', ctx.lng);
    set('data-phase', ctx.phase);
    set('data-font', ctx.cfg.font === 'ha' ? 'ha' : 'archivo');
    set('data-motion', baseMotion(ctx.cfg.motion, ctx.screen, this._slow));
    const themes = ctx.hass.themes;
    if (this._palette !== ctx.palette || this._themes !== themes) {
      this._palette = ctx.palette;
      this._themes = themes;
      applyTheme(el, ctx.palette, ctx.palette === 'ha' ? themeTokens('ha', haTokens(this)) : null);
    }
  }

  _screenNow() {
    const want = this._cfg && this._cfg.screen;
    if (!this._screen || this._screen.want !== want) this._screen = { want, id: detectScreen(want) };
    return this._screen.id;
  }

  // true when the size class, shape, screen or host changed in a way layoutChanged cares about
  _lay(box) {
    const st = sizeOf({ w: box.w, h: box.h, screen: this._screenNow(), host: this.hostKind() });
    const changed = this.layoutChanged(st) || !this._size || this._size.screen !== st.screen || this._size.host !== st.host;
    this._size = st;
    applyLayout(this.screenEl, st);
    return changed;
  }

  _mount() {
    if (!this.root) {
      this.root = this.shadowRoot || this.attachShadow({ mode: 'open' });
      Shared.styles(this.root);
      this.screenEl = document.createElement('div');
      this.screenEl.className = 'screen';
      this.root.appendChild(this.screenEl);
      if (!this.style.display) this.style.display = 'block';
    }
    Shared.font();
    this._offs = [];
  }

  _start() {
    if (this._started) return;
    this._started = true;
    this._planDirty = true;
    this._offs.push(Shared.clock((now, minute) => { if (minute) this.invalidate(); }));
    this._watchFor(this._hass);
    this.started(this.ctx);
    this.render();
  }

  // ----- hass -----
  _setHass(h) {
    const old = this._hass;
    this._hass = h;
    this._ctx = null;
    if (!this._connected || !this._cfg) return;
    if (!old || !this._started) { this._start(); return; }
    for (const id in this._wait) if (old.states[id] !== h.states[id]) delete this._wait[id];
    let changed = h.themes !== old.themes || h.locale !== old.locale || h.language !== old.language;
    if (this._watchFor(h)) changed = true;
    if (!changed) for (const id of this._watch) if (old.states[id] !== h.states[id]) { changed = true; break; }
    if (changed) this.invalidate();
  }

  // the watch set follows the config and the plan; true when it was rebuilt
  _watchFor(h) {
    this._replan(h);
    if (this._plan !== this._wPlan) this._ctx = null;   // a cached ctx still holds the old plan
    if (this._wCfg === this._cfg && this._wPlan === this._plan) return false;
    this._wCfg = this._cfg;
    this._wPlan = this._plan;
    const ph = this._plan && this._plan.home && this._plan.home.phases;
    this._watch = new Set([...(this.watch(this.ctx) || []), 'sun.sun', ph && ph.entity, ph && ph.night_entity].filter(Boolean));
    return true;
  }

  // demo on, off or another variant: nothing real may survive the way in, nothing fake the way back
  _demoSwitch(sw, real) {
    this._demoKey = sw ? sw.variant : null;
    this._gen++;
    this._wait = {}; this._failed = {}; this._armed = null;
    this._html = {}; this._shell = null;
    this._wCfg = null; this._planDirty = true; this._ctx = null;
    if (this.screenEl) this.screenEl.innerHTML = '';
    if (this._demo) { this._demo.stop(); this._demo = null; }
    if (sw) {
      this._demo = demoWorld(this.demoId(sw), { user: sw.user });
      this._hass = this._demo.sync(real);
      this._demo.start(h => this._setHass(h));
    } else this._hass = real;
    if (!this._connected || !this._cfg) return;
    if (this._started) { this._watchFor(this._hass); this.invalidate(); } else this._start();
  }

  _later(ms, fn) {
    const id = setTimeout(() => { this._timers.delete(id); fn(); }, ms);
    this._timers.add(id);
  }

  // ----- arrange state (arrange.md section 8.1, plan 4.7) -----
  // On while the Arrange controller runs on this dashboard segment and the card belongs to a Grafit view (`origin`, the normalised `_grafit_origin`);
  // never for an editor or wizard preview. The host attribute data-arr="on" drives the shared CSS; the reorder primitive
  // writes data-arr="lifted" on a host it moves and deletes it on drop, so a watcher puts "on" back.
  _arrSync() {
    const A = typeof Arrange === 'undefined' ? null : Arrange, c = this._cfg;
    const seg = String((typeof location !== 'undefined' && location && location.pathname) || '').split('/')[1] || '';
    const on = !!(A && A.on === true && c && c.origin != null && !this._pv && (A.seg == null || A.seg === seg));
    const was = this._arr;
    if (on && !was) { this._holdOff && this._holdOff(); this._armed = null; }
    this._arr = on;
    // Attributes only change with the state, so a card outside arrange never touches its host element here.
    if (on && !this.hasAttribute('data-arr')) this.setAttribute('data-arr', 'on');
    else if (!on && was && this.getAttribute('data-arr') === 'on') this.removeAttribute('data-arr');
    if (this._started) this.invalidate();
  }

  _arrWatch() {
    this._arrSync();
    if (typeof Arrange !== 'undefined' && typeof Arrange.subscribe === 'function') this._offs.push(Arrange.subscribe(() => this._arrSync()));
    if (typeof MutationObserver === 'function') {
      const mo = new MutationObserver(() => { if (this._arr && !this.hasAttribute('data-arr')) this.setAttribute('data-arr', 'on'); });
      mo.observe(this, { attributes: true, attributeFilter: ['data-arr'] });
      this._offs.push(() => mo.disconnect());
    }
  }

  // ----- events -----
  _onClick(e) {
    if (this._arr) {   // inert: a tab link must not navigate either
      const a = e.target.closest && e.target.closest('a[href]');
      if (a) e.preventDefault();
      return;
    }
    if (this._swallow) { this._swallow = false; return; }   // the click that ends a hold
    const el = e.target.closest && e.target.closest('[data-a]');
    if (!el || (el.dataset.self && e.target !== el)) return;
    // a tab or link is an <a href> so it takes focus and names its target; the card acts on the click itself, so the
    // browser must not follow the href. A modified or middle click keeps its browser meaning and the card ignores it.
    if (el.tagName === 'A' && el.hasAttribute('href')) {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
    }
    const a = el.dataset.a, p = el.dataset.p;
    if (this._armed && !(a === 'key' && p === this._armed.id)) { this._armed = null; this.invalidate(); }   // any other tap disarms
    const fn = this.actions[a];
    if (fn) fn.call(this, p, el);
  }

  _onDown(e) {
    if (this._arr) return;
    const el = e.target.closest && e.target.closest('[data-a="rail"],[data-hold]');
    if (!el) return;
    if (el.dataset.a === 'rail') { railDown(this, e, el); return; }
    if (e.button > 0) return;                  // only the primary button holds
    this._holdOff && this._holdOff();
    const x0 = e.clientX, y0 = e.clientY, id = el.dataset.hold;
    const timer = setTimeout(() => { this._holdOff(); this._swallowClick(); this.actions['key-hold'].call(this, id, el); }, BASE_HOLD_MS);
    const move = m => { if (Math.abs(m.clientX - x0) > 10 || Math.abs(m.clientY - y0) > 10) this._holdOff(); };
    const evs = ['pointerup', 'pointercancel'];
    this.root.addEventListener('pointermove', move);
    evs.forEach(n => this.root.addEventListener(n, () => {
      this._holdOff && this._holdOff();
      if (this._swallow) this._swallowTimer();
    }, { once: true }));
    this._holdOff = () => { clearTimeout(timer); this.root.removeEventListener('pointermove', move); this._holdOff = null; };
  }

  // swallow the click that ends a hold; like v1 it expires 400 ms after the release, so no click needed
  _swallowClick() {
    this._swallow = true;   // the release (pointerup or pointercancel) starts the expiry, a hold is always pressed
  }

  _swallowTimer() {
    clearTimeout(this._swallowId);
    this._swallowId = setTimeout(() => { this._swallow = false; }, 400);
  }

  _onKey(e) {
    if (e.key === 'Escape') { if (Sheet.isOpen()) this.closeSheet(); this._armed = null; return; }
    if (this._arr) return;
    const el = e.target.closest && e.target.closest('[data-a]');
    if (!el) return;
    if (el.dataset.a === 'rail') {
      const m = this.railModel(el.dataset.p, el), v = m && railKey(e, m);
      if (v == null) return;
      e.preventDefault();
      this.call(m.call.domain, m.call.service, { entity_id: m.id, [m.call.field]: v });
      return;
    }
    // a <button> turns Enter and Space into a click by itself; other keys (div, role=button) need it here
    if ((e.key === 'Enter' || e.key === ' ') && !/^(BUTTON|INPUT)$/.test(el.tagName) && !(el.tagName === 'A' && el.hasAttribute('href'))) { e.preventDefault(); el.click(); }
  }

  _onMenu(e) {
    if (this._arr) { e.preventDefault(); return; }   // arranging: a long press lifts a key, no browser menu over it
    const el = e.target.closest && e.target.closest('[data-hold]');
    if (!el) return;
    e.preventDefault();                        // no browser menu on a key, the long press opens the sheet
    if (this._holdOff) { this._holdOff(); this._swallowClick(); this.actions['key-hold'].call(this, el.dataset.hold, el); }
  }
}

// the model of a key as the tap and hold actions need it
function baseKey(owner, id) {
  const ent = owner.plan && owner.plan.entities[id];
  return keyModel(owner.ctx.kctx, id, (ent && ent.cfg) || null);
}

GrafitElement.prototype.actions = {
  key(id) {
    const m = baseKey(this, id);
    if (m.confirm && m.tap && m.tap.type !== 'none') {
      if (this.armed(id) !== m.confirm) { this.arm(id, m.confirm); return; }
      this._armed = null;
    }
    runAction(this, m.tap, id);
  },
  'key-hold'(id) { runAction(this, baseKey(this, id).hold, id); },
  'sheet-close'() { this.closeSheet(); },
  batteries() { if (typeof batteryOpen === 'function') batteryOpen(this); },
  people() { if (typeof peopleOpen === 'function') peopleOpen(this); },
  'sheet-more'(id) { if (!this._arr) moreInfo(this, id); },
  // a path of this Home Assistant, the way its own links navigate
  nav(path) {
    history.pushState(null, '', path);
    window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
  },
  // shortcut: rails and word rows act through pointerdown and their own kind actions, the click only lands here; upgrade if a kind needs the click
  rail() {},
  word() {},
};
