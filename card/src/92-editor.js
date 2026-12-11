// ---------- visual editor: the schema source and the hints of the shared editor element (93-form-editor.js) ----------
// getConfigForm is the pure schema source (tests, older HA). An expandable named '' flattens its fields, a named one nests them.
// Every select value is a string (ha-select compares strings); editorDisplayData and editorWriteData map them.
const ENT = (domain, extra = {}) => ({ entity: { filter: { domain, ...extra } } });
const TXT = { text: {} };
const TIME = { time: { no_second: true } };
const ED_VOLUME_START = [0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5];   // spec 4.1 item 8, stored as fractions
// the parts of a composed key name (HA's entity name items) and the label key of each
const ED_NAME_PARTS = { device: 'entity.label', area: 'area.label', floor: 'floor.label', entity: 'name_entity' };
const ED_VOLUME_STEP = [0.01, 0.02, 0.03, 0.05, 0.1];
const ED_LOOK_VALUES = { palette: ['auto', 'grafit', 'ha', 'phases', 'eink'], font: ['archivo', 'ha'], language: ['auto', 'de', 'en'], motion: ['auto', 'full', 'reduced', 'off'] };
// scene icon value (the config's ids) to its label key
const ED_SCENE_ICONS = { morgen: 'morning', abend: 'evening', nacht: 'night', weg: 'away', sun: 'sun', light: 'light', music: 'music', door: 'door', sofa: 'sofa' };

// the language of the editor: Home Assistant's, else the page's
const editorLang = hass => (hass ? lang(hass) : uiLang());

// the ha-form schema of one card type; hass adds what auto picked to the titles, config the stored values the options must contain
function formSchema(cardType, hass, config) {
  const lng = editorLang(hass), cfg = config && typeof config === 'object' ? config : {};
  const E = (k, v) => t(`editor.${k}`, v, lng);
  const opts = (field, values) => values.map(v => ({ value: v, label: E(`opt_${field}_${v}`) || E('auto') }));
  const drop = options => ({ select: { mode: 'dropdown', options } });
  // a select with a default is required: HA hides the clear icon of a required select (clearing only wrote the default again)
  // and adds " *" to its label, its own mark for a field that always has a value. The `auto` radios pass false (no clear icon)
  const sel = (name, options, required = true) => ({ name, ...(required ? { required } : {}), selector: drop(Array.isArray(options) && typeof options[0] === 'string' ? opts(name, options) : options) });
  const look = name => sel(name, ED_LOOK_VALUES[name]);
  // shortcut: the helper rides on the item field (HA's list dialog may not draw it, unverified on 2026.11), upgrade when one is seen missing
  const F = (name, selector, extra = {}) => ({ selector, label: E(`${name}.label`), helper: E(`item_${name}.helper`), ...extra });
  const sec = (key, schema, title) => ({ type: 'expandable', name: '', flatten: true, title: title || E(`section_${key}`), schema });
  const nested = (name, key, schema) => ({ name, type: 'expandable', title: E(`section_${key}`), schema });
  const pct = v => E('pct', { n: String(+(v * 100).toFixed(1)).replace('.', lng === 'de' ? ',' : '.') });
  // the list plus the stored value when it is not in the list
  const pcts = (list, cur) => [...new Set(typeof cur === 'number' ? [...list, cur] : list)].sort((x, y) => x - y).map(v => ({ value: String(v), label: pct(v) }));
  const ent = (name, domain) => ({ name, selector: ENT(domain) });
  const look2 = sec('look', [look('palette'), look('font')]);
  const favorites = { name: 'favorites', selector: { object: { multiple: true, reorder: true, label_field: 'name', description_field: 'meta', fields: {
    name: F('name', TXT, { required: true, helper: E('item_fav_name.helper') }), meta: F('meta', TXT),
    kind: F('kind', drop([{ value: 'radio', label: E('kind_radio') }, { value: 'playlist', label: E('kind_playlist') }])),
    source: F('source', TXT), media_content_id: F('media_content_id', TXT), media_content_type: F('media_content_type', TXT) } } } };
  // the favourite volume only means something once a favourite exists; the step is a player setting, not a favourite one
  const volume = Array.isArray(cfg.favorites) && cfg.favorites.length
    ? [sel('volume_start', [{ value: 'keep', label: E('opt_volume_start_keep') }, ...pcts(ED_VOLUME_START, cfg.volume_start)])] : [];
  const step = sel('volume_step', pcts(ED_VOLUME_STEP, cfg.volume_step));

  if (cardType === 'grafit-room') {
    return [{ name: 'area', selector: { area: {} }, required: true },
      { name: 'show', selector: { entity: { multiple: true, reorder: true } } },
      { name: 'kinds', selector: { select: { multiple: true, custom_value: true, options: opts('kinds', ['light', 'outlet', 'switch', 'cover', 'climate', 'fan', 'lock', 'player', 'scene', 'camera']) } } },
      { name: 'sentence', selector: { boolean: {} } }, { name: 'climate', selector: { boolean: {} } }, look2];
  }
  if (cardType === 'grafit-key') {
    const keyDefault = editorKeyDefault(hass, cfg.entity);
    // the device and one name field stay open (the device's name is the placeholder); the name made of parts sits behind "Erweitert"
    const device = hass && hass.states && hass.states[cfg.entity] ? entityName(hass, cfg.entity, null, '') : '';
    // the device is always the base of a composed name, so it is no choice; a stored entity part stays visible so the form does not drop it
    const parts = Object.entries(ED_NAME_PARTS).filter(([p]) => p !== 'device' && (p !== 'entity' || edNameParts(cfg.name).includes('entity')));
    // shortcut: HA's text selector may ignore the placeholder (unverified on 2026.11), the helper line names the default too, upgrade when one is seen missing
    return [{ name: 'entity', selector: { entity: {} }, required: true },
      { name: 'name', selector: TXT, ...(device ? { placeholder: device } : {}) },
      sec('name_parts', [{ name: 'name_parts', selector: { select: { multiple: true, mode: 'list', options: parts.map(([value, k]) => ({ value, label: E(k) })) } } }]),
      sec('actions', [{ name: 'icon', selector: { icon: editorKeyIcon(hass, cfg.entity) } },
        // nothing chosen: the label names the default and the field is empty (HA's "Standard (...)" option would repeat it);
        // once an action is stored the default stays one option, to go back to it
        { name: 'tap', selector: { ui_action: cfg.tap != null && keyDefault.tap ? { default_action: keyDefault.tap } : {} } },
        { name: 'hold', selector: { ui_action: cfg.hold != null ? { default_action: 'more-info' } : {} } },
        { name: 'confirm', selector: TXT }, look('palette'), look('font')])];
  }
  if (cardType === 'grafit-glance') {
    return [sel('topic', ['now', 'lights', 'climate', 'security', 'energy', 'media', 'weather', 'agenda', 'house'], true),
      { name: 'floor', selector: { floor: {} } }, { name: 'area', selector: { area: {} } }, look2];
  }
  if (cardType === 'grafit-media') {
    return [{ name: 'players', selector: { entity: { multiple: true, reorder: true, filter: { domain: 'media_player' } } } }, favorites, ...volume, sec('look', [look('palette'), look('font'), step])];
  }

  // grafit-card: what auto picked goes into the titles of the lights, events and music sections
  const auto = hass && editorAuto(hass);
  // the title names the noun of what the section picks: "Termine · 3 Kalender"
  const titleN = (key, n, noun) => (auto && n ? E('auto_n', { title: E(`section_${key}`), count: noun ? plural(`editor.n_${noun}`, n, undefined, lng) : plural('editor.auto_devices', n, undefined, lng) }) : undefined);
  const energy = cfg.energy && typeof cfg.energy === 'object' ? cfg.energy : {};
  const power = key => ({ name: key, selector: ENT('sensor', { device_class: 'power' }) });
  const item = (domain, extra) => ({ entity: F('entity', ENT(domain, extra), { required: true }), name: F('name', TXT) });
  // the first screen keeps what matters; the rest sits in one collapsed group (same config keys, only regrouped)
  const [autoF, viewF, start, header, events, lights, music, phases, warnings, energyS, display] = [
    { ...sel('auto', ['auto', 'manual'], false), selector: { select: { mode: 'list', options: opts('auto', ['auto', 'manual']) } } },   // radios: no clear button
    sel('view', ['now', 'rooms', 'media', 'weather', 'energy', 'house']),
    sec('start', [
      { name: 'scenes', selector: { object: { multiple: true, reorder: true, label_field: 'name', description_field: 'sub', fields: {
        ...item(['script', 'scene', 'automation', 'input_boolean', 'switch']), sub: F('sub', TXT),
        icon: F('icon', drop(Object.entries(ED_SCENE_ICONS).map(([value, key]) => ({ value, label: E(`icon_${key}`) })))),
        phases: F('phases', { select: { multiple: true, options: ['morning', 'day', 'evening', 'night'].map(v => ({ value: v, label: E(`phase_${v}`) })) } }),
        confirm: F('confirm', TXT) } } } },
      { name: 'parts', selector: { select: { multiple: true, mode: 'list', options: opts('parts', ['masthead', 'attention', 'lead', 'keys', 'now', 'controls', 'energy']) } } }]),
    sec('header', [ent('weather', 'weather'),
      { name: 'temperature_outside', selector: { entity: { multiple: true, filter: { domain: 'sensor', device_class: 'temperature' } } } },
      { name: 'temperature_inside', selector: ENT('sensor', { device_class: 'temperature' }) },
      ent('door', 'binary_sensor'), { name: 'door_name', selector: TXT }]),
    sec('events', [
      { name: 'calendars', selector: { object: { multiple: true, reorder: true, label_field: 'name', fields: {
        ...item('calendar'),
        mark: F('mark', drop(['accent', 'filled', 'outline'].map(v => ({ value: v, label: E(`mark_${v}`) })))),
        waste: F('waste', { boolean: {} }) } } } },
      ent('holiday_calendar', 'calendar')], titleN('events', auto && auto.calendars, 'calendars')),
    sec('lights', [
      { name: 'lights', selector: { object: { multiple: true, reorder: true, label_field: 'name', fields: {
        ...item(['light', 'switch', 'fan', 'input_boolean']), sub: F('sub', TXT) } } } },
      { name: 'cover', selector: { entity: { multiple: true, filter: { domain: 'cover' } } } }],
    titleN('lights', auto && auto.lights)),
    sec('music', [
      { name: 'media_player', selector: { entity: { multiple: true, filter: { domain: 'media_player' } } } },
      { name: 'media_name', selector: TXT }, step, favorites, ...volume], titleN('music', auto && auto.players, 'players')),
    sec('phases', [
      { name: 'phase_entity', selector: { entity: {} } },
      nested('phase_times', 'times', [{ type: 'grid', name: '', schema: ['morning', 'day', 'evening', 'night'].map(n => ({ name: n, selector: TIME })) }]),
      { name: 'night_entity', selector: ENT(['input_boolean', 'binary_sensor']) },
      { name: 'alarm', selector: ENT('sensor', { device_class: 'timestamp' }) },
      { type: 'grid', name: '', schema: [{ name: 'wake_time', selector: TIME }] },   // in a grid like the times above: a bare top level time field is HA's natural 150 px, the grid gives it the width of its siblings
      nested('night', 'night', [{ name: 'scene', selector: ENT(['script', 'scene']) },
        { name: 'checks', selector: { entity: { multiple: true, filter: { domain: ['cover', 'light', 'switch', 'lock', 'binary_sensor'] } } } }])]),
    nested('warnings', 'warnings', [ent('current', 'sensor'), ent('advance', 'sensor')]),
    nested('energy', 'energy', [
      power('home'), power('grid'), ...(energy.grid ? [{ name: 'invert_grid', selector: { boolean: {} } }] : []),
      { name: 'solar', selector: { object: { multiple: true, label_field: 'name', fields: item('sensor', { device_class: 'power' }) } } },
      power('battery'), ...(energy.battery ? [{ name: 'invert_battery', selector: { boolean: {} } }] : []),
      { name: 'battery_soc', selector: ENT('sensor', { device_class: 'battery' }) },
      { name: 'batteries', selector: { object: { multiple: true, label_field: 'name', fields: item('sensor', { device_class: 'battery' }) } } }]),
    sec('display', [sel('display', ['auto', 'card', 'panel', 'wall']), look('palette'), look('font'), look('language'), look('motion'),
      { name: 'demo', selector: { boolean: {} } }]),
  ];
  // each view shows only the sections it reads: now, rooms and house draw the Home view (all four), media the player, weather and energy none
  const view = cfg.view || 'now', home = view === 'now' || view === 'rooms' || view === 'house';
  return [viewF, autoF, ...(home ? [start, events, lights] : []), ...(home || view === 'media' ? [music] : []), sec('more', [header, phases, warnings, energyS, display])];
}

// the form of one card type: { schema, computeLabel, computeHelper }, for grafit-card also assertConfig. Texts by field name
// (editor.<card>.<field>.helper overrides); unknown names return undefined so HA shows its default
function editorForm(cardType, hass, config) {
  const lng = editorLang(hass), cfg = config && typeof config === 'object' ? config : {}, short = cardType.replace('grafit-', '');
  const text = (name, part) => t(`editor.${short}.${name}.${part}`, undefined, lng) || t(`editor.${name}.${part}`, undefined, lng) || undefined;
  // what auto shows follows the list helper
  const helper = name => {
    const h = text(name, 'helper');
    return (name === 'show' || name === 'players') && h ? [h, editorNow(hass, name === 'show' ? cfg : null, lng)].filter(Boolean).join(' ') : h;
  };
  const manual = editorDisplayData(cardType, cfg).auto === 'manual';
  const fieldHelper = name => {
    // with no part chosen the example shows what ticking the room adds
    if (name === 'name_parts') return t('editor.name_example', { example: editorNameExample(hass, edNameParts(cfg.name).length || typeof cfg.name === 'string' ? cfg : { ...cfg, name: [{ type: 'device' }, { type: 'area' }] }) }, lng);
    if (name === 'auto') return text('auto', manual ? 'helper_manual' : 'helper_auto');
    return helper(name);
  };
  const lined = new Set();
  const form = {
    schema: withListHelpers(withLabelLines(formSchema(cardType, hass, cfg), name => (cardType === 'grafit-glance' && (name === 'floor' || name === 'area') ? '' : text(name, 'label')), lined), name => {
      // the default of a tap or long press is named in the field label, never as a helper
      if (name === 'tap' || name === 'hold') return undefined;
      if (cardType === 'grafit-key' && name === 'name') return editorNameHelper(hass, cfg, lng);
      return fieldHelper(name);
    }),
    // a helper line (constant) carries its text as its label
    computeLabel: s => {
      if (s.type === 'constant') return s.text;
      if (lined.has(s.name)) return '';
      const label = text(s.name, 'label');
      // nothing chosen: the label says what the default does ("Beim Tippen (Ausführen)")
      if ((s.name === 'tap' || s.name === 'hold') && cfg[s.name] == null) {
        const word = s.name === 'hold' ? 'more' : editorKeyDefault(hass, cfg.entity).word;
        if (word) return t('editor.default_action', { label, action: t(`editor.action_${word}`, undefined, lng) }, lng);
      }
      return label;
    },
    computeHelper: s => {
      if (s.type === 'constant' || (edOwnLines(s) && !s.selector.object)) return undefined;
      return fieldHelper(s.name);
    },
  };
  // throws (the editor falls back to YAML with the message) only for values the form cannot edit
  if (cardType === 'grafit-card') {
    form.assertConfig = c => {
      const checks = c.night && c.night.checks;
      if (Array.isArray(checks) && checks.some(x => typeof x !== 'string')) throw new Error(t('err.editor_checks', undefined, lng));
    };
  }
  return form;
}

// the fields whose helper is a line of Grafit's, at the label's x: every field but a switch (its helper sits beside the switch).
// HA indents its own helpers by the field text, and draws none under a list, so one rule for the whole form
const edOwnLines = f => !!(f && f.selector && !f.selector.boolean);

// the selectors that draw their own label outside the box (pickers that lose it once filled, multiple lists, radio lists): HA styles
// each one differently, so Grafit draws one label line above them and the selector's own label is emptied. Select dropdowns,
// text, single entity and action fields keep HA's floating label inside the box
const edLabelOutside = f => {
  const x = f && f.selector;
  return !!x && !!(x.area || x.floor || (x.entity && x.entity.multiple) || (x.object && x.object.multiple) || (x.select && (x.select.multiple || x.select.mode === 'list')));
};
// the glance card keeps HA's floating label on Etage and Raum like Thema (labelOf gives them no line above)
function withLabelLines(schema, labelOf, lined) {
  return schema.flatMap(f => {
    if (f.schema) return [{ ...f, schema: withLabelLines(f.schema, labelOf, lined) }];
    const text = edLabelOutside(f) && labelOf(f.name);
    if (!text) return [f];
    lined.add(f.name);
    return [{ type: 'constant', name: `${f.name}_label`, value: '', text }, f];
  });
}

// shortcut: HA draws no helper under a multiple object selector (2026.11), so a constant line follows the field (also text fields,
// for one indent); drop it once HA draws the helper itself. Fields inside an object selector keep HA's own
function withListHelpers(schema, helperOf) {
  return schema.flatMap(f => {
    if (f.schema && f.type === 'grid') {
      // a line inside a grid would take the next cell (beside the field, above its label: Aufstehzeit, house round 2026-12-11): the lines of a grid follow the grid
      const inner = withListHelpers(f.schema, helperOf), lines = inner.filter(x => x.type === 'constant' && /_helper$/.test(x.name));
      return [{ ...f, schema: inner.filter(x => !lines.includes(x)) }, ...lines];
    }
    if (f.schema) return [{ ...f, schema: withListHelpers(f.schema, helperOf) }];
    const h = edOwnLines(f) && helperOf(f.name);
    if (!h) return [f];
    const line = { type: 'constant', name: `${f.name}_helper`, value: '', text: h };
    return [f, line];
  });
}

// the icon field of the key editor: the registry icon the key really draws (plug and socket art excluded, the key draws its own
// glyph there). The kind glyph is no HA icon, so without a registry icon the field shows none instead of a contradicting one
function editorKeyIcon(hass, id) {
  const icon = hass && id && hass.entities && hass.entities[id] && hass.entities[id].icon;
  return icon && !/^mdi:power-(plug|socket)/.test(icon) ? { placeholder: icon } : {};
}

// what a tap on the key does without an action: { tap: HA action name or '', word: the action_<word> label key }
function editorKeyDefault(hass, id) {
  const st = hass && id && hass.states && hass.states[id];
  if (!st) return { tap: '', word: '' };
  const cls = classify(id, hass.entities && hass.entities[id], st) || keyFallbackCls(id);
  const act = KIND_SPEC[cls.kind].tap(cls, st.state === 'unavailable' ? { ...st, state: 'off' } : st);
  if (act.type === 'service') return act.service === 'toggle' ? { tap: 'toggle', word: 'toggle' } : { tap: '', word: 'service' };
  return act.type === 'none' ? { tap: 'none', word: 'none' } : { tap: 'more-info', word: 'more' };
}

// the part types of a name made of parts, [] for a text or no name
const edNameParts = n => (Array.isArray(n) ? n.map(p => (p && p.type) || p).filter(p => p in ED_NAME_PARTS) : []);

// the name a key shows: a text, or its parts in order (texts between them stay), else the device's name. Built here, not by HA,
// so the example under the parts follows every tick
function editorNameExample(hass, cfg) {
  const id = cfg.entity, st = hass && hass.states && hass.states[id];
  if (!st) return '';
  const dev = (hass.devices && hass.devices[(hass.entities && hass.entities[id] || {}).device_id]) || {}, reg = (hass.entities && hass.entities[id]) || {};
  const area = (hass.areas && hass.areas[reg.area_id || dev.area_id]) || {}, floor = (hass.floors && hass.floors[area.floor_id]) || {};
  const word = { device: entityName(hass, id, null, ''), entity: entityName(hass, id, null, ''), area: area.name || '', floor: floor.name || '' };
  if (typeof cfg.name === 'string' && cfg.name) return cfg.name;
  const list = Array.isArray(cfg.name) ? cfg.name : [];
  const out = list.map(p => (p && p.type in word ? word[p.type] : p && p.type === 'text' ? String(p.text || '') : '')).join(' ').replace(/\s+/g, ' ').trim();
  return out || word.device;
}
// the helper under the key's name field: what an empty field shows
function editorNameHelper(hass, cfg, lng) {
  if (Array.isArray(cfg.name) && cfg.name.length) return t('editor.name_composed', undefined, lng);
  const st = hass && hass.states && hass.states[cfg.entity];
  return st ? t('editor.name_helper_device', { name: entityName(hass, cfg.entity, null, '') }, lng) : t('editor.name_helper', undefined, lng);
}

// "Jetzt: A · B · C · D und 3 weitere": what auto shows, '' without hass or plan: the keys of a room card (cfg), else the player
// a media card shows while its field is empty
function editorNow(hass, cfg, lng) {
  try {
    const plan = hass && (!cfg || cfg.area) ? Shared.plan(hass, planCfgOf({})) : null, room = plan && cfg && roomOf(plan, cfg.area);
    const ids = room ? roomKeys({ show: 'auto', kinds: Array.isArray(cfg.kinds) ? cfg.kinds : null, hide: [] }, plan, room).map(k => k[0])
      : plan && !cfg && plan.home && plan.home.media ? plan.home.media.players.slice(0, 1) : [];
    if (!ids.length) return '';
    const names = ids.slice(0, 4).map(id => entityName(hass, id, null, room ? room.name : ''));
    const more = ids.length > 4 ? ` ${t('editor.show_more', { n: ids.length - 4 }, lng)}` : '';
    return t('editor.show_now', { names: names.join(' · ') }, lng) + more;
  } catch (e) { return ''; }
}

// what the plan picks without config: the room with the most keys, its lights and covers, the keys and rooms; null without a plan
function editorAuto(hass) {
  try {
    const plan = Shared.plan(hass, planCfgOf({}));
    let best = null, n = 0, rooms = 0;
    for (const id of plan.roomOrder) {
      const r = plan.rooms[id];
      n += r.keys.length;
      if (r.keys.length) rooms++;
      if (!best || r.keys.length > best.keys.length) best = r;
    }
    if (!best || !best.keys.length) return null;
    const kinds = ks => best.keys.filter(k => plan.entities[k] && ks.includes(plan.entities[k].kind)).length;
    const home = plan.home || {};
    return { area: best.name, lights: kinds(['light', 'cover']), keys: n, rooms, calendars: (home.calendars || []).length, players: home.media ? home.media.players.length : 0 };
  } catch (e) { return null; }
}

// what auto would pick for the v1 entity keys, by entity ids alone; used to drop the config keys that say the same
function editorDetected(hass) {
  const states = (hass && hass.states) || {};
  const ids = Object.keys(states);
  const reg = id => (hass.entities && hass.entities[id]) || {};
  const areaOf = id => reg(id).area_id || ((hass.devices && hass.devices[reg(id).device_id]) || {}).area_id || '';
  const of = domain => ids.filter(id => id.startsWith(`${domain}.`));
  const attr = (id, k) => (states[id].attributes || {})[k];
  const out = {};
  const weather = of('weather')[0];
  if (weather) out.weather = weather;
  const cals = of('calendar');
  const isHoliday = id => LEX.de.holiday.test(id);
  const calendars = cals.filter(id => !isHoliday(id)).slice(0, 3);
  if (calendars.length) out.calendars = calendars;
  const holiday = cals.find(isHoliday);
  if (holiday) out.holiday_calendar = holiday;
  const byArea = new Map();
  for (const id of of('light').filter(id => !reg(id).hidden && !reg(id).entity_category)) {
    const a = areaOf(id);
    byArea.set(a, [...(byArea.get(a) || []), id]);
  }
  let area = null, lights = [];
  for (const [a, list] of byArea) if (list.length > lights.length) { area = a; lights = list; }
  if (lights.length) out.lights = lights.slice(0, 3);
  if (area != null) {
    const cover = of('cover').find(id => areaOf(id) === area && !['garage', 'gate'].includes(attr(id, 'device_class')));
    if (cover) out.cover = cover;
  }
  const players = of('media_player');
  const player = (area != null && players.find(id => areaOf(id) === area)) || players[0];
  if (player) out.media_player = player;
  const outside = of('sensor').find(id => attr(id, 'device_class') === 'temperature' && LEX.de.outdoor.test(`${id} ${attr(id, 'friendly_name') || ''}`));
  if (outside) out.temperature_outside = [outside];
  return out;
}

// "Automatik einschalten": auto on, every key whose value is what auto detects is dropped (a string equals a one item list)
function editorAutoSetup(config, hass) {
  const det = editorDetected(hass), list = v => (Array.isArray(v) ? v : [v]);
  const out = { ...config, auto: true };
  for (const k of Object.keys(det)) if (k in out && JSON.stringify(list(out[k])) === JSON.stringify(list(det[k]))) delete out[k];
  return out;
}

// the hint lines above the form (a v1 aspect key, a v1 config auto could take over, a card made by a strategy): { id, text, action }
function editorHints(config, hass) {
  const lng = editorLang(hass), E = (k, v) => t(`editor.${k}`, v, lng), out = [];
  if (config.aspect != null) out.push({ id: 'aspect', text: E('aspect_hint'), action: E('act_remove') });
  if (config.auto !== true && edHasV1(config)) out.push({ id: 'auto', text: E('v1_hint'), action: E('act_auto') });
  if (config._grafit_origin != null) out.push({ id: 'origin', text: E('origin_hint'), action: E('act_origin') });
  return out;
}

// the note at the end of the form: missing Grafit labels that serve something the user set up, for admins on the main card in
// auto mode only. { n, text, action } or null
// shortcut: the setup to label map is three keys, extend it when another setting starts to read a label
function editorLabelsNote(cardType, config, hass) {
  if (cardType !== 'grafit-card' || !(hass && hass.user && hass.user.is_admin) || editorDisplayData(cardType, config).auto !== 'auto') return null;
  const used = new Set();
  if (config.scenes != null && config.scenes.length) used.add('grafit_scene');
  if (config.favorites != null && config.favorites.length) used.add('grafit_favorite');
  if (config.display === 'wall') used.add('grafit_wall');
  const n = editorMissingLabels().filter(id => used.has(id)).length, lng = editorLang(hass);
  return n ? { n, text: t('editor.labels_missing', undefined, lng), action: t('editor.act_labels', undefined, lng) } : null;
}

// label ids not in the registry yet; none while the registry has not been read
function editorMissingLabels() {
  const ex = Shared.peekExtras();
  if (!ex || !ex.labels) return [];
  const names = new Map(ex.labels.map(l => [l.label_id, l.name])), have = new Set(ex.labels.map(l => grafitLabel(l.label_id, names)));
  return GRAFIT_LABELS.filter(id => !have.has(id));
}

// getConfigForm: the pure schema source of a card (HA passes hass only on newer versions), getConfigElement: the editor element
const editorElement = cardType => {
  if (typeof document === 'undefined') return null;
  const el = document.createElement('grafit-form-editor');
  el.cardType = cardType;
  return el;
};
for (const [type, cls] of [['grafit-card', GrafitCard], ['grafit-room', GrafitRoom], ['grafit-key', GrafitKey], ['grafit-glance', GrafitGlance], ['grafit-media', GrafitMedia]]) {
  cls.getConfigForm = hass => editorForm(type, hass);
  cls.getConfigElement = () => editorElement(type);
}

// "Label anlegen": creates the Grafit label `id` under its localised name, admins only. Resolves to { ok, code }: 'exists',
// 'admin_only', 'created' or the callWS error code.
async function createGrafitLabel(hass, id) {
  const name = LEX[uiLang()].labels[id];
  if (!name) return { ok: false, code: 'unknown_label' };
  if (!(hass && hass.user && hass.user.is_admin)) return { ok: false, code: 'admin_only' };
  const ex = Shared.peekExtras(), have = (ex && ex.labels) || [], names = new Map(have.map(l => [l.label_id, l.name]));
  if (have.some(l => grafitLabel(l.label_id, names) === id)) return { ok: true, code: 'exists' };
  try {
    const made = await hass.callWS({ type: 'config/label_registry/create', name });
    // the registry cache learns the label, so it is not created twice
    if (ex && ex.labels) Shared.seedExtras({ ...ex, labels: [...have, { label_id: (made && made.label_id) || id, name }] });
    return { ok: true, code: 'created' };
  } catch (e) { return { ok: false, code: (e && e.code) || 'error' }; }
}

// the starting config of a new card: nothing when the house has a room with keys (auto does the rest), else the flat demo
GrafitCard.getStubConfig = hass => (editorAuto(hass) ? { type: 'custom:grafit-card' } : { type: 'custom:grafit-card', demo: 'flat' });
