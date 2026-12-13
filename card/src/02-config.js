// ---------- config layer: the user's YAML in, one normalised shape out ----------
// normalizeConfig throws an Error (cfgError: .code, message from err.* in the UI language) for a structure it cannot read
// (HA shows it as an error card); unknown keys and unusable new-key values never throw, they are listed in cfg.unknown.
// Nothing here touches the DOM or hass.
const CONFIG_KEYS = ['weather', 'temperature_outside', 'temperature_inside', 'door', 'door_name', 'calendars', 'holiday_calendar',
  'scenes', 'lights', 'cover', 'media_player', 'media_name', 'favorites', 'volume_start', 'volume_step', 'phase_entity',
  'phase_times', 'night_entity', 'alarm', 'wake_time', 'night', 'warnings', 'energy', 'aspect', 'display', 'demo',
  'auto', 'view', 'views', 'screen', 'language', 'palette', 'font', 'motion', 'include', 'exclude', 'switches', 'cameras', 'areas', 'parts',
  'layout', 'favorites_auto', 'plan_favorites', 'plan_views', '_grafit_origin', '_grafit_setup', '_grafit_preview', '_grafit_phase'];
const CONFIG_HA_KEYS = ['type', 'grid_options', 'layout_options', 'view_layout', 'visibility']; // added by Home Assistant itself
const CFG_ENUMS = {
  screen: ['auto', 'ha', 'wall', 'tv', 'eink'], language: ['auto', 'de', 'en'], palette: ['auto', 'grafit', 'ha', 'phases', 'eink'],
  font: ['archivo', 'ha'], switches: ['auto', 'all', 'outlets'], motion: ['auto', 'full', 'reduced', 'off'],
  view: ['now', 'rooms', 'media', 'weather', 'energy', 'house'], display: ['auto', 'card', 'panel', 'wall'],
};
const CFG_PARTS = ['masthead', 'attention', 'lead', 'keys', 'now', 'controls', 'energy'];
const CFG_DEMO_HOUSES = ['empty', 'studio', 'flat', 'family', 'estate', 'noareas', 'messy', 'us', 'v1', 'sensors', 'longnames'];
const DEFAULTS = {
  volume_step: 0.03, aspect: 'auto', display: 'auto', demo: false,
  screen: 'auto', language: 'auto', palette: 'auto', font: 'archivo', switches: 'auto', motion: 'auto', view: 'now', dim_after: 10, eink_refresh: 15,
  phase_times: { morning: '05:00', day: '10:00', evening: '17:00', night: '23:00' },
  marks: ['accent', 'filled', 'outline'], mark: 'filled', // by position, then the fallback
  scene_icon: 'light', scene_phases: ['morning', 'day', 'evening'], favorite_kind: 'radio',
};
const CFG_CAPS = { scenes: 6, lights: 6, favorites: 8, checks: 4, solar: 3, batteries: 3 };
// stored orders (arrange mode): cut from the end on read, silently (arrange spec 3)
const CFG_ORDER_CAPS = { areas: 200, ids: 120 };
const CFG_PHASE = { morning: 'morgen', day: 'tag', evening: 'abend', night: 'nacht', morgen: 'morgen', tag: 'tag', abend: 'abend', nacht: 'nacht' };
const CFG_SCENE_ICONS = ['morgen', 'abend', 'nacht', 'weg', 'sun', 'light', 'music', 'door', 'sofa'];
const CFG_SCENE_DOMAINS = ['script', 'scene', 'automation', 'input_boolean', 'switch'];
const CFG_ID = /^[a-z0-9_]+\.[a-z0-9_]+$/;
const CFG_TIME = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;

// code is the err.<code> key; the text names the path in the message, in the UI language
function cfgError(code, vars = {}) {
  const e = new Error(t(`err.${code}`, vars, uiLang()));
  e.code = code;
  return e;
}
const cfgIs = v => v != null && typeof v === 'object' && !Array.isArray(v);
const cfgId = (v, path, domains) => {
  const id = typeof v === 'string' ? v.trim() : '';
  if (!CFG_ID.test(id)) throw cfgError('not_entity', { path });
  if (domains && !domains.includes(id.split('.')[0])) throw cfgError('wrong_domain', { path, list: domains.join(` ${t('err.or', undefined, uiLang())} `) });
  return id;
};
const cfgText = (v, path) => { if (typeof v !== 'string') throw cfgError('not_text', { path }); return v; };
const cfgBool = (v, path) => { if (typeof v !== 'boolean') throw cfgError('not_bool', { path }); return v; };
const cfgEnum = (v, path, list) => { if (!list.includes(v)) throw cfgError('not_enum', { path, list: list.join(', ') }); return v; };
const cfgNum = (v, path, lo, hi) => { if (typeof v !== 'number' || !(v >= lo && v <= hi)) throw cfgError('not_number', { path, lo, hi }); return v; };
const cfgList = (v, path) => { if (v == null) return []; if (typeof v === 'string') return [v]; if (!Array.isArray(v)) throw cfgError('not_list', { path }); return v; };
// [h, m] of "HH:MM" or "HH:MM:SS" (seconds are accepted and ignored)
const cfgHm = (v, path) => {
  const m = typeof v === 'string' && v.trim().match(CFG_TIME);
  if (!m || +m[1] > 23 || +m[2] > 59 || (m[3] != null && +m[3] > 59)) throw cfgError('not_time', { path });
  return [+m[1], +m[2]];
};
// an object with known keys; the others are listed as "path.key"
const cfgObj = (v, path, keys, unknown) => {
  if (!cfgIs(v)) throw cfgError('not_object', { path });
  for (const k of Object.keys(v)) if (!keys.includes(k)) unknown.push(`${path}.${k}`);
  return v;
};
// a list of entity ids or {entity, ...} items, cut at the cap; an item without an entity is dropped and listed
const cfgItems = (v, path, cap, unknown, make) => {
  const out = [];
  cfgList(v, path).forEach((raw, i) => {
    const p = `${path}[${i}]`;
    if (typeof raw !== 'string' && !cfgIs(raw)) throw cfgError('not_entity_or_object', { path: p });
    const o = typeof raw === 'string' ? { entity: raw } : raw;
    if (o.entity == null) { unknown.push(p); return; }
    const item = make(o, p);
    if (item) out.push(item); else unknown.push(p);
  });
  return out.slice(0, cap);
};
// demo: a boolean (v1) or a household id (v2)
const cfgDemo = (v, path) => (typeof v === 'string' ? cfgEnum(v, path, CFG_DEMO_HOUSES) : cfgBool(v, path));
const cfgName = (o, p) => (o.name == null ? null : cfgText(o.name, `${p}.name`)); // null: the views use friendly_name

// the v2 readers. A wrong scalar of a new key falls back to its default and is listed in unknown (C5); only a wrong
// container (object, list) throws.
const cfgSoft = (v, path, unknown, def, ok) => {
  if (v == null) return def;
  if (ok(v)) return v;
  unknown.push(path);
  return def;
};
const cfgSoftEnum = (v, path, unknown, list, def) => cfgSoft(v, path, unknown, def, x => list.includes(x));
const cfgSoftBool = (v, path, unknown, def) => cfgSoft(v, path, unknown, def, x => typeof x === 'boolean');
const cfgSoftNum = (v, path, unknown, def, lo, hi) => cfgSoft(v, path, unknown, def, x => typeof x === 'number' && x >= lo && x <= hi);
// a list of non-empty texts; anything else in it is dropped and listed
const cfgTexts = (v, path, unknown) => cfgList(v, path).map((x, i) => {
  if (typeof x === 'string' && x.trim()) return x.trim();
  unknown.push(`${path}[${i}]`);
  return null;
}).filter(Boolean);
const cfgAction = (o, k, p) => (o[k] == null ? null : cfgObj(o[k], `${p}.${k}`, Object.keys(o[k]), []));

// entity ids or {entity, name?, icon?, tap?, hold?, confirm?} (C4). A malformed id throws; an item without an entity, or
// outside domains (when given), is dropped and listed in unknown (when given).
function entityItems(v, path, domains, unknown) {
  const out = [];
  cfgList(v, path).forEach((raw, i) => {
    const p = `${path}[${i}]`;
    if (typeof raw !== 'string' && !cfgIs(raw)) throw cfgError('not_entity_or_object', { path: p });
    const o = typeof raw === 'string' ? { entity: raw } : raw;
    const drop = () => { if (unknown) unknown.push(p); };
    const ref = o.entity != null ? o.entity : o.id;   // `id` is accepted as the same word as `entity`
    if (ref == null) return drop();
    const id = cfgId(ref, `${p}.entity`);
    if (domains && !domains.includes(id.split('.')[0])) return drop();
    out.push({ id, name: cfgName(o, p), icon: o.icon == null ? null : cfgText(o.icon, `${p}.icon`),
      tap: cfgAction(o, 'tap', p), hold: cfgAction(o, 'hold', p),
      confirm: o.confirm == null ? null : cfgText(o.confirm, `${p}.confirm`) });
  });
  return out;
}

// an entity id, 'area:<id>', 'label:<id>' (a string or a list); an entry that fits none is dropped and listed in unknown (when given)
function selOf(v, path, unknown) {
  const sel = { ids: [], areas: [], labels: [] };
  cfgList(v, path).forEach((raw, i) => {
    const s = typeof raw === 'string' ? raw.trim() : '';
    const m = s.match(/^(area|label):(.+)$/);
    if (m) sel[m[1] === 'area' ? 'areas' : 'labels'].push(m[2].trim());
    else if (CFG_ID.test(s)) sel.ids.push(s);
    else if (unknown) unknown.push(`${path}[${i}]`);
  });
  return sel;
}

// the keys every v2 card and the strategy share (screen, language, palette, font) and the origin marker
const cfgLook = (raw, unknown) => ({
  screen: cfgSoftEnum(raw.screen, 'screen', unknown, CFG_ENUMS.screen, DEFAULTS.screen),
  language: cfgSoftEnum(raw.language, 'language', unknown, CFG_ENUMS.language, DEFAULTS.language),
  palette: cfgSoftEnum(raw.palette, 'palette', unknown, CFG_ENUMS.palette, DEFAULTS.palette),
  font: cfgSoftEnum(raw.font, 'font', unknown, CFG_ENUMS.font, DEFAULTS.font),
});
const cfgOrigin = (raw, unknown) => cfgSoft(raw._grafit_origin, '_grafit_origin', unknown, null, x => typeof x === 'string');

// v1 media favorites {name, meta, kind, source, media_content_id, media_content_type}, cut at the v1 cap
function cfgFavorites(v, unknown) {
  const favorites = [];
  cfgList(v, 'favorites').slice(0, CFG_CAPS.favorites).forEach((o, i) => {
    const p = `favorites[${i}]`;
    if (!cfgIs(o)) throw cfgError('not_object', { path: p });
    const str = k => (o[k] == null ? null : cfgText(o[k], `${p}.${k}`));
    const name = str('name') || str('source') || str('media_content_id');
    if (!name) { unknown.push(p); return; }
    favorites.push({ i, name, meta: str('meta') || '', kind: o.kind == null ? DEFAULTS.favorite_kind : cfgEnum(o.kind, `${p}.kind`, ['radio', 'playlist']),
      source: str('source'), contentId: str('media_content_id'), contentType: str('media_content_type') });
  });
  return favorites;
}

function normalizeConfig(raw) {
  if (raw == null) raw = {};
  if (!cfgIs(raw)) throw cfgError('not_object', { path: t('err.config_path', undefined, uiLang()) });
  const unknown = [];
  for (const k of Object.keys(raw)) if (!CONFIG_KEYS.includes(k) && !CONFIG_HA_KEYS.includes(k)) unknown.push(k);
  const mig = migrate(raw); // v1 aliases and the wrapped lists; the rest of the function reads the migrated object
  raw = mig.cfg;
  const opt = (k, f) => (raw[k] == null ? null : f(raw[k]));

  const doorName = raw.door_name == null ? tDe('home.door_name') : cfgText(raw.door_name, 'door_name');
  const covers = entityItems(raw.covers, 'cover', ['cover'], unknown);
  const players = entityItems(raw.players, 'media_player', ['media_player'], unknown);
  const doors = entityItems(raw.doors, 'door', null, unknown);
  const calendars = cfgItems(raw.calendars, 'calendars', 99, unknown, (o, p) => ({
    id: cfgId(o.entity, `${p}.entity`, ['calendar']), name: cfgName(o, p),
    mark: o.mark == null ? null : cfgEnum(o.mark, `${p}.mark`, ['accent', 'filled', 'outline']),
    waste: o.waste == null ? false : cfgBool(o.waste, `${p}.waste`),
  })).map((c, i) => ({ ...c, mark: c.mark || DEFAULTS.marks[i] || DEFAULTS.mark }));
  const scenes = cfgItems(raw.scenes, 'scenes', CFG_CAPS.scenes, unknown, (o, p) => {
    const id = cfgId(o.entity, `${p}.entity`);
    const domain = id.split('.')[0];
    if (!CFG_SCENE_DOMAINS.includes(domain)) return null;
    const phases = o.phases == null ? DEFAULTS.scene_phases : cfgList(o.phases, `${p}.phases`);
    return { id, domain, name: cfgName(o, p), sub: o.sub == null ? '' : cfgText(o.sub, `${p}.sub`),
      icon: o.icon == null ? DEFAULTS.scene_icon : cfgEnum(o.icon, `${p}.icon`, CFG_SCENE_ICONS),
      phases: new Set(phases.map(x => cfgEnum(x, `${p}.phases`, Object.keys(CFG_PHASE)) && CFG_PHASE[x])),
      confirm: o.confirm == null ? null : cfgText(o.confirm, `${p}.confirm`) };
  });
  const lights = cfgItems(raw.lights, 'lights', CFG_CAPS.lights, unknown, (o, p) => ({
    id: cfgId(o.entity, `${p}.entity`), name: cfgName(o, p), sub: o.sub == null ? '' : cfgText(o.sub, `${p}.sub`) }));
  const favorites = cfgFavorites(raw.favorites, unknown);

  const pt = raw.phase_times == null ? {} : cfgObj(raw.phase_times, 'phase_times', ['morning', 'day', 'evening', 'night'], unknown);
  const phaseTimes = {};
  for (const [k, g] of [['morning', 'morgen'], ['day', 'tag'], ['evening', 'abend'], ['night', 'nacht']]) {
    const [h, m] = cfgHm(pt[k] == null ? DEFAULTS.phase_times[k] : pt[k], `phase_times.${k}`);
    phaseTimes[g] = h * 60 + m;
  }

  let wakeTime = null;
  if (raw.wake_time != null) {
    cfgText(raw.wake_time, 'wake_time');
    wakeTime = CFG_TIME.test(raw.wake_time.trim()) ? { hm: cfgHm(raw.wake_time, 'wake_time') } : { entity: cfgId(raw.wake_time, 'wake_time') };
  }
  const nt = raw.night == null ? {} : cfgObj(raw.night, 'night', ['scene', 'checks'], unknown);
  const nightScene = nt.scene == null ? null : cfgId(nt.scene, 'night.scene', ['script', 'scene']);
  const night = { scene: nightScene && { id: nightScene, domain: nightScene.split('.')[0] },
    checks: cfgItems(nt.checks, 'night.checks', CFG_CAPS.checks, unknown, (o, p) => {
      const id = cfgId(o.entity, `${p}.entity`);
      return { id, domain: id.split('.')[0], name: cfgName(o, p) };
    }) };

  let warn = null;
  if (raw.warnings != null) {
    const w = cfgObj(raw.warnings, 'warnings', ['current', 'advance'], unknown);
    if (w.current == null) unknown.push('warnings'); else warn = { cur: cfgId(w.current, 'warnings.current'), pre: w.advance == null ? null : cfgId(w.advance, 'warnings.advance') };
  }

  let energy = null;
  if (raw.energy != null) {
    const e = cfgObj(raw.energy, 'energy', ['home', 'grid', 'invert_grid', 'solar', 'solar_total', 'battery', 'invert_battery', 'battery_soc', 'batteries'], unknown);
    const eid = k => (e[k] == null ? null : cfgId(e[k], `energy.${k}`));
    const ebool = k => (e[k] == null ? false : cfgBool(e[k], `energy.${k}`));
    const group = (k, label) => cfgItems(e[k], `energy.${k}`, CFG_CAPS[k], unknown, (o, p) => ({ id: cfgId(o.entity, `${p}.entity`), name: cfgName(o, p) }))
      .map((x, i) => ({ id: x.id, name: x.name || (i ? `${label} ${i + 1}` : label) }));
    const solar = group('solar', tDe('energy.solar'));
    // the footer renders only when one of home, grid, solar is set
    if (e.home != null || e.grid != null || solar.length) {
      energy = { home: eid('home'), grid: eid('grid'), invGrid: ebool('invert_grid'), solar, solarTotal: eid('solar_total'),
        battery: eid('battery'), invBatt: ebool('invert_battery'), soc: eid('battery_soc'), batteries: group('batteries', tDe('energy.battery')) };
    }
  }

  const cfg = {
    weather: opt('weather', v => cfgId(v, 'weather', ['weather'])),
    tempOut: cfgList(raw.temperature_outside, 'temperature_outside').map((v, i) => cfgId(v, `temperature_outside[${i}]`)),
    tempIn: opt('temperature_inside', v => cfgId(v, 'temperature_inside')),
    door: doors[0] ? { entity: doors[0].id, name: doors[0].name || doorName } : null,
    calendars, holidayCal: opt('holiday_calendar', v => cfgId(v, 'holiday_calendar', ['calendar'])),
    scenes, lights,
    cover: covers[0] ? { id: covers[0].id, name: covers[0].name } : null, // v1 views read the first of covers and players
    media: players[0] ? { id: players[0].id, name: players[0].name || (raw.media_name == null ? null : cfgText(raw.media_name, 'media_name')) } : null,
    favorites,
    volumeStart: opt('volume_start', v => cfgNum(v, 'volume_start', 0, 1)),
    volumeStep: raw.volume_step == null ? DEFAULTS.volume_step : cfgNum(raw.volume_step, 'volume_step', 0.01, 0.2),
    phaseEntity: opt('phase_entity', v => cfgId(v, 'phase_entity')), phaseTimes,
    nightEntity: opt('night_entity', v => cfgId(v, 'night_entity')), alarm: opt('alarm', v => cfgId(v, 'alarm')), wakeTime,
    night, warn, energy,
    // shortcut: aspect is a constant until the v1 host stops reading it; migrate drops the user's value
    aspect: DEFAULTS.aspect,
    display: raw.display == null ? DEFAULTS.display : cfgEnum(raw.display, 'display', CFG_ENUMS.display),
    demo: raw.demo == null ? DEFAULTS.demo : cfgDemo(raw.demo, 'demo'),
    // the editor's select may hand back 'true' / 'false' as text
    auto: cfgSoftBool(raw.auto === 'true' ? true : raw.auto === 'false' ? false : raw.auto, 'auto', unknown, true),
    view: cfgSoftEnum(raw.view, 'view', unknown, CFG_ENUMS.view, DEFAULTS.view),
    views: raw.views == null ? null : cfgTexts(raw.views, 'views', unknown),
    ...cfgLook(raw, unknown),
    motion: cfgSoftEnum(raw.motion, 'motion', unknown, CFG_ENUMS.motion, DEFAULTS.motion),
    covers, players, doors,
    ...cfgPlanKeys(raw, unknown),
    parts: raw.parts == null ? null : cfgTexts(raw.parts, 'parts', unknown).filter(x => CFG_PARTS.includes(x) || (unknown.push(`parts.${x}`), false)),
    origin: cfgOrigin(raw, unknown),
    notes: mig.notes,
    unknown,
  };
  cfg.sections = sectionsOf(cfg);
  return cfg;
}

// ---------- strategy and the other cards ----------
// an object (or nothing) whose keys outside `keys` are listed as "path.key"; other containers throw
const cfgBlock = (v, path, keys, unknown) => (v == null ? {} : cfgObj(v, path, keys, unknown));
// the unknown keys of a top-level object, HA's own keys excepted
const cfgTop = (raw, keys, unknown, label) => {
  if (raw == null) return {};
  if (!cfgIs(raw)) throw cfgError('not_object', { path: label });
  for (const k of Object.keys(raw)) if (!keys.includes(k) && !CONFIG_HA_KEYS.includes(k)) unknown.push(k);
  return raw;
};
// the options that change the plan; a strategy hands them to every card of its views so all cards read the same plan
// plan_favorites: the strategy's favorites {id, name, icon} (on a card `favorites` are media favourites); plan_views: the strategy's {hide, order, fold} (on a card `views` is the wall tab list)
const CFG_PLAN_KEYS = ['include', 'exclude', 'switches', 'cameras', 'areas', 'layout', 'favorites_auto', 'plan_favorites', 'plan_views'];
function cfgPlanViews(v, unknown) {
  const o = cfgBlock(v, 'plan_views', ['hide', 'order', 'fold'], unknown);
  return { hide: cfgTexts(o.hide, 'plan_views.hide', unknown), order: cfgTexts(o.order, 'plan_views.order', unknown), fold: cfgSoftBool(o.fold, 'plan_views.fold', unknown, true) };
}
function cfgPlanKeys(raw, unknown) {
  const areas = cfgBlock(raw.areas, 'areas', ['order', 'hide', 'merge'], unknown), merge = [];
  cfgList(areas.merge, 'areas.merge').forEach((m, i) => {
    const from = cfgIs(m) && typeof m.into === 'string' && m.into.trim() ? cfgTexts(m.from, `areas.merge[${i}].from`, unknown) : [];
    if (from.length) merge.push({ into: m.into.trim(), from }); else unknown.push(`areas.merge[${i}]`);
  });
  const layout = cfgBlock(raw.layout, 'layout', ['keys', 'favorites', 'flow'], unknown), keys = {};
  if (layout.keys != null && !cfgIs(layout.keys)) unknown.push('layout.keys');
  else for (const a of Object.keys(layout.keys || {}).slice(0, CFG_ORDER_CAPS.areas)) {
    if (Array.isArray(layout.keys[a])) keys[a] = cfgTexts(layout.keys[a], `layout.keys.${a}`, unknown).slice(0, CFG_ORDER_CAPS.ids);
    else unknown.push(`layout.keys.${a}`);
  }
  return {
    include: selOf(raw.include, 'include', unknown), exclude: selOf(raw.exclude, 'exclude', unknown),
    switches: cfgSoftEnum(raw.switches, 'switches', unknown, CFG_ENUMS.switches, DEFAULTS.switches),
    cameras: cfgSoftBool(raw.cameras, 'cameras', unknown, false),   // D2: cameras are off unless asked for
    planFavorites: entityItems(raw.plan_favorites, 'plan_favorites', null, unknown),
    planViews: raw.plan_views == null ? null : cfgPlanViews(raw.plan_views, unknown),
    areas: { order: cfgTexts(areas.order, 'areas.order', unknown).slice(0, CFG_ORDER_CAPS.ids), hide: cfgTexts(areas.hide, 'areas.hide', unknown), merge },
    layout: { keys, favorites: cfgTexts(layout.favorites, 'layout.favorites', unknown).slice(0, CFG_ORDER_CAPS.ids), flow: cfgSoftBool(layout.flow, 'layout.flow', unknown, false) },
    favoritesAuto: cfgSoftBool(raw.favorites_auto, 'favorites_auto', unknown, true),   // false: the Home key row shows exactly the favorites
  };
}

// the Home view: its blocks in order (default is today's Home) and the main card's parts; the four keys belong to the view, never to a card
const CFG_HOME_BLOCKS = ['main', 'now', 'weather', 'energy', 'agenda', 'media', 'rooms'];
const CFG_HOME_PARTS = ['masthead', 'attention', 'lead', 'keys', 'energy'];
const CFG_HOME_DEFAULT = { blocks: ['main', 'now', 'rooms'], parts: ['masthead', 'attention', 'lead', 'keys'] };
// a list of strings (of `known` when given, no repeats); a bad item is dropped and listed, a value that is no list gives null and is listed
function cfgHomeList(v, path, unknown, known) {
  if (v == null) return null;
  if (!Array.isArray(v)) { unknown.push(path); return null; }
  const out = [];
  v.forEach((x, i) => {
    const id = typeof x === 'string' ? x.trim() : '';
    if (id && (!known || known.includes(id)) && !out.includes(id)) out.push(id); else unknown.push(`${path}[${i}]`);
  });
  return out;
}
function cfgHomeView(home, unknown) {
  let blocks = cfgHomeList(home.blocks, 'home.blocks', unknown, CFG_HOME_BLOCKS);
  const set = !!(blocks && blocks.length), parts = cfgHomeList(home.parts, 'home.parts', unknown, CFG_HOME_PARTS);
  if (!set) blocks = CFG_HOME_DEFAULT.blocks;
  return { blocks, wide: cfgHomeList(home.wide, 'home.wide', unknown, CFG_HOME_BLOCKS) || [], rooms: cfgHomeList(home.rooms, 'home.rooms', unknown),
    parts: parts || CFG_HOME_DEFAULT.parts, set };
}

const CFG_LOOK_KEYS = ['screen', 'language', 'palette', 'font', '_grafit_origin', '_grafit_setup', '_grafit_preview', '_grafit_phase'];   // the last three are stamped by the strategy and the editor preview, never user options

function normalizeStrategy(raw) {
  const unknown = [];
  raw = cfgTop(raw, [...CFG_LOOK_KEYS, 'views', 'areas', 'favorites', 'include', 'exclude', 'switches', 'cameras', 'room_views', 'home', 'wall',
    'night', 'phases', 'eink', 'demo', 'layout', 'setup', 'favorites_auto'], unknown, t('err.config_path', undefined, uiLang()));
  const views = cfgBlock(raw.views, 'views', ['hide', 'order'], unknown);
  const home = raw.home == null ? {} : cfgObj(raw.home, 'home', Object.keys(raw.home), []);
  const homeView = cfgHomeView(home, unknown), { blocks: _b, parts: _p, rooms: _r, wide: _w, ...homeCard } = home;
  const hide = cfgTexts(views.hide, 'views.hide', unknown);
  const plan = cfgPlanKeys(raw, unknown);
  const wall = cfgBlock(raw.wall, 'wall', ['view', 'dim_after', 'area'], unknown);
  const night = cfgBlock(raw.night, 'night', ['scene', 'checks'], unknown);
  const scene = night.scene == null ? null : entityItems(night.scene, 'night.scene', ['script', 'scene'], unknown)[0];
  const phases = cfgBlock(raw.phases, 'phases', ['entity', 'times', 'night_entity'], unknown);
  const pt = cfgBlock(phases.times, 'phases.times', ['morning', 'day', 'evening', 'night'], unknown);
  const times = {};
  for (const k of Object.keys(pt)) {
    const m = ['morning', 'day', 'evening', 'night'].includes(k) && typeof pt[k] === 'string' && pt[k].trim().match(CFG_TIME);
    if (m && +m[1] < 24 && +m[2] < 60) times[k] = `${m[1].padStart(2, '0')}:${m[2]}`;
    else if (['morning', 'day', 'evening', 'night'].includes(k)) unknown.push(`phases.times.${k}`);
  }
  const phaseId = (v, path, domains) => (v == null ? null : (entityItems(v, path, domains, unknown)[0] || { id: null }).id);
  const eink = cfgBlock(raw.eink, 'eink', ['refresh'], unknown);
  return {
    ...cfgLook(raw, unknown),
    // fold (R1): the folded views are links in the Home card's keys part, so they fold only while that card is on Home with its keys
    views: { hide, order: cfgTexts(views.order, 'views.order', unknown), fold: !hide.includes('home') && homeView.blocks.includes('main') && homeView.parts.includes('keys') },
    areas: plan.areas, layout: plan.layout, favoritesAuto: plan.favoritesAuto,
    setup: cfgSoft(raw.setup, 'setup', unknown, null, x => Number.isInteger(x) && x >= 1),   // the wizard's version stamp
    favorites: entityItems(raw.favorites, 'favorites', null, unknown),
    include: plan.include, exclude: plan.exclude, switches: plan.switches, cameras: plan.cameras,
    room_views: cfgSoftBool(raw.room_views, 'room_views', unknown, true),
    home: homeCard, homeView,
    wall: { view: cfgSoftBool(wall.view, 'wall.view', unknown, true),
      dim_after: cfgSoftNum(wall.dim_after, 'wall.dim_after', unknown, DEFAULTS.dim_after, 0, 24 * 60),
      area: cfgSoft(wall.area, 'wall.area', unknown, null, x => typeof x === 'string' && x !== '') },
    night: { scene: scene ? scene.id : null,
      checks: night.checks == null || night.checks === 'auto' ? 'auto' : entityItems(night.checks, 'night.checks', null, unknown) },
    phases: { entity: phaseId(phases.entity, 'phases.entity'), times: Object.keys(times).length ? times : null,
      night_entity: phaseId(phases.night_entity, 'phases.night_entity') },
    eink: { refresh: cfgSoftNum(eink.refresh, 'eink.refresh', unknown, DEFAULTS.eink_refresh, 1, 24 * 60) },
    demo: raw.demo == null ? false : cfgDemo(raw.demo, 'demo'),
    unknown,
  };
}

const cfgRequired = path => cfgError('required', { path });

function normalizeRoom(raw) {
  const unknown = [];
  raw = cfgTop(raw, [...CFG_LOOK_KEYS, 'area', 'show', 'kinds', 'hide', 'sentence', 'climate', 'more', ...CFG_PLAN_KEYS], unknown, t('err.config_path', undefined, uiLang()));
  if (raw.area == null) throw cfgRequired('area');
  return {
    area: cfgText(raw.area, 'area'),
    show: raw.show == null || raw.show === 'auto' ? 'auto' : entityItems(raw.show, 'show', null, unknown),
    kinds: raw.kinds == null ? null : cfgTexts(raw.kinds, 'kinds', unknown),
    hide: cfgTexts(raw.hide, 'hide', unknown),
    sentence: cfgSoftBool(raw.sentence, 'sentence', unknown, true), climate: cfgSoftBool(raw.climate, 'climate', unknown, true),
    more: cfgSoftEnum(raw.more, 'more', unknown, ['view', 'sheet'], 'view'),
    ...cfgPlanKeys(raw, unknown),
    ...cfgLook(raw, unknown), origin: cfgOrigin(raw, unknown), unknown,
  };
}

function normalizeKey(raw) {
  const unknown = [];
  raw = cfgTop(raw, [...CFG_LOOK_KEYS, 'entity', 'name', 'icon', 'tap', 'hold', 'confirm'], unknown, t('err.config_path', undefined, uiLang()));
  if (raw.entity == null) throw cfgRequired('entity');
  return { entity: entityItems([raw], 'entity', null, unknown)[0], ...cfgLook(raw, unknown), origin: cfgOrigin(raw, unknown), unknown };
}

const CFG_TOPICS = ['now', 'lights', 'climate', 'security', 'energy', 'media', 'weather', 'agenda', 'house'];

function normalizeGlance(raw) {
  const unknown = [];
  raw = cfgTop(raw, [...CFG_LOOK_KEYS, 'topic', 'floor', 'area', ...CFG_PLAN_KEYS], unknown, t('err.config_path', undefined, uiLang()));
  if (raw.topic == null) throw cfgRequired('topic');
  const id = k => cfgSoft(raw[k], k, unknown, null, x => typeof x === 'string' && x !== '');
  return { topic: cfgEnum(raw.topic, 'topic', CFG_TOPICS), floor: id('floor'), area: id('area'),
    ...cfgPlanKeys(raw, unknown), ...cfgLook(raw, unknown), origin: cfgOrigin(raw, unknown), unknown };
}

// grafit-cameras: the camera images of one room (area) or one floor, else the house grouped by room. The card itself asks for
// cameras: `cameras` defaults to true here, only `cameras: false` turns them off (the strategy always writes it explicitly).
function normalizeCameras(raw) {
  const unknown = [];
  raw = cfgTop(raw, [...CFG_LOOK_KEYS, 'area', 'floor', 'hide', ...CFG_PLAN_KEYS], unknown, t('err.config_path', undefined, uiLang()));
  const id = k => cfgSoft(raw[k], k, unknown, null, x => typeof x === 'string' && x !== '');
  const plan = cfgPlanKeys(raw, unknown);
  return { area: id('area'), floor: id('floor'), hide: cfgTexts(raw.hide, 'hide', unknown), ...plan,
    cameras: raw.cameras == null ? true : plan.cameras,
    ...cfgLook(raw, unknown), origin: cfgOrigin(raw, unknown), unknown };
}

function normalizeMedia(raw) {
  const unknown = [];
  raw = cfgTop(raw, [...CFG_LOOK_KEYS, 'players', 'favorites', 'volume_start', 'volume_step'], unknown, t('err.config_path', undefined, uiLang()));
  return {
    players: raw.players == null || raw.players === 'auto' ? 'auto' : entityItems(raw.players, 'players', ['media_player'], unknown),
    favorites: cfgFavorites(raw.favorites, unknown),
    volumeStart: raw.volume_start == null ? null : cfgNum(raw.volume_start, 'volume_start', 0, 1),
    volumeStep: raw.volume_step == null ? DEFAULTS.volume_step : cfgNum(raw.volume_step, 'volume_step', 0.01, 0.2),
    ...cfgLook(raw, unknown), origin: cfgOrigin(raw, unknown), unknown,
  };
}

// which sections of the card exist at all (7.1); the live parts (a scene that shows in the current phase) are the views' job
function sectionsOf(cfg) {
  const music = !!cfg.media, lights = cfg.lights.length > 0, cover = !!cfg.cover;
  return {
    agenda: cfg.calendars.length > 0 || !!cfg.weather, scenes: cfg.scenes.length > 0, music, lights, cover,
    controls: music || lights || cover, energy: !!cfg.energy, wetter: !!cfg.weather,
    nightHouse: !!cfg.night.scene || cfg.night.checks.length > 0,
  };
}

// the time rule: night from phaseTimes.nacht through the small hours, then morning, day, evening
function phaseByTime(cfg, date) {
  const t = date.getHours() * 60 + date.getMinutes(), p = cfg.phaseTimes;
  if (t >= p.nacht || t < p.morgen) return 'nacht';
  return t < p.tag ? 'morgen' : t < p.abend ? 'tag' : 'abend';
}

// pure: states is hass.states. Order: phase sensor, night entity until the next morning, time rule
function phaseOf(cfg, states, date) {
  const st = id => (id && states ? states[id] : undefined);
  const ps = st(cfg.phaseEntity);
  if (ps && CFG_PHASE[ps.state]) return CFG_PHASE[ps.state];
  const ns = st(cfg.nightEntity);
  if (ns && ns.state === 'on') {
    const since = new Date(ns.last_changed);
    if (!isNaN(since)) {
      // night lasts until the first morning time after the entity went on
      const end = new Date(since.getFullYear(), since.getMonth(), since.getDate(), 0, cfg.phaseTimes.morgen);
      if (end <= since) end.setDate(end.getDate() + 1);
      if (date < end) return 'nacht';
    } else {
      // shortcut: without last_changed the entity counts from the evening start until the morning, upgrade when a source lacks last_changed
      const t = date.getHours() * 60 + date.getMinutes();
      if (t < cfg.phaseTimes.morgen || t >= cfg.phaseTimes.abend) return 'nacht';
    }
  }
  return phaseByTime(cfg, date);
}

function entityIdsOf(cfg) {
  const e = cfg.energy;
  const ids = [cfg.weather, ...cfg.tempOut, cfg.tempIn, cfg.door && cfg.door.entity, ...cfg.calendars.map(c => c.id), cfg.holidayCal,
    ...cfg.scenes.map(s => s.id), ...cfg.lights.map(l => l.id), cfg.cover && cfg.cover.id, cfg.media && cfg.media.id,
    cfg.phaseEntity, cfg.nightEntity, cfg.alarm, cfg.wakeTime && cfg.wakeTime.entity, cfg.night.scene && cfg.night.scene.id,
    ...cfg.night.checks.map(c => c.id), cfg.warn && cfg.warn.cur, cfg.warn && cfg.warn.pre,
    ...(e ? [e.home, e.grid, ...e.solar.map(s => s.id), e.solarTotal, e.battery, e.soc, ...e.batteries.map(b => b.id)] : [])];
  return [...new Set(ids.filter(Boolean))];
}

// a power sensor's state in watts: kW is multiplied by 1000, anything that is not a number gives null
function powerW(state) {
  const v = state && state.state !== '' ? Number(state.state) : NaN;
  if (!isFinite(v)) return null;
  return state.attributes && state.attributes.unit_of_measurement === 'kW' ? v * 1000 : v;
}

// the config the views read: the demo household while demo is on (patched by tools), else what setConfig stored
function cfgOf(card) {
  if (!card._demoKey) return card._cfg;
  if (!card._demoCfg || card._demoCfgFor !== card._demoPatch) {
    card._demoCfg = normalizeConfig({ ...DEMO_CONFIG, ...card._demoPatch });
    card._demoCfgFor = card._demoPatch;
  }
  return card._demoCfg;
}
