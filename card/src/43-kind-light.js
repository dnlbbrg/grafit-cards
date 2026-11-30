// ---------- Kinds light, fan, outlet, switch, flag (contracts 10.1, spec section 5) ----------
// Registrations only: the key model refinement, the sheet and the inline rail of each kind. Needs at call time:
// keyModel (name and state of the generic part), attr, num, esc. Nothing here runs at evaluation time except the
// table registrations and the word actions on the element prototype.

const lightPct = (kctx, v) => (kctx.fmt && typeof kctx.fmt.pct === 'function' ? kctx.fmt.pct(v) : `${Math.round(v)} %`);
const lightWatts = (kctx, w) => {
  if (kctx.fmt && typeof kctx.fmt.watts === 'function') { const x = kctx.fmt.watts(w); return `${x.v} ${x.u}`; }
  return wattsText(w, kctx.lng);
};
const lightNum = v => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
// on, unless it is a group whose every member is unavailable (hass given): HA keeps such a group at its last state
const lightIsOn = (st, hass) => !!st && st.state === 'on' && !(hass && clsGroupDead(hass.states, st));
const lightLive = st => !!st && st.state !== 'unavailable' && st.state !== 'unknown';

// brightness 0..255 of a light as a percentage, 0 when off or unknown
const lightBrightPct = (st, hass) => (lightIsOn(st, hass) && lightNum(attr(st, 'brightness')) !== null ? Math.round(lightNum(attr(st, 'brightness')) / 255 * 100) : 0);

// A group whose members all report unavailable is not on for Grafit, whatever state HA reports for the group (also used by
// the room sentence). Members HA does not know are ignored; no known member means the group speaks for itself.
function lightGroupDead(hass, ids) {
  const known = (ids || []).filter(m => hass.states[m]);
  return known.length > 0 && known.every(m => hass.states[m].state === 'unavailable');
}

// An off light keeps a live rail: thumb at the left end, figure 0 % at the label's right as HA's more-info shows it;
// a drag or tap turns it on at that level.
const lightBrightRail = (kctx, id, st) => {
  const v = lightBrightPct(st, kctx.hass);
  return { id, attr: 'brightness', min: 0, max: 100, step: 1, value: v, text: lightPct(kctx, v), label: kctx.t('kind.light.brightness'),
    call: { domain: 'light', service: 'turn_on', field: 'brightness_pct' } };
};

// kelvin from the kelvin attribute when it is plausible, else converted from the mired attribute, else null. A light that
// reports mireds only (or garbage kelvin such as 15) must not show "15 K".
const lightKelvin = (st, kelvinKey, miredKey) => {
  const k = lightNum(attr(st, kelvinKey)), m = lightNum(attr(st, miredKey));
  return k !== null && k >= 1000 && k <= 40000 ? k : m !== null && m > 0 ? Math.round(1e6 / m) : null;
};

const lightTempRail = (kctx, id, st) => {
  let min = lightKelvin(st, 'min_color_temp_kelvin', 'max_mireds') || 2000, max = lightKelvin(st, 'max_color_temp_kelvin', 'min_mireds') || 6500;
  if (!(min < max)) { min = 2000; max = 6500; }
  const v = Math.min(max, Math.max(min, lightKelvin(st, 'color_temp_kelvin', 'color_temp') || min));
  return { id, attr: 'color_temp', min, max, step: 100, value: v, text: `${Math.round(v)}\u00A0K`, label: kctx.t('kind.light.color_temp'), ct: true,
    call: { domain: 'light', service: 'turn_on', field: 'color_temp_kelvin' } };
};

// fan speed in percent; the step is 100 / (number of speeds) so the grid always reaches 100 (33.33 would stop at 99.99)
const lightFanStep = raw => 100 / Math.max(1, Math.min(100, Math.round(100 / (lightNum(raw) || 1))));
const lightFanRail = (kctx, id, st) => {
  const v = lightIsOn(st) ? Math.round(lightNum(attr(st, 'percentage')) || 0) : 0;
  return { id, attr: 'speed', min: 0, max: 100, step: lightFanStep(attr(st, 'percentage_step')), value: v,
    text: lightPct(kctx, v), label: kctx.t('kind.fan.speed'), call: { domain: 'fan', service: 'set_percentage', field: 'percentage' } };
};

const lightOnOff = (kctx, on) => kctx.t(on ? 'state.on' : 'state.off');

// a word row: options [value, text], current value; the action is a data-a name registered below
const lightWords = (id, label, action, options, current) => ({ id, label, action,
  current, options: options.map(([value, text]) => ({ value, text, on: value === current })) });

// an entity that is missing or unavailable: one clear state line (the tile's word "Offline", since when) and the HA row, no controls
const kindIsDown = st => !st || st.state === 'unavailable';
const kindDownSheet = (kctx, id, title, st) => ({ id, title, cap: kctx.t('state.offline'), since: st ? kindSince(kctx, st.last_changed) : '', moreInfo: id });

// the word of an on or off state, from the same source as the state line (HA's formatEntityState, else the own word)
function kindPowerWord(kctx, st, v) {
  if (kctx.hass && typeof kctx.hass.formatEntityState === 'function') {
    try {
      const s = kctx.hass.formatEntityState({ ...st, state: v });
      if (typeof s === 'string' && s) return s;
    } catch (e) { /* use the own word */ }
  }
  return kctx.t(`state.${v}`);
}

// the primary on/off control of a toggleable kind: a two-button group at the top of the sheet (rendered first through `lead`)
const kindPower = (kctx, id, st) => ({ id, label: kctx.t('kind.power'), action: 'kind-power',
  options: [{ value: 'on', text: kindPowerWord(kctx, st, 'on'), on: st.state === 'on' }, { value: 'off', text: kindPowerWord(kctx, st, 'off'), on: st.state !== 'on' }] });

// the common head of a sheet: title, the state as caption, the power group, more-info line
function lightSheet(kctx, id, st, extra) {
  const m = keyModel(kctx, id);
  if (kindIsDown(st)) return kindDownSheet(kctx, id, m.name, st);
  return { id, title: m.name, cap: m.state, lead: [kindPower(kctx, id, st)], moreInfo: id, ...extra };
}

// ----- light -----
KEY_KINDS.light = {
  model(kctx, base, cls, st) {
    // a group with no live member: HA keeps its last state (on or off), Grafit says Offline (sheet: no rails). The room sentence counts it
    // offline whatever its own state, so the key must show it too
    if (st && clsGroupDead(kctx.hass.states, st)) return { offline: true };
    if (!lightIsOn(st, kctx.hass)) return {};
    if (cls.group && lightGroupDead(kctx.hass, cls.group)) return { offline: true };
    // a group counts its light members when it has any, and the on look follows that count; members that are not lights
    // (switches) say nothing about the group, so a group without light members speaks for itself
    const members = (cls.group || []).filter(m => /^light\./.test(m) && kctx.hass.states[m]);
    if (members.length) {
      const n = members.filter(m => lightIsOn(kctx.hass.states[m], kctx.hass)).length;
      return { state: kctx.t('kind.light.group_n', { n: String(n), total: String(members.length) }), on: n > 0, led: base.led === null ? null : n > 0 };
    }
    if (cls.group) return lightNum(attr(st, 'brightness')) !== null ? { state: `${base.state} · ${lightPct(kctx, lightBrightPct(st, kctx.hass))}` } : {};
    return cls.caps.brightness && lightNum(attr(st, 'brightness')) !== null ? { state: lightPct(kctx, lightBrightPct(st, kctx.hass)) } : {};
  },
  sheet(kctx, id, cls, st) {
    const live = lightLive(st) && !(cls.group && lightGroupDead(kctx.hass, cls.group)), rails = [], words = [];
    if (live && cls.caps.brightness) rails.push(lightBrightRail(kctx, id, st));
    // colour temperature is hidden while the light is off
    if (live && lightIsOn(st, kctx.hass) && cls.caps.colorTemp) rails.push(lightTempRail(kctx, id, st));
    // the effect list is shown only while the light is on
    // shortcut: no colour picker in the sheet, colour is set in more-info (hs/xy wheel), upgrade with a Grafit picker when asked
    const effects = live && lightIsOn(st, kctx.hass) ? (Array.isArray(attr(st, 'effect_list')) ? attr(st, 'effect_list') : []) : [];
    if (effects.length) words.push(lightWords(id, kctx.t('kind.light.effect'), 'light-effect', effects.map(e => [e, e]), attr(st, 'effect')));
    // the members of a group are real keys (a tap toggles one), never a read-only row that repeats a state word
    const groupName = keyModel(kctx, id).name;
    const keys = (cls.group || []).filter(m => m !== id && kctx.hass.states[m]).map(m => keyModel(kctx, m)).map(k => ({ ...k, name: nameInGroup(k.name, groupName) }));   // the title keeps the full name
    return lightSheet(kctx, id, st, { keys, rails, words });
  },
  inline(kctx, id, cls, st) { return lightLive(st) && cls.caps.brightness ? lightBrightRail(kctx, id, st) : null; },
};

// ----- fan -----
KEY_KINDS.fan = {
  model(kctx, base, cls, st) {
    const p = lightNum(attr(st, 'percentage'));
    return lightIsOn(st) && cls.caps.speed && p !== null ? { state: lightPct(kctx, Math.round(p)) } : {};
  },
  sheet(kctx, id, cls, st) {
    const live = lightLive(st), rails = [], words = [];
    if (live && cls.caps.speed) rails.push(lightFanRail(kctx, id, st));
    if (live && cls.caps.oscillate) {
      words.push(lightWords(id, kctx.t('kind.fan.oscillate'), 'fan-oscillate',
        [['true', lightOnOff(kctx, true)], ['false', lightOnOff(kctx, false)]], String(attr(st, 'oscillating') === true)));
    }
    if (live && cls.caps.direction) {
      words.push(lightWords(id, kctx.t('kind.fan.direction'), 'fan-direction',
        [['forward', kctx.t('kind.fan.forward')], ['reverse', kctx.t('kind.fan.reverse')]], attr(st, 'direction')));
    }
    const presets = live && cls.caps.preset && Array.isArray(attr(st, 'preset_modes')) ? attr(st, 'preset_modes') : [];
    if (presets.length) words.push(lightWords(id, kctx.t('kind.fan.preset'), 'fan-preset', presets.map(p => [p, kctx.t(`kind.fan.preset.${String(p).toLowerCase()}`) || climateHuman(p)]), attr(st, 'preset_mode')));
    return lightSheet(kctx, id, st, { rails, words });
  },
  inline(kctx, id, cls, st) { return lightLive(st) && cls.caps.speed ? lightFanRail(kctx, id, st) : null; },
};

// ----- outlet: the power and energy sensors of the same device -----
// shortcut: scans hass.entities per call, fine for a few outlets per room, upgrade to a plan-time pairing for hundreds
function lightSibling(kctx, id, dc) {
  const reg = kctx.hass.entities && kctx.hass.entities[id], dev = reg && reg.device_id;
  if (!dev) return null;
  for (const k of Object.keys(kctx.hass.entities)) {
    const e = kctx.hass.entities[k], s = kctx.hass.states[k];
    if (e && e.device_id === dev && k.startsWith('sensor.') && attr(s, 'device_class') === dc && lightLive(s) && lightNum(s.state) !== null) return s;
  }
  return null;
}

// an energy total the way HA shows it: Wh to kWh to MWh from 1000 up, at most one decimal and never a trailing ",0"
const LIGHT_ENERGY = ['Wh', 'kWh', 'MWh'];
function lightEnergy(kctx, v, unit) {
  let i = LIGHT_ENERGY.indexOf(unit);
  if (i >= 0) while (i < 2 && Math.abs(v) >= 1000) { v /= 1000; i++; }
  return unitJoin(Number(v.toFixed(1)).toLocaleString(kctx.lng === 'de' ? 'de-DE' : kctx.lng, { maximumFractionDigits: 1 }), i >= 0 ? LIGHT_ENERGY[i] : unit);
}

KEY_KINDS.outlet = {
  model(kctx, base, cls, st) {
    if (!lightIsOn(st)) return {};
    const p = lightSibling(kctx, base.id, 'power');
    // a standby reading of a few watts says nothing, the key shows the load from 5 W
    return p && Number(p.state) >= 5 ? { state: `${base.state} · ${lightWatts(kctx, Number(p.state))}` } : {};
  },
  sheet(kctx, id, cls, st) {
    const rows = [], p = lightSibling(kctx, id, 'power'), e = lightSibling(kctx, id, 'energy');
    if (p) rows.push({ fig: lightWatts(kctx, Number(p.state)), text: kctx.t('kind.outlet.power') });
    // shortcut: the meter total, "today" needs statistics, upgrade with a recorder query when the energy module exposes one
    if (e) rows.push({ fig: lightEnergy(kctx, Number(e.state), attr(e, 'unit_of_measurement')), text: kctx.t('kind.outlet.energy') });
    return lightSheet(kctx, id, st, { rows });
  },
};

// ----- switch and flag: a toggle, the sheet is the caption and the HA line -----
KEY_KINDS.switch = { sheet: (kctx, id, cls, st) => lightSheet(kctx, id, st, {}) };
KEY_KINDS.flag = { sheet: (kctx, id, cls, st) => lightSheet(kctx, id, st, {}) };

// ----- word row actions: data-p is the chosen value, data-e the entity (wordRowHtml) -----
const LIGHT_WORD_ACTIONS = {
  'light-effect': ['light', 'turn_on', 'effect', v => v],
  'fan-oscillate': ['fan', 'oscillate', 'oscillating', v => v === 'true'],
  'fan-direction': ['fan', 'set_direction', 'direction', v => v],
  'fan-preset': ['fan', 'set_preset_mode', 'preset_mode', v => v],
};
const KIND_POWER_DOMAINS = new Set(['light', 'switch', 'fan', 'input_boolean']);
if (typeof GrafitElement !== 'undefined') {
  for (const name of Object.keys(LIGHT_WORD_ACTIONS)) {
    const [domain, service, field, conv] = LIGHT_WORD_ACTIONS[name];
    GrafitElement.prototype.actions[name] = function (p, el) { return this.call(domain, service, { entity_id: el.dataset.e, [field]: conv(p) }); };
  }
}
// the power group: data-p is on or off, data-e the entity; only the toggleable domains
if (typeof GrafitElement !== 'undefined') {
  GrafitElement.prototype.actions['kind-power'] = function (p, el) {
    const id = el.dataset.e, domain = String(id || '').split('.')[0];
    if ((p !== 'on' && p !== 'off') || !KIND_POWER_DOMAINS.has(domain)) return;
    return this.call(domain, `turn_${p}`, { entity_id: id });
  };
}
