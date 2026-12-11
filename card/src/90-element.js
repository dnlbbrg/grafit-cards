// ---------- the element: grafit-card on GrafitElement (contracts section 13.4) ----------
// Views are mixins on the prototype (Data, HomeView, WeatherView, MediaView, NightView) plus the host mixin (85-host).
// Two modes, decided by the normalised config of the card (cfgOf): auto false (any v1 entity key, D14) draws v1's blocks
// from the v1 config with the v1 tab line; auto true draws Home from the household plan, one view per card, and on the
// wall the plan's tab line.
// Needs at call time: GrafitElement, BASE_REGION, Shared, cfgOf, entityIdsOf, normalizeConfig, planCfgOf, phaseOf, paletteOf,
// THEME_VALUES, displayMode and every view mixin.
const IDLE_MS = 3 * 60000;
const CARD_PHASE_V1 = { morning: 'morgen', day: 'tag', evening: 'abend', night: 'nacht' }; // the v1 views read these ids
// view ids inside the card: v1 'jetzt' is the legacy Home, 'home' the plan Home; the config names (spec 7.3) map to them
const CARD_VIEW = { now: 'home', rooms: 'home', house: 'home', media: 'musik', weather: 'wetter', energy: 'energy' };
// plan view path (strategy view id) to the view of the card, for the wall tab line
const CARD_PATH = { home: 'home', media: 'musik', weather: 'wetter', energy: 'energy' };
// config `parts` (spec 7.3) to the Home regions they show
const CARD_PART_REGIONS = { masthead: ['masthead'], attention: ['attn'], lead: ['lead'], keys: ['keys', 'also'], now: ['on'], energy: ['foot'] };

// the regions of a v1 view and of the one-region views, head first when the view has one
function cardShell(key, head, wtLabel) {
  const h = head ? BASE_REGION('head') : '', R = BASE_REGION;
  switch (key) {
    case 'jetzt': return `${h}<main class="main">${R('clock')}${R('agenda')}${R('scenes')}</main>${R('controls')}${R('energy')}`;
    case 'nacht': return `${h}<main class="main">${R('clock')}${R('tmr')}${R('hs')}</main>${R('day')}`;
    case 'wetter': return `${h}<main class="wt" tabindex="0" role="region" aria-label="${esc(wtLabel)}">${R('now')}${R('day24')}${R('notes')}${R('week')}</main>`;
    default: return `${h}${R('main')}`;   // musik, energy
  }
}

// every entity id the plan puts on the Home card (spec guard 11: what is shown is watched)
function cardPlanIds(plan) {
  const h = plan.home, e = h.energy, ids = Object.keys(plan.entities), reads = r => (r && r.entity ? [r.entity] : []);
  ids.push(h.weather, ...h.outdoor.flatMap(reads), ...reads(h.indoor), ...h.calendars.map(c => c.entity), h.holiday, ...h.media.players,
    ...h.persons, ...h.keys.map(k => k.entity), h.night.scene, ...h.night.checks);
  if (e) ids.push(e.home, e.grid, e.solarTotal, e.battery, e.soc, ...e.solar.map(s => s.id), ...e.batteries.map(b => b.id), ...e.consumers);
  return ids.filter(Boolean);
}

class GrafitCard extends GrafitElement {
  static normalize(raw) { return normalizeConfig(raw); }
  // min_rows: below three rows (184 px) not even the masthead fits; the grid then refuses a smaller card (spec 6.6)
  static get GRID() { return { columns: 12, min_columns: 6, max_columns: 12, rows: 'auto', min_rows: 3 }; }
  // stable estimate from the plan, never from rendering (spec 6.6), in units of 50 px as masonry reads it. Heights of the
  // Home blocks in a card column about 380 px wide, measured on the demo households (guard 10): masthead and date 79, the
  // weather line 57, the people line 30, agenda 120, keys 167 for the first row and 105 for each further one (three per row, at
  // most three rows, only the keys the day phase shows), "Jetzt an" 15 plus 60 per line (one line per two rooms with keys, at
  // most four), the "also" line 48, energy 88, and 13.5 between two blocks. The plan knows no states, so the attention line
  // and the wrapping of key names stay a guess: seven of the nine demo households land within one unit. The legacy card draws
  // v1's blocks one under the other, about 1950 px at that width.
  // shortcut: the constants are fitted to the demo households, upgrade when a live household shows a bias.
  static cardSize(plan, cfg) {
    if (!cfg || cfg.auto === false) return 39;
    if (cfg.view === 'media') return 4;
    if (cfg.view === 'weather') return 8;
    if (cfg.view === 'energy') return 2;
    const h = plan && plan.home;
    if (!h) return 4;
    const rooms = plan.roomOrder.filter(id => plan.rooms[id].keys.length).length;
    const keyRows = Math.min(3, Math.ceil(h.keys.filter(k => !k.phases || !k.phases.length || k.phases.includes('day')).length / 3));
    const blocks = [79 + (h.weather ? 57 : 0) + (h.persons.length ? 30 : 0), h.calendars.length ? 120 : 0, keyRows ? 167 + (keyRows - 1) * 105 : 0,
      plan.roomOrder.length ? 15 + Math.min(HOME_ON_ROWS, Math.max(1, Math.ceil(rooms / 2))) * 60 : 0, h.calendars.length && rooms > HOME_ON_ROWS ? 48 : 0, h.energy ? 88 : 0]
      .filter(x => x > 0);
    return Math.max(4, Math.ceil((blocks.reduce((a, b) => a + b, 0) + blocks.length * 13.5) / 50));
  }

  // the masonry height, from the plan and the config of the world on show (a v1 demo is a legacy card), never from states or rendering (spec 6.6)
  // HA asks again after the card rendered (masonry re-layout): the height it has now, the estimate before. Nothing is cached,
  // so a Home that grows later (a calendar loads, attention lines appear) moves the masonry placement with it.
  getCardSize() {
    const est = this.constructor.cardSize(this.plan, cfgOf(this));
    if (this._want !== 'card' || !this.screenEl || !this.screenEl.childElementCount) return est;
    const h = this.offsetHeight;
    return h > 0 ? Math.max(4, Math.ceil(h / 50)) : est;
  }

  constructor() {
    super();
    this.view = null;               // the view on show; null until the first render picks the configured one
    this.cal = {};
    this.fc = null;
    this._lastTouch = Date.now();
    this._cfg = normalizeConfig({});
    this.canvas = ASPECTS['16:10']; // the v1 views read it; `aspect` never changes it (85-host)
  }

  // ----- config and display mode -----
  setConfig(raw) {
    this._gridOptions = raw && raw.grid_options;   // before the base renders: numeric rows decide the host kind
    this._config = raw;                            // the raw config: the setup wizard reads its markers (_grafit_setup, _grafit_preview)
    super.setConfig(raw);
    this.view = null;
    if (this._demoKey) this._pinCfg();
    if (this._connected && this.frame && displayMode(cfgOf(this), this) !== this._want) this.remount();
  }

  // hui-card sets preview and layout: a change that flips the display mode mounts again
  _setProp(k, v) {
    if (this[k] === v) return;
    super._setProp(k, v);
    if (this._connected && this.frame && displayMode(cfgOf(this), this) !== this._want) this.remount();
  }

  // `demo: true` is v1's demo household on this card, every other value a house of the demo world (contracts 17, item 6)
  demoId(sw) {
    const id = sw.house === 'flat' && !(this._cfg && this._cfg.demo === 'flat') ? 'v1' : sw.house;
    this._v1World = id === 'v1';
    this._pinCfg();
    return id;
  }
  // cfgOf swaps in DEMO_CONFIG while a demo is on; that is right for the v1 world only, a house is drawn from the card's own config
  _pinCfg() {
    if (this._v1World) { this._demoCfg = null; return; }
    this._demoCfg = this._cfg;
    this._demoCfgFor = this._demoPatch;
  }

  _demoSwitch(sw, real) {
    this._unsubWeather();
    if (this._dragAbort) this._dragAbort();
    this._drag = false;
    Object.assign(this, { fc: null, cal: {}, calAt: 0, _calSig: null, _overlay: null, _toast: null, _pending: null, _hy: null,
      _wtFocus: null, _lastStation: undefined });
    super._demoSwitch(sw, real);
  }

  // the base builds the context; a legacy card keeps v1's phase rule (times and entities of the v1 config, not the plan's sun)
  get ctx() {
    if (this._ctx) return this._ctx;
    const c = super.ctx, cfg = cfgOf(this);
    if (cfg && cfg.auto === false && c.hass) {
      const p = phaseId(phaseOf(cfg, c.hass.states, c.now));
      if (p && p !== c.phase) {
        c.phase = p;
        c.palette = paletteOf(c.cfg && c.cfg.palette, { host: this._mode || c.host, screen: c.screen, phase: p, dark: !!(c.hass.themes && c.hass.themes.darkMode) });
      }
    }
    return c;
  }

  // ----- mount: the host mixin owns the root, the base owns the rest -----
  _mount() {
    this._offs = [];
    this.mountHost();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    if (this._tvOff) { this._tvOff(); this._tvOff = null; }
    if (this.root) this.unmountHost();
    this._shell = null;
    this._rendered = false;
    this._size = null;
  }

  remount() {
    if (!this._connected) return;
    this.disconnectedCallback();
    this.connectedCallback();
  }

  started() {
    this._sync();
    this._offs.push(Shared.clock(now => this._second(now)));
    // Fully tells the page when the screen comes on (the WebView is not paused while it is off)
    const wake = () => this.wakeScreen();
    window.addEventListener('grafit-wake', wake);
    this._offs.push(() => window.removeEventListener('grafit-wake', wake));
    try { if (window.fully && fully.bind) fully.bind('screenOn', "window.dispatchEvent(new Event('grafit-wake'))"); } catch (e) { /* not in Fully */ }
  }
  stopped() {
    this._unsubWeather();
    this._calSig = null;
  }

  // once a second: the clock of the page (14-shared) drives it, so a hidden tab costs nothing
  _second(now) {
    const day = now.getDate();
    this._sec = (this._sec || 0) + 1;
    if (this._day !== day) { if (this._day != null) this.fetchCalendars(); this._day = day; }
    if (this._sec % 600 === 0) this.fetchCalendars();   // a failed morning fetch must not cancel the day
    if (this._key === 'musik') this.tickMusik();
    const t = Date.now();
    if (this.view !== this._baseView() && t - this._lastTouch > IDLE_MS && !this._overlay && !Sheet.isOpen()) { this.view = null; this.invalidate(); }
    if (this._nightAwake && this.nightRests()) this.invalidate();   // idle: back to the night view
    if (this._toast && t > this._toast.until) { this._toast = null; this.invalidate(); }
    if (this._pending && t - this._pending.t > MEDIA_PENDING_MS) { this._pending = null; this.invalidate(); }
    for (const id in this._wait) if (t - this._wait[id] > BASE_WAIT_MS) { delete this._wait[id]; this.invalidate(); }
  }

  // ----- data: calendars and forecast through the shared store -----
  // the sources follow the plan (auto) or the v1 config; fetched again only when the list changes
  _calendars() {
    const cfg = cfgOf(this), plan = this.plan;
    if (cfg.auto === false || !plan) {
      const list = cfg.calendars.map(c => ({ id: c.id, mark: c.mark, name: this.nameOf(c.id, c.name), waste: c.waste }));
      // the holiday calendar is fetched with the others but never listed (event.holiday, see dayEvents)
      if (cfg.holidayCal && !list.some(c => c.id === cfg.holidayCal)) list.push({ id: cfg.holidayCal, mark: 'outline', name: '', holiday: true });
      return list;
    }
    const list = plan.home.calendars.map(c => ({ id: c.entity, mark: c.mark, name: this.nameOf(c.entity, c.name), waste: c.waste }));
    if (plan.home.holiday && !list.some(c => c.id === plan.home.holiday)) list.push({ id: plan.home.holiday, mark: 'outline', name: '', holiday: true });
    return list;
  }
  _weatherId() {
    const cfg = cfgOf(this), plan = this.plan;
    return cfg.auto === false || !plan ? cfg.weather : plan.home.weather;
  }
  _sync() {
    if (!this._hass) return;
    const sig = JSON.stringify(this._calendars().map(c => [c.id, c.mark, c.waste, !!c.holiday]));
    if (sig !== this._calSig) { this._calSig = sig; this.fetchCalendars(); }
    const wid = this._weatherId() || null;
    if (wid !== this._wxFor) { this._unsubWeather(); this.subscribeWeather(); }
  }
  _unsubWeather() {
    (this._wxUnsub || []).forEach(f => { try { f(); } catch (e) { /* gone with the connection */ } });
    this._wxUnsub = null;
    this._wxFor = null;
  }

  // ----- the view on show -----
  _baseView() { return CARD_VIEW[cfgOf(this).view] === 'home' && cfgOf(this).auto === false ? 'jetzt' : CARD_VIEW[cfgOf(this).view] || 'home'; }
  _viewOk(v) {
    const cfg = cfgOf(this), plan = this.plan;
    if (cfg.auto === false) return v === 'jetzt' || (v === 'musik' && sectionsOf(cfg).music) || (v === 'wetter' && sectionsOf(cfg).wetter);
    if (!plan) return v === 'home';
    return v === 'home' || (v === 'musik' && plan.home.media.players.length > 0) || (v === 'wetter' && !!plan.home.weather)
      || (v === 'energy' && !!this.homeEnergy());
  }
  // { key, legacy }: the key of the shell. A tab whose section is gone (config changed, demo off) falls back to the base view
  _vw(ctx) {
    if (ctx._vw) return ctx._vw;
    const legacy = cfgOf(this).auto === false;
    if (!this.view || !this._viewOk(this.view)) this.view = this._viewOk(this._baseView()) ? this._baseView() : legacy ? 'jetzt' : 'home';
    const key = this.nightRests() ? 'nacht' : this.view;
    this._key = key;
    return (ctx._vw = { key, legacy });
  }
  // night view on a wall: the night rests until a tap on free space, the full controls come back after IDLE_MS
  nightRests(now = Date.now()) {
    if (this._nightAwake && now - this._lastTouch > IDLE_MS && !this._overlay) this._nightAwake = false;
    const legacy = cfgOf(this).auto === false;
    return (this.view === 'jetzt' || this.view === 'home') && (legacy || this.hostKind() === 'wall') && this.phase() === 'nacht' && !this._nightAwake;
  }
  phase() { return CARD_PHASE_V1[this.ctx.phase] || 'tag'; }

  // ----- hooks of the base -----
  watch(ctx) {
    const cfg = cfgOf(this), ids = entityIdsOf(cfg);
    if (cfg.auto !== false && ctx.plan) ids.push(...cardPlanIds(ctx.plan));
    return ids;
  }

  shell(ctx) {
    const { key, legacy } = this._vw(ctx);
    const body = key === 'home' ? this.homeShell() : cardShell(key, legacy || (ctx.host === 'wall' && key !== 'home') || key === 'nacht', this.t('nav.weather'));
    return body + BASE_REGION('dlg') + BASE_REGION('toast');
  }

  regions(ctx) {
    const { key, legacy } = this._vw(ctx), wall = ctx.host === 'wall';
    let r;
    if (legacy) {
      const head = this.header(key === 'nacht' ? 'jetzt' : key);
      r = { head, ...(key === 'nacht' ? this.viewNacht() : key === 'musik' ? this.viewMusik() : key === 'wetter' ? this.viewWetter() : this.viewJetzt(this.phase())) };
    } else if (key === 'home') {
      r = this._homeRegions(ctx);
    } else {
      const head = key === 'nacht' ? this.homeHead(ctx) : wall ? this.header(key) : null;
      r = key === 'nacht' ? { head, ...this.viewNacht() } : key === 'musik' ? { main: this.viewMusik().main }
        : key === 'wetter' ? this.viewWetter() : { main: this.energyBlock() };
      if (head != null && key !== 'nacht') r.head = head;
    }
    r.dlg = this.overlayHtml();
    r.toast = this.toastHtml();
    return r;
  }

  // Home from the plan; `parts` picks regions, and at night an inline card says the night summary in the lead slot (spec 4.4)
  _homeRegions(ctx) {
    const r = this.homeRegions(ctx), parts = ctx.cfg.parts;
    if (ctx.phase === 'night' && ctx.host === 'card' && ctx.plan) {
      const s = this.nightSummary(ctx.now);
      r.lead = s ? `<p class="mast" data-k="night-summary">${esc(s)}</p>` : '';
    }
    // the card picker's tile: the masthead and the first two events (a tall preview pushed the other cards off a phone screen)
    if (keyInPicker(this, ['hui-card-picker'])) {
      const keep = new Set(['head', 'masthead', 'lead']);
      for (const k of Object.keys(r)) if (!keep.has(k)) r[k] = '';
      if (r.lead) r.lead = this.homeLead(ctx, 1);
    } else if (parts) {
      const keep = new Set(['head', ...parts.flatMap(p => CARD_PART_REGIONS[p] || [])]);
      for (const k of Object.keys(r)) if (!keep.has(k)) r[k] = '';
    }
    return r;
  }

  // attributes and classes of .screen: the base writes lang, phase, motion and theme; the v1 classes the legacy CSS selects on follow here
  _decorate(ctx) {
    super._decorate(ctx);
    const { key, legacy } = this._vw(ctx), cfg = cfgOf(this), el = this.screenEl;
    const ph = legacy ? this.phase() : CARD_PHASE_V1[ctx.phase], dark = ph === 'nacht', warm = ph === 'abend';
    if (this._ph && this._ph !== ph) { this._phasing = Date.now() + 1600; this._later(1700, () => this.invalidate()); }
    this._ph = ph;
    const want = [`v-${key}`];
    if (!legacy && key === 'musik') want.push('v-media');
    if (legacy) {
      const sec = sectionsOf(cfg);
      const flags = { agenda: sec.agenda, scenes: cfg.scenes.some(x => x.phases.has(ph)), music: sec.music, lights: sec.lights,
        cover: sec.cover, controls: sec.controls, energy: sec.energy, house: sec.nightHouse, weather: sec.wetter };
      want.push(this.canvas.cls, ...Object.keys(flags).filter(k => flags[k]).map(k => `s-${k}`), ...(dark ? ['nacht'] : warm ? ['abend'] : []));
    }
    if (this._phasing > Date.now()) want.push('phasing');
    const had = this._cls || [];
    had.filter(c => !want.includes(c)).forEach(c => el.classList.remove(c));
    want.filter(c => !had.includes(c)).forEach(c => el.classList.add(c));
    this._cls = want;
    // shortcut: v1's page grid reserves a head row; a view without a head drops it inline, upgrade when pages.css gets a card rule
    // the plan Home is one grid of its own (.home): left on v1's page grid it lands in the 72 px head row, so a card in a
    // sections grid was clipped to 72 px and a wall showed only its tab line. The card host takes the height of its content.
    const headless = !legacy && ctx.host !== 'wall' && (key === 'wetter' || key === 'musik');
    const one = !legacy && key === 'home' || headless && key === 'wetter';
    el.style.gridTemplateAreas = one ? '"main"' : '';
    el.style.gridTemplateRows = one ? (key === 'home' && ctx.host === 'card' ? 'auto' : 'minmax(0,1fr)') : '';
    if (this.host !== this) {
      const bg = (THEME_VALUES[ctx.palette] || {})['--bg'] || (legacy ? (dark ? '#0B0B0A' : warm ? '#F5F5F5' : '#FFFFFF') : '');
      if (bg && this.host.style.background !== bg) this.host.style.background = bg;
    } else {
      // a plan card paints its own rounded screen: a host colour behind it shows as bright corners in dark (the white of the mount)
      const bg = legacy ? (dark ? '#0B0B0A' : warm ? '#F5F5F5' : '#FFFFFF') : 'transparent';
      if (this.style.background !== bg) this.style.background = bg;
    }
  }

  render() {
    if (!this.screenEl || !this._hass || this._drag) return;
    this._sync();
    this.frame.lang = lang(this._hass, cfgOf(this));   // the frame is mounted before hass arrives, so its language follows here
    const was = this._shell, first = !this._rendered;
    super.render();
    if (first && this._rendered) setupMaybeOpen(this, this._hass, this._config);   // the first run of a dashboard opens the wizard (94-setup-wizard), once per element
    this.placeUnderline();
    this.homeSettle();                        // wall and panel: measure, and drop what does not fit (20-jetzt.js)
    this.hostPrune();                         // a card with numeric rows: what still ends below its box goes (85-host.js)
    this.pruneAfterMotion();                  // the arrival slides the columns by different amounts: measured mid-flight, a block can look whole and end below the box
    if (this._shell !== was) this.arrive();   // the view's columns arrive in reading order
    // tv: arrow keys and OK-hold, attached once per mount (the config may switch the screen later); the roving tabindex follows each render
    if (this._screenNow() === 'tv') {
      if (!this._tvOff) {
        const off = Tv.tvAttach(this), tab = e => this.tvTab(e);
        this.root.addEventListener('keydown', tab);
        this._tvOff = () => { off(); this.root.removeEventListener('keydown', tab); };
      }
      // the tab line and other links are plain elements with data-a: a remote needs them focusable too
      this.root.querySelectorAll('[data-a]:not(button):not([tabindex])').forEach(el => {
        el.setAttribute('tabindex', '-1');
        if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
      });
      Tv.tvRove(this.root, null);
    }
    // the still route is ready after the first full render (spec 6.7)
    Eink.signal(typeof document === 'undefined' ? null : document, this._hass, this._rendered, typeof location === 'undefined' ? '' : location.search);
  }

  // tv: Tab walks every action in document order (spec guard 14), where the roving tabindex leaves one stop per region; the
  // ends of the card fall through to the browser, so Tab still leaves it
  tvTab(e) {
    if (e.key !== 'Tab' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || this._screenNow() !== 'tv') return;
    const items = tvFocusables(this.root), at = items.indexOf(this.root.activeElement), to = items[at + (e.shiftKey ? -1 : 1)];
    if (at < 0 || !to) return;
    e.preventDefault();
    to.focus();
    Tv.tvRove(this.root, to);
  }

  // prunes once more when the running finite animations (the arrival) are over, so the cut is measured at rest
  pruneAfterMotion() {
    if (!this.screenEl || !this.screenEl.getAnimations || !this.hostFixed()) return;
    const run = this.screenEl.getAnimations({ subtree: true }).filter(a => a.effect && Number.isFinite(a.effect.getComputedTiming().endTime));
    if (!run.length) return;
    const token = this._pruneMotion = {};
    Promise.allSettled(run.map(a => a.finished)).then(() => { if (this._pruneMotion === token && this._connected) this.hostPrune(); });
  }

  // the view's columns, in reading order: what arrives when a view opens or the screen wakes
  arrive(opts) {
    if (this.screenEl && this.screenEl.dataset.screen === 'eink') return; // a still taken mid-fade shows the whole page grey: e-ink never animates
    const cols = [], skip = k => k === 'head' || k === 'dlg' || k === 'toast' || k === 'ov';
    const walk = n => {
      for (const c of n.children) {
        if (c.classList.contains('rg')) { if (!skip(c.dataset.r)) walk(c); }
        else if (c.tagName === 'MAIN') walk(c);
        else cols.push(c);
      }
    };
    walk(this.screenEl);
    stagger(cols, opts);
  }

  // one underline for the whole nav, so it can travel to the new tab
  placeUnderline() {
    const nav = this.root && this.root.querySelector('.nav'), ul = nav && nav.querySelector('.ul'), a = nav && nav.querySelector('a.on');
    if (nav) this.fadeNav(nav);
    if (!ul) return;
    const v = a ? `translateX(${a.offsetLeft + 20}px) scaleX(${a.offsetWidth - 40})` : '';
    if (ul._v === v) return;
    if (!ul._v) { ul.style.transition = 'none'; ul.style.transform = v; void ul.offsetWidth; ul.style.transition = ''; }
    else ul.style.transform = v;
    ul.style.opacity = a ? '1' : '0';
    ul._v = v;
  }

  // a tab row wider than its box fades on the edge that cuts a tab (set here, not by a scroll timeline: it holds where those are missing)
  fadeNav(nav) {
    // the fade on the cut side reaches back to the edge of the last whole tab (at least 28 px), so a tab that is cut shows only inside the fade, never as a hard half word
    if (!nav._fade) {
      nav._fade = () => {
        const x = nav.scrollLeft, w = nav.clientWidth, tabs = [...nav.querySelectorAll('a')];
        const whole = tabs.filter(a => a.offsetLeft + a.offsetWidth <= x + w + 1), last = whole[whole.length - 1];
        const lead = tabs.filter(a => a.offsetLeft >= x - 1)[0];
        nav.style.setProperty('--nav-l', x > 1 ? `${Math.min(80, Math.max(28, lead ? lead.offsetLeft - x : 0))}px` : '0px');
        nav.style.setProperty('--nav-r', nav.scrollWidth - w - x > 1 ? `${Math.min(80, Math.max(28, last ? x + w - (last.offsetLeft + last.offsetWidth) : 0))}px` : '0px');
      };
      nav.addEventListener('scroll', nav._fade, { passive: true });
    }
    nav._fade();
  }

  wakeScreen() {
    if (!this._started || Date.now() - (this._woke || 0) < 4000) return;
    this._woke = Date.now();
    this.render();
    this.arrive({ y: 8, step: 35, d: 420 });
  }

  waiting(id) { return !!this._wait[id]; }

  // ----- overlay and toast (v1 dialogs; the sheet of the keys has its own layer, `ov`) -----
  confirm(o) { this._overlay = o; this.invalidate(); }
  toastHtml() { return this._toast ? `<div class="toast" data-k="toast" data-in="toast" data-out="toast"><span class="led on sm"></span><span class="tx">${esc(this._toast.text)}</span></div>` : ''; }
  toast(text, ms = 3500) { this._toast = { text, until: Date.now() + ms }; this.invalidate(); }
  overlayHtml() {
    const o = this._overlay;
    if (!o) return '';
    const keys = o.keys || [['ov-close', tDe('common.cancel'), ''], ['ov-go', o.go || tDe('common.go'), 'go']];
    // o.html: a detail popup's own body (charts, figures), built by the card, never from free text.
    // o.wide widens the dialog for a chart; o.key names the content, so paging to the next day swaps the body in place.
    const body = `<span class="cap">${esc(o.cap || '')}</span><h2>${esc(o.title)}</h2>${o.sub ? `<p class="sub">${esc(o.sub)}</p>` : ''}${o.text ? `<p class="txt">${esc(o.text)}</p>` : ''}${o.list && o.list.length ? `<ul>${o.list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${o.html || ''}`;
    return `<div class="ov" data-k="ov" data-a="ov-close" data-self="1" data-in="ov" data-out="ov"><div class="dlg${o.wide ? ' wide' : ''}"><div class="bd" data-k="bd-${esc(o.key || 'one')}" data-in="${o.key ? 'page' : ''}" data-out="${o.key ? 'gone' : ''}">${body}</div>` +
      `<div class="k" style="--n:${keys.length}">${keys.map(([a, l, c, p]) => `<div class="key ${c}" data-a="${a}"${p != null ? ` data-p="${esc(p)}"` : ''}>${esc(l)}</div>`).join('')}</div></div></div>`;
  }

  // a service call: the base marks the keys that wait (and fail), a rejected call says why in a toast
  call(domain, service, data) {
    const gen = this._gen, ids = [].concat((data && data.entity_id) || []);
    ids.forEach(id => { this._wait[id] = Date.now(); });
    this.invalidate();
    let sent;
    try { sent = this._hass.callService(domain, service, data); } catch (e) { sent = Promise.reject(e); }   // the service goes out synchronously, as in v1
    return Promise.resolve(sent).catch(e => {
      if (gen !== this._gen) return;
      ids.forEach(id => { delete this._wait[id]; this._failed[id] = Date.now() + BASE_FAIL_MS; });
      this._later(BASE_FAIL_MS, () => this.invalidate());
      this.toast(tDe('common.error', { message: (e && e.message) || e }), 6000);
    });
  }

  // the host's click listener calls this and the base listens too: one dispatch per event, whichever comes first
  onClick(e) {
    const el = e.target.closest && e.target.closest('[data-a]');
    this._lastTouch = Date.now();
    if (!el && this.nightTap(e.target)) this.invalidate();   // a tap on free space wakes the night view
    this._onClick(e);
  }
  _onClick(e) {
    if (e._grafitDone) return;
    e._grafitDone = true;
    super._onClick(e);
  }
}

// Mixins last: a name a mixin shares with the class body above would replace it, so the overrides below come after.
const CARD_OWN = { phase: GrafitCard.prototype.phase, nightRests: GrafitCard.prototype.nightRests, remount: GrafitCard.prototype.remount };
Object.assign(GrafitCard.prototype, Data, HomeView, WeatherView, MediaView, NightView, Host);
Object.assign(GrafitCard.prototype, CARD_OWN, {
  hostKind: Host.hostKind,
  // the night ruler places its titles in px from the content width, and the wall changes its columns at one width: both draw again inside a size class
  layoutChanged(state) {
    const o = this._size;
    return WeatherView.layoutChanged.call(this, state) || (!!o && !!this.screenEl && this.screenEl.classList.contains('v-nacht') && (o.contentW !== state.contentW || o.cols !== state.cols));
  },
  // e-ink (spec 6.7): the clock stands at the last refresh step with a "Stand 14:30" line, and no keys, only the state lines of the rooms
  clockBlock(now, inner) {
    if (this._screenNow() !== 'eink') return HomeView.clockBlock.call(this, now, inner);
    const cfg = cfgOf(this), refresh = (cfg.eink && cfg.eink.refresh) || DEFAULTS.eink_refresh;
    const [h, m] = Eink.stamp(now, refresh).split(':').map(Number), at = new Date(now);
    at.setHours(h, m, 0, 0);
    return HomeView.clockBlock.call(this, at, `<p class="stand">${esc(Eink.label(now, refresh, this.lng))}</p>${inner}`);
  },
  homeKeyRefs(ctx) { return ctx.screen === 'eink' ? [] : HomeView.homeKeyRefs.call(this, ctx); },
  // the hold on a legacy light key opens v1's brightness dialog here; on a plan key the base opens the sheet (key-hold)
  holdDown(e) { if (cfgOf(this).auto === false) HomeView.holdDown.call(this, e); },
  // v2: the players of the plan unless the config names some; v1 words stay German on a legacy card, the others follow the card language
  players() {
    const c = this.mcfg();
    if (c.players && c.players.length) return c.players;
    const hm = cfgOf(this).auto !== false && this.plan && this.plan.home.media;
    return ((hm && hm.players) || []).map(id => ({ id, name: null }));
  },
  tt(key, vars) { return cfgOf(this).auto === false ? tDe(key, vars) : this.t(key, vars); },
  // Data.fetchCalendars and Data.subscribeWeather keep their names and go through the shared store (contracts 14)
  async fetchCalendars() {
    const from = dayStart(addDays(new Date(), -1)), to = dayStart(addDays(new Date(), 9));   // a week ahead: an empty agenda shows what comes next
    const out = {}, gen = this._gen;   // a result of another world (demo switched meanwhile) is dropped
    await Promise.all(this._calendars().map(async c => {
      try { out[c.id] = parseEvents(await Shared.calendar(this._hass, c.id, from, to), c, this._hass); }
      catch (e) { out[c.id] = (this.cal && this.cal[c.id]) || []; }
    }));
    if (gen !== this._gen) return;
    this.cal = out;
    this.calAt = Date.now();
    this.invalidate();
  },
  subscribeWeather() {
    const wid = this._weatherId();
    if (!wid || this._wxUnsub || !this._hass.connection) return;
    this._wxFor = wid;
    this.fc = this.fc || { hourly: [], daily: [] };
    const gen = this._gen;
    this._wxUnsub = ['hourly', 'daily'].map(type => Shared.forecast(this._hass, wid, type, list => { if (gen !== this._gen) return; this.fc[type] = list || []; this.invalidate(); }));
  },
});

GrafitCard.prototype.actions = Object.assign(Object.create(GrafitElement.prototype.actions), {
  // a tab: the legacy card names v1 views, the wall line names the paths of the plan's views; anything else is a link of this Home Assistant
  nav(p) {
    const legacy = cfgOf(this).auto === false;
    const to = legacy ? (p === 'jetzt' || p === 'musik' || p === 'wetter' ? p : null) : p === 'jetzt' ? 'home' : this.hostKind() === 'wall' ? CARD_PATH[((this.plan && this.plan.views.find(v => v.path === p)) || {}).id || p] : null;
    if (!to || !this._viewOk(to)) { GrafitElement.prototype.actions.nav.call(this, p); return; }
    if (to === this._baseView() && this.view === to && this.nightRests()) this._nightAwake = true;
    this.view = to;
    this._overlay = null;
    this.invalidate();
  },
  // legacy keys hold through holdDown (v1's brightness dialog); a plan key opens its sheet
  'key-hold'(id, el) { if (cfgOf(this).auto !== false) GrafitElement.prototype.actions['key-hold'].call(this, id, el); },
  'ov-close'() { this._overlay = null; this.invalidate(); },
  'ov-go'() { const o = this._overlay; this._overlay = null; if (o && o.run) o.run(); this.invalidate(); },
}, JETZT_ACTIONS, MUSIK_ACTIONS, NACHT_ACTIONS, WETTER_ACTIONS);
