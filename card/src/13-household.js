// Household plan (contracts section 7, spec section 8 G1 to G17): one pure function turns (hass, extras, planCfg) into
// the plan every surface reads. Reads the registry through 11-registry.js and kinds through 12-classify.js, owns G4 to
// G15, tiers, room facts, the views that exist, hidden reasons and degraded. No I/O, no DOM, no clock besides `now`.
// Needs at call time: readRegistry, eligibility, orderedFloors, orderedAreas, registryKey, stableKey (11), classify (12),
// attr, numOf, phaseId (00), LEX (03). Names of this file start with hh or HH_.

const HH_LNG = ['de', 'en'];
const HH_ID = /^[a-z0-9_]+\.[a-z0-9_]+$/;
const HH_PHASES = ['morning', 'day', 'evening', 'night'];
const HH_PHASE_DE = { morgen: 'morning', tag: 'day', abend: 'evening', nacht: 'night' };
// phase word to the phases and v1 scene icon a key gets (spec G9); tested in this order, "day" last because its words are loose
const HH_PHASE_KEY = [['morning', ['morning'], 'morning'], ['evening', ['evening'], 'evening'], ['night', ['night'], 'night'],
  ['away', null, 'away'], ['day', ['day'], 'sun']];
// kinds that never become a key in a room: they live in the masthead, the agenda or a topic view
const HH_NOKEY = new Set(['weather', 'calendar', 'scene']);
// kinds that can raise attention in a room (contract 7.3 reads plan.rooms[].attention)
const HH_ATTN = new Set(['alarm', 'alarm-sensor', 'lock', 'gate', 'contact', 'robot', 'doorbell', 'timer', 'appliance', 'siren', 'valve']);
// G4: which kind wins a device (lower first); outlets rank with switches
const HH_TIER = { light: 0, cover: 1, climate: 2, fan: 3, lock: 4, player: 5, tv: 5, switch: 6, outlet: 6 };
// header order of the strategy views (spec 4.2); id, path, panel, subview, admin only
const HH_VIEWS = [['home'], ['rooms'], ['lights'], ['climate'], ['security'], ['media'], ['energy'], ['weather', 'panel'], ['agenda'], ['system', 'sections', false, true]];
const HH_TABS = 7;                                                    // R1
const HH_DEGRADED = ['labels', 'energy', 'display'];

const hhArr = v => (Array.isArray(v) ? v : []);
const hhStr = v => (typeof v === 'string' && v ? v : null);
const hhObj = v => (v != null && typeof v === 'object' && !Array.isArray(v) ? v : {});
const hhIdOf = v => (typeof v === 'string' ? hhStr(v) : hhStr(hhObj(v).id) || hhStr(hhObj(v).entity));
const hhStrs = v => hhArr(v).filter(x => typeof x === 'string' && x);
const hhNorm = s => String(s == null ? '' : s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const hhWord = (key, text) => HH_LNG.some(l => { const r = LEX[l] && LEX[l][key]; return !!r && r.test(text); });
const hhSel = v => ({ ids: hhStrs(hhObj(v).ids), areas: hhStrs(hhObj(v).areas), labels: hhStrs(hhObj(v).labels) });
const hhSelHas = (sel, e) => sel.ids.includes(e.entity_id) || (!!e.area_id && sel.areas.includes(e.area_id)) || sel.labels.some(l => e.rawLabels.includes(l));

// minutes after midnight from a number or "HH:MM[:SS]", else null
function hhMinutes(v) {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 && v < 1440 ? Math.round(v) : null;
  const m = typeof v === 'string' && v.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
}

// The parts of a normalised strategy config (contract 11.2) or card config (11.3, and the v1 shape) that change the plan.
// Idempotent: a PlanCfg in gives the same PlanCfg out. Never throws; what it does not understand falls back to auto.
function planCfgOf(cfg) {
  cfg = hhObj(cfg);
  const areas = hhObj(cfg.areas), night = hhObj(cfg.night), ph = hhObj(cfg.phases), wall = hhObj(cfg.wall);
  const views = hhObj(cfg.planViews || cfg.views);   // a card's `views` is a list (wall tabs), its plan_views (planViews) is this object
  const times = hhObj(ph.times), v1times = hhObj(cfg.phaseTimes);
  const time = k => { const g = Object.keys(HH_PHASE_DE).find(d => HH_PHASE_DE[d] === k); const a = hhMinutes(times[k]); return a != null ? a : hhMinutes(v1times[g]); };
  const checks = hhArr(night.checks).map(hhIdOf).filter(Boolean);
  // v1 `favorites` are media favourites without an entity id: only items that name an entity are plan favourites
  const favorites = hhArr(hhArr(cfg.planFavorites).length ? cfg.planFavorites : cfg.favorites).map(f => (typeof f === 'string' ? { id: f } : hhObj(f))).filter(f => typeof f.id === 'string' && HH_ID.test(f.id))
    .map(f => ({ id: f.id, name: f.name == null ? null : f.name, icon: f.icon == null ? null : f.icon, tap: f.tap == null ? null : f.tap,
      hold: f.hold == null ? null : f.hold, confirm: f.confirm == null ? null : f.confirm }));
  const layout = hhObj(cfg.layout), lkeys = hhObj(layout.keys);
  const energy = cfg.energyKeys !== undefined ? cfg.energyKeys : cfg.energy;
  return {
    include: hhSel(cfg.include), exclude: hhSel(cfg.exclude), favorites,
    switches: ['auto', 'all', 'outlets'].includes(cfg.switches) ? cfg.switches : 'auto',
    cameras: cfg.cameras === true,   // D2: a camera is never a key by default, only with cameras: true or when named on purpose
    areas: { order: hhStrs(areas.order), hide: hhStrs(areas.hide),
      merge: hhArr(areas.merge).filter(m => hhStr(hhObj(m).into)).map(m => ({ into: m.into, from: hhStrs(m.from) })) },
    night: { scene: hhIdOf(night.scene), checks: checks.length ? checks : 'auto' },
    phases: { entity: hhStr(ph.entity) || hhStr(cfg.phaseEntity), night_entity: hhStr(ph.night_entity) || hhStr(cfg.nightEntity),
      times: { morning: time('morning'), day: time('day'), evening: time('evening'), night: time('night') } },
    wall: { view: wall.view !== false, area: hhStr(wall.area) },
    views: { hide: hhStrs(views.hide), order: hhStrs(views.order), fold: views.fold !== false },
    layout: { keys: Object.fromEntries(Object.keys(lkeys).filter(a => Array.isArray(lkeys[a])).map(a => [a, hhStrs(lkeys[a])])), favorites: hhStrs(layout.favorites), flow: layout.flow === true },
    favoritesAuto: cfg.favoritesAuto !== false,   // false: the Home key row is exactly `favorites`
    energyKeys: energy != null && typeof energy === 'object' && !Array.isArray(energy) ? JSON.parse(JSON.stringify(energy)) : null,
  };
}

// minutes after midnight of an ISO time in the house time zone (the browser's zone when the zone is unknown)
function hhLocalMinutes(iso, tz) {
  const d = new Date(iso);
  if (isNaN(d)) return null;
  if (tz && typeof Intl !== 'undefined') {
    try {
      const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
      return +p.find(x => x.type === 'hour').value * 60 + +p.find(x => x.type === 'minute').value;
    } catch (e) { /* unknown zone, use the browser's */ }
  }
  return d.getHours() * 60 + d.getMinutes();
}

// G15: sunrise minus 30 min clamped 05:00 to 08:00, sunset clamped 16:00 to 20:00, night 23:00; v1 defaults without sun.sun
function hhPhaseTimes(states, tz, set) {
  const sun = states['sun.sun'];
  const rise = sun ? hhLocalMinutes(attr(sun, 'next_rising'), tz) : null, down = sun ? hhLocalMinutes(attr(sun, 'next_setting'), tz) : null;
  const auto = { morning: rise == null ? 300 : Math.min(480, Math.max(300, rise - 30)), day: 600,
    evening: down == null ? 1020 : Math.min(1200, Math.max(960, down)), night: 1380 };
  const out = {};
  for (const k of HH_PHASES) out[k] = set[k] != null ? set[k] : auto[k];
  return out;
}

// G13: energy prefs (statistic ids, or the power rate when the prefs carry one), else power sensors by words; v1 keys override.
// Power comes only from W/kW sensors and a battery gauge only from a state of charge sensor (percent, 0..100): a watt
// sensor is never read as a percentage. One gauge per real battery: the SoC sensor is found on the battery's own id, on its
// device, or by the same name stem, and each SoC sensor is used once.
function hhEnergyShort(names) {
  // the vendor is a first word every battery name shares; the words that only say what is measured go too
  const first = names.map(n => n.split(/\s+/)[0]);
  const vendor = names.length > 1 && first.every(w => w.toLowerCase() === first[0].toLowerCase()) ? first[0] : '';
  return names.map(n => {
    let t = n;
    if (vendor) t = t.slice(vendor.length);
    for (const l of HH_LNG) if (LEX[l] && LEX[l].energyNoise) t = t.replace(LEX[l].energyNoise, ' ');
    t = t.replace(/^[\s:\-–]+|[\s:\-–]+$/g, '').replace(/\s+/g, ' ');
    return /\p{L}/u.test(t) ? t : n;   // nothing but a number is left: keep the whole name
  });
}
function hhEnergy(prefs, keys, states, power, reg) {
  const nameOf = id => attr(states[id], 'friendly_name') || id.split('.')[1] || id;
  const consumers = hhArr(prefs && prefs.device_consumption).map(d => hhStr(hhObj(d).stat_consumption)).filter(id => id && states[id]);
  const pair = id => ({ id, name: nameOf(id) });
  const unit = id => attr(states[id], 'unit_of_measurement');
  const isPower = id => !!states[id] && (unit(id) === 'W' || unit(id) === 'kW');
  const socValue = id => { const v = states[id] ? parseFloat(states[id].state) : NaN; return Number.isFinite(v) && v >= 0 && v <= 100 ? v : null; };
  const isSoc = id => !!states[id] && unit(id) === '%' && [undefined, null, 'battery'].includes(attr(states[id], 'device_class')) && socValue(id) != null;
  if (keys) {
    return { home: hhStr(keys.home), grid: hhStr(keys.grid), invGrid: keys.invGrid === true, solar: hhArr(keys.solar).filter(s => hhStr(hhObj(s).id)).map(s => ({ id: s.id, name: s.name == null ? nameOf(s.id) : s.name })),
      solarTotal: hhStr(keys.solarTotal), battery: hhStr(keys.battery), invBatt: keys.invBatt === true, soc: hhStr(keys.soc),
      batteries: hhArr(keys.batteries).filter(s => hhStr(hhObj(s).id)).map(s => ({ id: s.id, name: s.name == null ? nameOf(s.id) : s.name })),
      consumers, src: 'config' };
  }
  const devOf = id => { const r = reg && reg.entities && reg.entities.get(id); return r ? r.device_id : null; };
  const noise = new Set(HH_LNG.flatMap(l => (LEX[l] && LEX[l].energyStemNoise) || []));
  const stem = id => id.split('.')[1].split('_').filter(t => !noise.has(t)).join('_');
  const socs = Object.keys(states).filter(id => id.startsWith('sensor.') && isSoc(id));
  // the state of charge sensor of a battery whose own sensors are `ids` (a power rate, an energy statistic), or null
  const socFor = ids => {
    const own = ids.find(isSoc);
    if (own) return own;
    const devs = ids.map(devOf).filter(Boolean), stems = ids.map(stem).filter(Boolean);
    // a paired sensor must say it is a battery: a % statistics sensor with a similar name is no gauge
    const bat = socs.filter(s => attr(states[s], 'device_class') === 'battery');
    return bat.find(s => devOf(s) && devs.includes(devOf(s))) || bat.find(s => stems.includes(stem(s))) || null;
  };
  const gauges = list => {
    const seen = new Set(), out = [];
    for (const ids of list) { const s = socFor(ids.filter(Boolean)); if (s && !seen.has(s)) { seen.add(s); out.push(s); } }
    const names = hhEnergyShort(out.map(nameOf));
    return out.map((id, i) => ({ id, name: names[i] }));
  };
  const sources = hhArr(prefs && prefs.energy_sources).map(hhObj);
  const rate = s => hhStr(s.stat_rate) || hhStr(hhObj(s.power_config).stat_rate);
  const grid = sources.find(s => s.type === 'grid');
  const solar = sources.filter(s => s.type === 'solar'), batts = sources.filter(s => s.type === 'battery');
  if (grid || solar.length || batts.length) {
    // a kWh statistic stays a source for the readings (glance, energy view); the footer reads live power only (see energyBlock)
    const id = s => rate(s) || hhStr(s.stat_energy_from);
    const devName = i => { const d = reg && reg.devices && reg.devices.get(devOf(i)); return d && d.name ? d.name : ''; };
    // the live power of a source: its from and to rates (signed, summed by the footer) when they exist, else the net rate
    const parts = s => {
      const pc = hhObj(s.power_config);
      const p = [[hhStr(pc.stat_rate_from), 1], [hhStr(pc.stat_rate_to), -1]].filter(([i]) => i && states[i]).map(([i, sign]) => ({ id: i, sign }));
      const r = rate(s);
      return p.length ? p : r && states[r] ? [{ id: r, sign: 1 }] : [];
    };
    // the single id other readers use: the net rate when it exists, else the first part
    const single = (s, p) => { const r = rate(s); return r && states[r] ? r : p.length ? p[0].id : null; };
    const gridParts = grid ? parts(grid) : [];
    const gridId = grid ? single(grid, gridParts) || hhStr(hhObj(hhArr(grid.flow_from)[0]).stat_energy_from) : null;
    const plants = solar.map(s => ({ i: id(s), pref: hhStr(s.name) })).filter(p => p.i);
    const plantNames = hhEnergyShort(plants.map(p => devName(p.i) || nameOf(p.i)));
    const bParts = batts.map(parts);
    const bSingle = batts.map((b, i) => single(b, bParts[i]) || hhStr(b.stat_energy_from));
    // one gauge per battery: its stat_soc, else a battery class % sensor on the same device as one of the battery's own sensors
    const gaugeList = [], seen = new Set();
    batts.forEach(b => {
      const pc = hhObj(b.power_config);
      const own = [b.stat_soc, rate(b), pc.stat_rate_from, pc.stat_rate_to, b.stat_energy_from, b.stat_energy_to].map(hhStr).filter(Boolean);
      const sid = hhStr(b.stat_soc) && states[b.stat_soc] ? b.stat_soc : null;
      const devs = own.map(devOf).filter(Boolean);
      const found = sid || own.find(isSoc) || socs.find(s => attr(states[s], 'device_class') === 'battery' && devs.includes(devOf(s))) || null;
      if (found && !seen.has(found)) { seen.add(found); gaugeList.push({ id: found, pref: hhStr(b.name), dev: devOf(found) ? devName(found) : own.map(devName).find(Boolean) || '' }); }
    });
    const gaugeNames = hhEnergyShort(gaugeList.map(g => g.dev || nameOf(g.id)));
    return { home: null, grid: gridId, gridParts: gridParts.length ? gridParts : null, invGrid: false,
      solar: plants.map((p, i) => ({ id: p.i, name: p.pref || plantNames[i] })), solarTotal: null,
      battery: bSingle.find(Boolean) || null, batteryParts: bParts.some(p => p.length) ? bParts.flat() : null, invBatt: false, soc: null,
      batteries: gaugeList.map((g, i) => ({ id: g.id, name: g.pref || gaugeNames[i] })), consumers, src: 'prefs' };
  }
  // no prefs: power sensors by the role words in their names; the first word list that matches names the role
  const e = { home: null, grid: null, invGrid: false, solar: [], solarTotal: null, battery: null, invBatt: false, soc: null, batteries: [], consumers, src: 'words' };
  const battIds = [];
  for (const c of power) {
    if (!isPower(c.id)) continue;
    const text = `${c.name} ${c.e.object_id}`;
    // a name that also says battery or house is no solar plant ("Solar battery power", "Solar house consumption")
    const notSolar = hhWord('energyNotSolar', text);
    const role = ['solar', 'battery', 'grid', 'home'].find(r => HH_LNG.some(l => LEX[l] && LEX[l].energyWords && LEX[l].energyWords[r].test(text)) && !(r === 'solar' && notSolar));
    if (role === 'solar') e.solar.push(pair(c.id));
    else if (role === 'battery') { if (!e.battery) e.battery = c.id; battIds.push([c.id]); }
    else if (role && !e[role]) e[role] = c.id;
  }
  // shortcut: without prefs a gauge needs a battery power sensor to pair with, a lone SoC sensor could be a phone, upgrade when the prefs are missing for non-admin users and a lone home battery matters
  e.batteries = gauges(battIds);
  if (e.home || e.grid || e.solar.length || e.battery) return e;
  return null;
}

function buildPlan(hass, extras, planCfg, now = new Date()) {
  hass = hass || {};
  extras = extras || {};
  const cfg = planCfgOf(planCfg);
  const states = hass.states || {};
  const reg = readRegistry(hass, extras);
  const key = registryKey(hass, Array.isArray(extras.labels) ? extras.labels.length : 0, stableKey(planCfg));
  const favById = new Map(cfg.favorites.map(f => [f.id, f]));
  // areas.hide, areas.merge and areas.order name an area by id, or by name in any case; the first match by id wins
  const areaByName = new Map();
  for (const a of reg.areas.values()) { const n = String(a.name).trim().toLowerCase(); if (n && !areaByName.has(n)) areaByName.set(n, a.area_id); }
  const areaRef = x => (reg.areas.has(x) ? x : areaByName.get(String(x).trim().toLowerCase()) || x);
  cfg.areas = { order: cfg.areas.order.map(areaRef), hide: cfg.areas.hide.map(areaRef),
    merge: cfg.areas.merge.map(m => ({ into: areaRef(m.into), from: m.from.map(areaRef) })) };

  // ---- G1: eligibility; favourites are named on purpose, so they count as included ----
  const elig = eligibility(reg, hass, { include: { ids: cfg.include.ids.concat(cfg.favorites.map(f => f.id)), areas: cfg.include.areas, labels: cfg.include.labels }, exclude: cfg.exclude, areas: cfg.areas });
  const hidden = elig.hidden.slice();
  let never = 0;
  for (const e of reg.entities.values()) if (REG_INFRA_DOMAINS.has(e.domain)) never++;

  const cand = new Map();
  let ordN = 0;
  for (const id of elig.eligible) {
    const e = reg.entities.get(id), st = states[id], cls = classify(id, e, st);
    if (!cls) { never++; continue; }
    const area = e.area_id ? reg.areas.get(e.area_id) : null;
    cand.set(id, { id, e, st, cls, ord: ordN++, name: e.name || attr(st, 'friendly_name') || e.object_id, area,
      inc: hhSelHas(cfg.include, e) || favById.has(id),
      pin: e.labels.has('grafit_favorite') || e.labels.has('grafit_scene') });
  }

  // ---- D9, D10, G4: rules that drop an entity, first reason wins ----
  const drop = new Map();
  const dropIt = (c, reason) => { if (!drop.has(c.id)) drop.set(c.id, reason); };
  const live = () => [...cand.values()].filter(c => !drop.has(c.id));
  const hasKey = c => c.cls.auto === 'yes' && !HH_NOKEY.has(c.cls.kind);
  const ctlAreas = new Set();   // areas with a controllable key that is not a switch
  for (const c of cand.values()) if (hasKey(c) && c.cls.controllable && c.cls.kind !== 'switch' && c.cls.kind !== 'outlet') ctlAreas.add(c.e.area_id || '');
  for (const c of cand.values()) {
    if (c.cls.kind === 'switch' && !c.inc && !c.pin && !c.e.labels.has('grafit_main')) {
      if (cfg.switches === 'outlets' || (cfg.switches === 'auto' && ctlAreas.has(c.e.area_id || ''))) dropIt(c, 'switch_rule');
    } else if (c.cls.kind === 'camera' && !cfg.cameras && !c.inc) dropIt(c, 'camera_rule');
  }
  // groups replace their members in the same area, nested groups included
  const members = (c, seen) => {
    const out = [];
    for (const id of c.cls.group || []) {
      const m = cand.get(id);
      if (!m || seen.has(id)) continue;
      seen.add(id); out.push(m);
      if (m.cls.group) out.push(...members(m, seen));
    }
    return out;
  };
  for (const c of cand.values()) {
    if (!c.cls.group || drop.has(c.id)) continue;
    for (const m of members(c, new Set([c.id]))) if (m.e.area_id === c.e.area_id && !m.inc && !m.pin && m.id !== c.id) dropIt(m, 'group_member');
  }
  // a device with a light and a switch of the same name shows only the light
  const byDevice = new Map();
  for (const c of cand.values()) if (c.e.device_id && !drop.has(c.id)) { const l = byDevice.get(c.e.device_id); if (l) l.push(c); else byDevice.set(c.e.device_id, [c]); }
  for (const list of byDevice.values()) {
    if (list.length < 2) continue;
    const lights = list.filter(c => c.cls.kind === 'light').map(c => hhNorm(c.name));
    for (const c of list) if (c.cls.kind === 'switch' && !c.inc && lights.includes(hhNorm(c.name))) dropIt(c, 'device_dup');
  }

  // ---- G9: Home keys ----
  const alive = live();
  const keys = [], used = new Set();
  const addKey = (c, src, extra = {}) => {
    if (!c || used.has(c.id)) return;
    used.add(c.id);
    keys.push({ entity: c.id, src, phases: extra.phases || null, icon: extra.icon || null });
  };
  const labelPhases = c => { const p = HH_PHASES.filter(k => c.e.labels.has(`grafit_${k}`)); return p.length ? p : null; };
  const phaseOfName = c => {
    const hit = HH_PHASE_KEY.find(([k]) => HH_LNG.some(l => LEX[l] && LEX[l].phaseWords && LEX[l].phaseWords[k] && LEX[l].phaseWords[k].test(c.name)));
    return hit ? { phases: hit[1], icon: hit[2] } : {};
  };
  const isScene = c => c.cls.kind === 'scene';
  for (const f of cfg.favorites) addKey(cand.get(f.id) && !drop.has(f.id) ? cand.get(f.id) : null, 'favorite', { icon: f.icon, phases: null });
  const auto = cfg.favoritesAuto;   // the wizard's "own keys" choice: nothing but the favorites, no label, scene, script or light fill
  for (const c of alive) if (auto && c.e.labels.has('grafit_favorite')) addKey(c, 'favorite_label', { phases: labelPhases(c), icon: c.e.icon });
  for (const c of alive) if (auto && c.e.labels.has('grafit_scene')) addKey(c, 'scene_label', { phases: labelPhases(c) });
  const isRealScene = c => isScene(c) && c.cls.domain === 'scene';
  for (const c of alive) {
    if (auto && isRealScene(c) && (!c.e.area_id || (c.area && hhWord('wholeHouseArea', c.area.name)))) addKey(c, 'house_scene', { phases: labelPhases(c), ...(labelPhases(c) ? {} : phaseOfName(c)) });
  }
  for (const c of alive) if (auto && isScene(c) && c.cls.domain === 'script') { const p = phaseOfName(c); if (p.icon) addKey(c, 'phase_script', { ...p, phases: labelPhases(c) || p.phases }); }
  const lastChanged = c => { const t = Date.parse(hhObj(c.st).last_changed); return Number.isFinite(t) ? t : 0; };
  if (auto) alive.filter(c => isRealScene(c) && !used.has(c.id)).sort((a, b) => lastChanged(b) - lastChanged(a) || a.ord - b.ord).slice(0, 3)
    .forEach(c => addKey(c, 'recent_scene', { phases: labelPhases(c) }));
  // D1: scripts without an area only fill the free places up to 6 keys, most recently run first (HA sets last_changed when a script runs), never pushing a scene out
  if (auto) alive.filter(c => isScene(c) && c.cls.domain === 'script' && !c.e.area_id && !used.has(c.id)).sort((a, b) => lastChanged(b) - lastChanged(a) || a.ord - b.ord)
    .slice(0, Math.max(0, 6 - keys.length)).forEach(c => addKey(c, 'recent_script', { phases: labelPhases(c) }));
  // the Home key row holds at most 6 keys, in the priority order above
  for (const k of keys.splice(6)) used.delete(k.entity);
  // the user's order of the row (arrange mode): the chosen six stay the same set, only their order changes
  const homeOrder = orderMerge(cfg.layout.favorites, keys.map(k => k.entity));
  keys.sort((a, b) => homeOrder.indexOf(a.entity) - homeOrder.indexOf(b.entity));
  if (auto && !keys.length) {
    // no scenes at all: the lights of the area with most lights (v1 rule), at most 6 like v1
    const byArea = new Map();
    for (const c of alive) if (c.cls.kind === 'light') { const a = c.e.area_id || ''; (byArea.get(a) || byArea.set(a, []).get(a)).push(c); }
    let best = null;
    for (const [a, l] of byArea) if (!best || l.length > best.length) best = l;
    if (best) best.slice(0, 6).forEach(c => addKey(c, 'lights_fallback'));
  }

  // ---- night scene (spec 4.4): configured, else a script or scene named like the night ----
  let nightScene = cfg.night.scene && cand.has(cfg.night.scene) && !drop.has(cfg.night.scene) ? cfg.night.scene : null;
  if (!cfg.night.scene) {
    const hit = alive.filter(c => isScene(c) && HH_LNG.some(l => LEX[l] && LEX[l].phaseWords && LEX[l].phaseWords.night.test(c.name)))
      .sort((a, b) => (b.cls.domain === 'script') - (a.cls.domain === 'script') || a.ord - b.ord)[0];
    nightScene = hit ? hit.id : null;
  }

  // ---- which candidates are shown anywhere ----
  const forced = new Set(keys.map(k => k.entity));
  if (nightScene) forced.add(nightScene);
  const shown = [];
  for (const c of alive) {
    const k = c.cls.kind;
    if (c.cls.auto !== 'label' || k === 'switch' || c.inc || c.pin || c.e.labels.has('grafit_main') || forced.has(c.id)) shown.push(c);
  }
  const shownSet = new Set(shown.map(c => c.id));

  // ---- G4: one primary per device, the others go to its sheet ----
  const secondaryOf = new Map();
  const devs = new Map();
  for (const c of shown) if (c.e.device_id && HH_TIER[c.cls.kind] !== undefined && hasKey(c) || (c.e.device_id && c.cls.kind === 'switch' && shownSet.has(c.id))) {
    const l = devs.get(c.e.device_id);
    if (l) l.push(c); else devs.set(c.e.device_id, [c]);
  }
  for (const [devId, list0] of devs) {
    // one device, one area, one name and one kind is one key: the first entity wins, the twin stays reachable in the room sheet
    const twins = new Map(), list = [];
    for (const c of list0) {
      const tk = `${c.cls.kind}|${c.e.area_id || ''}|${hhNorm(c.name)}`, p = hhNorm(c.name) ? twins.get(tk) : null;
      if (p) secondaryOf.set(c.id, p.id); else { twins.set(tk, c); list.push(c); }
    }
    if (list.length < 2 || new Set(list.map(c => c.cls.kind)).size < 2) continue;
    const dev = reg.devices.get(devId), dn = hhNorm(dev && dev.name);
    const primary = (dn && list.find(c => hhNorm(c.name) === dn)) || list.slice().sort((a, b) => HH_TIER[a.cls.kind] - HH_TIER[b.cls.kind] || a.ord - b.ord)[0];
    for (const c of list) if (c !== primary && c.cls.kind !== primary.cls.kind) secondaryOf.set(c.id, primary.id);
  }

  // ---- plan entities ----
  const entities = {};
  const byId = new Map();
  for (const c of shown) {
    let rank = c.cls.rank;
    if (c.e.labels.has('grafit_main')) rank = 0;
    if (c.e.labels.has('grafit_attention')) rank = -1;
    const labels = [...c.e.labels].sort();
    const phases = HH_PHASES.filter(k => c.e.labels.has(`grafit_${k}`));
    c.rank = rank;
    entities[c.id] = { id: c.id, kind: c.cls.kind, area_id: c.e.area_id, floor_id: c.e.floor_id, rank, primary: c.cls.primary, labels,
      phases: phases.length ? phases : null, group: c.cls.group ? c.cls.group.slice() : null, secondaryOf: secondaryOf.get(c.id) || null,
      cfg: favById.get(c.id) || null };
    byId.set(c.id, c);
  }
  for (const [id, why] of drop) hidden.push({ entity_id: id, reason: why });
  hidden.sort((a, b) => (a.reason < b.reason ? -1 : a.reason > b.reason ? 1 : a.entity_id < b.entity_id ? -1 : a.entity_id > b.entity_id ? 1 : 0));

  const isKey = c => (hasKey(c) || c.cls.kind === 'switch' || ((c.pin || c.inc) && c.cls.auto === 'label' && !HH_NOKEY.has(c.cls.kind))) && !secondaryOf.has(c.id);
  const kindOf = c => c.cls.kind;
  const placed = shown.filter(c => !secondaryOf.has(c.id));
  const controllable = placed.some(isKey) || keys.length > 0;

  // ---- G2, G4, G7: which areas are rooms ----
  const mergeInto = new Map();
  for (const m of cfg.areas.merge) for (const f of m.from) if (f !== m.into) mergeInto.set(f, m.into);
  const roomAreaOf = c => (c.e.area_id ? mergeInto.get(c.e.area_id) || c.e.area_id : null);
  const byArea = new Map();
  for (const c of placed) {
    const a = roomAreaOf(c);
    if (a == null || !reg.areas.has(a)) continue;
    const g = byArea.get(a);
    if (g) g.push(c); else byArea.set(a, [c]);
  }
  const roomAreas = [];
  for (const [a, list] of byArea) if (!controllable ? list.length >= 1 : list.length > 2 || list.some(isKey)) roomAreas.push(a);
  const synthetic = roomAreas.length < 2;

  // ---- G3: order ----
  const areaOrder = [];
  const roomSet = new Set(roomAreas);
  for (const f of orderedFloors(reg).map(x => x.floor_id).concat([null])) {
    for (const a of orderedAreas(reg)) if (roomSet.has(a.area_id) && (f === null ? !reg.floors.has(a.floor_id) : a.floor_id === f)) areaOrder.push(a.area_id);
  }
  // arrange spec 4.2: a stored order, partial or full, is read against today's rooms; a new room lands next to its plan neighbour
  const ordered = orderMerge(cfg.areas.order, areaOrder);

  // ---- rooms ----
  const rooms = {};
  const attnOf = c => HH_ATTN.has(c.cls.kind) || c.e.labels.has('grafit_attention');
  const reading = !controllable;
  const power = placed.filter(c => c.cls.kind === 'power');
  const primaryDevices = new Set(placed.filter(o => o.cls.primary && o.e.device_id).map(o => o.e.device_id));
  const hasOtherPrimary = c => !!c.e.device_id && primaryDevices.has(c.e.device_id);   // a sensor itself is never primary
  // G6 (issue #8): the area's own sensor setting in HA first, then a live room sensor that reads the room, then the thermostat.
  // A sensor that does not read the room (outdoor or hardware words, a device whose primary is something else, such as the
  // thermostat's own sensor) counts only when nothing else reads it. So a room without a thermostat keeps exactly its old reading:
  // the first live good sensor is what the old find(good) returned, and otherwise the old fallback expression runs unchanged.
  const areaReading = (areaIds, field) => {
    for (const a of areaIds) {
      const ar = reg.areas.get(a), id = ar && ar[field];
      if (id && numOf(states[id] && states[id].state) !== null) return { entity: id, attr: null };
    }
    return null;
  };
  const readingOf = (list, kind, climateAttr, areaIds) => {
    const set = areaReading(areaIds, kind === 'temp' ? 'temperature_entity_id' : 'humidity_entity_id');
    if (set) return set;
    const live = c => numOf(c.st && c.st.state) !== null;
    const reads = c => !hhWord('tempExclude', c.name) && !hhWord('tempHardware', c.name) && !hasOtherPrimary(c);
    const sensors = list.filter(c => c.cls.kind === kind).sort((a, b) => !live(a) - !live(b) || a.ord - b.ord);
    const best = sensors.find(c => live(c) && reads(c));
    if (best) return { entity: best.id, attr: null };
    const climate = list.find(c => c.cls.kind === 'climate' && numOf(attr(c.st, climateAttr)) !== null);
    if (climate) return { entity: climate.id, attr: climateAttr };
    const any = sensors.find(reads) || sensors[0];
    return any ? { entity: any.id, attr: null } : null;
  };
  const makeRoom = (id, name, floorId, icon, list, mergedIds, facts, areaIds) => {
    // offline and unknown keys last (the stable fallback; the card orders by live state at render)
    const off = c => !c.st || c.st.state === 'unavailable' || c.st.state === 'unknown';
    const sorted = list.filter(isKey).sort((a, b) => off(a) - off(b) || a.rank - b.rank || a.ord - b.ord);
    const stored = cfg.layout.keys[id];
    const order = stored ? orderMerge(stored, sorted.map(c => c.id)) : null;   // the user's key order of this room
    const k = order ? sorted.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)) : sorted;
    const ids = l => l.sort((a, b) => a.ord - b.ord).map(c => c.id);
    const of = kind => ids(list.filter(c => c.cls.kind === kind));
    rooms[id] = { area_id: id, name, floor_id: floorId, icon, keys: reading ? [] : k.map(c => c.id),
      primary: reading ? [] : k.filter(c => c.cls.primary).map(c => c.id), secondary: reading ? [] : k.filter(c => !c.cls.primary).map(c => c.id),
      temp: facts ? readingOf(list, 'temp', 'current_temperature', areaIds) : null, humidity: facts ? readingOf(list, 'humidity', 'current_humidity', areaIds) : null,
      presence: of('presence'), contacts: of('contact'), air: of('air'), automations: of('automation'),
      attention: ids(list.filter(attnOf)), reading, merged: mergedIds, arranged: !!stored };
  };
  let roomOrder;
  if (synthetic) {
    makeRoom('home', '', null, null, placed, [], true, ordered);
    roomOrder = ['home'];
  } else {
    for (const a of ordered) {
      const ar = reg.areas.get(a);
      const merged = cfg.areas.merge.filter(m => m.into === a).flatMap(m => m.from.filter(f => f !== a));
      makeRoom(a, ar.name, ar.floor_id, ar.icon, byArea.get(a), merged, true, [a, ...merged]);
    }
    roomOrder = ordered.slice();
    const loose = placed.filter(c => !c.e.area_id && (isKey(c) || [...HH_ATTN].includes(c.cls.kind) || ['presence', 'air', 'automation'].includes(c.cls.kind)));
    if (loose.length) { makeRoom('_unassigned', '', null, null, loose, [], false, []); roomOrder.push('_unassigned'); }
  }
  for (const id of Object.keys(rooms)) for (const m of rooms[id].merged.slice()) if (!reg.areas.has(m)) rooms[id].merged.splice(rooms[id].merged.indexOf(m), 1);

  // ---- floors ----
  const floors = [];
  for (const f of orderedFloors(reg)) {
    const r = roomOrder.filter(id => rooms[id].floor_id === f.floor_id);
    if (r.length) floors.push({ floor_id: f.floor_id, name: f.name, level: f.level, rooms: r });
  }
  const loosefloor = roomOrder.filter(id => !reg.floors.has(rooms[id].floor_id));
  if (loosefloor.length || !floors.length) floors.push({ floor_id: null, name: '', level: null, rooms: loosefloor });

  // ---- G7 reading keys: a house with nothing controllable shows its readings instead ----
  const energy = hhEnergy(extras.energy, cfg.energyKeys, states, power, reg);
  if (reading && auto) {   // favorites_auto false: not even readings, the row is the user's list
    const add = (entity) => { if (entity && entities[entity] && !used.has(entity)) { used.add(entity); keys.push({ entity, src: 'reading', phases: null, icon: null }); } };
    for (const id of roomOrder) { const r = rooms[id]; if (r.temp) add(r.temp.entity); if (r.humidity) add(r.humidity.entity); r.air.forEach(add); }
    if (energy) [energy.home, energy.grid, energy.solarTotal, ...energy.solar.map(s => s.id)].forEach(add);
    placed.filter(c => c.cls.kind === 'person').forEach(c => add(c.id));
  }

  // ---- G6 and G10: outdoor and indoor temperature ----
  const weatherList = shown.filter(c => c.cls.kind === 'weather');
  // G14: first weather entity with forecast support; the met.no duplicate named like the house only when it alone has hourly
  const forecast = c => { const f = numOf(attr(c.st, 'supported_features')); return f !== null && (f & 7) !== 0; };
  const dup = c => /\b(?:home|forecast)\b/i.test(`${c.name} ${c.e.object_id.replace(/_/g, ' ')}`);
  const hourly = c => (numOf(attr(c.st, 'supported_features')) & 2) === 2;
  let weather = null;
  {
    const pool = weatherList.filter(forecast);
    const hourlyOnes = pool.filter(hourly);
    const pick = hourlyOnes.length === 1 && dup(hourlyOnes[0]) ? hourlyOnes[0] : pool.find(c => !dup(c)) || pool[0] || weatherList[0];
    weather = pick ? pick.id : null;
  }
  const outdoorSensors = placed.filter(c => c.cls.kind === 'temp' && (hhWord('outdoor', c.name) || (c.area && hhWord('outdoor', c.area.name))));
  const outdoor = weather && numOf(attr(byId.get(weather).st, 'temperature')) !== null ? [{ entity: weather, attr: 'temperature' }]
    : outdoorSensors.map(c => ({ entity: c.id, attr: null }));
  // G10 indoor: rooms on an outdoor floor or named like the outdoors never count, nor do readings outside 5 to 35 degrees
  // (a cold garden sensor or a broken one; Fahrenheit is converted first); the room at the median of the rest speaks for the house
  const outdoorPlace = text => hhWord('outdoor', text) || hhWord('outdoorPlace', text);
  const indoorVal = new Map();
  const indoorCands = roomOrder.map(id => rooms[id]).filter(r => {
    if (!r.temp) return false;
    const fl = reg.floors.get(r.floor_id);
    if (outdoorPlace(r.name) || (fl && outdoorPlace(fl.name))) return false;
    const st = states[r.temp.entity], raw = numOf(r.temp.attr ? attr(st, r.temp.attr) : st && st.state);
    const unit = r.temp.attr ? hhObj(hhObj(hass.config).unit_system).temperature : attr(st, 'unit_of_measurement');
    const v = raw !== null && unit === '°F' ? (raw - 32) / 1.8 : raw;
    indoorVal.set(r, v);
    return v !== null && v >= 5 && v <= 35;
  });
  const indoorSorted = indoorCands.slice().sort((a, b) => indoorVal.get(a) - indoorVal.get(b));
  const indoorRoom = indoorSorted[(indoorSorted.length - 1) >> 1];

  // ---- G11 calendars, G12 media ----
  const calendars = [];
  let holiday = null, calIx = 0;
  for (const c of placed.filter(c => c.cls.kind === 'calendar')) {
    const text = `${c.name} ${c.e.object_id.replace(/_/g, ' ')}`;
    if (hhWord('holiday', text)) { if (!holiday) holiday = c.id; continue; }
    const birthday = hhWord('birthday', text);
    calendars.push({ entity: c.id, name: null, mark: birthday ? 'outline' : ['accent', 'filled', 'outline'][calIx] || 'filled', waste: hhWord('wasteCal', text), birthday });
    if (!birthday) calIx++;
  }
  const isFollower = c => { const g = hhArr(attr(c.st, 'group_members')); return g.length > 1 && g[0] !== c.id && g.includes(c.id); };
  const players = placed.filter(c => c.cls.kind === 'player' && !isFollower(c) && hhObj(c.st).state !== 'unavailable');
  const stateOf = c => hhObj(c.st).state;
  const mainP = players.find(c => stateOf(c) === 'playing') || players.find(c => stateOf(c) === 'paused')
    || players.slice().sort((a, b) => lastChanged(b) - lastChanged(a) || a.ord - b.ord)[0] || null;
  const playerIds = players.map(c => c.id);
  if (mainP) playerIds.splice(playerIds.indexOf(mainP.id), 1), playerIds.unshift(mainP.id);

  // ---- phases, night checks, persons, wall ----
  const tz = hhObj(hass.config).time_zone;
  const lowestFloor = [...reg.floors.values()].filter(f => f.level != null).sort((a, b) => a.level - b.level)[0];
  const exterior = c => c.cls.kind === 'contact' && (!reg.hasFloors || !lowestFloor || (c.e.floor_id === lowestFloor.floor_id));
  let checks = cfg.night.checks;
  if (checks === 'auto') {
    const want = [c => c.e.labels.has('grafit_night_check'), c => c.cls.kind === 'lock', c => c.cls.kind === 'gate', exterior, c => c.cls.kind === 'cover', c => c.cls.kind === 'light'];
    const seen = new Set();
    checks = [];
    for (const w of want) for (const c of placed) if (!seen.has(c.id) && w(c)) { seen.add(c.id); checks.push(c.id); }
  }

  // ---- system (spec 4.2 Haus) ----
  const system = { updates: [], securityUpdates: [], restored: [], lowBattery: [], unavailableByIntegration: {} };
  for (const e of reg.entities.values()) {
    const st = states[e.entity_id];
    if (e.domain === 'update' && !e.hidden && !e.disabled && !e.labels.has('grafit_hide') && st && st.state === 'on') {
      system.updates.push(e.entity_id);
      if (/security|sicherheit/i.test(String(attr(st, 'release_summary') || ''))) system.securityUpdates.push(e.entity_id);
    }
    if (attr(st, 'restored') === true && !e.hidden && !e.disabled && !REG_INFRA_DOMAINS.has(e.domain)) system.restored.push(e.entity_id);
  }
  const provisional = [];
  const gauges = batteryGauges(energy);
  for (const c of cand.values()) {
    if (c.cls.provisional) provisional.push(c.id);
    if (c.st && c.st.state === 'unavailable') { const p = c.e.platform || 'unknown'; system.unavailableByIntegration[p] = (system.unavailableByIntegration[p] || 0) + 1; }
    const lv = batteryLevel(c.id, c.st);
    if (lv !== null && lv < BATTERY_LOW_PCT && !batterySkip(hass, c.id, gauges, c.e)) system.lowBattery.push(c.id);
  }

  // ---- G8 tiers, counts, views ----
  const candidates = placed.length;
  const tier = candidates <= 12 && roomAreas.length <= 3 ? 'tiny' : candidates <= 60 && roomAreas.length <= 8 ? 'small' : 'house';
  const byKind = {};
  for (const c of shown) byKind[c.cls.kind] = (byKind[c.cls.kind] || 0) + 1;
  const kinds = new Set(shown.map(c => c.cls.kind));
  const any = (...k) => k.some(x => kinds.has(x));
  const tempAreas = roomOrder.filter(id => rooms[id].temp).length;
  const exists = {
    home: true, rooms: !synthetic && roomOrder.filter(id => id !== '_unassigned').length >= 2,
    lights: placed.filter(c => c.cls.kind === 'light').length >= 8,
    climate: any('climate', 'water', 'humidifier', 'fan') || tempAreas >= 2,
    // a camera named in include ids counts like cameras: true (D10); an area or label include alone does not (the rule of glCameraOk)
    security: any('lock', 'alarm', 'contact', 'alarm-sensor') || shown.some(c => c.cls.kind === 'camera' && (cfg.cameras || cfg.include.ids.includes(c.id))),
    media: any('player', 'tv'), energy: !!energy && energy.src !== 'words', weather: !!weather,
    agenda: any('calendar', 'todo'),
    system: system.updates.length > 0 || Object.keys(system.unavailableByIntegration).length > 0 || system.lowBattery.length > 0,
  };
  const hide = cfg.views.hide;
  // Home takes part in the order and can be hidden like every view (issue #9): the first visible view is where the dashboard opens.
  // A tiny house has only Home and ignores hide and order; hiding every view keeps Home a tab (never an empty header).
  const tiny = tier === 'tiny';
  let list = HH_VIEWS.filter(([id]) => exists[id] && (tiny ? id === 'home' : !hide.includes(id)));
  const homeHidden = !tiny && hide.includes('home') && list.length > 0;
  if (!list.length) list = HH_VIEWS.filter(([id]) => id === 'home');
  // `views.order` is read against the table order like every stored order (a new view lands after its predecessor)
  const vo = tiny ? [] : orderMerge(cfg.views.order, list.map(v => v[0]));
  list.sort((a, b) => vo.indexOf(a[0]) - vo.indexOf(b[0]));
  const views = list.map(([id, type, , admin]) => ({ id, path: id, title: `view.${id}`, type: type || 'sections', subview: false, adminOnly: !!admin, summary: [], folded: false }));
  // R1: at most HH_TABS tabs, the rest are links in the Home card's "Auch:" line, so only while Home is a tab and the plan asks for it;
  // Home itself never folds, it takes one of the slots wherever it stands
  if (cfg.views.fold && views.some(v => v.id === 'home')) views.filter(v => v.id !== 'home').forEach((v, i) => { v.folded = i >= HH_TABS - 1; });
  // hidden Home: no tab, still there by its path (links from the wall and the rooms keep working), after the last tab and before the wall
  const home = { id: 'home', path: 'home', title: 'view.home', type: 'sections', subview: true, hidden: true, adminOnly: false, summary: [], folded: false };
  if (homeHidden) views.push(home);
  if (cfg.wall.view && !hide.includes('wall')) views.push({ id: 'wall', path: 'wand', title: 'view.wall', type: 'panel', subview: true, adminOnly: false, summary: [], folded: false });

  const devUnassigned = new Set();
  for (const c of shown) if (!c.e.area_id && c.e.device_id) devUnassigned.add(c.e.device_id);

  return {
    v: 2, key, tier, synthetic, controllable, degraded: reg.degraded.filter(d => HH_DEGRADED.includes(d)),
    entities, hidden, provisional, floors, rooms, roomOrder,
    home: {
      keys, arranged: cfg.layout.favorites.length > 0, weather, outdoor, indoor: indoorRoom ? indoorRoom.temp : null, calendars, holiday,
      media: { main: mainP ? mainP.id : null, players: playerIds }, energy,
      phases: { entity: cfg.phases.entity, night_entity: cfg.phases.night_entity, times: hhPhaseTimes(states, tz, cfg.phases.times) },
      night: { scene: nightScene, checks }, persons: placed.filter(c => c.cls.kind === 'person').map(c => c.id),
      wallArea: cfg.wall.area && reg.areas.has(cfg.wall.area) ? cfg.wall.area : null,
    },
    views,
    counts: { rooms: roomOrder.filter(id => id !== '_unassigned').length, floors: floors.filter(f => f.floor_id !== null).length, unassignedDevices: devUnassigned.size,
      byKind, weather: weatherList.length, calendars: calendars.length + (holiday ? 1 : 0), hidden: hidden.length, never },
    system,
  };
}
