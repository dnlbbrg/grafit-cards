// ---------- first-run wizard (plan 2026-11-28 §5): the dialog <grafit-setup-dialog>, opened by the Home card of a dashboard without `setup` ----------
// A start page, four steps (rooms, favourite keys, wall tablet, look) and a closing screen, each with a live preview of the dashboard the draft would build.
// The draft is kept in the browser until "Fertig" (the last step) or "Nicht mehr fragen" (the start page): one save, one regenerate. The pure parts
// (setupShouldOpen, setupApply, setupSave, setupSummary, setupFoundCells, ...) carry the rules and are tested without a browser; the element only draws and
// routes events. The element follows HA's dialog contract: HA keeps it in the DOM after dialog-closed and shows it again with the next show-dialog, so a
// closed dialog hides and empties itself and showDialog() after a close starts from the constructor state.
// Needs at call time: GrafitViewStrategy, Shared, shTimeout, normalizeStrategy, planCfgOf, stratEdSet, stratEdList, stratEdId, qrSvg, edGet, the ed* helpers of
// 82a-editor-ui, edPreview, reorderAttach, basePhase, paletteOf, THEME_VALUES, themeTokens, haTokens, fitWords, hyBreaks, LEX, esc, bindNum, lang, t, plural, sharedLog.

const SETUP_VERSION = 1;
// the paths the wizard owns. layout.favorites is cleared with the favourites: the order the user just made is the order of `favorites`, and a stored arrange
// order would anchor the row and make the move invisible. Everything else of the config stays byte for byte (arrange order, merges, YAML-only keys).
const WIZARD_PATHS = ['areas.hide', 'favorites', 'favorites_auto', 'layout.favorites', 'wall.view', 'wall.area', 'palette', 'font'];
const SETUP_OPENED = {};        // url path -> true once the dialog was asked for in this page load
const SETUP_WS_MS = 10000;      // lovelace/config and lovelace/config/save answer within this or the save fails
const SETUP_CTRL_MS = 4000;     // loading HA's form controls gives up after this
const SETUP_NAV_MS = 500;       // the history entry of the dialog goes within this, then the navigation happens anyway
const SETUP_MAX_KEYS = 6;
const SETUP_FAV_DOMAINS = ['scene', 'script', 'light', 'switch', 'input_boolean', 'automation', 'button', 'fan', 'cover'];
const SETUP_SRC = { favorite: 'setup.src_favorite', house_scene: 'setup.src_house_scene', phase_script: 'setup.src_phase_script', recent_scene: 'setup.src_recent_scene',
  recent_script: 'setup.src_recent_script', lights_fallback: 'setup.src_lights_fallback' };

const setupJson = v => JSON.parse(JSON.stringify(v));
const setupSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const setupStable = v => (Array.isArray(v) ? `[${v.map(setupStable)}]` : v && typeof v === 'object'
  ? `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${setupStable(v[k])}`)}}` : String(JSON.stringify(v)));
// a stable string hash of a JSON value, independent of key order (the draft's `base`)
function setupHash(v) {
  const s = setupStable(v);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

// the dashboard of the page: its first path segment, null on none or on /config
function setupUrlPath(pathname) {
  const seg = String(pathname || '').split('/')[1];
  return !seg || seg === 'config' ? null : seg;
}

// The seven rules of the trigger plus the preview rule (plan 5.2). `config` is the raw card config (plus the screen the card resolved), `entities` the plan's
// entity count, `storage` an object with getItem (or null), `opened` the module flag map, `inStage` true inside a preview stage.
function setupShouldOpen({ config, hass, search, storage, urlPath, opened, entities, inStage } = {}) {
  const c = config || {}, q = new URLSearchParams(String(search || '')), manual = q.has('grafit-setup');
  if (!urlPath) return false;
  if (c._grafit_preview || inStage) return false;                                                  // 8
  if (!hass || !hass.user || hass.user.is_admin !== true) return false;                             // 3
  if (['wall', 'tv', 'eink'].includes(c.screen) || c._grafit_origin === 'wall' || q.has('grafit-screen') || q.has('kiosk')) return false;   // 4
  if (c.demo || !(entities >= 3)) return false;                                                    // 5
  if (!(c._grafit_setup || (manual && c._grafit_origin === 'home'))) return false;                  // 1, 2
  if (opened && opened[urlPath]) return false;                                                     // 7
  if (!manual) {                                                                                   // 6, ignored by ?grafit-setup
    let later = null;
    try { later = storage && storage.getItem('grafit-setup-later:' + urlPath); } catch (e) { later = null; }
    if (later) return false;
  }
  return true;
}

// true inside a preview stage: an ancestor through shadow hosts carries data-pv
function setupInStage(el) {
  for (let n = el, i = 0; n && i < 60; i++) {
    if (n.nodeType === 1 && n.hasAttribute && n.hasAttribute('data-pv')) return true;
    n = n.parentNode || n.host;
  }
  return false;
}

// called by grafit-card after its first render: opens the dialog through HA's dialog manager, at most once per element
function setupMaybeOpen(card, hass, config) {
  try {
    if (!card || card._setupAsked) return false;
    card._setupAsked = true;
    if (typeof location === 'undefined' || !location) return false;
    const urlPath = setupUrlPath(location.pathname);
    let storage = null;
    try { storage = sessionStorage; } catch (e) { storage = null; }
    // the companion app left the wizard for another page (setupGo): its Home card asks again once, and the stored draft resumes
    try { if (urlPath && storage && storage.getItem('grafit-setup-resume:' + urlPath)) { storage.removeItem('grafit-setup-resume:' + urlPath); delete SETUP_OPENED[urlPath]; } } catch (e) { /* no storage */ }
    const plan = card.plan, c = { ...(config || {}), screen: typeof card._screenNow === 'function' ? card._screenNow() : (config || {}).screen };
    if (!setupShouldOpen({ config: c, hass: card._real || hass, search: location.search, storage, urlPath, opened: SETUP_OPENED,
      entities: plan && plan.entities ? Object.keys(plan.entities).length : 0, inStage: setupInStage(card) })) return false;
    SETUP_OPENED[urlPath] = true;
    card.dispatchEvent(new CustomEvent('show-dialog', { detail: { dialogTag: 'grafit-setup-dialog', dialogImport: () => Promise.resolve(), dialogParams: { urlPath }, addHistory: true }, bubbles: true, composed: true }));
    return true;
  } catch (e) { sharedLog('setup', e); return false; }
}

// the strategy to save. Pure, never mutates its inputs. finish: `fresh` with every wizard path the draft changed since `opened`; skip: `fresh`; both get `setup`.
function setupApply(fresh, opened, draft, mode) {
  let next = setupJson(fresh || {});
  if (mode === 'finish') {
    for (const p of WIZARD_PATHS) {
      const a = edGet(draft || {}, p);
      if (!setupSame(a, edGet(opened || {}, p))) next = stratEdSet(next, p, a === undefined ? undefined : setupJson(a));
    }
  }
  next.setup = SETUP_VERSION;
  return next;
}

// the focus back on a control that was just drawn again: HA's elements (ha-switch) build their inner control on their first update and throw on a
// focus before it, so they get it once that update is done; a focus that fails never ends the render
function setupFocus(el) {
  const go = () => { try { if (el.isConnected) el.focus({ preventScroll: true }); } catch (e) { sharedLog('setup-focus', e); } };
  if (el.updateComplete && typeof el.updateComplete.then === 'function') el.updateComplete.then(go, go); else go();
}

// the url_path of the websocket: the default dashboard (/lovelace) has none
const setupWs = urlPath => (urlPath === 'lovelace' ? null : urlPath);

// the raw strategy of the dashboard, fresh; null when it cannot be read or is not a Grafit dashboard
async function setupRead(hass, urlPath) {
  try {
    const raw = await shTimeout(hass, { type: 'lovelace/config', url_path: setupWs(urlPath), force: true }, SETUP_WS_MS);
    const s = raw && raw.strategy;
    return s && s.type === 'custom:grafit' ? setupJson(s) : null;
  } catch (e) { sharedLog('setup-read', e); return null; }
}

// the save sequence: read again, then write only what the wizard owns into what was just read. { ok: true } | { ok: false, gone: true } | { ok: false, reason }
async function setupSave(hass, urlPath, opened, draft, mode, lng) {
  try {
    const cur = await shTimeout(hass, { type: 'lovelace/config', url_path: setupWs(urlPath), force: true }, SETUP_WS_MS);
    if (!cur || !cur.strategy || cur.strategy.type !== 'custom:grafit') return { ok: false, gone: true };
    await shTimeout(hass, { type: 'lovelace/config/save', url_path: setupWs(urlPath), config: { ...cur, strategy: setupApply(cur.strategy, opened, draft, mode) } }, SETUP_WS_MS);
    return { ok: true };
  } catch (e) {
    sharedLog('setup-save', e);
    return { ok: false, reason: e && e.code === 'timeout' ? t('setup.err_timeout', undefined, lng) : String((e && (e.message || e.code)) || e) };
  }
}

// HA's form controls (ha-form with its selectors, ha-switch) are not loaded on a dashboard page until some editor ran: tile card editor loads them
async function setupLoadControls(entityId) {
  const has = () => typeof customElements !== 'undefined' && customElements.get('ha-form') && customElements.get('ha-switch');
  if (has()) return true;
  let timer = 0;
  const limit = new Promise(r => { timer = setTimeout(() => r(false), SETUP_CTRL_MS); });
  const load = (async () => {
    const h = await window.loadCardHelpers();
    const c = await h.createCardElement({ type: 'tile', entity: entityId || 'sun.sun' });
    await c.constructor.getConfigElement();
    await customElements.whenDefined('ha-form');
    return true;
  })().catch(e => { sharedLog('setup-controls', e); return false; });
  const ok = await Promise.race([load, limit]);
  clearTimeout(timer);
  return !!ok;
}

// leaves to another page of HA: the dialog's history entry goes first (HA's dialog manager calls history.back() after dialog-closed), then the push.
// A push right after closeDialog() is undone by that pending back (plan V6).
function setupGo(path) {
  return new Promise(resolve => {
    let done = false, timer = 0;
    const gone = () => !(history.state && history.state.dialog);
    const fin = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      window.removeEventListener('popstate', check);
      history.pushState(null, '', path);
      window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false }, bubbles: true, composed: true }));
      resolve();
    };
    const check = () => { if (gone()) fin(); };
    const poll = () => { if (done) return; check(); if (!done) requestAnimationFrame(poll); };
    window.addEventListener('popstate', check);
    timer = setTimeout(fin, SETUP_NAV_MS);
    poll();
  });
}

// the stored step of a draft: 0 to 4 (a stored 5 resumes at 4, anything unreadable at 0)
const setupStepClamp = n => { const k = Math.floor(Number(n)); return Number.isFinite(k) ? Math.min(4, Math.max(0, k)) : 0; };

// the counts of the start page as cells { key, n, label }, in reading order, only those above zero (floors only above one; the weather is no count: "ja").
// Counts come from the whole house (`full`). A house without areas has no cells: the page says so and sorts by device type.
function setupFoundCells(plan, lng) {
  const c = plan.counts, bc = c.byKind || {}, T = k => t(k, undefined, lng), cells = [];
  if (plan.synthetic || !c.rooms) return cells;
  const add = (key, n) => { if (n > 0) cells.push({ key, n, label: T(`setup.cell_${key}`) }); };
  add('rooms', c.rooms);
  if (c.floors > 1) add('floors', c.floors);
  add('lights', bc.light); add('covers', bc.cover); add('climate', bc.climate); add('outlets', bc.outlet); add('scenes', bc.scene); add('calendars', c.calendars);
  if (c.weather) cells.push({ key: 'weather', n: T('setup.cell_yes'), label: T('setup.cell_weather') });
  return cells;
}

// the room rows of step 1 by floor (rooms without devices are no rows), counted against the hide list
function setupRooms(full, hide) {
  const off = new Set(hide || []), floors = [];
  let empty = 0;
  for (const fl of full.floors || []) {
    const ids = (fl.rooms || []).filter(id => id !== '_unassigned' && full.rooms[id]);
    const rows = ids.filter(id => full.rooms[id].keys.length).map(id => ({ id, name: full.rooms[id].name, n: full.rooms[id].keys.length, on: !off.has(id) }));
    empty += ids.length - rows.length;
    if (rows.length) floors.push({ name: fl.name || '', rows });
  }
  const all = floors.reduce((n, f) => n + f.rows.length, 0), shown = floors.reduce((n, f) => n + f.rows.filter(r => r.on).length, 0);
  return { floors, all, shown, empty };
}

// the rows of step 2: the Home keys of the draft's plan, each with the reason in plain words
function setupFavRows(plan, draft, hass, lng) {
  const favs = stratEdList(edGet(draft || {}, 'favorites')), T = (k, v) => t(k, v, lng);
  const label = k => { const l = typeof LEX !== 'undefined' && LEX[lng] && LEX[lng].labels; return (l && l[k]) || (LEX.en && LEX.en.labels && LEX.en.labels[k]) || k; };
  return ((plan && plan.home && plan.home.keys) || []).map(k => {
    const f = favs.find(x => stratEdId(x) === k.entity), st = hass && hass.states && hass.states[k.entity];
    const title = (f && typeof f === 'object' && f.name) || (st && st.attributes && st.attributes.friendly_name) || k.entity;
    const sub = k.src === 'favorite_label' ? T('setup.src_label', { label: label('grafit_favorite') }) : k.src === 'scene_label' ? T('setup.src_label', { label: label('grafit_scene') })
      : SETUP_SRC[k.src] ? T(SETUP_SRC[k.src]) : '';
    return { id: k.entity, title, sub, src: k.src };
  });
}

// the label and value rows of the closing screen. plans: { plan, full } of the draft
function setupSummary(plans, draft, lng) {
  const T = (k, v) => t(k, v, lng), cfg = normalizeStrategy(draft || {}), rows = [];
  const rm = setupRooms(plans.full, stratEdList(edGet(draft || {}, 'areas.hide')));
  if (rm.all) rows.push({ label: T('setup.sum_rooms'), value: T('setup.sum_rooms_v', { shown: rm.shown, all: rm.all }) });
  const n = plans.plan.home.keys.length;
  if (n) rows.push({ label: T('setup.sum_favs'), value: T(cfg.favoritesAuto === false ? 'setup.sum_favs_own' : 'setup.sum_favs_auto', { n }) });
  const area = cfg.wall.area, room = area && plans.full.rooms[area] ? plans.full.rooms[area].name : area;
  rows.push({ label: T('setup.sum_wall'), value: cfg.wall.view === false ? T('setup.no') : room ? T('setup.sum_wall_room', { room }) : T('setup.yes') });
  rows.push({ label: T('setup.sum_colours'), value: T(`strategy.o_palette_${cfg.palette}`) });
  rows.push({ label: T('setup.sum_type'), value: T(`strategy.o_font_${cfg.font}`).replace(/\s*\(.*\)$/, '') });   // the recap names the face only; the editor keeps its note in brackets
  return rows;
}

const SETUP_PHASES = ['morning', 'day', 'evening', 'night'];
const SETUP_AREAS_PATH = '/config/areas/dashboard';

const SETUP_CSS = `:host{position:fixed;inset:0;z-index:8;display:grid;place-items:center;background:rgba(0,0,0,.32);font-size:14px;line-height:20px}
:host([data-dark]){background:rgba(0,0,0,.5)}:host([hidden]){display:none!important}
.sd{--sd-x:var(--ge-s6);position:relative;display:grid;grid-template-rows:auto minmax(0,1fr) auto;box-sizing:border-box;width:min(1080px,calc(100vw - 64px));height:min(800px,calc(100dvh - 64px));overflow:hidden;
background:var(--ha-dialog-surface-background,var(--card-background-color,#fff));color:var(--ge-ink);border-radius:var(--ha-dialog-border-radius,28px);box-shadow:var(--dialog-box-shadow,0 8px 32px rgba(0,0,0,.24))}
.sd-h{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:var(--ge-s3);align-items:start;padding:var(--ge-s5) var(--sd-x) var(--ge-s4);border-bottom:1px solid var(--ge-rule)}
.sd-h::before{content:'';grid-column:1/-1;height:env(safe-area-inset-top,0px)}
.sd-hl{min-width:0}.sd-hr{display:flex;align-items:center;gap:var(--ge-s2)}
.sd-step{margin:0 0 var(--ge-s1);font-size:12px;line-height:16px;font-weight:500;color:var(--ge-ink-2);font-variant-numeric:tabular-nums}.sd-step:empty{display:none}
.sd-t{margin:0;font-size:22px;line-height:28px;font-weight:600;letter-spacing:-.005em;outline:0}
.sd-b{display:grid;grid-template-columns:minmax(0,1fr) 432px;column-gap:var(--ge-s6);min-height:0;padding:var(--ge-s4) var(--sd-x) 0}
.sd-q{min-width:0;min-height:0;overflow:auto;overscroll-behavior:contain;padding:0 0 var(--ge-s5)}
.sd-i{margin:0 0 var(--ge-s5);max-width:60ch;font-size:15px;line-height:22px;font-weight:400;color:var(--ge-ink-2)}.sd-i:empty{display:none}
.sd-pr{display:none}
.sd-c>*{margin:0}.sd-c>*+*{margin-top:var(--ge-s4)}.sd-c>.gh{margin-top:var(--ge-s5)}.sd-c>.gh+*{margin-top:var(--ge-s2)}.sd-c>.gh:first-child{margin-top:0}.sd-c>.chs+*{margin-top:var(--ge-s5)}
.sd-c>.fr{margin-top:var(--ge-s5)}.sd-c>.fr:first-child{margin-top:0}.sd-c>.fr+.ls{margin-top:0}
.sd-c .ls{margin:0}
.sd .gh{font-size:12px;line-height:16px;font-weight:600;color:var(--ge-ink-2)}
.sd-n{font-size:13px;line-height:18px;font-weight:400;color:var(--ge-ink-2)}
.sd-l{font-size:14px;line-height:20px;font-weight:400}
.sd-lead{font-size:16px;line-height:24px;color:var(--ge-ink)}
.sd-a{display:flex}
.sd-sv{font-size:14px;line-height:20px;color:var(--ge-ink);font-variant-numeric:tabular-nums}
.sum .li{min-height:44px}.sum .li .t{font-size:14px;color:var(--ge-ink-2)}
.sd-os{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--ge-s3) var(--ge-s5);margin:0;padding:0;list-style:none}
.sd-os li{display:grid;grid-template-columns:24px minmax(0,1fr);column-gap:var(--ge-s3);align-items:start;min-height:48px}
.sd-os .no{display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:24px;height:24px;border:1px solid var(--ge-line);border-radius:50%;font-size:12px;line-height:16px;font-variant-numeric:tabular-nums}
.sd-os .tx{display:block;min-width:0}.sd-os .tx>*{display:block;margin:0}.sd-os .nm{font-size:15px;line-height:24px;font-weight:500}.sd-os .sb{font-size:13px;line-height:18px;color:var(--ge-ink-2)}
.sd-dl{display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:var(--ge-s3) var(--ge-s4);margin:0}
.sd-dl>div{display:flex;flex-direction:column-reverse;min-width:0}.sd-dl dt{margin:0;font-size:12px;line-height:16px;color:var(--ge-ink-2)}
.sd-dl dd{margin:0;font-size:24px;line-height:28px;font-weight:600;font-variant-numeric:tabular-nums}
.sd-c .li.rr{min-height:44px}.sd-c .li.rr .tr{gap:var(--ge-s3)}.rn{font-size:13px;line-height:18px;color:var(--ge-ink-2);font-variant-numeric:tabular-nums;white-space:nowrap}
.fr{display:grid;grid-template-columns:auto minmax(0,1fr) auto;column-gap:var(--ge-s2);align-items:center;min-height:40px}
.fr .fn{font-size:14px;line-height:20px;font-weight:600;color:var(--ge-ink);min-width:0;overflow-wrap:anywhere}.fr .fo{font-size:12px;line-height:16px;color:var(--ge-ink-2);font-variant-numeric:tabular-nums}
.fr .fa{display:flex;align-items:center;gap:var(--ge-s2);font-size:13px;line-height:18px;color:var(--ge-ink-2)}
.sd-sw{position:relative;display:flex;flex:none;overflow:hidden;box-sizing:border-box;width:64px;height:44px;border:1px solid var(--ge-line);border-radius:8px}
.sd-sw .aa{position:absolute;left:var(--ge-s2);top:var(--ge-s2);font-size:16px;line-height:20px;font-weight:600}.sd-sw .bar{position:absolute;left:var(--ge-s2);bottom:var(--ge-s2);width:20px;height:4px;border-radius:2px}
.sd-sw .h{position:relative;flex:1 1 0;min-width:0}.sd-sw .sp{display:flex;flex:1 1 0;min-width:0}.sd-sw .st{position:relative;flex:1 1 0}.sd-sw .st i{position:absolute;left:0;right:0;bottom:0;height:4px}
.sd-sw.one .st i{height:4px}
.sd-fs{font-size:20px;line-height:24px;font-variant-numeric:tabular-nums;white-space:nowrap}
.sd-p{display:grid;grid-template-rows:auto auto minmax(0,1fr);row-gap:var(--ge-s2);min-width:0;min-height:0;margin:0 0 var(--ge-s4)}
.sd-lh{display:none}
.sd-pl{margin:0;font-size:12px;line-height:16px;font-weight:400;color:var(--ge-ink-2)}
.sd-pp{display:flex;flex-wrap:wrap;align-items:center;gap:0 var(--ge-s3);font-size:13px;line-height:18px;color:var(--ge-ink-2)}.sd-pp:empty{display:none}
.sd-pp [role=radiogroup]{display:flex;flex-wrap:wrap;gap:0 var(--ge-s3)}
.sd-rd{margin:0;padding:var(--ge-s1) 0;border:0;background:transparent;color:var(--ge-ink-2);font:inherit;cursor:pointer;min-height:32px}
.sd-rd[aria-checked=true]{color:var(--ge-ink);font-weight:600;text-decoration:underline;text-decoration-thickness:2px;text-decoration-color:var(--ge-accent);text-underline-offset:4px}
.sd-rd:focus-visible{outline:2px solid var(--ge-accent);outline-offset:2px}
@media (pointer:coarse){.sd-rd{min-height:44px}}
.sd-st{min-height:0}
.sd-st[data-view=wall]{align-self:start}
.sd-f{display:flex;flex-direction:column;gap:var(--ge-s2);padding:var(--ge-s4) var(--sd-x) calc(var(--ge-s4) + env(safe-area-inset-bottom,0px));border-top:1px solid var(--ge-rule)}
.sd-s{margin:0;font-size:13px;line-height:18px;color:var(--ge-ink-2)}.sd-s.err{color:var(--ge-warn)}.sd-s.q{display:none}
.sd-fb{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:var(--ge-s2)}
.sd-fb .nv{margin-right:auto}
.sd-f .tb{height:auto;min-height:40px;padding:var(--ge-s1) var(--ge-s2);text-align:start}
.sd-f .bf[aria-busy=true]{opacity:.7}.sd-f .bf .sp{box-sizing:border-box;width:16px;height:16px;margin:0 var(--ge-s2) 0 0;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:sd-spin .8s linear infinite}
@keyframes sd-spin{to{transform:rotate(360deg)}}
.fade{animation:sd-in 150ms ease-out}
@keyframes sd-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
a.tb{cursor:pointer}
@media (max-width:959px),(max-height:599px){
.sd{--sd-x:var(--ge-s5);width:min(720px,calc(100vw - 32px));height:min(900px,calc(100dvh - 32px))}
.sd-b{display:flex;flex-direction:column;row-gap:var(--ge-s4);overflow:auto;overscroll-behavior:contain;padding-bottom:var(--ge-s5)}
.sd-q{display:contents}.sd-i{order:1;margin:0}.sd-p{order:2;display:block;flex:none;margin:0}.sd-c{order:3}
.sd-st{height:min(42dvh,360px)}.sd-pl{margin:0 0 var(--ge-s2)}.sd-pp{margin:0 0 var(--ge-s2)}}
@media (max-width:599px){
.sd{--sd-x:var(--ge-s4);width:100vw;height:100dvh;border-radius:0}
.sd-t{min-height:56px}
.sd-p{display:none}
.sd-pr{order:2;display:grid;grid-template-columns:24px minmax(0,1fr) 24px;column-gap:var(--ge-s3);align-items:center;box-sizing:border-box;width:100%;height:48px;margin:0;padding:0;border:0;border-top:1px solid var(--ge-line);border-bottom:1px solid var(--ge-line);background:transparent;color:var(--ge-ink);font:inherit;font-size:15px;text-align:start;cursor:pointer}
.sd-pr svg{display:block;width:24px;height:24px;fill:var(--ge-ink-2)}
.sd[data-layer] .sd-p{display:grid;grid-template-rows:auto auto auto minmax(0,1fr);position:absolute;inset:0;z-index:3;margin:0;padding-top:env(safe-area-inset-top,0px);background:var(--ha-dialog-surface-background,var(--card-background-color,#fff))}
.sd[data-layer] .sd-lh{display:flex;align-items:center;padding:var(--ge-s2) var(--sd-x);border-bottom:1px solid var(--ge-rule)}
.sd[data-layer] .sd-pl,.sd[data-layer] .sd-pp{margin:0;padding:0 var(--sd-x)}
.sd[data-step="0"] .sd-pr{order:4}
.sd-os{grid-template-columns:minmax(0,1fr)}
.sd[data-layer] .sd-st{height:auto;margin:0 calc(-1 * var(--ge-s3));border-radius:0}}
@media (max-width:359px){.sd-h{grid-template-columns:minmax(0,1fr)}.sd-h::before{grid-row:1}.sd-hr{grid-row:2;justify-content:flex-end}.sd-hl{grid-row:3}}
@media (prefers-reduced-motion:reduce){.fade{animation:none}.sd-f .bf .sp{animation:none}}`;

class GrafitSetupDialog extends GBase {
  constructor() {
    super();
    this._hass = null; this._urlPath = null; this._gen = 0;
    this._init();
    this._root = typeof this.attachShadow === 'function' ? this.attachShadow({ mode: 'open' }) : null;
    if (this._root) {
      this._root.addEventListener('click', e => this._click(e));
      this._root.addEventListener('change', e => this._change(e));
      this._root.addEventListener('value-changed', e => this._valueChanged(e));
      this._cleanKeys = edChoiceKeys(this._root);
      this.addEventListener('keydown', e => this._key(e));
      this.addEventListener('click', e => { if (e.composedPath()[0] === this && !this._dirty()) this._dismiss(); });
    }
  }

  // the constructor state: also what showDialog() returns to when the element was closed before (HA reuses the element)
  _init() {
    this._gen++;
    this._started = false; this._ready = false;
    this._step = 0; this._opened = null; this._draft = null; this._base = ''; this._resume = 0;
    this._busy = false; this._status = null; this._gone = false; this._exit = ''; this._closed = false; this._retry = false;
    this._last = false;       // the "one room has to stay" line
    this._layer = false;      // the phone's full-screen preview
    this._phase = '';         // the phase the user picked for the preview ('' = the real time of day)
    this._copied = undefined; this._fhtml = ''; this._pvTok = 0; this._pvMode = ''; this._focusRoom = null;
    this._forms = {}; this._detach = []; this._extras = undefined; this._pv = null; this._loading = true;
  }

  // ----- the dialog manager's interface -----
  set hass(h) {
    const old = this._hass;
    this._hass = h;
    if (this._closed) return;
    if (this._root && this.toggleAttribute) this.toggleAttribute('data-dark', !!(h && h.themes && h.themes.darkMode));
    if (this._pv) this._pv.setHass(h);
    if (this._ready && old && !(old.entities === h.entities && old.areas === h.areas && old.devices === h.devices && old.floors === h.floors && old.themes === h.themes)) this._render();
    this._start();
  }
  get hass() { return this._hass; }
  showDialog(params) {
    if (this._closed) { this._init(); this.hidden = true; }   // a kept element shown again starts fresh
    this._urlPath = (params && params.urlPath) || null;
    this._start();
  }
  // idempotent: the dialog hides and empties itself, so nothing of it is visible or hit-testable afterwards
  closeDialog() {
    if (this._closed) return;
    this._closed = true;
    if (this._exit === '') this._exit = 'later';
    if (this._exit === 'later') this._later();
    if (this._exit !== 'done') this._store();
    this._teardown();
    this.hidden = true;
    if (this._root) this._root.innerHTML = '';
    this.dispatchEvent(new CustomEvent('dialog-closed', { detail: { dialog: 'grafit-setup-dialog' }, bubbles: true, composed: true }));
  }
  connectedCallback() { if (!this._started) this.hidden = true; }   // shown once the config is read
  disconnectedCallback() { this._teardown(); }

  _teardown() {
    this._detach.splice(0).forEach(f => f());
    if (this._pv) { this._pv.destroy(); this._pv = null; }
    if (this._onResize) { window.removeEventListener('resize', this._onResize); this._onResize = null; }
  }
  _dismiss() { if (!this._busy) this.closeDialog(); }

  // ----- storage (a convenience: every access may throw) -----
  _dkey() { return 'grafit-setup-draft:' + this._urlPath; }
  _later() { try { sessionStorage.setItem('grafit-setup-later:' + this._urlPath, '1'); } catch (e) { /* no storage */ } }
  _store() {
    if (!this._draft || this._exit === 'done') return;
    try { localStorage.setItem(this._dkey(), JSON.stringify({ base: this._base, step: setupStepClamp(this._step || this._resume), draft: this._draft })); } catch (e) { /* no storage */ }
  }
  _clear() {
    try { localStorage.removeItem(this._dkey()); } catch (e) { /* no storage */ }
    try { sessionStorage.removeItem('grafit-setup-later:' + this._urlPath); } catch (e) { /* no storage */ }
  }

  // ----- open: read the fresh config, resume a draft, load the controls, then draw -----
  async _start() {
    if (this._started || !this._hass || !this._urlPath || !this._root) return;
    this._started = true;
    const h = this._hass, urlPath = this._urlPath, gen = this._gen, live = () => !this._closed && gen === this._gen;
    const fresh = await setupRead(h, urlPath);
    if (!live()) return;
    if (!fresh) { sharedLog('setup', 'no Grafit strategy to set up'); this._exit = 'failed'; this.closeDialog(); return; }
    this._opened = fresh; this._draft = setupJson(fresh); this._base = setupHash(fresh);
    const manual = typeof location !== 'undefined' && /[?&]grafit-setup(=|&|$)/.test(location.search || '');
    if (manual) { try { localStorage.removeItem(this._dkey()); } catch (e) { /* no storage */ } }
    else {
      try {
        const s = JSON.parse(localStorage.getItem(this._dkey()));
        if (s && s.base === this._base && s.draft && typeof s.draft === 'object') { this._draft = s.draft; this._resume = setupStepClamp(s.step); }   // the start page offers "Weiter, wo du warst"
      } catch (e) { /* no stored draft */ }
    }
    this._shell();
    this.hidden = false;
    this._loading = true;
    this._render();
    this._focusTitle();
    const m0 = this._model(), first = m0 && m0.plan && Object.keys(m0.plan.entities)[0];
    const [, x] = await Promise.all([setupLoadControls(first), Promise.resolve(Shared.extras(h)).catch(() => undefined)]);
    if (!live()) return;
    this._extras = x || undefined;
    this._loading = false;
    this._render();
  }

  _shell() {
    const m = this._model(), T = k => t(k, undefined, m ? m.lng : 'en');
    this._root.innerHTML = `<style>${ED_UI_CSS}\n${SETUP_CSS}</style><div class="sd" role="dialog" aria-modal="true" aria-labelledby="sd-t"><div class="sd-h"><div class="sd-hl"><p class="sd-step" aria-live="polite"></p><h2 class="sd-t" id="sd-t" tabindex="-1"></h2></div><div class="sd-hr"></div></div><div class="sd-b"><div class="sd-q"><div class="sd-i"></div><button type="button" class="sd-pr" data-a="pv-open">${edIcon('eye')}<span>${esc(T('setup.pv_show'))}</span>${edIcon('chevronRight')}</button><div class="sd-c"></div></div><div class="sd-p"><div class="sd-lh"><button type="button" class="tb" data-a="pv-close">${edIcon('arrowLeft')}${esc(T('setup.pv_back'))}</button></div><p class="sd-pl"></p><div class="sd-pp"></div><div class="sd-st" data-pv></div></div></div><div class="sd-f"></div><span class="vh" role="status" aria-live="polite" id="live"></span></div>`;
    this._onResize = () => { cancelAnimationFrame(this._fitRaf); this._fitRaf = requestAnimationFrame(() => { this._fit(); if (this._mode() !== this._pvMode) { if (this._mode() !== 'phone') this._layer = false; this._render(); } }); };
    window.addEventListener('resize', this._onResize);
  }

  // wide: preview beside the controls; medium: preview between help and controls; phone: preview behind a row, in a layer of its own
  _mode() {
    if (typeof matchMedia !== 'function') return 'wide';
    if (matchMedia('(max-width:599px)').matches) return 'phone';
    return matchMedia('(min-width:960px) and (min-height:600px)').matches ? 'wide' : 'medium';
  }
  _app() { return typeof window !== 'undefined' && !!(window.externalApp || (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.externalBus)); }
  _dirty() { return !!this._draft && setupHash(this._draft) !== this._base; }
  _$(sel) { return this._root ? this._root.querySelector(sel) : null; }
  _focusTitle() { const el = this._$('.sd-t'); if (el) el.focus({ preventScroll: true }); }

  // ----- model: the draft's plans -----
  _model() {
    const h = this._hass;
    let cfg;
    try { cfg = normalizeStrategy(this._draft); } catch (e) { cfg = normalizeStrategy({}); }
    const pc = planCfgOf(cfg), plan = Shared.plan(h, pc, this._extras), full = Shared.plan(h, { ...pc, areas: { ...pc.areas, hide: [] } }, this._extras);
    if (!plan || !full) return null;
    return { h, cfg, lng: lang(h, cfg), plan, full, dark: !!(h.themes && h.themes.darkMode) };
  }

  // ----- draft changes -----
  _set(path, value) { this._draft = stratEdSet(this._draft, path, value); this._changed(); }
  _changed() { this._store(); this._render(); }
  _restore(paths) {
    let d = this._draft;
    for (const p of paths) { const v = edGet(this._opened, p); d = stratEdSet(d, p, v === undefined ? undefined : setupJson(v)); }
    this._draft = d; this._changed();
  }
  // the first change of the key row makes the list the user's own: exactly these keys, and no stored arrange order in the way
  _favs(ids) {
    const byId = new Map(stratEdList(edGet(this._draft, 'favorites')).map(f => [stratEdId(f), f]));
    let d = stratEdSet(this._draft, 'favorites', ids.map(id => (byId.has(id) ? setupJson(byId.get(id)) : id)));
    d = stratEdSet(d, 'favorites_auto', false);
    this._draft = stratEdSet(d, 'layout.favorites', null);
    this._changed();
  }

  // ----- events -----
  _click(e) {
    const el = e.target && e.target.closest ? e.target.closest('[data-a],.ch') : null;
    if (!el || el.disabled) return;
    if (el.classList.contains('ch')) { this._choose(el.dataset.g, el.dataset.v); return; }
    const a = el.dataset.a, k = el.dataset.k;
    if (el.localName === 'ha-switch') return;   // its change event carries the new state
    if (a === 'assign') { if (this._app()) { e.preventDefault(); this._nav(SETUP_AREAS_PATH); } return; }   // a browser opens the link in a new tab and the wizard stays
    if (a === 'room') this._room(k, el.getAttribute('aria-checked') !== 'true');
    else if (a === 'floor') this._floor(Number(k), el.getAttribute('aria-checked') !== 'true');
    else if (a === 'fav-rm') this._favs(this._favIds().filter(id => id !== k));
    else if (a === 'fav-reset') this._restore(['favorites', 'favorites_auto', 'layout.favorites']);
    else if (a === 'next') this._go(this._step + 1);
    else if (a === 'back') this._go(this._step - 1);
    else if (a === 'resume') this._go(this._resume || 1);
    else if (a === 'restart') this._restart();
    else if (a === 'finish') this._finish('finish');
    else if (a === 'never') this._finish('skip');
    else if (a === 'dismiss' || a === 'close') this._dismiss();
    else if (a === 'phase') { this._phase = k; this._render(); }
    else if (a === 'pv-open') this._layerTo(true);
    else if (a === 'pv-close') this._layerTo(false);
    else if (a === 'copy') this._copy(k, el);
  }
  _change(e) {
    const el = e.target;
    if (!el || el.localName !== 'ha-switch') return;
    if (el.dataset.a === 'room') this._room(el.dataset.k, !!el.checked);
    else if (el.dataset.a === 'floor') this._floor(Number(el.dataset.k), !!el.checked);
  }
  _valueChanged(e) {
    const el = e.target, id = el && el.dataset && el.dataset.form;
    if (!id) return;
    e.stopPropagation();
    const v = (e.detail && e.detail.value) || {};
    if (id === 'favadd') { const ids = this._favIds(); if (v.entity && !ids.includes(v.entity) && ids.length < SETUP_MAX_KEYS) this._favs(ids.concat(v.entity)); }
    else if (id === 'wallarea') this._set('wall.area', typeof v.wall_area === 'string' && v.wall_area ? v.wall_area : null);
  }
  _key(e) {
    // Escape inside a picker closes the picker, not the dialog; inside the phone's preview layer it closes the layer
    if (e.key === 'Escape') {
      if (e.composedPath().some(n => n.localName === 'ha-form')) return;
      e.preventDefault(); e.stopPropagation();
      if (this._layer) this._layerTo(false); else this._dismiss();
      return;
    }
    // the phase line is a radio group: the arrows move the choice
    const rd = e.target && e.target.closest ? e.target.closest('.sd-rd') : null;
    if (rd && ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
      const all = [...rd.parentNode.querySelectorAll('.sd-rd')], to = all[(all.indexOf(rd) + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length];
      e.preventDefault(); to.focus(); to.click();
      return;
    }
    if (e.key !== 'Tab') return;
    // the focus stays inside: the last stop wraps to the first and back
    const host = this._layer ? this._$('.sd-p') : this._root;
    const btns = [...host.querySelectorAll('button:not([disabled]),a[href]')].filter(b => b.offsetParent !== null || b.getClientRects().length);
    const at = this._root.activeElement;
    if (!btns.length) return;
    if (!e.shiftKey && at === btns[btns.length - 1]) { e.preventDefault(); btns[0].focus(); }
    else if (e.shiftKey && at === btns[0]) { e.preventDefault(); btns[btns.length - 1].focus(); }
  }

  _favIds() { const m = this._model(); return m ? setupFavRows(m.plan, this._draft, m.h, m.lng).map(r => r.id) : []; }
  // wantOn: the room should be shown afterwards. Idempotent, so a click and a change event of one switch cannot cancel each other.
  _room(id, wantOn) {
    const m = this._model(), hide = stratEdList(edGet(this._draft, 'areas.hide')), on = !hide.includes(id);
    if (wantOn === on) { this._render(); return; }
    if (on && setupRooms(m.full, hide).shown <= 1) { this._last = true; this._render(); return; }
    this._last = false;
    this._focusRoom = id;
    this._set('areas.hide', on ? hide.concat(id) : hide.filter(x => x !== id));
  }
  // every room of one floor at once; the house keeps one room: switching the last floor off leaves its first room on and says so
  _floor(i, wantOn) {
    const m = this._model(), hide = stratEdList(edGet(this._draft, 'areas.hide')), fl = setupRooms(m.full, hide).floors[i];
    if (!fl) return;
    const ids = fl.rows.map(r => r.id);
    let next = wantOn ? hide.filter(x => !ids.includes(x)) : [...new Set(hide.concat(ids))];
    this._last = false;
    if (setupRooms(m.full, next).shown < 1) { next = next.filter(x => x !== ids[0]); this._last = true; }
    this._focusRoom = ids[0];
    if (setupSame(next, hide)) { this._render(); return; }
    this._set('areas.hide', next);
  }
  _choose(g, v) {
    if (g === 'wall') this._set('wall.view', v === 'yes');
    else if (g === 'palette') this._set('palette', v);
    else if (g === 'font') this._set('font', v);
  }
  _go(step) {
    if (this._busy || step < 0 || step > 5) return;
    this._step = step; this._last = false; this._layer = false;
    if (step > 0) this._resume = 0;
    this._store();
    this._render(true);
    this._focusTitle();
  }
  // "Von vorn": the draft goes back to what was read
  _restart() {
    this._draft = setupJson(this._opened); this._resume = 0; this._phase = '';
    try { localStorage.removeItem(this._dkey()); } catch (e) { /* no storage */ }
    this._render(true);
  }
  _layerTo(on) {
    this._layer = !!on;
    this._render();
    const el = this._$(on ? '[data-a="pv-close"]' : '[data-a="pv-open"]');
    if (el) el.focus({ preventScroll: true });
  }
  // the companion app has no second tab: the wizard really goes (closeDialog), the Home card asks again when its page comes back, and the draft resumes
  _nav(path) {
    try { sessionStorage.setItem('grafit-setup-resume:' + this._urlPath, JSON.stringify({ step: setupStepClamp(this._step || this._resume) })); } catch (e) { /* no storage */ }
    this._exit = 'nav';
    this.closeDialog();
    setupGo(path);
  }
  _copy(url, el) {
    try { navigator.clipboard.writeText(url); } catch (e) { sharedLog('setup-copy', e); }
    this._copied = url;
    this._render();
  }
  // mode 'finish': save the draft, then the closing screen; mode 'skip' ("Nicht mehr fragen"): save only the version, then close
  async _finish(mode) {
    if (this._busy) return;
    const m = this._model();
    if (!m) return;
    this._busy = true; this._status = { text: t('setup.saving', undefined, m.lng) };
    this._chrome(m);
    const r = await setupSave(this._hass, this._urlPath, this._opened, this._draft, mode, m.lng);
    if (this._closed) return;
    this._busy = false;
    if (r.ok) {
      this._exit = 'done'; this._clear(); this._retry = false;
      if (mode === 'skip') { this.closeDialog(); return; }
      this._status = { live: true, text: t('setup.saved', undefined, m.lng) };
      this._step = 5; this._layer = false;
      this._render(true);
      this._focusTitle();
      return;
    }
    if (r.gone) this._gone = true; else this._retry = true;
    this._status = { err: true, text: r.gone ? t('setup.err_gone', undefined, m.lng) : t('setup.err_save', { reason: r.reason }, m.lng) };
    this._chrome(m);
  }

  // ----- drawing -----
  _render(fade) {
    if (this._closed || !this._root) return;
    if (!this._ready && !this._root.querySelector('.sd')) return;
    this._ready = true;
    const m = this._model();
    if (!m) return;
    this._forms = {};
    const s = this._steps(m);
    this._detach.splice(0).forEach(f => f());
    const c = this._$('.sd-c'), q = this._$('.sd-q'), i = this._$('.sd-i');
    const act = this._root.activeElement, mark = act && act.dataset ? { a: act.dataset.a, k: act.dataset.k, g: act.dataset.g, v: act.dataset.v } : null;
    i.textContent = this._loading ? '' : s.intro;
    c.innerHTML = this._loading ? '' : s.body;
    this._$('.sd-pp').innerHTML = s.phaseLine || '';
    if (fade) { q.scrollTop = 0; for (const el of [i, c]) { el.classList.remove('fade'); void el.offsetWidth; el.classList.add('fade'); } }
    this._chrome(m, s);
    this._wire(m);
    if (mark && (mark.a || mark.g)) {
      const sel = mark.g ? `.ch[data-g="${mark.g}"][data-v="${mark.v}"]` : `[data-a="${mark.a}"]${mark.k != null ? `[data-k="${mark.k}"]` : ''}`;
      const el = this._root.querySelector(sel);
      if (el && el !== this._root.activeElement) setupFocus(el);
    }
    this._fit();
    this._preview(m, s);
  }

  _chrome(m, s) {
    s = s || this._steps(m);
    const T = (k, v) => t(k, v, m.lng), step = this._step, done = step === 5, dis = this._busy ? ' disabled' : '';
    const sd = this._$('.sd');
    sd.dataset.step = String(step);
    if (this._layer) sd.dataset.layer = '1'; else delete sd.dataset.layer;
    this._$('.sd-step').textContent = step >= 1 && step <= 4 ? T('setup.step_of', { n: step }) : '';
    this._$('.sd-t').textContent = s.title;
    const closeLabel = T(done || this._gone ? 'setup.close' : 'setup.later');
    this._$('.sd-hr').innerHTML = `<button type="button" class="ib" data-a="dismiss" aria-label="${esc(closeLabel)}" title="${esc(closeLabel)}"${dis}>${edIcon('close')}</button>`;
    let status = '';
    if (this._status) status = `<p class="sd-s${this._status.err ? ' err' : ''}${this._status.live ? ' q' : ''}" role="${this._status.err ? 'alert' : 'status'}">${esc(this._status.text)}</p>`;
    const btn = (cls, a, label, extra) => `<button type="button" class="${cls}" data-a="${a}"${dis}${extra || ''}>${esc(label)}</button>`;
    let buttons;
    if (this._gone) buttons = btn('bf', 'dismiss', T('setup.close'));
    else if (done) buttons = btn('bf', 'close', T('setup.to_dashboard'));
    else if (step === 0) {
      buttons = btn('tb nv', 'dismiss', T('setup.later'))
        + (this._resume ? btn('tb', 'restart', T('setup.start_reset')) + btn('bf', 'resume', T('setup.start_resume')) : btn('bf', 'next', T('setup.start_go')));
    } else {
      const spin = this._busy ? '<span class="sp" aria-hidden="true"></span>' : '';
      buttons = btn('tb bk', 'back', T('setup.back'))
        + `<button type="button" class="bf" data-a="${step === 4 ? 'finish' : 'next'}"${dis}${this._busy ? ' aria-busy="true"' : ''}>${spin}${esc(T(step === 4 ? (this._retry ? 'setup.retry' : 'setup.finish') : 'setup.next'))}</button>`;
    }
    const f = this._$('.sd-f'), html = `${status}<div class="sd-fb">${buttons}</div>`;
    if (this._fhtml !== html) {
      const at = this._root.activeElement && f.contains(this._root.activeElement) ? this._root.activeElement.dataset.a : null;
      this._fhtml = html;
      f.innerHTML = html;
      const el = at && f.querySelector(`[data-a="${at}"]`);
      if (el && !el.disabled) el.focus({ preventScroll: true });
    }
    this._$('#live').textContent = this._status ? this._status.text : '';
  }

  // ha-form fields: schema, data and the label and helper functions are properties, set after every draw
  _form(id, schema, data) { this._forms[id] = { schema, data, label: () => '', helper: () => '' }; return `<ha-form data-form="${id}"></ha-form>`; }
  _wire(m) {
    for (const el of this._root.querySelectorAll('[data-form]')) {
      const f = this._forms[el.dataset.form];
      if (!f) continue;
      el.hass = m.h; el.schema = f.schema; el.data = f.data; el.computeLabel = f.label; el.computeHelper = f.helper;
    }
    const list = this._$('.ls[data-l="favs"]');
    if (list) {
      const lng = m.lng, raw = k => (STRINGS[lng] && STRINGS[lng][k]) ?? STRINGS.en[k] ?? '';
      this._detach.push(reorderAttach(list, {
        items: () => [...list.querySelectorAll('.li[data-k]')],
        idOf: el => el.dataset.k, labelOf: el => el.dataset.name, handleOf: el => el.querySelector('.hd'),
        layout: 'list', hold: 0,
        commit: order => this._favs(order),
        announce: text => { const r = this._$('#live'); if (r) r.textContent = text; },
        t: raw,
      }));
    }
  }

  // room names break at their joints only where a word does not fit (fitWords reads the width with the safety wrap off)
  _fit() {
    const c = this._$('.sd-c');
    if (!c || typeof fitWords !== 'function') return;
    const ts = [...c.querySelectorAll('.li.wrap .t')];
    ts.forEach(el => { el.classList.add('lb'); el.style.overflowWrap = 'normal'; });
    fitWords(c);
    ts.forEach(el => el.style.removeProperty('overflow-wrap'));
  }

  // ----- the preview -----
  _preview(m, s) {
    const mode = this._mode();
    this._pvMode = mode;
    const view = s.view, name = t(`setup.view_${view}`, undefined, m.lng), label = this._$('.sd-pl');
    if (label) label.textContent = t('setup.preview_of', { view: name }, m.lng);
    if (mode === 'phone' && !this._layer) return;   // behind its row: nothing is built that nobody sees
    if (!this._pv) this._pv = edPreview(this._$('.sd-st'), { hass: m.h, mode: 'contain', clip: true, t: (k, v) => t(k.replace('strategy.pv_', 'setup.pv_'), v, m.lng) });
    const mine = this._pvTok = (this._pvTok || 0) + 1, focus = this._focusRoom;
    this._focusRoom = null;
    this._pv.update({ raw: this._draft, view, screen: s.wall ? 'wall' : 'phone', extras: this._extras, name, phase: s.pin || undefined, focus: focus || undefined }).then(r => {
      if (!r || r.stale || mine !== this._pvTok || !this._pv) return;
      const l = this._$('.sd-pl');
      if (l) l.textContent = r.note || t('setup.preview_of', { view: t(`setup.view_${r.view}`, undefined, m.lng) }, m.lng);
    });
  }

  // ----- the steps: { title, intro, body, view, wall, phaseLine, pin } -----
  _steps(m) {
    return [this._s0, this._s1, this._s2, this._s3, this._s4, this._s5][this._step].call(this, m);
  }
  // the link to HA's areas page: a new tab in a browser (the wizard stays), the companion app leaves through closeDialog (_click)
  _assign(m) {
    const T = k => t(k, undefined, m.lng);
    return `<a class="tb" href="${SETUP_AREAS_PATH}" target="_blank" rel="noopener" data-a="assign" aria-label="${esc(T('setup.assign_label'))}">${esc(T('setup.assign'))}${edIcon('openInNew')}</a>`;
  }

  _s0(m) {
    const { full, lng } = m, T = (k, v) => t(k, v, lng), c = full.counts, bare = full.synthetic || !c.rooms;
    const body = [`<p class="sd-lead">${esc(T('setup.start_lead'))}</p>`, `<h3 class="gh">${esc(T('setup.start_steps'))}</h3>`,
      `<ol class="sd-os">${[1, 2, 3, 4].map(n => `<li><span class="no">${n}</span><span class="tx"><span class="nm">${esc(T(`setup.start_s${n}`))}</span><span class="sb">${esc(T(`setup.start_s${n}_sub`))}</span></span></li>`).join('')}</ol>`,
      `<h3 class="gh">${esc(T('setup.start_found'))}</h3>`];
    const cells = setupFoundCells(full, lng);
    if (cells.length) body.push(`<dl class="sd-dl">${cells.map(x => `<div data-key="${x.key}"><dt>${esc(x.label)}</dt><dd>${esc(String(x.n))}</dd></div>`).join('')}</dl>`);
    else body.push(`<p class="sd-n">${esc(T('strategy.no_areas'))}</p>`);
    if (c.unassignedDevices > 0 && !bare) body.push(`<p class="sd-n">${esc(bindNum(plural('setup.start_loose', c.unassignedDevices, undefined, lng)))}</p>`);
    if (c.unassignedDevices > 0 || bare) body.push(`<div class="sd-a">${this._assign(m)}</div>`);
    body.push(`<p class="sd-n">${esc(T('setup.start_safe'))}</p>`, `<div class="sd-a"><button type="button" class="tb" data-a="never">${esc(T('setup.never'))}</button></div>`);
    return { title: T('setup.start_title'), intro: '', body: body.join(''), view: 'home' };
  }

  _s1(m) {
    // the whole house decides what this step offers, not the draft's plan: with one room left on, that plan has no rooms any more and the switches would vanish
    const { plan, full, lng } = m, T = (k, v) => t(k, v, lng), c = full.counts, bare = full.synthetic || !c.rooms;
    const hide = stratEdList(edGet(this._draft, 'areas.hide')), rooms = setupRooms(full, hide);
    const body = [];
    if (bare) body.push(`<p class="sd-n">${esc(T('strategy.no_areas'))}</p>`, `<div class="sd-a">${this._assign(m)}</div>`);
    else {
      rooms.floors.forEach((fl, i) => {
        const on = fl.rows.filter(r => r.on).length, all = fl.rows.length;
        if (fl.name) {
          const label = T('setup.rooms_all_label', { floor: fl.name });
          body.push(`<div class="fr" data-floor="${i}"><span class="fn">${esc(fl.name)}</span><span class="fo">${esc(T('setup.rooms_of', { on, all }))}</span><span class="fa"><span>${esc(T('setup.rooms_all'))}</span>${edSwitch({ on: on === all, mixed: on > 0 && on < all, label, action: 'floor', key: i })}</span></div>`);
        }
        body.push(`<div class="ls">${fl.rows.map(r => edRow({ k: r.id, title: r.name, trailing: `<span class="rn">${esc(bindNum(plural('strategy.entities_n', r.n, { c: r.n }, lng)))}</span>${edSwitch({ on: r.on, label: r.name, action: 'room', key: r.id })}`, nosort: true, one: true, wrap: true }).replace('class="li ', 'class="li rr ')).join('')}</div>`);
      });
      if (c.unassignedDevices > 0) body.push(`<div class="ls">${edRow({ title: T('setup.rooms_loose'), sub: bindNum(plural('strategy.entities_n', c.unassignedDevices, { c: c.unassignedDevices }, lng)), trailing: this._assign(m), nosort: true, wrap: true })}</div>`);
      if (this._last) body.push(`<p class="sd-n" role="status">${esc(T('setup.rooms_last'))}</p>`);
      if (rooms.empty) body.push(`<p class="sd-n">${esc(plural('setup.rooms_empty', rooms.empty, undefined, lng))}</p>`);
    }
    return { title: T('setup.rooms_title'), intro: T('setup.rooms_help'), body: body.join(''), view: plan.views.some(v => v.id === 'rooms') ? 'rooms' : 'home' };
  }

  _s2(m) {
    const { plan, lng, h } = m, T = (k, v) => t(k, v, lng);
    const rows = setupFavRows(plan, this._draft, h, lng), own = edGet(this._draft, 'favorites_auto') === false;
    const body = [];
    if (rows.length) {
      body.push(`<div class="ls" data-l="favs">${rows.map(r => edRow({ k: r.id, title: r.title, sub: r.sub, handle: true, wrap: true, lng,
        trailing: `<button type="button" class="ib" data-a="fav-rm" data-k="${esc(r.id)}" aria-label="${esc(T('setup.remove_n', { name: r.title }))}" title="${esc(T('setup.remove_n', { name: r.title }))}">${edIcon('close')}</button>` })).join('')}</div>${edDragHelp(lng)}`);
    }
    if (own) {
      const changed = !setupSame(['favorites', 'favorites_auto', 'layout.favorites'].map(p => edGet(this._draft, p)), ['favorites', 'favorites_auto', 'layout.favorites'].map(p => edGet(this._opened, p)));
      body.push(`<p class="sd-n">${esc(T('setup.favs_own'))}</p>`);
      if (changed) body.push(`<div class="sd-a"><button type="button" class="tb" data-a="fav-reset">${esc(T('setup.favs_reset'))}</button></div>`);
    }
    if (rows.length >= SETUP_MAX_KEYS) body.push(`<p class="sd-n">${esc(T('setup.favs_full'))}</p>`);
    else {
      const sel = { entity: { filter: [{ domain: SETUP_FAV_DOMAINS }] } };
      body.push(edFieldBlock({ label: T('strategy.f_entity'), helper: T('strategy.favorites_help'), fallback: T('ui.controls_missing'),
        form: this._form('favadd', [{ name: 'entity', selector: sel, default: T('setup.fav_placeholder') }], { entity: '' }) }));
    }
    return { title: T('setup.favs_title'), intro: T(rows.length ? 'setup.favs_help' : 'setup.favs_intro_empty'), body: body.join(''), view: 'home' };
  }

  _s3(m) {
    const { plan, lng, cfg } = m, T = (k, v) => t(k, v, lng), on = cfg.wall.view !== false;
    const wall = plan.views.find(v => v.id === 'wall'), path = wall ? wall.path : 'wand';
    const body = [edChoice({ group: 'wall', label: T('setup.wall_title'), value: on ? 'yes' : 'no', options: [
      { value: 'yes', title: T('setup.wall_yes'), sub: T('setup.wall_yes_sub', { path }) }, { value: 'no', title: T('setup.wall_no'), sub: T('setup.wall_no_sub') }] })];
    if (on) {
      body.push(edFieldBlock({ label: T('strategy.f_wall_area'), helper: T('strategy.h_wall_area'), fallback: T('ui.controls_missing'),
        form: this._form('wallarea', [{ name: 'wall_area', selector: { area: {} } }], { wall_area: cfg.wall.area || '' }) }));
      const loc = typeof location !== 'undefined' && location ? location : { origin: '' }, url = `${loc.origin || ''}/${this._urlPath}/${path}`;
      body.push(edAddress({ url, qr: qrSvg(url), copied: this._copied === url, text: T('strategy.wall_address'), lng }).replace('data-a="copy"', `data-a="copy" data-k="${esc(url)}"`));
    }
    return { title: T('setup.wall_title'), intro: T('setup.wall_help'), body: body.join(''), view: on ? 'wall' : 'home', wall: on };
  }

  // a specimen of one palette from resolved colours, never a var() string: "Aa" in its ink over a bar in its accent
  _specimen(tok) { return `<span class="aa" style="color:${tok['--ink']}">Aa</span><i class="bar" style="background:${tok['--accent']}"></i>`; }
  _strips() { return ['grafit-day', 'grafit-day', 'grafit-evening', 'grafit-night'].map(k => `<span class="st" style="background:${THEME_VALUES[k]['--bg']}"><i style="background:${THEME_VALUES[k]['--accent']}"></i></span>`).join(''); }
  _swatch(v, dark) {
    const g = THEME_VALUES[dark ? 'grafit-dark' : 'grafit-day'];
    if (v === 'grafit') return `<span class="sd-sw" style="background:${g['--bg']}">${this._specimen(g)}</span>`;
    if (v === 'ha') { const ha = themeTokens('ha', haTokens(this)); return `<span class="sd-sw" style="background:${ha['--bg']}">${this._specimen(ha)}</span>`; }
    if (v === 'phases') return `<span class="sd-sw"><span class="sp">${this._strips()}</span></span>`;
    return `<span class="sd-sw"><span class="h" style="background:${g['--bg']}">${this._specimen(g)}</span><span class="sp">${this._strips()}</span></span>`;   // auto: phones and the browser, then the wall
  }

  _s4(m) {
    const { plan, lng, cfg, h, dark } = m, T = (k, v) => t(k, v, lng);
    let real = 'day';
    try { real = basePhase(plan, null, h.states, new Date()); } catch (e) { /* the day palette */ }
    const wallOn = cfg.wall.view !== false, auto = cfg.palette === 'auto' && wallOn, line = auto || cfg.palette === 'phases', cur = this._phase || real;
    const pal = ['auto', 'grafit', 'ha', 'phases'].map(v => ({ value: v, title: T(`strategy.o_palette_${v}`), sub: T(`setup.pal_${v}_sub`), trailing: this._swatch(v, dark) }));
    const face = { archivo: 'Archivo,system-ui,sans-serif', ha: 'var(--ha-font-family-body,var(--paper-font-body1_-_font-family,inherit))' };
    const fonts = ['archivo', 'ha'].map(v => ({ value: v, title: T(`strategy.o_font_${v}`), sub: T(`setup.font_${v}_sub`), trailing: `<span class="sd-fs" style="font-family:${face[v]}">Aa 08:46</span>` }));
    const body = [`<h3 class="gh">${esc(T('setup.look_colours'))}</h3>`, edChoice({ group: 'palette', label: T('setup.look_colours'), value: cfg.palette, options: pal }),
      `<h3 class="gh">${esc(T('setup.look_type'))}</h3>`, edChoice({ group: 'font', label: T('setup.look_type'), value: cfg.font, options: fonts })];
    // the phase line under the preview label: four text radios, the chosen one underlined in the accent
    const phaseLine = line ? `<span id="sd-ppl">${esc(T('setup.phase_line'))}</span><span role="radiogroup" aria-labelledby="sd-ppl">${SETUP_PHASES.map(p => `<button type="button" class="sd-rd" role="radio" aria-checked="${p === cur ? 'true' : 'false'}" tabindex="${p === cur ? 0 : -1}" data-a="phase" data-k="${p}">${esc(T(`setup.phase_${p}`))}</button>`).join('')}</span>` : '';
    return { title: T('setup.look_title'), intro: T(auto ? 'setup.look_help_wall' : 'setup.look_help'), body: body.join(''), view: auto ? 'wall' : 'home', wall: auto, phaseLine, pin: line && this._phase ? this._phase : '' };
  }

  _s5(m) {
    const { plan, full, lng } = m, T = (k, v) => t(k, v, lng);
    const rows = setupSummary({ plan, full }, this._draft, lng).map(r => edRow({ title: r.label, trailing: `<span class="sd-sv">${esc(r.value)}</span>`, nosort: true, one: true, wrap: true }));
    const body = [`<p class="sd-lead">${esc(T('setup.done_lead'))}</p>`, `<div class="ls sum">${rows.join('')}</div>`, `<h3 class="gh">${esc(T('setup.later_title'))}</h3>`, `<p class="sd-l">${esc(T('arrange.wizard_hint'))}</p>`, `<p class="sd-l">${esc(T('setup.later_edit'))}</p>`];
    return { title: T('setup.done_title'), intro: '', body: body.join(''), view: 'home' };
  }
}
