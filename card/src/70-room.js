// ---------- grafit-room: one area as a card (contracts 10.1 and 13, spec 6.6 and 6.8) ----------
// Title line with temperature and humidity, the room sentence, the keys of the plan's room in priority order. When
// the keys do not fit, the last cell becomes "+N" and opens a sheet with every key of the room. Fluid: the
// column count follows the card's own width, the row count its height when the host gives one.
// While arranging (arrange.md 8.3) the card shows every key in the stored order, with no "+N" and no live sort, and the keys are movable (keysArrange).
// The header (name and reading) leads into the room: a link to the room sub-view, else a button to the sheet when keys are hidden (roomOpenKind).
// Needs at call time: normalizeRoom, roomFacts, SENT, keyModel, keyHtml, keysArrange, orderMerge, Arrange, fillByRank, Shared, planCfgOf, Sheet, esc.

const ROOM_FLOW_ROWS = 4;      // key rows when no height is known (a card of rows 'auto' is its content)
const ROOM_GAP = 8;            // px between key rows and columns (room.css)
const ROOM_COMPACT_W = 125;    // content width from which a card is no micro form (a 140 px card has 124 px of content)
const ROOM_SENT_FROM = 200;    // card width from which the sentence shows
const ROOM_HEAD_H = 32;        // title line, a floor of its real height so the estimate never cuts a row that fits
const ROOM_SENT_H = 48;        // the sentence, two lines at most
const ROOM_MORE_H = 48;        // the "+N" row (44 px is the pattern, the touch target guard wants 48) (room.css)
const ROOM_PAD = 24;           // the card's own padding top and bottom, a floor (room.css pads 8 to 16 px)

// the card's own width from its content width: the card pads 8 px up to 140 px, 12 px up to 299 px, else 16 px (room.css)
const roomCardW = c => c + (c < ROOM_COMPACT_W ? 16 : c < 276 ? 24 : 32);

// the narrowest a key may be: 182 px from a 260 px card (22 px of border and padding less, so 160 px of content, a full HA tile column,
// also in a section column of a 1440 px desktop), 120 px below. A long name never widens it: it wraps to two lines and hyphenates (data-hy).
const roomKeyMin = card => card >= 260 ? 182 : 120;

// columns and rows that fit. Columns follow the width, then balance the rows (7 keys are 4+3, never 6+1); rows come from the
// height by rank (title, sentence, first key row stay) else the flow rows. `cut` is what the measured fit took off after a
// render (wrapped names are taller than the estimate), negative: it put rows back into free space.
function roomGrid(size, keyCount, hasSentence, cut = 0) {
  const s = size || {}, w = s.contentW || 0, n = Math.max(0, keyCount | 0);
  const compact = w > 0 && w < ROOM_COMPACT_W;
  const card = roomCardW(w);
  const maxCols = w > 0 ? Math.max(1, Math.floor((w + ROOM_GAP) / (roomKeyMin(card) + ROOM_GAP))) : (s.perRow || [2, 2])[0];
  // fewer keys than columns: one column per key, so the keys spread over the full width (two keys grow to the full width, two per row at most).
  // A lone key fills the card's width, so the card has no empty half
  const balanced = n > maxCols ? Math.ceil(n / Math.ceil(n / maxCols)) : w > 0 ? Math.min(maxCols, Math.max(1, n)) : maxCols;
  const sentOk = !compact && (w <= 0 || card >= ROOM_SENT_FROM);
  let cols = compact ? 1 : balanced, rows = ROOM_FLOW_ROWS;
  const need = Math.max(1, Math.ceil(n / cols));
  if (s.contentH && !compact) {
    const rowH = Math.max(48, s.key || 56) + ROOM_GAP;
    const fit = h => {
      // every block carries the gap below it; the last gap is not there, the card's padding is
      const blocks = [{ id: 'head', rank: 0, h: ROOM_HEAD_H + ROOM_GAP, must: true }];
      if (hasSentence) blocks.push({ id: 'sent', rank: 1, h: ROOM_SENT_H + ROOM_GAP, must: false });
      for (let i = 0; i < need; i++) blocks.push({ id: 'row' + i, rank: 2 + i, h: rowH, must: i === 0 });
      return Math.max(1, fillByRank(blocks, h - ROOM_PAD + ROOM_GAP).shown.filter(b => b.id.startsWith('row')).length);
    };
    rows = fit(s.contentH);
    if (rows < need) rows = fit(s.contentH - ROOM_MORE_H - ROOM_GAP);   // keys are left over: the "+N" row takes its place first
  } else rows = Math.min(rows, need);
  if (!s.contentH && need > rows) cols = maxCols;   // more keys than flow rows: the full width shows the most
  rows = Math.max(1, rows - cut);
  return { cols, rows, base: rows + cut, cap: cols * rows, compact, sentOk };
}

// the plan room of a config: the area id, else the area name (any case)
function roomOf(plan, area) {
  const rooms = (plan && plan.rooms) || {};
  if (rooms[area]) return rooms[area];
  const want = String(area).toLowerCase();
  return Object.values(rooms).find(r => String(r.name).toLowerCase() === want) || null;
}

// the keys to show, as [id, cfgItem|null] in order: a `show` list wins, else the plan's keys without kinds and hidden ones
function roomKeys(cfg, plan, room) {
  const hide = new Set(cfg.hide || []);
  if (cfg.show !== 'auto') return cfg.show.filter(it => !hide.has(it.id)).map(it => [it.id, it]);
  const kinds = cfg.kinds && cfg.kinds.length ? new Set(cfg.kinds) : null;
  return (room.keys || []).filter(id => {
    const pe = plan.entities && plan.entities[id];
    return !hide.has(id) && !(pe && pe.secondaryOf) && (!kinds || (pe && kinds.has(pe.kind)));
  }).map(id => [id, null]);
}

// the header reading as two parts: temperature "20,9°" and humidity "40 %" (a narrow no-break space before % in German), '' when unknown
function roomReading(hass, r, lng, unit) {
  const st = r && hass.states[r.entity];
  const v = st && st.state !== 'unavailable' && st.state !== 'unknown' ? numOf(r.attr ? st.attributes && st.attributes[r.attr] : st.state) : null;
  if (v === null) return '';
  return unit === '°' ? tempText(v, '°C', { short: true, lng }) : lng === 'de' ? unitJoin(numText(num(v, 0, lng)), '%') : numText(num(v, 0, lng)) + '%';
}

// the words all keys of a room share ("Wallbox Garage", "Wallbox Carport") are said once by the room: the keys drop them.
// Three keys or more, so two names never lose their only difference.
function roomNames(models) {
  const aff = models.length >= 3 ? commonAffix(models.map(m => m.name)) : '';
  const low = aff.toLowerCase();
  const drop = n => n.toLowerCase().startsWith(low + ' ') ? n.slice(aff.length + 1) : n.toLowerCase().endsWith(' ' + low) ? n.slice(0, n.length - aff.length - 1) : n;
  const cut = aff ? models.map(m => ({ ...m, name: drop(m.name.trim()).trim() || m.name })) : models;
  // siblings sharing two or more leading words show only what tells them apart (the title keeps the full name)
  const shown = nameSiblings(cut.map(m => m.name));
  return cut.map((m, i) => (shown[i] === m.name ? m : { ...m, name: shown[i] }));
}
// active keys first, then the rest in plan order, offline and unknown last: the keys in view say what the sentence says
const roomRank = m => (m.offline || m.unknown ? 2 : m.on ? 0 : 1);

// true when this dashboard has a sub-view for the room (spec 6.8): a Grafit view card (origin = view id), room views on, a real area.
// 'section' is the origin the section strategy stamps (82-section-strategy.js): a normal HA dashboard, it has no room views.
const roomHasView = (plan, room, origin, more) => !(more === 'sheet' || !origin || origin === 'section' || String(origin).startsWith('room-') ||
  !plan || plan.tier === 'tiny' || plan.synthetic || !room || room.area_id === '_unassigned');

// the sub-view of an area from a card of this dashboard (spec 6.8): `/<dashboard>/room-<area_id>`, null where there is none
function roomViewPath(plan, room, origin, pathname, more) {
  if (!roomHasView(plan, room, origin, more)) return null;
  const seg = String(pathname || '').split('/').filter(Boolean);
  if (!seg.length) return null;
  // two segments or more: dashboard and view; one: the dashboard itself on its first view
  return '/' + (seg.length > 1 ? seg.slice(0, -1) : seg).join('/') + '/room-' + room.area_id;
}

// where the room header leads (issue #5): 'view' when the dashboard has the room's sub-view, 'sheet' when it has none but the card hides
// keys (the sheet shows them), null where there is nowhere else to go: a hand-built card, the room's own sub-view, the loose devices
function roomOpenKind(plan, room, origin, more, rest) {
  if (!origin || String(origin).startsWith('room-') || !room || room.area_id === '_unassigned') return null;
  if (roomHasView(plan, room, origin, more)) return 'view';
  return rest > 0 ? 'sheet' : null;
}

// the area with the most eligible entities, read from the registries directly (the plan threw); null when there is no area
function roomStubArea(hass) {
  const areas = Object.keys((hass && hass.areas) || {}), ents = (hass && hass.entities) || {}, devs = (hass && hass.devices) || {};
  if (!areas.length) return null;
  const count = {};
  for (const id of Object.keys(ents)) {
    const e = ents[id];
    if (!e || e.hidden || e.disabled_by || e.entity_category || REG_INFRA_DOMAINS.has(id.split('.')[0])) continue;
    const a = e.area_id || (e.device_id && devs[e.device_id] && devs[e.device_id].area_id);
    if (a) count[a] = (count[a] || 0) + 1;
  }
  return areas.reduce((best, a) => ((count[a] || 0) > (count[best] || 0) ? a : best), areas[0]);
}
class GrafitRoom extends GrafitElement {
  static normalize(raw) { return normalizeRoom(raw); }
  static get GRID() { return { columns: 12, min_columns: 6, max_columns: 12, rows: 'auto', min_rows: 2, max_rows: 12 }; }
  // 1 + key rows x 2, from the plan only
  static cardSize(plan, cfg, size) {
    const room = plan && cfg && roomOf(plan, cfg.area);
    const n = room ? roomKeys(cfg, plan, room).length : 0;
    return 1 + Math.min(ROOM_FLOW_ROWS, Math.ceil(n / ((size && size.perRow && size.perRow[0]) || 2))) * 2;
  }
  // the preview shows one real room: never the house or the loose devices, the room with the most kinds of device, then the most
  // distinct names (a room of three plugs named alike says nothing), then the most keys
  static getStubConfig(hass) {
    let best = 'home';
    try {
      const plan = Shared.plan(hass, planCfgOf({}));
      const real = plan.roomOrder.filter(id => id !== '_unassigned' && id !== 'home'), pool = real.length ? real : plan.roomOrder;
      const score = id => {
        const r = plan.rooms[id], st = (hass && hass.states) || {};
        const kinds = new Set(r.keys.map(k => { const c = classify(k, hass.entities && hass.entities[k], st[k]); return c && c.kind; }));
        const names = new Set(r.keys.map(k => entityName(hass, k, null, r.name)));
        return [kinds.size, names.size, r.keys.length];
      };
      let top = null;
      for (const id of pool) {
        const sc = score(id), i = top ? sc.findIndex((v, n) => v !== top[n]) : 0;
        if (!top || (i >= 0 && sc[i] > top[i])) { top = sc; best = id; }
      }
    } catch (e) { best = roomStubArea(hass) || best; }
    return { area: best };
  }

  started() { this.screenEl.classList.add('room'); }

  // numeric rows in the grid options (what HA writes when the card is resized) give the card a box of known height (85-host.js)
  setConfig(raw) {
    this._gridOptions = raw && raw.grid_options;
    this._cut = 0; this._noSent = false;
    super.setConfig(raw);
  }
  hostFixed() { return Host.hostFixed.call(this); }
  // the card's own height is a measure only in a fixed host: in a flow it is the content, and fitting rows to it would be circular
  _fitSize(size) { return this.hostFixed() ? size : { ...size, contentH: null }; }
  _room(ctx) { return ctx.plan && roomOf(ctx.plan, ctx.cfg.area); }

  watch(ctx) {
    const room = this._room(ctx), ids = new Set();
    if (!room) return ids;
    [...room.keys, ...room.contacts, ...room.air].forEach(id => ids.add(id));
    ctx.cfg.show !== 'auto' && ctx.cfg.show.forEach(it => ids.add(it.id));
    [room.temp, room.humidity].forEach(r => r && ids.add(r.entity));
    return ids;
  }

  shell() { return '<div class="rm-head" data-r="head"></div><div class="rm-sent" data-r="sent"></div><div class="rm-keys" data-r="keys"></div>'; }

  // a re-render is due when the column or row count changed, not only the size class
  layoutChanged(state) {
    const g = this._grid;
    if (!g || !this._cfg) return super.layoutChanged(state);
    const n = this._count != null ? this._count : 0, now = roomGrid(this._fitSize(state), n, g.sent, 0);
    if (now.cols === g.cols && now.base === g.base && now.compact === g.compact && now.sentOk === g.sentOk && !super.layoutChanged(state)) return false;
    this._cut = 0; this._noSent = false;   // a new box: the measured cut starts again
    return true;
  }

  regions(ctx) {
    const { cfg, plan, hass, lng, t } = ctx, room = this._room(ctx);
    if (!room) return { head: `<h3 class="rm-title">${esc(t('room.missing', { area: cfg.area }))}</h3>`, sent: '', keys: '' };
    const loose = room.area_id === '_unassigned';
    const title = room.name || t(loose ? 'room.unassigned_title' : 'room.home_title');   // the synthetic room has no name: never an empty heading
    const keys = roomKeys(cfg, plan, room), facts = cfg.sentence ? roomFacts(plan, room, hass, ctx.now, { shown: keys.map(([id]) => id) }) : [];
    let all = roomNames(keys.map(([id, item]) => keyModel(ctx.kctx, id, item)));
    // a show list keeps its own order, so does a room the user arranged (offline keys stay in place); arranging shows the order of the normal view
    const arr = this._arr && cfg.show === 'auto';
    if (cfg.show === 'auto' && !room.arranged) all = all.map((m, i) => [m, i]).sort((a, b) => roomRank(a[0]) - roomRank(b[0]) || a[1] - b[1]).map(x => x[0]);
    if (arr) {
      const ids = all.map(m => m.id), ord = Arrange.order('keys', room.area_id, ids);
      if (ord === ids) Arrange.seed(room.area_id, ids);
      if (ord !== ids) all = orderMerge(ord, ids).map(id => all.find(m => m.id === id));
      const role = t('arrange.role');
      all = all.map(m => ({ ...m, arr: role }));
    }
    const size = this._fitSize(ctx.size);
    // a micro card and a narrow one have no room for a sentence; the estimate then counts none
    const probe = roomGrid(size, all.length, false, 0);
    const text = probe.sentOk && facts.length && !this._noSent ? bindNum(SENT[lng].room(facts)) : '';
    const grid = roomGrid(size, all.length, !!text, this._cut);
    this._grid = { cols: grid.cols, rows: grid.rows, base: grid.base, sent: !!text, compact: grid.compact, sentOk: grid.sentOk, hidden: 0 };
    this._count = all.length;
    // a micro card shows one key (the first active one) and "+N" opens the room with all of them
    // a "+1" row is as tall as the key it hides: that key shows instead (the micro form has one key by design)
    const cap = arr ? all.length : grid.compact ? 1 : all.length - grid.cap === 1 ? all.length : grid.cap, shown = all.slice(0, cap), rest = all.length - shown.length;
    this._grid.hidden = rest;
    this._cols = grid.compact ? 1 : grid.cols;
    const more = rest > 0
      ? `<button class="rm-more" type="button" data-a="room-more" data-p="${esc(room.area_id)}" data-k="rm-more" ` +
        `aria-label="${esc(t(grid.compact ? 'room.open_aria' : 'room.more_aria', { n: rest, room: title }))}">${esc(t('room.more_n', { n: rest }))}</button>`
      : '';
    if (this._sheetRoom === room.area_id && Sheet.isOpen()) Sheet.update(this, this._sheetModel(ctx, room, keys));   // an open sheet follows the states
    const parts = cfg.climate ? [roomReading(hass, room.temp, lng, '°'), roomReading(hass, room.humidity, lng, '%')] : [];
    const read = parts[0] || parts[1]
      ? `<span class="rm-read">${parts[0] ? `<span>${esc(parts[0])}</span>` : ''}${parts[0] && parts[1] ? '<span class="rm-sep"> \u00b7 </span>' : ''}${parts[1] ? `<span class="rm-hum">${esc(parts[1])}</span>` : ''}</span>`
      : '';
    // the header leads into the room (issue #5): never while arranging (the card is inert, cards and keys are lifted) nor in the micro form ("+N" opens it there)
    let open = !this._arr && !grid.compact ? roomOpenKind(plan, room, cfg.origin, cfg.more, rest) : null;
    // a strategy preview (_pv) has no real path; anywhere else the link names its target, so a modified click opens it in a new tab
    const href = open === 'view' && !this._pv ? roomViewPath(plan, room, cfg.origin, typeof location !== 'undefined' ? location.pathname : '', cfg.more) : null;
    if (open === 'view' && !this._pv && !href) open = rest > 0 ? 'sheet' : null;   // no dashboard segment in the path: the sheet rule
    const name = `<h3 class="rm-title">${esc(title)}${open ? '<span class="rm-chev" aria-hidden="true"></span>' : ''}</h3>${read}`;
    const attrs = `data-a="room-more" data-p="${esc(room.area_id)}" data-k="rm-open"`;
    const head = open === 'view'
      ? `<a class="rm-open" ${attrs}${href ? ` href="${esc(href)}"` : ''} aria-label="${esc(t('roomnav.open_aria', { room: title }))}">${name}</a>`
      : open === 'sheet'
        ? `<div class="rm-open" role="button" tabindex="0" ${attrs} aria-label="${esc(t('roomnav.sheet_aria', { room: title }))}">${name}</div>`
        : name;
    return {
      head,
      // the loose devices say what they are and where to give them a room (the link is the one of the setup wizard)
      sent: loose
        ? `<p>${esc(t('room.unassigned_note'))}</p><button class="rm-more" type="button" data-a="nav" data-p="/config/areas">${esc(t('strategy.assign_areas'))}</button>`
        : text ? `<p>${esc(text)}</p>` : '',
      // a room of nothing but a reading is one row: no empty body
      keys: shown.length ? `<div class="rm-grid" style="--cols:${this._cols};--n:${shown.length}">${shown.map(m => keyHtml(m)).join('')}</div>${more}` : more,
    };
  }

  // arrange mode: the keys follow Arrange and are movable (keysArrange); a lifted key is not re-rendered under the pointer, the drop's commit renders again
  render() {
    if (this._arr && this.root && this.root.querySelector('.rm-grid [data-arr="lifted"]')) return;
    this.toggleAttribute('data-fixed', this.hostFixed());
    super.render();
    this.screenEl.classList.toggle('rm-compact', !!(this._grid && this._grid.compact));
    if (!this._arr) this._settle();
    keysArrange(this, {
      region: '[data-r="keys"]', grid: () => (this._cfg.show === 'auto' ? this.root.querySelector('.rm-grid') : null), cols: () => this._cols || 1,
      full: () => { const r = this._room(this.ctx), A = Arrange; return r ? A.order('keys', r.area_id, (A.base && A.base.keys[r.area_id]) || r.keys) : []; },
      commit: full => { const r = this._room(this.ctx); if (r) Arrange.commit('keys', r.area_id, full); },
    });
  }

  // Measured fit (fixed host only): the estimate cannot know how far names wrap, so while the card is cut it drops one key row,
  // then the sentence, and renders again. The title and the first key row stay. When the box has a free key row and keys are
  // still hidden, one row is put back (and taken off again if it clips): a fixed card fills its height before it says "+N".
  _settle() {
    const el = this.screenEl;
    if (this._settling || !el || !this._grid) return;
    const fixed = this.hostFixed();
    this._settling = true;
    try {
      // a flow host has no height of its own: its content is its height, unless the grid stretches it to a taller neighbour
      for (let i = 0; fixed && i < 12 && HomeView.homeClipped.call(this, [el]); i++) {
        if (this._grid.rows > 1) this._cut++;
        else if (this._grid.sent && !this._grid.compact) this._noSent = true;   // the summary line is one short line, it stays
        else break;
        super.render();
      }
      const hostH = this.getBoundingClientRect().height;
      for (let i = 0; i < 12 && this._grid.hidden > 0 && !this._grid.compact && this._freeRow(); i++) {
        this._cut--;
        super.render();
        // a flow card must stay inside the box the grid gave it: a row that grows the card past it goes again
        if (fixed ? HomeView.homeClipped.call(this, [el]) : el.getBoundingClientRect().height > hostH + 1) { this._cut++; super.render(); break; }
      }
    } finally { this._settling = false; }
  }

  // true when the empty space under the content holds one more key row (and the "+N" row stays), measured against the host
  // (a stretched flow card is as tall as its host, the screen only as tall as its content)
  _freeRow() {
    const el = this.screenEl, grid = el.querySelector('.rm-grid'), key = grid && grid.querySelector('.key');
    if (!key) return false;
    const box = this.getBoundingClientRect(), last = el.lastElementChild.getBoundingClientRect(), pad = parseFloat(getComputedStyle(el).paddingBottom) || 0;
    return box.bottom - pad - last.bottom >= key.getBoundingClientRect().height + ROOM_GAP;
  }

  _sheetModel(ctx, room, keys) {
    return { id: 'room-' + room.area_id, title: room.name || ctx.t(room.area_id === '_unassigned' ? 'room.unassigned_title' : 'room.home_title'), keys: keys.map(([id, item]) => keyModel(ctx.kctx, id, item)), moreInfo: null };
  }
}

GrafitRoom.prototype.actions = Object.assign(Object.create(GrafitElement.prototype.actions), {
  'room-more'() {
    const ctx = this.ctx, room = this._room(ctx);
    if (!room) return;
    // a card of a grafit strategy dashboard opens the room sub-view (spec 6.8); anywhere else the sheet
    // the strategy sets more: 'sheet' when it builds no room sub-views
    const path = !this._preview && roomViewPath(ctx.plan, room, ctx.cfg.origin, typeof location !== 'undefined' ? location.pathname : '', ctx.cfg.more);
    if (path) { this.actions.nav(path); return; }
    this._sheetRoom = room.area_id;
    this.open(this._sheetModel(ctx, room, roomKeys(ctx.cfg, ctx.plan, room)));
  },
});
