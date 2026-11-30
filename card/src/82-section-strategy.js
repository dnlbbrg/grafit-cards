// ---------- section strategy grafit-room (contracts §16, spec §2.1 and §7.4): one area as a section ----------
// Emits one `grafit-room` card stamped with `_grafit_origin`. generate() never throws: an unusable config gives a
// section with a hint line. Needs at call time: Shared, planCfgOf, lang, t, uiLang, sharedLog, KEY_KINDS.

// the plan area id for an area id or name (any case); null when the plan has none of that
function sectArea(plan, want) {
  const rooms = (plan && plan.rooms) || {};
  if (typeof want !== 'string' || !want) return null;
  if (rooms[want]) return want;
  const low = want.toLowerCase();
  return Object.keys(rooms).find(id => String(rooms[id].name).toLowerCase() === low) || null;
}

function sectList(v) {
  return Array.isArray(v) ? v.filter(x => typeof x === 'string' && x) : [];
}

class GrafitRoomSectionStrategy extends GBase {
  static async generate(config, hass) {
    let lng = 'en';
    try {
      const raw = config && typeof config === 'object' ? config : {};
      lng = lang(hass, raw);
      let extras;
      try { extras = await Shared.extras(hass); } catch (e) { sharedLog('section-extras', e); }
      const plan = Shared.plan(hass, planCfgOf({}), extras);
      const area = sectArea(plan, raw.area) || (typeof raw.area === 'string' && raw.area) || null;
      if (area) {
        const card = { type: 'custom:grafit-room', area, _grafit_origin: 'section' };
        const show = sectList(raw.show), kinds = sectList(raw.kinds);
        if (show.length) card.show = show;
        if (kinds.length) card.kinds = kinds;
        return { type: 'grid', cards: [card] };
      }
    } catch (e) { sharedLog('section-strategy', e); }
    return { type: 'grid', cards: [{ type: 'heading', heading: t('section.pick', undefined, lng) }] };
  }

  static getStubConfig(hass) {
    let best = null, most = -1;
    try {
      const plan = Shared.plan(hass, planCfgOf({}));
      for (const id of plan.roomOrder) if (plan.rooms[id].keys.length > most) { best = id; most = plan.rooms[id].keys.length; }
    } catch (e) { sharedLog('section-stub', e); }
    return best ? { area: best } : {};
  }

  // the shared strategy editor tag is registered by 99-register (contract section 16)
  static getConfigElement() { return typeof document !== 'undefined' ? document.createElement('grafit-strategy-editor') : null; }
}
