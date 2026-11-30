// ---------- host: where the card mounts and how it fills its box (contracts 13.3, spec 6.4) ----------
// Three hosts, all fluid: card (follows its column, no fixed position), panel (fills the panel view below HA's header),
// wall (fixed overlay over header and sidebar, one per page). Panel and wall take the visual viewport minus the
// safe-area insets at 1:1 (viewportBox). No canvas, no transform, `aspect` is ignored. The wall also owns the exit
// gesture (hold the clock 2 s), dimming and the burn-in drift.
const HOST_EXIT_MS = 2000;      // hold on the clock that opens the way out
const HOST_AWAY_MS = 2 * 60000; // the overlay stays hidden until the page has been idle this long
const HOST_DRIFT_MS = 10 * 60000;
const HOST_DRIFT_PX = 8;        // the wall frame moves inside this margin
const HOST_TICK_MS = 15000;
let overlayOwner = null; // never more than one wall overlay per page

// shortcut: the v1 views read this.canvas (class, caps), so one fixed entry stays and `aspect` never picks another;
// the v1 views go away together with it
const ASPECTS = { '16:10': { key: '16:10', cls: 'a-1610', w: 1280, h: 800, scenes: 3, lights: 4, rows: 3 } };

// 'card' | 'panel' | 'wall'. Preview (editor, picker) is always a card; auto becomes wall on ?grafit-wall or ?kiosk
function displayMode(cfg, card, search = typeof location === 'undefined' ? '' : location.search) {
  if (card.preview) return 'card';
  if (cfg.display === 'wall' || cfg.display === 'card' || cfg.display === 'panel') return cfg.display;
  const q = new URLSearchParams(search || '');
  if (q.has('grafit-wall') || q.has('kiosk')) return 'wall';
  return card.layout === 'panel' ? 'panel' : 'card';
}

// true when a presence sensor of the wall's own room reports someone there
function hostPresent(hass, plan, areaId) {
  const room = plan && plan.rooms && areaId ? plan.rooms[areaId] : null;
  return !!room && room.presence.some(id => { const s = hass && hass.states && hass.states[id]; return !!s && s.state === 'on'; });
}

// the drift offset for step n: a slow walk inside 0..HOST_DRIFT_PX on both axes, never the same two steps in a row
function hostDrift(n) { return [(n * 5) % (HOST_DRIFT_PX + 1), (n * 7 + 3) % (HOST_DRIFT_PX + 1)]; }

// the frame box (px) of a wall or panel host from the viewport box; wall: the box moved by the drift inside a margin
function hostFrame(mode, box, drift, top) {
  if (mode === 'wall') return { left: box.x + drift[0], top: box.y + drift[1], width: Math.max(0, box.w - HOST_DRIFT_PX), height: Math.max(0, box.h - HOST_DRIFT_PX) };
  // panel: the host ends at the bottom edge of the viewport, the bottom inset stays inside it as background
  return { left: 0, top: 0, width: null, height: Math.max(0, box.y + box.h + box.insets.bottom - top) };
}

const Host = {
  // v1 views read this.canvas in v1; the aspect never changes it
  canvasSize() { return ASPECTS['16:10']; },

  // 'card' | 'panel' | 'wall' for the data-host attribute and sizeOf. A card in the sections grid with numeric rows has a box of
  // known height (spec 6.6): it fits that box by rank like a panel does, so it answers 'panel' for the sizing.
  hostKind() {
    const m = this._mode || displayMode(cfgOf(this), this);
    return m === 'card' && this.hostFixed() ? 'panel' : m;
  },

  // numeric rows: the rank fit (homeSettle) cannot go below its must blocks, so what still ends below or right of the box after
  // it goes, the furthest text first, together with the box around it once that holds no visible text: nothing is cut in half.
  // shortcut: one layout per step (at most 40), upgrade by dropping whole blocks in homeFit and wrapping the date.
  hostPrune() {
    // the media card is no Host mount: its screen is the box that clips (.v-media), the Home card's .home is
    const el = this.screenEl, media = !!el && el.classList.contains('v-media'), home = el && (media ? el : el.querySelector('.home'));
    if (el) el.querySelectorAll('.pruned').forEach(n => n.classList.remove('pruned'));
    if (!home || !(media || this._mode === 'card') || !this.hostFixed()) return;
    const box = home.getBoundingClientRect();   // .home clips its content
    // the box of the text itself: a line can run out of a block whose own box still fits
    // a button or link counts with its whole box: a touch target cut in half is no target
    const over = n => {
      const g = document.createRange(); g.selectNodeContents(n);
      const r = g.getBoundingClientRect(), t = n.closest('button, a, [data-a]'), e = t && home.contains(t) ? t.getBoundingClientRect() : r;
      return Math.max(r.bottom - box.bottom, r.right - box.right, e.bottom - box.bottom, e.right - box.right) - 1;
    };
    const leaves = [...home.querySelectorAll('*')].filter(n => [...n.childNodes].some(c => c.nodeType === 3 && c.nodeValue.trim()));
    const seen = n => !n.closest('.pruned') && n.getClientRects().length > 0;
    for (let i = 0; i < 40; i++) {
      let cut = null, most = 0;
      for (const n of leaves) { if (!seen(n)) continue; const o = over(n); if (o > most) { cut = n; most = o; } }
      if (!cut) return;
      let unit = cut;
      while (unit.parentElement && unit.parentElement !== home && !unit.parentElement.hasAttribute('data-r')
        && !leaves.some(n => n !== cut && unit.parentElement.contains(n) && seen(n) && !unit.contains(n))) unit = unit.parentElement;
      unit.classList.add('pruned');
    }
  },

  // numeric rows: from the grid options of the config (what HA writes when the card is resized), else from getGridOptions
  hostFixed() {
    if (this.preview) return false;
    const rows = n => Number.isFinite(n) && n > 0;
    const g = this._gridOptions;
    if (g && g.rows !== undefined) return rows(Number(g.rows));
    return typeof this.getGridOptions === 'function' && rows(Number((this.getGridOptions() || {}).rows));
  },

  mountHost() {
    if (typeof Shared === 'undefined') injectFont(); else Shared.font();
    const want = displayMode(cfgOf(this), this);
    this._want = want;
    this._mode = want === 'wall' && overlayOwner && overlayOwner !== this ? 'card' : want;
    this.canvas = this.canvasSize();
    let shadow;
    if (this._mode === 'wall') {
      overlayOwner = this;
      this.host = document.createElement('div');
      this.host.style.cssText = 'position:fixed;top:0;right:0;bottom:0;left:0;z-index:10000;overflow:hidden;background:#FFFFFF;transition:background-color 1.4s ease';
      shadow = this.host.attachShadow({ mode: 'open' });
      document.body.appendChild(this.host);
    } else {
      this.host = this;
      shadow = this.shadowRoot || this.attachShadow({ mode: 'open' });
      this.style.cssText = 'display:block;position:relative;overflow:hidden;width:100%;background:#FFFFFF;transition:background-color 1.4s ease';
    }
    // a card host has no height to share out: the agenda keeps its content height (its flex-basis 0 would collapse it to nothing)
    shadow.innerHTML = `<style>${CSS_TEXT}:host{display:block}.rg{display:contents}` +
      `.screen[data-host=card] .home .agenda,.screen[data-host=card] .home .agenda>.rows{flex:none}` +
      // the glyph box of the clock digits is taller than the .8 line box: keep it inside the clip
      `.home .digits{margin-top:calc(var(--clock,80px) * .15)}` +
      // a card with numeric rows is sized like a panel but still looks like a card of the grid
      `.pruned{display:none!important}` +
      `.frame[data-fixed] .screen{border-radius:var(--ha-card-border-radius,12px);border:var(--ha-card-border-width,0px) solid var(--ha-card-border-color,transparent)}</style>` +
      `<div class="frame" data-host="${this._mode}" lang="${lang(this._hass, cfgOf(this))}"><div class="screen" data-host="${this._mode}"></div></div>`;
    this.root = shadow;
    this.frame = shadow.querySelector('.frame');
    if (this._mode === 'card' && this.hostFixed()) { this.frame.setAttribute('data-fixed', ''); this.style.height = '100%'; }
    this.screenEl = shadow.querySelector('.screen');
    this._hostOffs = [];
    if (!shadow._wired) {
      shadow._wired = true; // the inline shadow root outlives a remount, so its listeners are added once
      shadow.addEventListener('click', e => this.onClick(e));
      // a picture that is missing keeps the empty look instead of a broken image
      shadow.addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.style.visibility = 'hidden'; }, true);
      shadow.addEventListener('pointerdown', e => {
        this._lastTouch = Date.now();
        this.hostWake();
        this.hostExitDown(e);
        this.holdDown(e); // the 500 ms hold on a [data-hold] key
        const s = e.target.closest('[data-slider]');
        if (s) { e.preventDefault(); this.sliderDown(e, s); }
      });
      shadow.addEventListener('keydown', e => { const s = e.target.closest && e.target.closest('[data-slider]'); if (s) this.sliderKey(e, s); });
    }
    if (this._mode !== 'wall' && typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => { this.fit(); if (this.placeUnderline) this.placeUnderline(); });
      this._ro.observe(this);
    }
    if (this._mode !== 'card') this.hostWatch();
    this.fit();
  },

  // the visual viewport moves with the URL bar and the keyboard: refit on each of its events
  hostWatch() {
    const refit = () => this.fit();
    const on = (target, types) => { if (target) types.forEach(t => { target.addEventListener(t, refit); this._hostOffs.push(() => target.removeEventListener(t, refit)); }); };
    // the visual viewport fires for every window resize and rotation too: listening to both would fit (and lay out) twice per event
    if (window.visualViewport) on(window.visualViewport, ['resize', 'scroll']);
    else on(window, ['resize', 'orientationchange']);
    if (this._mode !== 'wall') return;
    this._lastActive = Date.now();
    this._driftStep = 0;
    this._driftAt = Date.now();
    const id = setInterval(() => this.hostTick(Date.now()), HOST_TICK_MS);
    this._hostOffs.push(() => clearInterval(id));
  },

  unmountHost() {
    if (this._ro) { this._ro.disconnect(); this._ro = null; }
    this.hostExitCancel();
    (this._hostOffs || []).splice(0).forEach(f => f());
    if (this._mode === 'wall') { this.host.remove(); if (overlayOwner === this) overlayOwner = null; }
    else if (this.shadowRoot) { this.shadowRoot.innerHTML = ''; this.style.cssText = ''; }
    this.host = this.root = this.frame = this.screenEl = null;
    this._mode = null;
    this._away = this._dimmed = false;
    this._drift = null;
    this._html = {};
    this._shellKey = null;
    // the next .screen is new: _decorate applies the palette and the view classes (v-wetter, ...) to it again
    this._palette = this._themes = this._cls = null;
  },

  // mode changed: mount again and draw everything from scratch
  remount() {
    if (!this._connected) return;
    this.unmountHost();
    this.mountHost();
    if (this._hass) this.render();
  },

  // window resized: only a changed display mode mounts again, the rest is the fit
  onResize() {
    if (!this.frame) return;
    if (displayMode(cfgOf(this), this) !== this._want) this.remount();
    else { this.fit(); if (this.placeUnderline) this.placeUnderline(); }
  },

  // the viewport box: visual viewport minus the safe-area insets (viewportBox, spec 6.4)
  hostBox() { return viewportBox(this.root); },

  // sizes the frame at 1:1 CSS px. card: nothing to do, it follows its column
  fit() {
    if (!this.frame || this._mode === 'card') return;
    const box = this.hostBox();
    const f = hostFrame(this._mode, box, this._drift || [0, 0], this._mode === 'panel' ? this.getBoundingClientRect().top : 0);
    const st = this.frame.style;
    if (this._mode === 'wall') {
      st.left = `${f.left}px`; st.top = `${f.top}px`; st.width = `${f.width}px`; st.height = `${f.height}px`;
      // the screen fills the frame, so its size class is known now: the new attributes and the render land in the same
      // layout pass as the frame box (one layout per rotation), not in a second pass after the ResizeObserver
      // the size is the screen's content box, as the ResizeObserver reports it (the screen pads 32 px at the sides; a theme may add a border): a size that differs
      // by the padding reads as a change in the observer pass and draws the content-width layouts (the night ruler) a second time.
      // shortcut: the padding is read once per mount (a read after the frame write would cost a layout), upgrade if a screen state changes it
      if (this.screenEl && !this._pad) { const c = getComputedStyle(this.screenEl), n = k => parseFloat(c[k]) || 0; this._pad = [n('paddingLeft') + n('paddingRight') + n('borderLeftWidth') + n('borderRightWidth'), n('paddingTop') + n('paddingBottom') + n('borderTopWidth') + n('borderBottomWidth')]; }
      if (this._lay && this.screenEl && this._lay({ w: f.width - this._pad[0], h: f.height - this._pad[1] }) && this._started) {
        MORPH_STILL = true;
        try { this.render(); } finally { MORPH_STILL = false; }
      }
      return;
    }
    this.style.height = `${f.height}px`;
    st.paddingLeft = `${box.insets.left}px`; st.paddingRight = `${box.insets.right}px`; st.paddingBottom = `${box.insets.bottom}px`;
  },

  // ----- wall only: dimming, drift, exit -----
  hostTick(now) {
    if (this._mode !== 'wall') return;
    if (this._away) { if (now - this._lastActive > HOST_AWAY_MS) this.hostBack(); return; }
    if (now - this._driftAt >= HOST_DRIFT_MS) {
      this._driftAt = now;
      this._drift = hostDrift(++this._driftStep);
      this.fit();
    }
    // shortcut: only an owner with a plan (the GrafitElement card) dims, so a v1 wall keeps the brightness of its tablet app; drop the check with the v1 views
    // the card config has no dim_after yet (it is strategy level, spec 6.7): an optional cfg.dim_after wins over the default
    const cfg = cfgOf(this), mins = typeof cfg.dim_after === 'number' ? cfg.dim_after : DEFAULTS.dim_after;
    if (!('plan' in this) || !(mins > 0)) return;
    const plan = this.plan;
    if (hostPresent(this._hass, plan, plan && plan.home && plan.home.wallArea)) this._lastActive = now;
    this.hostDim(now - this._lastActive > mins * 60000);
  },

  hostDim(on) {
    if (this._dimmed === on || !this.frame) return;
    this._dimmed = on;
    let layer = this.frame.querySelector('.hostdim');
    if (!layer) { layer = document.createElement('div'); layer.className = 'hostdim'; this.frame.appendChild(layer); }
    layer.toggleAttribute('data-on', on);
  },

  // a touch or key wakes the wall from dimming and counts as activity
  hostWake() {
    this._lastActive = Date.now();
    if (this._dimmed) this.hostDim(false);
  },

  hostExitDown(e) {
    this.hostExitCancel();
    if (this._mode !== 'wall' || e.button > 0 || !e.target.closest || !e.target.closest('.clock')) return;
    this._exitTimer = setTimeout(() => { this._exitTimer = null; this.hostExitAsk(); }, HOST_EXIT_MS);
    const stop = () => this.hostExitCancel();
    for (const t of ['pointerup', 'pointercancel']) { this.root.addEventListener(t, stop, { once: true }); }
  },
  hostExitCancel() { if (this._exitTimer) { clearTimeout(this._exitTimer); this._exitTimer = null; } },

  // the exit sheet: leave hides the overlay until the page is idle for HOST_AWAY_MS, stay closes it
  hostExitAsk() {
    if (!this.frame || this.frame.querySelector('.hostexit')) return;
    const lng = lang(this._hass, cfgOf(this));
    const el = document.createElement('div');
    el.className = 'hostexit';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.innerHTML = `<button type="button" data-host-a="leave">${esc(t('host.exit', undefined, lng))}</button>` +
      `<button type="button" data-host-a="stay">${esc(t('host.stay', undefined, lng))}</button>`;
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-host-a]');
      if (!b) return;
      el.remove();
      if (b.dataset.hostA === 'leave') this.hostAway();
    });
    el.addEventListener('keydown', e => { if (e.key === 'Escape') el.remove(); });
    this.frame.appendChild(el);
    el.firstElementChild.focus();
  },

  hostAway() {
    this._away = true;
    this._lastActive = Date.now();
    this.host.style.display = 'none';
    // idle is any input anywhere on the page, so the tick can bring the wall back
    const wake = () => { this._lastActive = Date.now(); };
    const types = ['pointerdown', 'keydown'];
    types.forEach(t => window.addEventListener(t, wake, true));
    this._hostOffs.push(this._awayOff = () => types.forEach(t => window.removeEventListener(t, wake, true)));
  },

  hostBack() {
    this._away = false;
    if (this._awayOff) { this._awayOff(); this._awayOff = null; }
    this._lastActive = Date.now();
    this.host.style.display = '';
    this.fit();
  },
};

function injectFont() {
  if (document.getElementById('grafit-font')) return;
  const s = document.createElement('style');
  s.id = 'grafit-font';
  const face = (data, range) => `@font-face{font-family:"Archivo";font-style:normal;font-weight:100 900;font-stretch:75% 125%;font-display:block;` +
    `src:url(${data}) format("woff2");unicode-range:${range}}`;
  s.textContent = face(FONT_EXT_DATA, 'U+0100-017F') +
    face(FONT_DATA, 'U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+02C6,U+02DC,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2039-203A,U+20AC,U+2122,U+2191,U+2193,U+2212');
  document.head.appendChild(s);
}
