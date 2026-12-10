// ---------- grafit-cameras: the camera images of the Security view and the room views (spec D10) ----------
// One card, tiles in a CSS grid: a still of every visible camera with its name and state, grouped by room (house wide) or one list
// (`area` or `floor`). The still is HA's own entity_picture, fetched again every 10 s only while the card is on screen and the tab
// is visible; a tap opens HA's more-info (the live stream). Cameras never become keys, so no key grid, Home or wall sees them.
// Needs at call time: normalizeCameras, keyModel, entityState, entityName, glyph, moreInfo, esc, attr, BASE_REGION, GrafitElement.

const CAM_REFRESH_MS = 10000;   // a still is fetched again every 10 s, only while the card is on screen and the tab is visible (spec D10 row)
const CAM_MIN = 240;            // px, the narrowest tile (cameras.css: minmax(min(100%,240px),1fr))
const CAM_GAP = 12;             // px between tiles (cameras.css)
const CAM_PIC_STEP = 160;       // px, the width buckets asked of HA's camera proxy, so a resize does not reload every still
const CAM_PIC_MAX = 1280;
const CAM_DATA = /^data:image\/(?:svg\+xml|png|jpeg|webp|gif)[;,]/;

// the plan room an area belongs to (merged areas count for their target), null when the area is no room
const camRoomOf = (plan, areaId) => (areaId && plan.rooms[areaId] ? areaId : (plan.roomOrder || []).find(r => plan.rooms[r].merged.includes(areaId)) || null);

// the image URL of a camera state, or null when it is not safe: a path of this Home Assistant (never another origin, never a
// protocol relative URL) or a data image (the demo world). tick: refresh counter, width: the proxy's width bucket (0 = none)
function camPic(st, tick, width) {
  const pic = attr(st, 'entity_picture');
  if (typeof pic !== 'string') return null;
  if (CAM_DATA.test(pic)) return pic;   // never a cache buster on a data URI
  if (pic.charAt(0) !== '/' || pic.charAt(1) === '/') return null;
  const extra = [];
  if (width > 0 && pic.startsWith('/api/camera_proxy/')) extra.push(`width=${width}`);
  if (tick > 0) extra.push(`grafit_t=${tick}`);
  return extra.length ? `${pic}${pic.includes('?') ? '&' : '?'}${extra.join('&')}` : pic;
}

// the plan cameras a config shows: only with cameras: true or named in include ids (an area or label include alone does not, the rule
// of glCameraOk), not in `hide`, inside `area` or `floor` when set
function camPlanList(plan, cfg) {
  if (!plan) return [];
  const hide = new Set(cfg.hide || []);
  return Object.values(plan.entities).filter(pe => {
    if (pe.kind !== 'camera' || pe.secondaryOf || hide.has(pe.id)) return false;
    if (cfg.cameras !== true && !cfg.include.ids.includes(pe.id)) return false;
    const room = camRoomOf(plan, pe.area_id);
    if (cfg.area && room !== cfg.area && pe.area_id !== cfg.area) return false;
    if (cfg.floor && (room ? plan.rooms[room].floor_id : pe.floor_id) !== cfg.floor) return false;
    return true;
  });
}

// [{ id, group }]: the group is the room id, else the area id, else '_unassigned'
const camList = ctx => camPlanList(ctx.plan, ctx.cfg).map(pe => ({ id: pe.id, group: camRoomOf(ctx.plan, pe.area_id) || pe.area_id || '_unassigned' }));

// the groups in room order, then areas that are no room by name, then the cameras without an area; the tiles of a group by name
function camGroups(ctx, list, tick = 0, width = 0) {
  const { plan, hass, lng } = ctx, by = new Map();
  for (const it of list) { if (!by.has(it.group)) by.set(it.group, []); by.get(it.group).push(it.id); }
  const title = key => {
    if (key === '_unassigned') return ctx.t('room.unassigned_title');
    const r = plan.rooms[key];
    if (r) return r.name || '';
    return (hass.areas && hass.areas[key] && hass.areas[key].name) || ctx.t('room.unassigned_title');
  };
  const order = (plan.roomOrder || []).filter(k => by.has(k));
  const rest = [...by.keys()].filter(k => !order.includes(k) && k !== '_unassigned').sort((a, b) => title(a).localeCompare(title(b), lng));
  const keys = [...order, ...rest, ...(by.has('_unassigned') ? ['_unassigned'] : [])];
  return keys.map(key => {
    const gt = title(key);
    const items = by.get(key).map(id => {
      const st = hass.states && hass.states[id], pe = plan.entities[id];
      const offline = !st || st.state === 'unavailable';
      const name = entityName(hass, id, pe && pe.cfg && pe.cfg.name, gt || null);
      return { id, name, state: keyModel(ctx.kctx, id).state || entityState(hass, id, ctx.kctx), pic: offline ? null : camPic(st, tick, width), offline };
    }).sort((a, b) => a.name.localeCompare(b.name, lng) || (a.id < b.id ? -1 : 1));
    return { key, title: gt, items };
  });
}

function camTileHtml(ctx, it, eink) {
  const aria = ctx.t('cameras.open_aria', { name: it.name, state: it.state });
  const pic = eink ? '' : `<span class="cam-pic">${glyph('camera')}${it.pic ? `<img src="${esc(it.pic)}" alt="" loading="lazy" decoding="async">` : ''}</span>`;
  return `<li><button class="cam" type="button" data-a="cam-open" data-p="${esc(it.id)}" aria-label="${esc(aria)}">${pic}`
    + `<span class="cam-cap"><span class="cam-n">${esc(it.name)}</span><span class="cam-s">${esc(it.state)}</span></span></button></li>`;
}

function camHtml(ctx, groups) {
  const { area, floor } = ctx.cfg, eink = ctx.screen === 'eink';
  const list = tiles => `<ul class="cam-l">${tiles.map(it => camTileHtml(ctx, it, eink)).join('')}</ul>`;
  let body;
  if (!groups.length) body = `<p class="cam-e">${esc(ctx.t('cameras.none'))}</p>`;
  else if (area || floor) body = list(groups.flatMap(g => g.items));
  else body = groups.map(g => `<div class="cam-g">${g.title ? `<h3 class="cam-gh">${esc(g.title)}</h3>` : ''}${list(g.items)}</div>`).join('');
  return `<section class="cams" aria-labelledby="cam-h"><h2 class="cam-h" id="cam-h">${esc(ctx.t('cameras.title'))}</h2>${body}</section>`;
}

class GrafitCameras extends GrafitElement {
  static normalize(raw) { return normalizeCameras(raw); }
  static get GRID() { return { columns: 12, min_columns: 6, max_columns: 12, rows: 'auto', min_rows: 2 }; }
  // from the plan, never from rendering: two rows of chrome plus three per two cameras
  static cardSize(plan, cfg) { return Math.min(12, 2 + 3 * Math.ceil(camPlanList(plan, cfg).length / 2)); }
  static getStubConfig() { return { type: 'custom:grafit-cameras' }; }

  watch(ctx) { return camList(ctx).map(c => c.id); }
  shell() { return BASE_REGION('body'); }

  regions(ctx) {
    // the plan can change after the last hass object: what is rendered must be watched
    this._watchFor(this._hass);
    // the width bucket the camera proxy is asked for: the tile width at this card width, times the pixel ratio, in steps
    const w = (ctx.size && ctx.size.contentW) || 0, inner = w - (w < 300 ? 24 : 32);
    const cols = Math.max(1, Math.floor((inner + CAM_GAP) / (CAM_MIN + CAM_GAP))), tileW = (inner - (cols - 1) * CAM_GAP) / cols;
    const px = w > 0 ? Math.min(CAM_PIC_MAX, Math.ceil(tileW * (window.devicePixelRatio || 1) / CAM_PIC_STEP) * CAM_PIC_STEP) : 0;
    return { body: camHtml(ctx, camGroups(ctx, camList(ctx), this._camTick || 0, px)) };
  }

  started() {
    this._camTick = this._camTick || 0;
    this._camSeen = true;
    const bump = () => { this._camTick++; this.invalidate(); };
    if (typeof IntersectionObserver === 'function') {
      const io = new IntersectionObserver(entries => {
        const was = this._camSeen;
        this._camSeen = entries.some(e => e.isIntersecting);
        if (this._camSeen && !was) bump();
      }, { rootMargin: '200px' });
      io.observe(this);
      this._offs.push(() => io.disconnect());
    }
    const vis = () => { if (this._camLive()) bump(); };
    document.addEventListener('visibilitychange', vis);
    this._offs.push(() => document.removeEventListener('visibilitychange', vis));
    this._camLoop();
  }

  // at most one timer per card; _timers are cleared on disconnect and started() runs again on the next connect
  _camLoop() {
    this._later(CAM_REFRESH_MS, () => {
      if (this._camLive()) { this._camTick++; this.invalidate(); }
      this._camLoop();
    });
  }

  _camLive() {
    return this._camSeen !== false && !(typeof document !== 'undefined' && document.visibilityState === 'hidden')
      && !this._arr && !this._pv && !this.preview && this._screenNow() !== 'eink';
  }
}
GrafitCameras.prototype.actions = Object.assign(Object.create(GrafitElement.prototype.actions), {
  'cam-open'(id) { if (!this._arr && id) moreInfo(this, id); },
});
