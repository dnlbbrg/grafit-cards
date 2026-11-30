// ---------- Kinds climate, water, humidifier, temp, humidity, air (contracts 10.1, spec 5) ----------
// Registrations in KEY_KINDS plus private helpers prefixed `climate`. Needs at call time: attr, numOf, clamp, entityName,
// keyFigure (40-key), GrafitElement. Nothing here runs at evaluation time except the registrations and the actions.
// The rail of a kind (target temperature, target humidity) is answered by KEY_KINDS[kind].rail(kctx, id, cls, state);
// the element routes owner.railModel(id) to it (contracts 10.2).

// numbers and figures: fmt when the formatter exists, else the language's decimal sign
const climateNum = (kctx, v) => (kctx.fmt && kctx.fmt.num ? kctx.fmt.num(v) : kctx.lng === 'de' ? String(v).replace('.', ',') : String(v));
const climateTemp = (kctx, v) => (kctx.fmt && kctx.fmt.temp ? kctx.fmt.temp(v) : `${climateNum(kctx, v)}°`);
const climatePct = (kctx, v) => (kctx.fmt && kctx.fmt.pct ? kctx.fmt.pct(v) : `${climateNum(kctx, v)}${kctx.lng === 'de' ? ' ' : ''}%`);
const climateHuman = v => { const s = String(v).replace(/_/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); };

// the word of an option (hvac mode, preset, fan mode, operation mode): own string, else the raw value made readable
function climateLabel(kctx, group, v) {
  if (v === 'off') return kctx.t('state.off');
  if (v === 'on') return kctx.t('state.on');
  return kctx.t(`kind.${group}.${v}`) || climateHuman(v);
}

function climateName(kctx, id) {
  const pe = kctx.plan && kctx.plan.entities && kctx.plan.entities[id];
  const room = pe && pe.area_id && kctx.plan.rooms && kctx.plan.rooms[pe.area_id];
  return entityName(kctx.hass, id, pe && pe.cfg && pe.cfg.name, room && room.name);
}

// a word row of the sheet; the action reads the entity from data-e
function climateWordRow(kctx, id, label, action, group, list, current) {
  const options = (Array.isArray(list) ? list : []).map(String);
  if (!options.length) return null;
  return { id, label, action, options: options.map(v => ({ value: v, text: climateLabel(kctx, group, v), on: v === String(current) })) };
}

// range, step and the numbers of a target temperature (climate and water heater)
function climateSpan(kctx, st, step) {
  const f = ((kctx.hass.config || {}).unit_system || {}).temperature === '°F';
  return { min: numOf(attr(st, 'min_temp')) ?? (f ? 45 : 7), max: numOf(attr(st, 'max_temp')) ?? (f ? 95 : 35), step: step ?? (f ? 1 : 0.5) };
}

// range mode: both limits present and either heat_cool or no single target
function climateRange(st) {
  const lo = numOf(attr(st, 'target_temp_low')), hi = numOf(attr(st, 'target_temp_high'));
  return lo != null && hi != null && (st.state === 'heat_cool' || numOf(attr(st, 'temperature')) == null) ? { lo, hi } : null;
}

// the figure of a target (or of the range "20/24°")
const climateTarget = (kctx, st) => {
  const r = climateRange(st), v = numOf(attr(st, 'temperature'));
  return r ? `${climateNum(kctx, r.lo)}/${climateTemp(kctx, r.hi)}` : v != null ? climateTemp(kctx, v) : '';
};

const CLIMATE_ACTION = { heating: 'heating', preheating: 'heating', cooling: 'cooling', drying: 'drying', fan: 'fan', idle: 'idle' };
// action word (Heizt, Kühlt, Aus), else the mode word
function climateAction(kctx, st) {
  if (st.state === 'off') return kctx.t('state.off');
  const a = CLIMATE_ACTION[attr(st, 'hvac_action')];
  return a ? kctx.t(`kind.climate.action.${a}`) : climateLabel(kctx, 'climate.mode', st.state);
}

// ----- climate -----
function climateRail(kctx, id, cls, st) {
  if (!st || st.state === 'unavailable' || !(cls.caps || {}).targetTemp || climateRange(st)) return null;
  const v = numOf(attr(st, 'temperature'));
  if (v == null) return null;
  const s = climateSpan(kctx, st, numOf(attr(st, 'target_temp_step')));
  return { id, attr: 'target', ...s, value: v, text: climateTemp(kctx, v), label: kctx.t('rail.target'),
    call: { domain: 'climate', service: 'set_temperature', field: 'temperature' } };
}

KEY_KINDS.climate = {
  model(kctx, base, cls, st) {
    if (!st || st.state === 'unavailable' || st.state === 'unknown') return {};
    const cur = numOf(attr(st, 'current_temperature')), off = st.state === 'off';
    const tgt = off ? '' : climateTarget(kctx, st), now = cur != null ? climateTemp(kctx, cur) : '';
    const head = now && tgt ? `${now}\u202F→\u202F${tgt}` : now || tgt;
    const word = climateAction(kctx, st);
    return { state: [head, word].filter(Boolean).join(' · '), on: !off, led: base.led === null ? null : !off };
  },

  rail: climateRail,
  inline: climateRail,

  sheet(kctx, id, cls, st) {
    const title = climateName(kctx, id);
    if (kindIsDown(st)) return kindDownSheet(kctx, id, title, st);
    const cap = keyModel(kctx, id).state;
    const r = climateRange(st), cur = numOf(attr(st, 'current_temperature')), v = numOf(attr(st, 'temperature'));
    const s = climateSpan(kctx, st, numOf(attr(st, 'target_temp_step')));
    const modes = climateWordRow(kctx, id, kctx.t('kind.climate.hvac'), 'climate-hvac', 'climate.mode', attr(st, 'hvac_modes'), st.state);
    const none = !r && v == null;   // no target at all (auto mode on some devices): nothing to set, so no dial and no +/-
    const dial = none ? null : { id, value: r ? null : v, current: cur, ...s, unit: '°', low: r ? r.lo : undefined, high: r ? r.hi : undefined,
      modes, text: climateTarget(kctx, st) || kctx.t('state.off') };
    const words = [
      climateWordRow(kctx, id, kctx.t('kind.climate.preset'), 'climate-preset', 'climate.preset', attr(st, 'preset_modes'), attr(st, 'preset_mode')),
      climateWordRow(kctx, id, kctx.t('kind.climate.fan'), 'climate-fan', 'climate.fan', attr(st, 'fan_modes'), attr(st, 'fan_mode')),
    ].filter(Boolean);
    if (none && modes) words.unshift(modes);
    const out = { id, title, cap, words, moreInfo: id };
    if (dial) out.dial = dial;   // no target: the head already says the current temperature, no row repeats it
    if (r) out.html = climateRangeHtml(kctx, id, r);
    return out;
  },
};

// range mode: a stepper per limit (the dial rail sends one field, climate.set_temperature wants both)
function climateRangeHtml(kctx, id, r) {
  const e = esc(id), row = (which, label, v) => {
    const l = esc(label), btn = (d, sym, word) => `<button type="button" class="key dial-key" data-a="climate-range" data-p="${which}" data-d="${d}" data-e="${e}" aria-label="${l}: ${esc(word)}">${sym}</button>`;
    return `<div class="rng-row" data-k="rng-${e}-${which}"><span class="rng-l">${l}</span>${btn(-1, '−', kctx.t('rail.less'))}<span class="rng-fig">${esc(climateTemp(kctx, v))}</span>${btn(1, '+', kctx.t('rail.more'))}</div>`;
  };
  return `<div class="rng" role="group" aria-label="${esc(kctx.t('kind.climate.range'))}">${row('low', kctx.t('kind.climate.low'), r.lo)}${row('high', kctx.t('kind.climate.high'), r.hi)}</div>`;
}

// ----- water heater -----
function climateWaterRail(kctx, id, cls, st) {
  if (!st || st.state === 'unavailable' || !(cls.caps || {}).targetTemp) return null;
  const v = numOf(attr(st, 'temperature'));
  if (v == null) return null;
  const s = climateSpan(kctx, st, numOf(attr(st, 'target_temp_step')) ?? numOf(attr(st, 'target_temperature_step')) ?? 1);
  return { id, attr: 'target', ...s, value: v, text: climateTemp(kctx, v), label: kctx.t('rail.target'),
    call: { domain: 'water_heater', service: 'set_temperature', field: 'temperature' } };
}

KEY_KINDS.water = {
  model(kctx, base, cls, st) {
    if (!st || st.state === 'unavailable' || st.state === 'unknown') return {};
    const cur = numOf(attr(st, 'current_temperature')), off = st.state === 'off';
    const state = [cur != null ? climateTemp(kctx, cur) : '', climateLabel(kctx, 'water.mode', st.state)].filter(Boolean).join(' · ');
    return { state, on: !off, led: base.led === null ? null : !off };
  },
  rail: climateWaterRail,
  inline: climateWaterRail,
  sheet(kctx, id, cls, st) {
    const title = climateName(kctx, id);
    if (kindIsDown(st)) return kindDownSheet(kctx, id, title, st);
    const cap = keyModel(kctx, id).state;
    const rail = climateWaterRail(kctx, id, cls, st), cur = numOf(attr(st, 'current_temperature'));
    const words = [climateWordRow(kctx, id, kctx.t('kind.water.mode'), 'water-mode', 'water.mode', attr(st, 'operation_list'), st.state)].filter(Boolean);
    // the head already says the current temperature; the plain state only when nothing else says anything
    const rows = cur != null || rail || words.length ? [] : [{ fig: entityState(kctx.hass, id, kctx), text: kctx.t('kind.generic.state') }];
    return { id, title, cap, rows, rails: rail ? [rail] : [], words, moreInfo: id };
  },
};

// ----- humidifier -----
function climateHumRail(kctx, id, cls, st) {
  if (!st || st.state === 'unavailable') return null;
  const v = numOf(attr(st, 'humidity'));
  if (v == null) return null;
  return { id, attr: 'humidity', min: numOf(attr(st, 'min_humidity')) ?? 0, max: numOf(attr(st, 'max_humidity')) ?? 100, step: 1, value: v,
    text: climatePct(kctx, v), label: kctx.t('rail.target'), call: { domain: 'humidifier', service: 'set_humidity', field: 'humidity' } };
}

KEY_KINDS.humidifier = {
  model(kctx, base, cls, st) {
    if (!st || st.state === 'unavailable' || st.state === 'unknown') return {};
    if (st.state !== 'on') return { state: kctx.t('state.off'), on: false, led: base.led === null ? null : false };
    const cur = numOf(attr(st, 'current_humidity')), tgt = numOf(attr(st, 'humidity'));
    const parts = [cur, tgt].filter(v => v != null).map(v => climatePct(kctx, v));
    return { state: parts.length ? parts.join('\u202F→\u202F') : kctx.t('state.on'), on: true };
  },
  rail: climateHumRail,
  inline: climateHumRail,
  sheet(kctx, id, cls, st) {
    const title = climateName(kctx, id);
    if (kindIsDown(st)) return kindDownSheet(kctx, id, title, st);
    const cap = keyModel(kctx, id).state;
    const rail = climateHumRail(kctx, id, cls, st);
    const words = [climateWordRow(kctx, id, kctx.t('kind.humidifier.mode'), 'humidifier-mode', 'humidifier.mode', attr(st, 'available_modes'), attr(st, 'mode'))].filter(Boolean);
    return { id, title, cap, rails: rail ? [rail] : [], words, moreInfo: id };
  },
};

// ----- readings: temperature, humidity, air quality (tap and hold: more-info, no sheet of their own) -----
// the formatter of Home Assistant wins when it exists (base.state is already its word)
const climateHaState = kctx => typeof kctx.hass.formatEntityState === 'function';
const climateValue = st => (st && st.state !== 'unavailable' && st.state !== 'unknown' ? numOf(st.state) : null);

KEY_KINDS.temp = {
  model(kctx, base, cls, st) {
    const v = climateValue(st);
    if (v == null || climateHaState(kctx) || !/^°/.test(attr(st, 'unit_of_measurement') || '')) return {};
    return { state: climateTemp(kctx, v) };
  },
};

KEY_KINDS.humidity = {
  model(kctx, base, cls, st) {
    const v = climateValue(st);
    return v == null || climateHaState(kctx) ? {} : { state: climatePct(kctx, v) };
  },
};

// [moderate, bad] limits per device class; "bad" is the limit of the room sentence (16-sentence.js airBad: above it)
const CLIMATE_AIR = { carbon_dioxide: [800, 1000], pm25: [12, 35], pm10: [25, 50], pm1: [10, 25], aqi: [50, 100],
  volatile_organic_compounds: [300, 1000] };
CLIMATE_AIR.co2 = CLIMATE_AIR.carbon_dioxide;
CLIMATE_AIR.voc = CLIMATE_AIR.volatile_organic_compounds;

function climateAirLevel(dc, v) {
  const lim = CLIMATE_AIR[dc];
  return !lim ? null : v > lim[1] ? 'bad' : v > lim[0] ? 'moderate' : 'good';
}

KEY_KINDS.air = {
  model(kctx, base, cls, st) {
    const v = climateValue(st), level = v == null ? null : climateAirLevel(cls.dc, v);
    return level ? { state: `${base.state} · ${kctx.t(`kind.air.${level}`)}` } : {};
  },
};

// ----- actions of the word rows (payload = the option, data-e = the entity) and of the range steppers -----
if (typeof GrafitElement !== 'undefined') {
  const act = (domain, service, field) => function (p, el) { if (el.dataset.e) this.call(domain, service, { entity_id: el.dataset.e, [field]: p }); };
  Object.assign(GrafitElement.prototype.actions, {
    'climate-hvac': act('climate', 'set_hvac_mode', 'hvac_mode'),
    'climate-preset': act('climate', 'set_preset_mode', 'preset_mode'),
    'climate-fan': act('climate', 'set_fan_mode', 'fan_mode'),
    'water-mode': act('water_heater', 'set_operation_mode', 'operation_mode'),
    'humidifier-mode': act('humidifier', 'set_mode', 'mode'),
    // one step on one limit, the other stays; both go in one call (climate.set_temperature wants the pair)
    'climate-range'(p, el) {
      const id = el.dataset.e, st = this._hass && this._hass.states[id], r = st && climateRange(st);
      if (!r) return;
      const s = climateSpan(this.ctx.kctx, st, numOf(attr(st, 'target_temp_step'))), d = (+el.dataset.d || 0) * s.step;
      const lo = p === 'low' ? clamp(r.lo + d, s.min, r.hi - s.step) : r.lo;
      const hi = p === 'high' ? clamp(r.hi + d, r.lo + s.step, s.max) : r.hi;
      if (lo !== r.lo || hi !== r.hi) this.call('climate', 'set_temperature', { entity_id: id, target_temp_low: +lo.toFixed(2), target_temp_high: +hi.toFixed(2) });
    },
  });
}
