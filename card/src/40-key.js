// ---------- Key model and key cap (contracts section 10.1, spec section 5) ----------
// keyModel() builds the generic part of a key; KEY_KINDS[kind].model (files 43 to 49) refines it. keyHtml() renders the
// model as one <button> (or a button plus its inline control). Needs at call time: classify, KIND_SPEC, glyphFor, glyph,
// railHtml, wordRowHtml, moreInfo, esc, attr. Load order: nothing here runs at evaluation time except the empty table.
const KEY_KINDS = {};   // registered by 43 to 49: { model(kctx, base, cls, state), sheet(kctx, id, cls, state), inline?(kctx, id, cls, state) }

// states that light the LED ring (a kind's model may decide otherwise)
const KEY_ON = new Set(['on', 'open', 'opening', 'unlocked', 'unlocking', 'playing', 'cleaning', 'mowing', 'active', 'heat', 'cool']);
// vocabulary of the generic state word (the kinds add their own)
const KEY_WORD = { on: 'state.on', off: 'state.off', open: 'state.open', closed: 'state.closed', opening: 'state.moving',
  closing: 'state.moving', unavailable: 'state.offline', unknown: 'state.unknown' };

// the area name is cut out of a friendly name wherever it stands as a whole word: "Rollladen Wohnzimmer rechts" in
// Wohnzimmer is "Rollladen rechts", "Kitchenette" is not "Kitchen" plus "ette". Never down to an empty name.
const keyEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function keyStrip(name, areaName) {
  if (!areaName) return name;
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${keyEsc(areaName.trim())}(?![\\p{L}\\p{N}])`, 'iu');
  if (!areaName.trim() || !re.test(name)) return name;
  const cut = name.replace(re, ' ').replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-:_·]+|[\s\-:_·]+$/g, '');
  return cut ? cut.charAt(0).toUpperCase() + cut.slice(1) : name;
}

// HA joins device name and entity name: "Leselampe (rechts) Leselampe". A trailing word that already stands earlier in
// the name is dropped ("Spülmaschine Steckdose Spülmaschine" is "Spülmaschine Steckdose"); a single word stays. A long word
// with a typo of the house ("Spülamschine", two letters off) counts as the same word: the raw name is kept, never doubled.
const keyNear = (a, b) => {
  if (a === b) return true;
  if (a.length < 8 || b.length < 8 || Math.abs(a.length - b.length) > 2) return false;
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length] <= 2;
};
function keyDedupe(name) {
  const words = name.split(/\s+/), bare = w => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  while (words.length > 1) {
    const last = bare(words[words.length - 1]);
    if (last.length < 3 || !words.slice(0, -1).some(w => keyNear(bare(w), last))) break;
    words.pop();
  }
  return words.join(' ');
}
const keyClean = (name, areaName) => keyDedupe(keyStrip(name, areaName));

// spec 5: hass.formatEntityName(state, cfgName) if present, else cfgName, else friendly name without the area, else object id
function entityName(hass, id, cfgName, areaName) {
  const st = hass && hass.states && hass.states[id];
  if (st && hass && typeof hass.formatEntityName === 'function') {
    try {
      const n = hass.formatEntityName(st, cfgName);
      if (typeof n === 'string' && n) return cfgName ? n : keyClean(n, areaName);   // a configured name is the user's choice, never cleaned
    } catch (e) { /* the feature test passed but the call did not: use the own rule */ }
  }
  if (cfgName) return String(cfgName);
  const friendly = attr(st, 'friendly_name');
  if (friendly) return keyClean(String(friendly), areaName);
  return String(id).split('.').slice(1).join('.') || String(id);
}

// a number with its unit, "21,5 °C" (narrow no-break space before °C, °F and %, no-break space before other units)
// precision of a reading by unit: power in whole watts, energy and kW with one decimal, anything else at most two (21.5 stays 21.5)
const keyDecimals = u => (/^(W|VA|Wh)$/.test(u || '') ? 0 : /^(kW|kWh|MWh)$/.test(u || '') ? 1 : null);
function keyFigure(st, kctx) {
  const v = Number(st.state), u = attr(st, 'unit_of_measurement'), dec = keyDecimals(u);
  const r = +v.toFixed(dec === null ? 2 : dec);   // 182.198168 kWh is 182.2 kWh, never the raw state
  const f = kctx.fmt && typeof kctx.fmt.num === 'function';
  const n = numText(f ? kctx.fmt.num(r, dec) : (dec === null ? String(r) : r.toFixed(dec)).replace('.', kctx.lng === 'de' ? ',' : '.'));
  return unitJoin(n, u);
}

// the word prefix or suffix all names of a grid share ("Lautsprecher Küche", "Lautsprecher Bad" share "Lautsprecher"), so a
// grid can drop it from every key. Needs two or more names and at least one word left in each; the prefix wins; '' else.
function commonAffix(names) {
  const w = (names || []).map(n => String(n || '').trim().split(/\s+/).filter(Boolean));
  if (w.length < 2 || w.some(x => x.length < 2)) return '';
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const room = Math.min(...w.map(x => x.length)) - 1;   // one word stays in the shortest name
  let p = 0;
  while (p < room && w.every(x => same(x[p], w[0][p]))) p++;
  if (p) return w[0].slice(0, p).join(' ');
  let q = 0;
  while (q < room && w.every(x => same(x[x.length - 1 - q], w[0][w[0].length - 1 - q]))) q++;
  return q ? w[0].slice(w[0].length - q).join(' ') : '';
}

// spec 5: offline and unknown first (never the formatter's "Unavailable"), then hass.formatEntityState, else the own word
function entityState(hass, id, kctx) {
  const st = hass && hass.states && hass.states[id], tt = kctx.t;
  if (!st || st.state === 'unavailable') return tt('state.offline');
  if (st.state === 'unknown') return tt('state.unknown');
  if (typeof hass.formatEntityState === 'function') {
    try {
      const s = hass.formatEntityState(st);
      if (typeof s === 'string' && s) return s;
    } catch (e) { /* use the own formatter */ }
  }
  if (KEY_WORD[st.state]) return tt(KEY_WORD[st.state]);
  if (st.state !== '' && Number.isFinite(Number(st.state))) return keyFigure(st, kctx);
  return String(st.state);
}

// the HA action shape of a config (`tap`, `hold`) as an Action; null when there is none (the caller keeps its default)
function actionOf(cfgAction, entityId) {
  if (!cfgAction || typeof cfgAction !== 'object') return null;
  const a = cfgAction.action;
  if (a === 'none') return { type: 'none' };
  if (a === 'more-info') return { type: 'more-info' };
  if (a === 'toggle') return { type: 'service', domain: 'homeassistant', service: 'toggle', data: { entity_id: entityId } };
  if (a === 'navigate') return typeof cfgAction.navigation_path === 'string' && cfgAction.navigation_path ? { type: 'navigate', path: cfgAction.navigation_path } : null;
  if (a === 'perform-action' || a === 'call-service') {
    const [domain, service] = String(cfgAction.perform_action || cfgAction.service || '').split('.');
    if (!domain || !service) return null;
    const data = { ...(cfgAction.data || {}) }, target = cfgAction.target || {};
    data.entity_id = target.entity_id || data.entity_id || entityId;
    return { type: 'service', domain, service, data };
  }
  return null;
}

// a classification for ids classify() never shows (a user can still name one as a key)
const keyFallbackCls = id => ({ kind: 'generic', domain: String(id).split('.')[0], dc: null, caps: {}, auto: 'sub', rank: 10,
  primary: false, controllable: false, group: null, provisional: false, glyph: 'generic' });

function keyModel(kctx, id, cfgItem = null) {
  const { hass, plan } = kctx, tt = kctx.t;
  const st = hass.states && hass.states[id], reg = hass.entities && hass.entities[id];
  const cls = classify(id, reg, st) || keyFallbackCls(id);
  const pe = plan && plan.entities && plan.entities[id];
  const cfg = cfgItem || (pe && pe.cfg) || null;
  const room = pe && pe.area_id && plan.rooms && plan.rooms[pe.area_id];
  const spec = KIND_SPEC[cls.kind] || KIND_SPEC.generic;
  const offline = !st || st.state === 'unavailable', unknown = !!st && st.state === 'unknown';
  // a script or scene in an area the plan shows no room for (hidden, or not a room of keys) still knows its area from the registry
  const areaId = (pe && pe.area_id) || (reg && reg.area_id), area = room || (areaId && hass.areas && hass.areas[areaId]);
  const short = entityName(hass, id, cfg && cfg.name, area && area.name);
  // a list across rooms (kctx.mixed): a one-word name lost its room ("Light"), so it says the room again ("Kitchen Light")
  const name = kctx.mixed && room && room.name && !(cfg && cfg.name) && !/\s/.test(short.trim()) && short.toLowerCase() !== String(room.name).toLowerCase() ? `${room.name} ${short}` : short;
  const own = cfg && actionOf(cfg.tap, id);   // a configured tap replaces the default and its confirm
  const tap = offline ? { type: 'none' } : own || spec.tap(cls, st);
  const hold = offline ? { type: 'sheet' } : (cfg && actionOf(cfg.hold, id)) || { type: 'sheet' };
  const confirm = offline || own ? null : spec.confirm(cls, st, { anyoneHome: kctx.anyoneHome }) || null;
  const rows = cfg && cfg.rows != null ? cfg.rows : kctx.rows;   // grafit-key passes its grid rows
  const base = {
    id, kind: cls.kind, form: kctx.size && kctx.size.w === 'xs' || rows === 1 ? 'compact' : 'key',
    name, title: name, state: entityState(hass, id, kctx),
    on: !offline && !!st && KEY_ON.has(st.state), toggle: tap.type === 'service' && tap.service === 'toggle',
    led: cls.controllable ? !offline && !!st && KEY_ON.has(st.state) : null,
    offline, unknown, wait: !!kctx.waiting(id), error: !!kctx.failed(id),
    glyph: glyphFor(cls, st), icon: (cfg && cfg.icon) || (reg && reg.icon) || null,
    tap, hold, confirm, armed: false, inline: null,
  };
  const kk = KEY_KINDS[cls.kind];
  const m = { ...base, ...(kk && kk.model ? kk.model(kctx, base, cls, st) : null) };
  // what a kind may not change: an unavailable key has no tap, and the state words of failure, offline and unknown stand
  if (m.offline) Object.assign(m, { tap: { type: 'none' }, hold: { type: 'sheet' }, confirm: null, on: false, led: m.led === null ? null : false });
  if (m.offline) m.state = tt('state.offline');
  else if (m.unknown) m.state = tt('state.unknown');
  if (base.error) m.state = tt('state.error');   // a failed service call; a kind's own error tone (probe fault) keeps its own word
  m.armed = !!m.confirm && kctx.confirming(id) === m.confirm;
  if (m.armed) m.state = tt('key.confirm_again', { action: tt(m.confirm) });
  if (rows >= 3 && m.form !== 'compact' && kk && kk.inline) {
    m.inline = kk.inline(kctx, id, cls, st) || null;
    if (m.inline) m.form = 'inline';
  }
  return m;
}

// svg markup for a glyph name or ready markup; the glyph is decoration; the visible text (name, space, state) names the button, so no aria-label can disagree with it (WCAG 2.5.3)
const keyGlyph = g => (/^<svg/.test(g) ? g : glyph(g)).replace('<svg ', '<svg aria-hidden="true" focusable="false" ');

// the state as html: numbers and their units never part, a negative number has the real minus. "Offen · seit 1 Std." keeps
// the dot at the end of the line before: a no-break space joins it to the word in front, the words after it are one nowrap
// unit (.sv), and the break falls after the dot. The whole segment (.sg) is what a narrow glance key hides.
const KEY_UNIT = /(\d) (?=(?:°[CF]|%|k?Wh?|[mk]?V|m?A|Hz|hPa|ppm|lx|mm|km|min|Min\.?|Std\.?|h|s)(?![\p{L}\p{N}]))/gu;
function keyStateHtml(state) {
  const seg = String(state).split(' · ').map(x => numText(x).replace(KEY_UNIT, (_, d) => d + '\u00A0').replace(/(\d)\u00A0(°[CF]|%)/g, '$1\u202F$2'));
  return seg.length < 2 ? esc(seg[0]) : `${esc(seg[0])}` + seg.slice(1).map(x => `\u00A0<span class="sg">· <span class="sv">${esc(x)}</span></span>`).join('');
}

// a trailing number or one or two letters ("Leuchtmittel 2", "Lampe A") stays with the word before it, never alone on a line
const keyNameHtml = name => esc(name).replace(/\s+(\(?\d{1,4}\)?|[^\s&;]{1,2})$/u, '\u00A0$1');

// the icon of a key model as markup: a configured HA icon wins (contract), except the filled plug and socket art that
// sits heavy among the outline set: those draw the kind's own outline glyph
const keyIcon = m => (m.icon && !/^mdi:power-(plug|socket)/.test(m.icon) ? `<ha-icon icon="${esc(m.icon)}" aria-hidden="true"></ha-icon>` : keyGlyph(m.glyph));

function keyHtml(m) {
  const cls = ['key', `k-${m.kind}`, m.on && 'on', m.offline && 'off-line', m.wait && 'wait', m.armed && 'armed',
    m.error && 'err', m.unknown && 'unk', `f-${m.form}`].filter(Boolean).join(' ');
  const icon = keyIcon(m);
  const led = m.led === null ? '' : `<i class="led${m.led ? ' on' : ''}" aria-hidden="true"></i>`;
  const inline = m.form === 'inline' && m.inline;
  // data-rid marks the movable element of a key (arrange mode): the button, or the wrapper of an inline key. `m.arr` (the role word) and `m.faded`
  // are only set by a card that arranges its keys (a key of another phase is faded).
  const rid = `data-rid="${esc(m.id)}" `;
  const button = `<button class="${cls}" data-a="key" data-p="${esc(m.id)}" data-hold="${esc(m.id)}" data-k="key-${esc(m.id)}" ${inline ? '' : rid}` +
    `${m.arr ? `aria-describedby="arr-help" aria-roledescription="${esc(m.arr)}" ` : ''}${m.faded ? 'style="opacity:.55" ' : ''}` +
    `${m.toggle ? `aria-pressed="${m.on ? 'true' : 'false'}" ` : ''}${m.wait ? 'aria-busy="true" ' : ''}` +
    `title="${esc(m.title)}"><span class="kg">${icon}</span><span class="kn">${keyNameHtml(m.name)}</span> ` +
    `<span class="ks">${fxText(`ks-${m.id}-${m.state}`, keyStateHtml(m.state))}</span>${led}</button>`;
  if (!inline) return button;
  const control = Array.isArray(m.inline.options) ? wordRowHtml(m.inline) : railHtml(m.inline);
  return `<div class="keyin" ${rid}data-k="keyin-${esc(m.id)}">${button}<div class="kin">${control}</div></div>`;
}

// Arrange mode of the keys of a card (arrange.md 8.3 and 8.4): the keys are movable exactly while the card arranges. Call it after every render. The
// reorder primitive is attached to the region element `o.region` (a selector in the card's shadow root), not to the whole card, so a press anywhere else on
// the card still belongs to the container that moves the card (innermost root wins). A key is its own handle (a mouse drags it, touch holds 350 ms, Enter
// or Space lifts it, arrows move it). `o.grid()` is the element whose children are the keys (null: nothing moves), `o.cols()` its column count, `o.full()`
// the full order the shown keys are part of and `o.commit(full)` takes the new full order. The "arr-help" description and the live region sit in the
// card's shadow root next to the screen.
const KEY_SR = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
function keysArrange(card, o) {
  const el = card._arr && card._connected && card.root ? card.root.querySelector(o.region) : null;
  if (card._keysOff && card._keysEl === el) return;
  if (card._keysOff) card._keysOff();
  if (!el) return;
  const lng = lang(card._hass), sr = card.root;
  const live = document.createElement('div'), help = document.createElement('span');
  live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite'); live.style.cssText = KEY_SR;
  help.id = 'arr-help'; help.style.cssText = KEY_SR; help.textContent = t('ui.drag_help', undefined, lng);
  sr.append(live, help);
  const off = reorderAttach(el, {
    items: () => { const g = o.grid(); return g ? [...g.children].filter(n => n.dataset && n.dataset.rid) : []; },
    idOf: n => n.dataset.rid,
    labelOf: n => { const k = n.querySelector('.kn'); return ((k || n).textContent || '').trim(); },
    handleOf: n => (n.localName === 'button' ? n : n.querySelector('button.key')),
    layout: 'grid', cols: o.cols, hold: 350, edge: () => (typeof Arrange !== 'undefined' && Arrange.edge ? Arrange.edge() : null),
    commit: order => o.commit(orderWrite(o.full(), order)),
    announce: text => { live.textContent = text; },
    t: k => (STRINGS[lng] && STRINGS[lng][k]) ?? STRINGS.en[k] ?? '',
  });
  const detach = () => {
    if (card._keysOff !== detach) return;
    off(); live.remove(); help.remove();
    card._keysOff = card._keysEl = null;
  };
  card._keysOff = detach;
  card._keysEl = el;
  card._offs.push(detach);   // the card leaving the page detaches too
}

// tap and hold: a service through the element (it marks the key as waiting), a sheet of the kind, more-info, a path
async function runAction(el, action, entityId) {
  if (!action) return;
  if (action.type === 'service') { await el.call(action.domain, action.service, action.data); return; }
  if (action.type === 'navigate') { el.actions.nav.call(el, action.path); return; }
  if (action.type === 'sheet') {
    const kctx = el.ctx.kctx, st = kctx.hass.states[entityId];
    const cls = classify(entityId, kctx.hass.entities && kctx.hass.entities[entityId], st);
    const kk = cls && KEY_KINDS[cls.kind];
    if (kk && kk.sheet) { el.open(kk.sheet(kctx, entityId, cls, st)); return; }
  }
  if (action.type === 'more-info' || action.type === 'sheet') moreInfo(el, entityId);   // a kind without a sheet falls back to HA
}
