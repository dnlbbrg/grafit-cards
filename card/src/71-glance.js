// ---------- grafit-glance: one house-wide topic as a card ----------
// Topics: now, lights, climate, security, energy, media, weather, agenda, house. Each topic is a function of the render
// context that returns { lead, rows, keys, keysTitle }; glanceHtml() turns that into markup. Pure: time only through ctx.now,
// live data (forecast, events, todo items) only through the `data` argument that the element fills from Shared.
// Needs at call time: LEX, powerW, keyModel, keyHtml, entityName, entityState, roomFacts, sentence, sentWasteKey, parseEvent, Shared, esc, numOf, attr.

const GL_KEYS_MAX = 12;      // shortcut: a fixed cap of keys per card, upgrade to the column count when a layout needs it
const GL_ROWS_MAX = 12;     // rows per card, the rest collapses into +N
const GL_NOW_ROWS_MAX = 6;  // the room sentences of the now topic are two lines each: fewer rows, the rest is +N weitere
const GL_SHORT_ROWS = 6;    // a list of this many rows or fewer stays one column on a wide card (a count next to its label), a longer one flows into columns
const GL_EVENTS_MAX = 8;
const GL_DAYS = 7;
const GL_KINDS = {           // the plan kinds each topic reads; null = every plan entity
  now: null, lights: ['light'], climate: ['climate', 'water', 'humidifier', 'fan', 'temp', 'humidity'],
  security: ['lock', 'alarm', 'gate', 'contact', 'alarm-sensor'], energy: [], media: ['player', 'tv'],
  weather: ['weather'], agenda: ['calendar', 'todo'], house: ['lock', 'alarm', 'cover', 'robot', 'person', 'plant'],
};
const GL_CONSUMERS_MAX = 6;
const GL_UNSAFE_LOCK = ['unlocked', 'open', 'jammed', 'unlocking', 'opening'];

// cameras (and image entities, kind camera) are no key or row by default (D2): only a camera named in `include` or the
// config `cameras: true` brings them back. GrafitGlance.normalize records whether `cameras` was written, as the plan default is not "written".
const glCameraOk = (ctx, pe) => !!ctx.cfg && (ctx.cfg.camerasListed === true || (!!ctx.cfg.include && ctx.cfg.include.ids.includes(pe.id)));

// the rooms in scope for floor and area (both optional); null when the card is house wide
function glScope(plan, cfg) {
  if (!plan || (!cfg.floor && !cfg.area)) return null;
  let rooms = plan.roomOrder || [];
  if (cfg.floor) { const f = (plan.floors || []).find(x => x.floor_id === cfg.floor); rooms = f ? f.rooms : []; }
  if (cfg.area) rooms = rooms.filter(id => id === cfg.area);
  const areas = new Set();
  for (const id of rooms) { areas.add(id); ((plan.rooms[id] && plan.rooms[id].merged) || []).forEach(m => areas.add(m)); }
  return { rooms, areas };
}

const glRooms = (plan, scope) => (scope ? scope.rooms : (plan && plan.roomOrder) || []).filter(id => plan.rooms[id]);

// the room an area belongs to (merged areas count for their target)
function glRoomOf(plan, areaId) {
  if (areaId && plan.rooms[areaId]) return areaId;
  return (plan.roomOrder || []).find(r => plan.rooms[r].merged.includes(areaId)) || null;
}

// plan entities of the kinds, in room order then rank then id, secondaries left out
function glEnts(ctx, kinds, scope) {
  const plan = ctx.plan;
  if (!plan) return [];
  const order = new Map((plan.roomOrder || []).map((id, i) => [id, i]));
  const at = pe => { const r = glRoomOf(plan, pe.area_id); return r === null ? 1e6 : order.get(r); };
  return Object.values(plan.entities || {})
    .filter(pe => !pe.secondaryOf && (!kinds || kinds.includes(pe.kind)) && (pe.kind !== 'camera' || glCameraOk(ctx, pe)) && (!scope || scope.areas.has(pe.area_id)))
    .sort((a, b) => at(a) - at(b) || a.rank - b.rank || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

const glState = (ctx, id) => ctx.hass && ctx.hass.states && ctx.hass.states[id];
const glIs = (ctx, id, ...states) => { const st = glState(ctx, id); return !!st && states.includes(st.state); };
const glNum = (ctx, v) => numText(Number(v).toLocaleString(ctx.lng, { maximumFractionDigits: 1 }));
const glUnit = (ctx, v, unit) => unitJoin(glNum(ctx, v), unit);
const glRoomName = (ctx, areaId) => { const r = glRoomOf(ctx.plan, areaId); return (r && ctx.plan.rooms[r].name) || ctx.t('glance.home'); };
const glName = (ctx, pe) => entityName(ctx.hass, pe.id, pe.cfg && pe.cfg.name, glRoomName(ctx, pe.area_id));
// extra: mark (signal, alarm, warn: the status dot before the value), tone (alarm: the value in the alarm colour), prose (a sentence, not a figure), html (ready value markup)
// a trailing short token (a number or a word of up to 3 characters) sticks to the word before it: it never sits alone on a line
// a parenthesised group of up to 14 characters ('(BV 12345)') never breaks inside
const glBindTail = s => bindHyphens(s).replace(/\([^()]{1,12}\)/g, g => g.replace(/ /g, '\u00A0')).replace(/ (\S{1,3})$/, '\u00A0$1');
const glRow = (name, value, entity = null, extra = null) => ({ name, value, entity, ...extra });

// the device name, else the area name, of an entity: tells two sources with the same short name apart
function glWhere(ctx, id) {
  const reg = ctx.hass.entities && ctx.hass.entities[id], dev = reg && reg.device_id && ctx.hass.devices && ctx.hass.devices[reg.device_id];
  const area = (reg && reg.area_id) || (dev && dev.area_id), a = area && ctx.hass.areas && ctx.hass.areas[area];
  return (dev && (dev.name_by_user || dev.name)) || (a && a.name) || '';
}
// the names of items [{ name, id }], those that read the same get their device or area name appended
function glDistinct(ctx, items) {
  const count = new Map();
  for (const i of items) count.set(i.name.toLowerCase(), (count.get(i.name.toLowerCase()) || 0) + 1);
  return items.map(i => { const where = count.get(i.name.toLowerCase()) > 1 ? glWhere(ctx, i.id) : ''; return where && where.toLowerCase() !== i.name.toLowerCase() ? `${i.name} (${where})` : i.name; });
}
// the emoji of a title (a task list called "⚠ Garden") are no text: the mark replaces them
const GL_EMOJI = /[\p{Extended_Pictographic}\uFE0F\u200D]/gu;

// does the name already say the role: any of the words inside it
const glHasWord = (name, words) => ['de', 'en'].some(l => ((LEX[l] && LEX[l][words]) || []).some(w => String(name).toLowerCase().includes(w)));

// an energy name without a unit suffix like "(W)" and without role words at its ends ("Balkonkraftwerk Solar" is
// "Balkonkraftwerk"); `cut` tells whether a role word went, what is left is never empty
function glShort(name, words) {
  const w = [...new Set(['de', 'en'].flatMap(l => (LEX[l] && LEX[l][words]) || []))].join('|');
  const sep = '[\\s\\-:]+';
  const lead = new RegExp(`^(?:${w})${sep}`, 'i'), tail = new RegExp(`${sep}(?:${w})$`, 'i');
  let t = String(name).replace(/\s*\((?:k?W|k?Wh|%)\)\s*$/i, '').trim(), cut = false;
  for (let n = 0; w && n < 6; n++) {
    const x = t.replace(lead, '').replace(tail, '').trim();
    if (x === t || !/\p{L}/u.test(x)) break;
    t = x; cut = true;
  }
  return { text: t, cut };
}

// a reading { entity, attr } as text, null when it has no number
function glReading(ctx, rd, fallbackUnit) {
  const st = rd && glState(ctx, rd.entity);
  const v = st ? numOf(rd.attr ? attr(st, rd.attr) : st.state) : null;
  if (v === null) return null;
  return glUnit(ctx, v, rd.attr ? fallbackUnit : attr(st, 'unit_of_measurement') || fallbackUnit);
}

// a state's number with its unit, null when the state is no number
function glFigure(ctx, id, sign = 1) {
  const st = glState(ctx, id), v = st ? numOf(st.state) : null;
  return v === null ? null : { v: v * sign, text: glUnit(ctx, v * sign, attr(st, 'unit_of_measurement')) };
}

const GL_TOPICS = {
  // one line per room: what is on, open or running (the room sentence of the sentence module)
  now(ctx, data, scope) {
    const rows = [];
    for (const id of glRooms(ctx.plan, scope)) {
      const room = ctx.plan.rooms[id];
      const text = sentence(ctx.lng, 'room', roomFacts(ctx.plan, room, ctx.hass, ctx.now));
      if (text) rows.push(glRow(room.name || ctx.t('glance.home'), text, null, { prose: true }));
    }
    return { lead: rows.length ? '' : ctx.t('glance.nothing_on'), rows };
  },

  lights(ctx, data, scope) {
    const all = glEnts(ctx, GL_KINDS.lights, scope), on = all.filter(pe => glIs(ctx, pe.id, 'on') && !clsGroupDead(ctx.hass.states, glState(ctx, pe.id)));   // a group with no live member is not on
    // a group counts as its light members (its key says "2 von 5", so the rows and the lead count lights too); a member the plan lists itself keeps its own room
    // shortcut: a nested group counts as one light, upgrade when a house nests light groups
    const members = pe => (pe.group || []).filter(m => /^light\./.test(m) && glState(ctx, m));
    const units = new Map();
    for (const pe of all) if (!members(pe).length) units.set(pe.id, pe.area_id);
    for (const pe of all) for (const m of members(pe)) if (!units.has(m)) units.set(m, pe.area_id);
    const byRoom = new Map(), total = new Map();
    for (const [id, a] of units) {
      const r = glRoomName(ctx, a);
      total.set(r, (total.get(r) || 0) + 1);
      if (glIs(ctx, id, 'on') && !clsGroupDead(ctx.hass.states, glState(ctx, id))) byRoom.set(r, (byRoom.get(r) || 0) + 1);
    }
    const nOn = [...byRoom.values()].reduce((a, b) => a + b, 0);
    return {
      lead: !all.length ? '' : nOn ? ctx.t('glance.lights_on', { n: nOn, total: units.size }) : ctx.t('glance.lights_off'),
      rows: [...byRoom].map(([r, n]) => glRow(r, ctx.t('glance.of', { n, total: total.get(r) }), null, { mark: 'signal' })),
      keys: on.map(pe => pe.id),
    };
  },

  climate(ctx, data, scope) {
    const rows = [], unit = (ctx.hass.config && ctx.hass.config.unit_system && ctx.hass.config.unit_system.temperature) || '°C';
    for (const id of glRooms(ctx.plan, scope)) {
      const r = ctx.plan.rooms[id];
      const parts = [glReading(ctx, r.temp, unit), glReading(ctx, r.humidity, '%')].filter(Boolean);
      if (parts.length) rows.push(glRow(r.name || ctx.t('glance.home'), parts.join(' · '), r.temp && r.temp.entity));
    }
    const devices = glEnts(ctx, ['climate', 'water', 'humidifier', 'fan'], scope).map(pe => pe.id);
    const heating = devices.filter(id => attr(glState(ctx, id), 'hvac_action') === 'heating').length;
    return { lead: heating ? ctx.plural('glance.heating_n', heating) : '', rows, keys: devices };
  },

  security(ctx, data, scope) {
    // a camera is no row and no key unless the config asks for it (glEnts drops the others)
    const all = glEnts(ctx, [...GL_KINDS.security, 'camera'], scope), rows = [];
    const open = pe => {
      if (pe.kind === 'lock') return glIs(ctx, pe.id, ...GL_UNSAFE_LOCK);
      if (pe.kind === 'gate') return glIs(ctx, pe.id, 'open', 'opening', 'closing');
      if (pe.kind === 'alarm') return glIs(ctx, pe.id, 'triggered');
      if (pe.kind === 'contact' || pe.kind === 'alarm-sensor') return glIs(ctx, pe.id, 'on');
      return false;
    };
    const issues = all.filter(open);
    // the same word the key shows: an open contact and an unlocked lock say "Open", everything else its HA state
    const word = pe => pe.kind === 'contact' || (pe.kind === 'gate' && glIs(ctx, pe.id, 'open')) ? ctx.t('state.open') : pe.kind === 'lock' && glIs(ctx, pe.id, 'unlocked', 'open') ? ctx.t('kind.lock.open_state') : entityState(ctx.hass, pe.id, ctx.kctx);
    // a fault (sensor problem, alarm, jammed lock) is in the alarm colour, an open door or lock gets the signal LED
    const fault = pe => pe.kind === 'alarm-sensor' || pe.kind === 'alarm' || glIs(ctx, pe.id, 'jammed');
    for (const pe of issues) rows.push(glRow(glBindTail(glName(ctx, pe)), word(pe), pe.id, fault(pe) ? { mark: 'alarm', tone: 'alarm' } : { mark: 'signal' }));
    // the subtitle counts what is open and names the faults apart: a sensor without data is no open door
    const faults = issues.filter(fault), opened = issues.filter(pe => !fault(pe));
    const watched = all.some(pe => pe.kind !== 'camera' && pe.kind !== 'alarm');
    const shown = new Set(issues);
    return {
      lead: issues.length ? [opened.length && ctx.plural('glance.open_n', opened.length), faults.length && ctx.plural('glance.problem_n', faults.length)].filter(Boolean).join(', ') : watched ? ctx.t('glance.secure') : '',
      // an entity that is a row is not also a key
      rows, keys: all.filter(pe => !shown.has(pe) && ['lock', 'alarm', 'gate', 'camera'].includes(pe.kind)).map(pe => pe.id),
    };
  },

  energy(ctx) {
    const e = ctx.plan && ctx.plan.home.energy;
    if (!e) return {};
    // one block per source (consumption, solar, grid, battery): each is its own list, so a wide card sets them in columns
    const groups = [], block = () => { const g = []; groups.push(g); return g; }, sub = (r, on) => (on ? { ...r, sub: true } : r);
    const live = id => { const st = id && glState(ctx, id), u = st && attr(st, 'unit_of_measurement'); return u === 'kWh' || u === 'Wh' ? null : powerW(st); };
    // a flow switches to kW at 1000 W like the Mix page and the footer (the shared watts())
    const flowText = w => { const x = watts(w, ctx.lng); return unitJoin(x.v, x.u); };
    // a flow in W: its signed from and to rates summed (prefs), else the single net sensor
    const flow = (parts, id, inv) => {
      if (parts && parts.length) { const v = parts.map(p => [live(p.id), p.sign]).filter(([x]) => x !== null); return v.length ? v.reduce((t, [x, s]) => t + x * s, 0) : null; }
      const w = live(id);
      return w === null ? null : inv ? -w : w;
    };
    const home = e.home && glFigure(ctx, e.home);
    if (home) block().push(glRow(ctx.t('energy.consumption_now'), home.text, e.home));
    // solar: more than two plants get one total row first, the plants indented below it
    const plants = e.solar.map(s => ({ ...s, w: live(s.id) })), solarRows = block();
    const many = plants.length > 2 || (e.solarTotal && plants.length > 1);
    const total = e.solarTotal && live(e.solarTotal) !== null ? live(e.solarTotal) : plants.some(p => p.w !== null) ? plants.reduce((t, p) => t + (p.w || 0), 0) : null;
    if (plants.length && plants.every(p => p.w === 0)) {
      // nothing is produced: one total row says so, no row per plant
      solarRows.push(glRow(ctx.t('energy.solar'), ctx.t('glance.energy.no_yield'), e.solarTotal || plants[0].id));
    } else {
      if (many && total !== null) solarRows.push(glRow(ctx.t('energy.solar'), flowText(total), e.solarTotal || plants[0].id));
      else if (!many && e.solarTotal) { const f = glFigure(ctx, e.solarTotal); if (f) solarRows.push(glRow(ctx.t('energy.solar'), f.text, e.solarTotal)); }
      const shown = plants.map(p => ({ p, f: glFigure(ctx, p.id) })).filter(x => x.f);
      const names = glDistinct(ctx, shown.map(({ p }) => { const short = glShort(p.name, 'glSolarWords'); return { id: p.id, name: many || short.cut || glHasWord(p.name, 'glSolarWords') ? short.text : `${ctx.t('energy.solar')} ${short.text}` }; }));
      shown.forEach(({ p, f }, i) => solarRows.push(sub(glRow(names[i], f.text, p.id), many)));
    }
    const grid = flow(e.gridParts, e.grid, e.invGrid);
    // an energy statistic (kWh) is no live flow: it shows as it is, under the plain name
    const gridStat = grid === null && e.grid && glFigure(ctx, e.grid);
    const gridRows = block();
    if (gridStat) gridRows.push(glRow(ctx.t('energy.grid'), gridStat.text, e.grid));
    if (grid !== null) gridRows.push(glRow(ctx.t('energy.grid'), Math.round(grid) === 0 ? ctx.t('glance.energy.idle') : ctx.t(grid < 0 ? 'glance.energy.to_grid' : 'glance.energy.from_grid', { w: flowText(Math.abs(grid)) }), e.grid));
    const batt = flow(e.batteryParts, e.battery, e.invBatt);
    const battStat = batt === null && e.battery && glFigure(ctx, e.battery);
    const power = battStat ? battStat.text : batt === null ? '' : Math.round(batt) === 0 ? ctx.t('glance.energy.idle') : ctx.t(batt > 0 ? 'glance.energy.supplying' : 'glance.energy.charging', { w: flowText(Math.abs(batt)) });
    // one state of charge per battery, the same sensors the footer gauges read
    const socs = (e.batteries || []).map(b => ({ b, f: glFigure(ctx, b.id) })).filter(x => x.f && x.f.v >= 0 && x.f.v <= 100);
    const lone = e.soc && glFigure(ctx, e.soc);
    const charge = f => ctx.t('glance.energy.soc', { v: f.text });
    const battRows = block();
    if (socs.length > 1) {
      battRows.push(glRow(ctx.t('energy.battery'), power, e.battery));
      const names = glDistinct(ctx, socs.map(({ b }) => ({ id: b.id, name: b.name })));
      socs.forEach(({ b, f }, i) => battRows.push(sub(glRow(names[i], charge(f), b.id), true)));
    } else {
      const one = socs.length ? socs[0].f : lone;
      const value = [one && charge(one), power].filter(Boolean).join(' · ');
      if (value) battRows.push(glRow(ctx.t('energy.battery'), value, e.battery || (socs[0] && socs[0].b.id) || e.soc));
    }
    // consumers: live power where a power sensor exists, else the energy sensor's own figure; nothing at zero, biggest first
    const use = [], ents = Object.values((ctx.hass && ctx.hass.entities) || {});
    // the live power of a consumer: a power sensor on the same device
    const rateOf = id => {
      const dev = ctx.hass.entities && ctx.hass.entities[id] && ctx.hass.entities[id].device_id;
      // only a real power sensor (W or kW): a plug's voltage, current or temperature next to it is never read as watts
      const isPower = eid => { const u = attr(glState(ctx, eid), 'unit_of_measurement'); return (u === 'W' || u === 'kW') && live(eid) !== null; };
      return dev ? (ents.find(x => x.device_id === dev && x.entity_id !== id && isPower(x.entity_id)) || {}).entity_id || null : null;
    };
    for (const id of e.consumers) {
      const st = glState(ctx, id), rate = rateOf(id);
      const w = rate ? live(rate) : null;
      // a live figure is labelled by the device it belongs to: the energy sensor's own name ("Energie über Lebensdauer") would not describe a power reading
      const name = glShort((w !== null && glWhere(ctx, id)) || attr(st, 'friendly_name') || id.split('.')[1], 'glUseWords').text;
      if (w !== null) { if (w > 0) use.push({ name, v: w, text: flowText(w), id: rate, power: 1 }); continue; }
      const f = glFigure(ctx, id), u = attr(st, 'unit_of_measurement');
      if (f && f.v > 0) use.push({ name, v: u === 'kWh' ? f.v * 1000 : f.v, text: f.text, id, power: 0 });
    }
    use.sort((a, b) => b.power - a.power || b.v - a.v);
    const list = use.slice(0, GL_CONSUMERS_MAX).map(u => glRow(u.name, u.text, u.id));
    return { groups: groups.filter(g => g.length), list, listTitle: list.length ? ctx.t('glance.consumers') : '' };
  },

  media(ctx, data, scope) {
    const players = glEnts(ctx, GL_KINDS.media, scope).map(pe => pe.id);
    const playing = players.filter(id => glIs(ctx, id, 'playing')).length;
    return { lead: !players.length ? '' : playing ? ctx.plural('glance.playing_n', playing) : ctx.t('glance.nothing_playing'), keys: players };
  },

  weather(ctx, data) {
    const id = ctx.plan && ctx.plan.home.weather, st = id && glState(ctx, id);
    if (!st) return {};
    const cond = ctx.t(`wx.cond_${String(st.state).replace(/-/g, '_')}`) || (st.state === 'unavailable' ? '' : String(st.state));
    const temp = numOf(attr(st, 'temperature')), rows = [], days = [];
    const hum = numOf(attr(st, 'humidity')), wind = numOf(attr(st, 'wind_speed'));
    const unit = attr(st, 'temperature_unit') || '°C';
    if (hum !== null) rows.push(glRow(ctx.t('glance.weather.humidity'), glUnit(ctx, hum, '%'), id));
    if (wind !== null) rows.push(glRow(ctx.t('glance.weather.wind'), glUnit(ctx, wind, attr(st, 'wind_speed_unit') || 'km/h'), id));
    for (const d of (data.forecast || []).slice(0, 5)) {
      const at = new Date(d.datetime), hi = numOf(d.temperature), lo = numOf(d.templow);
      if (isNaN(at) || hi === null) continue;
      const c = ctx.t(`wx.cond_${String(d.condition).replace(/-/g, '_')}`);
      const day = sameDay(at, ctx.now) ? ctx.t('agenda.today') : at.toLocaleDateString(ctx.lng, { weekday: 'short' });
      const temps = lo === null ? glUnit(ctx, hi, unit) : `${glUnit(ctx, hi, unit)} / ${glUnit(ctx, lo, unit)}`;
      // a day is a row on a narrow card (name, then condition and temperatures) and a cell in the row of days on a wide one
      days.push(glRow(day, [c, temps].filter(Boolean).join(' · '), null, { html: `${c ? `<span class="gdc">${esc(c)}</span> ` : ''}<span class="gdt">${esc(temps.replace(/ \/ /g, '\u00A0/\u00A0'))}</span>` }));
    }
    return { lead: temp === null ? cond : [cond, glUnit(ctx, temp, unit)].filter(Boolean).join(', '), rows, days };
  },

  agenda(ctx, data) {
    const rows = [], today = dayStart(ctx.now), end = addDays(today, GL_DAYS);
    const events = [];
    for (const cal of (ctx.plan && ctx.plan.home.calendars) || []) {
      for (const raw of (data.events && data.events[cal.entity]) || []) {
        try { events.push(parseEvent(raw, { ...cal, holiday: false })); } catch (e) { /* an event without a start is skipped */ }
      }
    }
    // the same title at the same time on several days is one row (its next day)
    const groups = new Map();
    events.filter(ev => ev.end > ctx.now && ev.start < end).sort((a, b) => a.start - b.start).forEach(ev => {
      const wasteKey = ev.waste ? sentWasteKey(ev.title) : null;
      const title = glBindTail(((wasteKey && ctx.t(wasteKey)) || ev.title || ctx.t('agenda.event')).replace(GL_EMOJI, '').replace(/\s+/g, ' ').trim().replace(/ ([+&\/\-·])(?= )/g, '\u00A0$1') || ctx.t('agenda.event'));   // a lone connector never starts a line: it sticks to the word before
      const day = sameDay(ev.start, ctx.now) ? ctx.t('agenda.today') : sameDay(ev.start, addDays(ctx.now, 1)) ? ctx.t('agenda.tomorrow') : ev.start.toLocaleDateString(ctx.lng, { weekday: 'short' });
      const time = ev.allDay ? ctx.t('agenda.all_day') : hm(ev.start), key = `${title}|${time}`;
      if (!groups.has(key)) groups.set(key, { title, time, days: [], allDay: ev.allDay });
      groups.get(key).days.push(day);
    });
    [...groups.values()].slice(0, GL_EVENTS_MAX).forEach(g => {
      // "Do · 12:00" is two nowrap segments (keyStateHtml): one line wherever it fits, never a dangling dot
      const when = `${g.days[0]} · ${g.time}`;   // the next occurrence, in the same pattern as every other row
      rows.push(glRow(g.title, when));
    });
    // a task list with nothing open is no row; the row says in words how many open items are overdue or due today
    const todos = glEnts(ctx, ['todo']).map(pe => ({ pe, open: ((data.todo && data.todo[pe.id]) || []).filter(i => i.status === 'needs_action') }))
      .filter(x => x.open.length > 0).map(({ pe, open }) => {
        const raw = glName(ctx, pe), name = raw.replace(GL_EMOJI, '').replace(/\s+/g, ' ').trim() || raw;
        // a date-only due counts through its day, a due time is overdue once it has passed
        const dueState = i => {
          if (!i.due) return null;
          const dated = /^\d{4}-\d\d-\d\d$/.test(i.due), d = new Date(dated ? `${i.due}T00:00` : i.due);
          return (dated ? d < dayStart(ctx.now) : d < ctx.now) ? 'late' : sameDay(d, ctx.now) ? 'today' : null;
        };
        const states = open.map(dueState), n = k => states.filter(x => x === k).length;
        const words = [ctx.t('glance.agenda.todo_open', { n: open.length }), n('late') && ctx.t('glance.agenda.todo_overdue', { n: n('late') }), n('today') && ctx.t('glance.agenda.todo_today', { n: n('today') })].filter(Boolean);
        return glRow(`${ctx.t('glance.agenda.todo')}: ${name}`, words.join(' · '), pe.id);
      });
    const has = ((ctx.plan && ctx.plan.home.calendars) || []).length > 0;
    return { lead: has && !rows.length ? ctx.t('glance.agenda.nothing') : '', rows: rows.concat(todos) };
  },

  house(ctx, data, scope) {
    const rows = [], of = kind => glEnts(ctx, [kind], scope);
    // the state word of the kind's key, never the raw state ("disarmed", "docked")
    const word = pe => keyModel(ctx.kctx, pe.id).state;
    const locks = of('lock');
    if (locks.length) rows.push(glRow(ctx.t('glance.house.locks'), ctx.t('glance.house.locked', { n: locks.filter(pe => glIs(ctx, pe.id, 'locked')).length, total: locks.length })));
    for (const pe of of('alarm')) rows.push(glRow(ctx.t('glance.house.alarm'), word(pe), pe.id));
    const covers = of('cover');
    if (covers.length) rows.push(glRow(ctx.t('glance.house.covers'), ctx.t('glance.house.covers_open', { n: covers.filter(pe => !glIs(ctx, pe.id, 'closed')).length, total: covers.length })));
    for (const pe of of('robot')) rows.push(glRow(glName(ctx, pe), word(pe), pe.id));
    const people = scope ? [] : peopleList(ctx.plan, ctx.hass, ctx.lng);
    if (people.length) rows.push(glRow(ctx.t('glance.house.people'), ctx.t('glance.house.people_home', { n: people.filter(p => p.home).length, total: people.length }), null, ctx.screen === 'eink' ? null : { act: 'people' }));
    const sys = scope ? null : ctx.plan.system;
    if (sys && sys.updates.length) rows.push(glRow(ctx.t('glance.house.updates'), ctx.t('glance.house.updates_n', { n: sys.updates.length }), sys.updates[0]));
    const lows = scope ? [] : lowBatteries(ctx.plan, ctx.hass, ctx.lng);
    if (lows.length) rows.push(glRow(ctx.t('glance.house.batteries'), ctx.t('glance.house.batteries_low', { n: lows.length }), null, ctx.screen === 'eink' ? null : { act: 'batteries' }));
    const plants = of('plant'), thirsty = plants.filter(pe => glIs(ctx, pe.id, 'problem')).length;
    if (plants.length) rows.push(glRow(ctx.t('glance.house.plants'), ctx.plural('glance.house.plants_thirsty', thirsty), plants[0].id));
    return { rows };
  },
};

// one list row: name, then value (segments and units never part, see keyStateHtml); a status mark (dot) leads the value
function glRowHtml(r) {
  const mark = r.mark ? `<i class="gd gd-${r.mark}" aria-hidden="true"></i>` : '';
  const value = r.html || (r.prose ? esc(r.value) : keyStateHtml(r.value));
  const cells = `<span class="gn">${esc(r.name)}</span><span class="gv${r.tone ? ` gv-${r.tone}` : ''}">${mark}${value}</span>`;
  const li = r.sub ? '<li class="gsub">' : '<li>';
  const act = r.act || (r.entity ? 'sheet-more' : null);
  return act ? `${li}<button class="gi" data-a="${esc(act)}"${r.entity ? ` data-p="${esc(r.entity)}"` : ''}${r.act ? ' aria-haspopup="dialog"' : ''}>${cells}</button></li>` : `${li}<span class="gi">${cells}</span></li>`;
}

// the topic views of the dashboard strategy put room cards with the keys below the glance: there it is the overview, no key grid
const GL_OVERVIEW_ORIGINS = ['lights', 'climate', 'security'];

// the columns a key grid may have (data-ok): at most one per 160 px of width in the CSS, never fewer than two keys in the last row
function glColumns(n) {
  const ok = [];
  for (let c = 2; c <= Math.min(n, 8); c++) if (c === n || n % c !== 1) ok.push(c);
  return ok.join(' ');
}

// the key models of a grid; the words every name shares ("Lautsprecher", a brand) go, a name keeps one word at least
function glKeyModels(ctx, ids) {
  // the keys of a glance come from many rooms: one-word names get their room back (keyModel, kctx.mixed)
  const mixed = Object.create(ctx.kctx, { mixed: { value: true } });
  const models = ids.map(id => keyModel(mixed, id));
  const aff = commonAffix(models.map(m => m.name.replace(/­/g, '')));
  if (!aff) return glSiblings(models);
  const n = aff.split(/\s+/).length;
  return glSiblings(models.map(m => {
    const w = m.name.replace(/­/g, '').split(/\s+/), lead = w.slice(0, n).join(' ').toLowerCase() === aff.toLowerCase();
    return { ...m, name: (lead ? w.slice(n) : w.slice(0, w.length - n)).join(' ') || m.name };
  }));
}
// siblings sharing two or more leading words keep the last shared word only; a name that stays whole keeps its soft hyphens
function glSiblings(models) {
  const shown = nameSiblings(models.map(m => m.name.replace(/­/g, '')));
  return models.map((m, i) => (shown[i] === m.name.replace(/­/g, '') ? m : { ...m, name: shown[i] }));
}

// the entity rows of one list are siblings too: shared leading words go but the last one (agenda and room rows keep their text)
function glSiblingRows(rows) {
  const shown = nameSiblings(rows.map(r => (r.entity ? r.name : '')));
  return rows.map((r, i) => (r.entity && shown[i] !== r.name ? { ...r, name: shown[i] } : r));
}
const glList = (rows, more, t) => `<ul class="gr${rows.length <= GL_SHORT_ROWS && more <= 0 ? ' gshort' : ''}">${glSiblingRows(rows).map(glRowHtml).join('')}${more > 0 ? `<li class="gmore"><span class="gi gm">${esc(t('glance.more_n', { n: more }))}</span></li>` : ''}</ul>`;

// the markup of one topic; never throws for a missing plan or a topic without content
function glanceHtml(ctx, topic, data = {}) {
  const make = GL_TOPICS[topic];
  const m = { lead: '', rows: [], groups: [], days: [], list: [], listTitle: '', keys: [], keysTitle: '', ...(make && ctx.plan ? make(ctx, data, glScope(ctx.plan, ctx.cfg)) : null) };
  const overview = GL_OVERVIEW_ORIGINS.includes(ctx.cfg && ctx.cfg.origin);
  const keys = overview ? [] : m.keys.slice(0, GL_KEYS_MAX), more = overview ? 0 : m.keys.length - keys.length;
  const rowsMax = topic === 'now' ? GL_NOW_ROWS_MAX : GL_ROWS_MAX, parts = [];
  if (m.lead) parts.push(`<p class="gl">${esc(m.lead)}</p>`);
  if (m.rows.length) parts.push(glList(m.rows.slice(0, rowsMax), m.rows.length - rowsMax, ctx.t));
  if (m.days.length) parts.push(`<ul class="gr gdays">${m.days.map(glRowHtml).join('')}</ul>`);
  // the sources are one list (columns of one, three and two rows left a hole under the short ones); the consumers are a second block beside or below it
  // with consumers beside them the sources get a head of their own, so both columns start on one line (no empty band over the sources)
  const both = m.groups.length && m.list && m.list.length;
  const blocks = m.groups.length ? [both ? `<div class="gblock"><h3 class="gs">${esc(ctx.t('glance.energy.now'))}</h3>${glList(m.groups.flat(), 0, ctx.t)}</div>` : glList(m.groups.flat(), 0, ctx.t)] : [];
  if (m.list && m.list.length) blocks.push(`<div class="gblock"><h3 class="gs">${esc(m.listTitle)}</h3>${glList(m.list, 0, ctx.t)}</div>`);
  if (blocks.length) parts.push(`<div class="gcols">${blocks.join('')}</div>`);
  if (keys.length) {
    parts.push(`${m.keysTitle ? `<h3 class="gs">${esc(m.keysTitle)}</h3>` : ''}<div class="gk" style="--gk-n:${keys.length}" data-ok="${glColumns(keys.length)}">${glKeyModels(ctx, keys).map(keyHtml).join('')}</div>` +
      (more > 0 ? `<div class="gm">${esc(ctx.t('glance.more_n', { n: more }))}</div>` : ''));
  }
  const title = ctx.t(`glance.title.${topic}`);
  return `<section class="glance g-${esc(topic)}" aria-labelledby="gl-h"><h2 class="gh" id="gl-h">${esc(title)}</h2>` +
    (parts.length ? parts.join('') : `<p class="ge">${esc(ctx.t('glance.empty'))}</p>`) + '</section>';
}

class GrafitGlance extends GrafitElement {
  // `cameras` defaults on in the plan; whether the config wrote `cameras: true` is what brings cameras back into a glance (D2)
  static normalize(raw) { return { ...normalizeGlance(raw), camerasListed: !!raw && raw.cameras === true }; }
  // a glance is a full section width list (a half width one became a 180 px column beside a key)
  static get GRID() { return { columns: 12, min_columns: 6, max_columns: 12, rows: 'auto', min_rows: 2 }; }
  // from the plan, never from rendering: two rows of chrome plus one row per three keys
  static cardSize(plan, cfg) {
    if (!plan) return 3;
    const kinds = GL_KINDS[cfg.topic];
    const n = kinds === null ? plan.roomOrder.length : kinds.length ? Object.values(plan.entities).filter(pe => kinds.includes(pe.kind)).length : 4;
    return Math.min(8, 2 + Math.ceil(Math.min(n, GL_KEYS_MAX) / 3));
  }
  static getStubConfig() { return { type: 'custom:grafit-glance', topic: 'now' }; }

  watch(ctx) {
    const topic = ctx.cfg.topic, e = ctx.plan && ctx.plan.home.energy;
    const ids = glEnts(ctx, GL_KINDS[topic]).map(pe => pe.id);
    // a room's reading may be an area setting sensor that is hidden and so not in plan.entities
    if (ctx.plan && topic === 'climate') for (const r of Object.values(ctx.plan.rooms)) for (const x of [r.temp, r.humidity]) if (x) ids.push(x.entity);
    if (ctx.plan && topic === 'weather' && ctx.plan.home.weather) ids.push(ctx.plan.home.weather);
    if (ctx.plan && topic === 'house') ids.push(...ctx.plan.home.persons, ...batteryIds(ctx.plan, ctx.hass));
    if (e && topic === 'energy') ids.push(e.home, e.grid, e.solarTotal, e.battery, e.soc, ...e.solar.map(s => s.id), ...e.batteries.map(b => b.id), ...e.consumers,
      ...(e.gridParts || []).map(p => p.id), ...(e.batteryParts || []).map(p => p.id));
    if (e && topic === 'energy') { const es = (ctx.hass && ctx.hass.entities) || {}; for (const id of e.consumers) { const dev = es[id] && es[id].device_id; if (dev) ids.push(...Object.values(es).filter(x => x.device_id === dev && x.entity_id !== id).map(x => x.entity_id)); } }
    return ids.filter(Boolean);
  }

  shell() { return BASE_REGION('body'); }

  regions(ctx) {
    // the plan can change after the last hass object (energy prefs arrive async): what is rendered must be watched
    this._watchFor(this._hass);
    this._feed(ctx);
    return { body: glanceHtml(ctx, ctx.cfg.topic, this._gl || {}) };
  }

  stopped() { this._feedStop(); }

  // forecast, calendar events and todo items arrive from the shared store; one feed per topic and plan
  _feed(ctx) {
    const topic = ctx.cfg.topic, plan = ctx.plan, key = `${topic}|${plan && plan.key}`;
    if (this._feedKey === key || !plan) return;
    this._feedStop();
    this._feedKey = key;
    this._gl = {};
    const hass = ctx.hass, cur = () => this._feedKey === key;
    if (topic === 'weather' && plan.home.weather) {
      this._feedOffs.push(Shared.forecast(hass, plan.home.weather, 'daily', items => { if (cur()) { this._gl.forecast = items; this.invalidate(); } }));
    }
    if (topic === 'agenda') {
      const load = () => {
        const from = dayStart(new Date()), to = addDays(from, GL_DAYS);
        for (const cal of plan.home.calendars) {
          Shared.calendar(this._hass, cal.entity, from, to).then(ev => { if (cur()) { this._gl.events = { ...this._gl.events, [cal.entity]: ev }; this.invalidate(); } });
        }
      };
      load();
      this._feedOffs.push(Shared.clock((now, minute) => { if (minute && now.getMinutes() % 5 === 0) load(); }));
      for (const pe of glEnts(ctx, ['todo'])) {
        this._feedOffs.push(Shared.todo(hass, pe.id, items => { if (cur()) { this._gl.todo = { ...this._gl.todo, [pe.id]: items }; this.invalidate(); } }));
      }
    }
  }

  _feedStop() {
    (this._feedOffs || []).forEach(off => { if (typeof off === 'function') off(); });
    this._feedOffs = [];
    this._feedKey = null;
  }
}
