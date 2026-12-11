// Registry read (contract §5, spec §8 G1 to G3). Pure functions of (hass, extras, cfg); no I/O, no state reads
// beyond the fields listed in contract §5.1. Fetching the extras (callWS, failure paths) lives in the shared store.

const GRAFIT_LABELS = ['grafit_hide', 'grafit_favorite', 'grafit_scene', 'grafit_morning', 'grafit_day',
  'grafit_evening', 'grafit_night', 'grafit_main', 'grafit_night_check', 'grafit_attention', 'grafit_wall'];
const LABEL_ALIASES = { 'grafit-hide': 'grafit_hide', no_dboard: 'grafit_hide', 'no-dboard': 'grafit_hide' };

// infrastructure domains: neither eligible nor listed in `hidden` (the household plan counts them, contract §5.5)
const REG_INFRA_DOMAINS = new Set(['sun', 'zone', 'conversation', 'tts', 'stt', 'notify', 'ai_task', 'assist_satellite',
  'tag', 'wake_word', 'persistent_notification', 'device_tracker', 'update', 'remote']);

const regSid = v => (typeof v === 'string' && v ? v : null);   // an area sensor setting: a missing, null or non-string value is not set
const regNorm = s => String(s == null ? '' : s).trim().toLowerCase().replace(/[\s-]+/g, '_');

// normalised id, alias or localised name -> GrafitLabel; rebuilt when the string tables change (cheap, 11 + few)
function regLabelLookup() {
  const m = new Map();
  for (const id of GRAFIT_LABELS) m.set(regNorm(id), id);
  for (const a of Object.keys(LABEL_ALIASES)) m.set(regNorm(a), LABEL_ALIASES[a]);
  if (typeof LEX !== 'undefined') {
    for (const lng of ['de', 'en']) {
      const names = LEX[lng] && LEX[lng].labels;
      if (names) for (const id of Object.keys(names)) m.set(regNorm(names[id]), id);
    }
  }
  return m;
}

// raw label id -> GrafitLabel | null. By id (or alias) always; by name only when labelNames is known.
function grafitLabel(labelId, labelNames) {
  if (GRAFIT_LABELS.includes(labelId)) return labelId;
  if (Object.prototype.hasOwnProperty.call(LABEL_ALIASES, labelId)) return LABEL_ALIASES[labelId];
  if (!labelNames || typeof labelNames.get !== 'function') return null;
  const name = labelNames.get(labelId);
  if (name == null) return null;
  return regLabelLookup().get(regNorm(name)) || null;
}

// null | 'config' | 'diagnostic'; accepts the string form and the numeric form of list_for_display (0, 1)
function entityCategory(entry) {
  const v = entry && entry.entity_category;
  if (v === 0 || v === 'config') return 'config';
  if (v === 1 || v === 'diagnostic') return 'diagnostic';
  return null;
}

// JSON with sorted keys, for config parts
function stableKey(value) {
  const walk = v => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const o = {};
      for (const k of Object.keys(v).sort()) if (v[k] !== undefined) o[k] = walk(v[k]);
      return o;
    }
    return v;
  };
  const s = JSON.stringify(walk(value));
  return s === undefined ? '' : s;
}

// the short-form list_for_display entries (ei, di, ai, lb, hb, ec, en, ic, pl) as display entries by entity id.
// `disabled` has no probed short key: it is true only when a test fixture sets it on a display entry (contract §5.5).
function regDisplayEntries(display) {
  const out = new Map();
  const list = display && Array.isArray(display.entities) ? display.entities : [];
  const cats = display && display.entity_categories && typeof display.entity_categories === 'object' ? display.entity_categories : {};
  for (const r of list) {
    if (!r || typeof r.ei !== 'string') continue;
    const ec = typeof r.ec === 'number' && cats[r.ec] != null ? cats[r.ec] : r.ec;
    out.set(r.ei, { entity_id: r.ei, device_id: r.di, area_id: r.ai, labels: r.lb, hidden: r.hb === true,
      entity_category: ec, name: r.en, icon: r.ic, platform: r.pl, disabled: r.disabled === true });
  }
  return out;
}

function readRegistry(hass, extras) {
  hass = hass || {};
  extras = extras || {};
  const states = hass.states || {};
  const entityObj = hass.entities || {};
  const deviceObj = hass.devices || {};
  const areaObj = hass.areas || {};
  const floorObj = hass.floors;

  let labelNames = null;
  if (Array.isArray(extras.labels)) {
    labelNames = new Map();
    for (const l of extras.labels) if (l && typeof l.label_id === 'string') labelNames.set(l.label_id, l.name);
  }

  const floors = new Map();
  for (const k of Object.keys(floorObj || {})) {
    const f = floorObj[k];
    floors.set(f.floor_id || k, { floor_id: f.floor_id || k, name: f.name || '', level: f.level == null ? null : f.level });
  }

  const areas = new Map();
  Object.keys(areaObj).forEach((k, i) => {
    const a = areaObj[k];
    const id = a.area_id || k;
    areas.set(id, { area_id: id, name: a.name || '', floor_id: a.floor_id || null, icon: a.icon || null,
      labels: Array.isArray(a.labels) ? a.labels.slice() : [], order: i,
      temperature_entity_id: regSid(a.temperature_entity_id), humidity_entity_id: regSid(a.humidity_entity_id) });
  });

  const devices = new Map();
  for (const k of Object.keys(deviceObj)) {
    const d = deviceObj[k];
    const id = d.id || k;
    devices.set(id, { id, area_id: d.area_id || null, name: d.name_by_user || d.name || '' });
  }

  // display entries from list_for_display fill in where hass.entities carries no labels (the degraded path)
  const disp = regDisplayEntries(extras.display);
  const entry = id => {
    const e = entityObj[id];
    const d = disp.get(id);
    if (e && e.labels === undefined && d) return d;
    return e || d || null;
  };

  const ids = Object.keys(states);
  const seen = new Set(ids);
  for (const id of Object.keys(entityObj)) if (!seen.has(id)) { ids.push(id); seen.add(id); }
  for (const id of disp.keys()) if (!seen.has(id)) { ids.push(id); seen.add(id); }

  const entities = new Map();
  for (const id of ids) {
    const e = entry(id);
    const dot = id.indexOf('.');
    const devId = (e && e.device_id) || null;
    const dev = devId ? deviceObj[devId] : null;
    const areaId = (e && e.area_id) || (dev && dev.area_id) || null;
    const area = areaId ? areas.get(areaId) : null;
    const raw = [];
    const addRaw = l => { if (Array.isArray(l)) for (const x of l) if (typeof x === 'string' && !raw.includes(x)) raw.push(x); };
    addRaw(e && e.labels);
    addRaw(dev && dev.labels);
    addRaw(area && area.labels);
    const labels = new Set();
    for (const r of raw) { const g = grafitLabel(r, labelNames); if (g) labels.add(g); }
    entities.set(id, {
      entity_id: id, domain: dot < 0 ? id : id.slice(0, dot), object_id: dot < 0 ? '' : id.slice(dot + 1),
      device_id: devId, area_id: areaId, floor_id: area ? area.floor_id : null,
      labels, rawLabels: raw,
      hidden: !!(e && e.hidden === true), disabled: !!(disp.get(id) && disp.get(id).disabled),
      entity_category: entityCategory(e),
      name: (e && e.name) || null, icon: (e && e.icon) || null, platform: (e && e.platform) || null,
      hasEntry: !!e,
    });
  }

  return { entities, devices, areas, floors, hasFloors: !!floorObj && typeof floorObj === 'object', labelNames,
    degraded: Array.isArray(extras.degraded) ? extras.degraded.slice() : [] };
}

// G3: floors by level (0, then positive ascending, then negative from the ground down), floors without level last
function orderedFloors(reg) {
  const rank = l => (l === 0 ? 0 : l > 0 ? 1 : l == null ? 3 : 2);
  return [...reg.floors.values()].sort((a, b) =>
    rank(a.level) - rank(b.level) || (rank(a.level) === 2 ? b.level - a.level : (a.level || 0) - (b.level || 0)) ||
    a.name.localeCompare(b.name));
}
// G3: areas in HA order, then name
function orderedAreas(reg) {
  return [...reg.areas.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

// FNV-1a step over one field and its separator (U+0001). `Math.imul` is read once: a global lookup per character is slow
// where the global object is a proxy (the vm contexts of the tests), and this runs over every registry field on each plan request.
const regImul = Math.imul;
function regFnv(h, s) {
  if (typeof s !== 'string') s = s == null ? '' : String(s);
  for (let i = 0; i < s.length; i++) h = regImul(h ^ s.charCodeAt(i), 0x01000193);
  return regImul(h ^ 1, 0x01000193);
}

// §5.4 fingerprint. Short-form fields only; state values never enter, only the number of state ids.
function registryKey(hass, labelCount, cfgKey) {
  const entities = (hass && hass.entities) || {};
  const devices = (hass && hass.devices) || {};
  const areas = (hass && hass.areas) || {};
  const floors = (hass && hass.floors) || {};
  const eKeys = Object.keys(entities), dKeys = Object.keys(devices), aKeys = Object.keys(areas), fKeys = Object.keys(floors);
  const sCount = Object.keys((hass && hass.states) || {}).length;
  let h = 0x811c9dc5 | 0;
  const add = x => { h = regFnv(h, x); };
  const labs = l => (Array.isArray(l) ? l.slice().sort().join(',') : '');
  for (const k of eKeys) {
    const e = entities[k];
    add(e.entity_id || k); add(e.device_id); add(e.area_id); add(labs(e.labels)); add(e.hidden === true ? 1 : 0);
    add(e.entity_category); add(e.name); add(e.icon); add(e.platform);
  }
  for (const k of dKeys) { const d = devices[k]; add(d.id || k); add(d.area_id); add(d.name); add(d.name_by_user); add(labs(d.labels)); }
  for (const k of aKeys) { const a = areas[k]; add(a.area_id || k); add(a.floor_id); add(a.name); add(a.icon); add(labs(a.labels));
    if (a.temperature_entity_id || a.humidity_entity_id) { add(a.temperature_entity_id); add(a.humidity_entity_id); } }
  for (const k of fKeys) { const f = floors[k]; add(f.floor_id || k); add(f.name); add(f.level); }
  add(labelCount); add(cfgKey);
  return `e${eKeys.length}.d${dKeys.length}.a${aKeys.length}.f${fKeys.length}.s${sCount}.${(h >>> 0).toString(16).padStart(8, '0')}`;
}

// §5.4 cache. Identity of the registry objects proves nothing (HA may mutate them in place, and a state-only
// entity changes no registry object), so every call hashes the short-form fingerprint and compares it with the
// last one of the same cfgKey. Equal = reuse, different = rebuild. Correct whether HA keeps or replaces the objects.
const regLast = new Map();                                                    // cfgKey -> entry, newest last
function registryCached(hass, labelCount, cfgKey, build) {
  const key = registryKey(hass, labelCount, cfgKey);
  let entry = regLast.get(cfgKey);
  if (!entry || entry.key !== key) entry = { key, value: build() };
  regLast.delete(cfgKey);
  regLast.set(cfgKey, entry);
  if (regLast.size > 16) regLast.delete(regLast.keys().next().value);   // shortcut: 16 live configs per page, raise when a dashboard has more cards with distinct configs
  return entry.value;
}
function registryCacheReset() { regLast.clear(); }

// G1 (+ G2 resolved in readRegistry): eligible entity ids and one reason for every dropped one.
function eligibility(reg, hass, cfg) {
  const states = (hass && hass.states) || {};
  const inc = (cfg && cfg.include) || {}, exc = (cfg && cfg.exclude) || {};
  const hideAreas = (cfg && cfg.areas && cfg.areas.hide) || [];
  const matches = (sel, e) => (sel.ids || []).includes(e.entity_id) || (!!e.area_id && (sel.areas || []).includes(e.area_id)) ||
    (sel.labels || []).some(l => e.rawLabels.includes(l));
  const never = typeof NEVER_DOMAINS !== 'undefined' ? NEVER_DOMAINS : null;
  const eligible = [], hidden = [];
  for (const e of reg.entities.values()) {
    if (REG_INFRA_DOMAINS.has(e.domain)) continue;
    const st = states[e.entity_id];
    const attrs = (st && st.attributes) || {};
    const included = matches(inc, e);
    const reasons = [];
    if (e.hidden) reasons.push('ha_hidden');
    if (e.disabled) reasons.push('disabled');
    // batteries stay eligible for attention (G1)
    if (e.entity_category && attrs.device_class !== 'battery') reasons.push('category');
    if (e.labels.has('grafit_hide')) reasons.push('label');
    if (matches(exc, e)) reasons.push('exclude');
    if (never && never.has(e.domain)) reasons.push('domain');
    if (attrs.restored === true) reasons.push('restored');
    if (e.area_id && hideAreas.includes(e.area_id)) reasons.push('area_hidden');
    const reason = (included ? reasons.filter(r => r === 'disabled' || r === 'restored') : reasons)[0];
    if (reason) hidden.push({ entity_id: e.entity_id, reason });
    else eligible.push(e.entity_id);
  }
  return { eligible, hidden };
}
