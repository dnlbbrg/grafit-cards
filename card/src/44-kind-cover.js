// ---------- Kinds cover, gate, valve (contracts 10.1, spec 5) ----------
// Registers KEY_KINDS.cover/gate/valve: key model (state word, LED), sheet (position and tilt rails, Auf Stopp Zu,
// time since for the gate) and the inline position rail. Taps and confirm come from KIND_SPEC (12-classify).
// Needs at call time: keyModel, entityName (40-key), numOf, featureOn, attr (00-util). Names start with cover.
const COVER_LIVE = new Set(['open', 'opening', 'closing']);
const COVER_CMDS = ['open', 'stop', 'close'];

// position 0..100 or null when the entity reports none
const coverPos = st => { const p = numOf(attr(st, 'current_position')); return p === null ? null : clamp(p, 0, 100); };
const coverPct = (kctx, n) => `${kctx.fmt && typeof kctx.fmt.num === 'function' ? kctx.fmt.num(n) : n} %`;

// the one relative-time phrase of every kind ("seit 2 Std.", "for 2 h"): whole minutes, hours or days since an ISO time;
// '' when it does not parse
function kindSince(kctx, iso) {
  const then = Date.parse(iso), now = kctx.now ? +kctx.now : Date.now();
  if (!Number.isFinite(then)) return '';
  const min = Math.max(0, Math.floor((now - then) / 60000)), tt = kctx.t;
  if (min < 1) return tt('kind.since.now');
  if (min < 60) return tt('kind.since.min', { n: min });
  if (min < 1440) return tt('kind.since.hour', { n: Math.floor(min / 60) });
  return min < 2880 ? tt('kind.since.yesterday') : tt('kind.since.day', { n: Math.floor(min / 1440) });
}

// the word or figure of the key: cover shows its position, gate and valve Offen/Zu (gate adds the time since)
function coverState(kctx, kind, st, withAge = true) {
  const tt = kctx.t, s = st.state;
  if (s === 'opening' || s === 'closing') return tt(`kind.${kind}.state_moving`);
  const pos = kind === 'cover' && s !== 'closed' ? coverPos(st) : null;
  const word = s === 'closed' ? tt(`kind.${kind}.state_closed`) : pos !== null ? coverPct(kctx, pos) : tt(`kind.${kind}.state_open`);
  const age = kind === 'gate' && withAge ? kindSince(kctx, st.last_changed) : null;
  return age ? `${word} · ${age}` : word;
}

function coverRail(kctx, id, st, kind) {
  const pos = coverPos(st) ?? (st.state === 'closed' ? 0 : 100), valve = kind === 'valve';
  return { id, attr: 'position', min: 0, max: 100, step: 1, value: pos, text: coverPct(kctx, pos),
    label: kctx.t(valve ? 'kind.valve.position' : 'kind.cover.position'),
    call: { domain: valve ? 'valve' : 'cover', service: valve ? 'set_valve_position' : 'set_cover_position', field: 'position' } };
}

function coverTiltRail(kctx, id, st) {
  const tilt = clamp(numOf(attr(st, 'current_tilt_position')) ?? 0, 0, 100);
  return { id, attr: 'tilt', min: 0, max: 100, step: 1, value: tilt, text: coverPct(kctx, tilt), label: kctx.t('kind.cover.tilt'),
    call: { domain: 'cover', service: 'set_cover_tilt_position', field: 'tilt_position' } };
}

// The head word of the sheet: Offen, Zu or Teilweise offen. The position figure is the rail's, so it appears once;
// a gate adds the time since, a moving cover says so.
function coverHead(kctx, kind, st) {
  const tt = kctx.t, s = st.state, pos = kind === 'gate' ? null : coverPos(st);
  if (s === 'opening' || s === 'closing') return tt(`kind.${kind}.state_moving`);
  const word = s === 'closed' || pos === 0 ? tt(`kind.${kind}.state_closed`) : pos !== null && pos < 100 ? tt('kind.cover.partial') : tt(kind === 'cover' ? 'kind.cover.head_open' : `kind.${kind}.state_open`);
  const age = kind === 'gate' ? kindSince(kctx, st.last_changed) : '';
  return age ? `${word} · ${age}` : word;
}

// Auf Stopp Zu, only the commands the entity supports, each with an icon. The button of the current state is the selected
// one (on and disabled: tonal with a check, sheet.css), the other is the plain available action; while the cover moves or
// stands part way neither is selected and both stay usable. Stop is live only while moving or part way.
const COVER_ICON = { open: 'arrow-up', stop: 'stop', close: 'arrow-down' };
function coverWords(kctx, id, st, cls, kind) {
  const have = { open: cls.caps.open, stop: cls.caps.stop, close: cls.caps.close };
  const s = st.state, pos = kind === 'cover' ? coverPos(st) : null, moving = s === 'opening' || s === 'closing';
  const shut = s === 'closed' || (pos === 0 && !moving), full = s === 'open' && (pos === null || pos === 100);
  const part = s === 'open' && pos !== null && pos > 0 && pos < 100;
  const off = { open: full || s === 'opening', stop: !(moving || part), close: shut || s === 'closing' };
  const on = { open: full, close: shut };
  const options = COVER_CMDS.filter(c => have[c]).map(c => ({ value: c, text: kctx.t(`kind.${kind}.cmd_${c}`), glyph: COVER_ICON[c], showText: true,
    on: !!on[c], ...(off[c] ? { disabled: true } : {}) }));
  return options.length ? { id, label: kctx.t(`kind.${kind}.controls`), options, action: 'cover-cmd', actions: true } : null;
}

function coverKind(kind) {
  return {
    model(kctx, base, cls, st) {
      if (!st || st.state === 'unavailable' || st.state === 'unknown') return null;
      const on = COVER_LIVE.has(st.state);
      return { state: coverState(kctx, kind, st), on, led: cls.controllable ? on : null };
    },
    sheet(kctx, id, cls, st) {
      const km = keyModel(kctx, id), live = st && st.state !== 'unavailable' && st.state !== 'unknown';
      if (kindIsDown(st)) return kindDownSheet(kctx, id, km.name, st);
      const m = { id, title: km.name, cap: live ? coverHead(kctx, kind, st) : km.state, moreInfo: id };
      if (!live) return m;
      const words = coverWords(kctx, id, st, cls, kind);
      if (words) m.words = [words];
      const rails = [];
      if (cls.caps.position) rails.push(coverRail(kctx, id, st, kind));
      if (kind === 'cover' && featureOn(st, 128)) rails.push(coverTiltRail(kctx, id, st));
      if (rails.length) m.rails = rails;
      return m;
    },
    inline(kctx, id, cls, st) {
      return kind !== 'gate' && cls.caps.position && st && st.state !== 'unavailable' && st.state !== 'unknown' ? coverRail(kctx, id, st, kind) : null;
    },
  };
}

KEY_KINDS.cover = coverKind('cover');
KEY_KINDS.gate = coverKind('gate');
KEY_KINDS.valve = coverKind('valve');

// the word row of the sheet: data-p is open, stop or close, data-e the entity; the service is <command>_<domain>
if (typeof GrafitElement !== 'undefined') {
  GrafitElement.prototype.actions['cover-cmd'] = function (p, el) {
    const id = el.dataset.e, domain = String(id || '').split('.')[0];
    if (!COVER_CMDS.includes(p) || (domain !== 'cover' && domain !== 'valve')) return;
    this.call(domain, `${p}_${domain}`, { entity_id: id });
  };
}
