// ---------- sentence facts  ----------
// Collects facts per room, masthead and night from the plan and the live states. It never formats words:
// the text comes from SENT[lng][kind] (04-strings-*). Facts carry numbers, names and clock strings only.
// Pure: time only through `now`.

const SENT_RANK = {
  room: { door_open: 10, window_open: 12, windows_open: 12, air_bad: 15, cover_half: 20, covers_open: 22, climate_heating: 30,
    media_playing: 35, lights_on: 40, light_one_on: 40, robot_running: 45, outlet_on: 50, fan_on: 52, humidity: 55, offline_n: 60 },
  masthead: { all_home: 5, person_away: 10, persons_away: 10, waste_tomorrow: 20 },
  night: { open: 5, all_closed: 10, lights_on: 20, alarm_at: 30 },
};

const sentFact = (group, key, extra) => ({ key, rank: SENT_RANK[group][key], ...extra });
const sentState = (hass, id) => hass?.states?.[id];
const sentLoc = hass => hass?.locale?.language || hass?.language || 'en';
const sentName = (st, id) => st?.attributes?.friendly_name || id;
// shortcut: no 03-fmt in this base, so a local clock formatter; switch to fmt's time function when it lands.
function sentTime(d, hass) {
  const tf = hass?.locale?.time_format;
  const zone = hass?.locale?.time_zone === 'local' ? undefined : hass?.config?.time_zone;
  const opts = { hour: 'numeric', minute: '2-digit' };
  if (tf === '12') opts.hour12 = true;
  else if (tf === '24') opts.hour12 = false;
  if (zone) opts.timeZone = zone;
  return new Intl.DateTimeFormat(sentLoc(hass), opts).format(d);
}
// A model token is letters plus digits ("P100", "S1"). A name that is long or carries one reads badly inside a sentence (also used by 15-attention.js at call time).
const sentModelToken = /^(?=.*\p{L})(?=.*\d)[\p{L}\d-]+$/u;
const sentVague = name => name.length > 24 || name.split(/\s+/).some(w => sentModelToken.test(w));

const sentOff = st => !st || st.state === 'unavailable' || st.state === 'unknown';

// Room sentence clauses that name one thing: the cleaned name, or the kind word when the name is long or has a model number.
// Patches the tables of 04-strings-en.js and 04-strings-de-sentence.js, which load before this file.
function sentPatchClauses(table, lng) {
  const prev = { media_playing: table.media_playing };
  const one = (f, k) => f.vars.name || t(`sent.a.${k}`, undefined, lng);
  Object.assign(table, {
    light_one_on: f => t('sent.light_one_on', { name: one(f, 'light'), pct: f.vars.pct }, lng),
    window_open: f => t('sent.open', { name: one(f, 'window') }, lng),
    door_open: f => t('sent.open', { name: one(f, 'door') }, lng),
    media_playing: f => (f.vars.title ? prev.media_playing(f) : t('sent.media_bare', undefined, lng)),
  });
}
sentPatchClauses(ROOM_CLAUSES, 'en');
sentPatchClauses(ROOM_CLAUSES_DE, 'de');

// The name of one thing inside a sentence: the friendly name without the room's own name, or '' when that is longer than
// 24 characters or has a model token, so the clause says the kind word instead ("Eine Tür offen", never a device label).
const sentOne = (st, room) => {
  const n = keyClean(sentName(st, st.entity_id), room && room.name);
  // a thing named like its room ("Wohnzimmer") says nothing the room title does not: the kind word speaks
  return sentVague(n) || (room && room.name && n.toLowerCase() === String(room.name).trim().toLowerCase()) ? '' : n;
};

// opts.kinds: array of entity kinds or null. The room card of a topic view shows only some kinds; a sentence speaks only of those.
// A sentence says what a key does not: counts, open contacts, running media, offline devices. Not the temperature or humidity
// the header shows, not the state of one socket, fan, heater or robot the key itself shows.
function roomFacts(plan, room, hass, now, opts) {
  const kinds = opts && opts.kinds;
  const shown = opts && opts.shown ? new Set(opts.shown) : null;
  const keyIds = shown ? [...shown] : room.keys || [];
  const ids = [...new Set([...keyIds, ...(room.contacts || []), ...(room.air || [])])];
  const lights = [], covers = [], windows = [], doors = [], outlets = [], media = [], offline = [];
  let airBad = false;
  for (const id of ids) {
    const pe = plan?.entities?.[id];
    const st = sentState(hass, id);
    if (!pe || pe.secondaryOf) continue;
    if (kinds && !kinds.includes(pe.kind)) continue;
    if (sentOff(st) || (pe.kind === 'light' && clsGroupDead(hass.states, st))) { if (keyIds.includes(id)) offline.push(id); continue; }
    const on = st.state === 'on';
    const a = st.attributes || {};
    switch (pe.kind) {
      case 'light': if (on && !(typeof lightGroupDead === 'function' && lightGroupDead(hass, pe.group))) lights.push(st); break;
      case 'cover': if (st.state === 'open' || st.state === 'opening' || numOf(a.current_position) > 0) covers.push(st); break;
      case 'contact': if (on) (a.device_class === 'window' ? windows : doors).push(st); break;
      // an unlocked lock and an open gate read like an open door ("Smart lock open")
      case 'lock': if (/^(unlocked|unlocking|open|opening)$/.test(st.state)) doors.push(st); break;
      case 'gate': if (/^(open|opening)$/.test(st.state)) doors.push(st); break;
      case 'outlet': if (on) outlets.push(st); break;
      case 'player': if (st.state === 'playing') media.push(st); break;
      case 'air': {
        const v = numOf(st.state);
        const limit = { carbon_dioxide: 1000, pm25: 35, pm10: 50, aqi: 100 }[a.device_class];
        if (v != null && limit != null && v > limit) airBad = true;
        break;
      }
    }
  }
  const f = [];
  const R = (key, extra) => f.push(sentFact('room', key, extra));
  if (lights.length === 1) {
    const b = numOf(lights[0].attributes?.brightness);
    if (b != null) R('light_one_on', { vars: { name: sentOne(lights[0], room), pct: Math.round(clamp(b, 0, 255) / 255 * 100) }, entity: lights[0].entity_id });
    else R('lights_on', { n: 1, entity: lights[0].entity_id });
  } else if (lights.length) R('lights_on', { n: lights.length });
  if (covers.length) {
    const half = covers.every(s => { const p = numOf(s.attributes?.current_position); return p != null && p >= 30 && p <= 70; });
    if (half) R('cover_half', { n: covers.length }); else R('covers_open', { n: covers.length });
  }
  if (windows.length === 1) R('window_open', { vars: { name: sentOne(windows[0], room) }, entity: windows[0].entity_id });
  else if (windows.length) R('windows_open', { n: windows.length });
  if (doors.length) R('door_open', { vars: { name: sentOne(doors[0], room) }, entity: doors[0].entity_id });
  if (outlets.length > 1) R('outlet_on', { n: outlets.length });
  if (media.length) R('media_playing', { vars: { title: media[0].attributes?.media_title || sentOne(media[0], room) }, entity: media[0].entity_id });
  if (airBad) R('air_bad');
  if (offline.length) R('offline_n', { n: offline.length });
  return f;
}

// The agenda key of the first waste pattern (any language: names in a German house are often English) that matches.
const sentWasteKey = text => {
  for (const lng of LANGS) for (const [re, key] of LEX[lng].waste || []) if (re.test(text)) return key;
  return null;
};

// phase is accepted for the contract signature; no masthead fact depends on it
function mastheadFacts(plan, hass, now, phase) {
  const f = [];
  const persons = (plan?.home?.persons || []).map(id => sentState(hass, id)).filter(st => !sentOff(st));
  if (persons.length >= 2) {
    const away = persons.filter(st => st.state !== 'home');
    if (!away.length) f.push(sentFact('masthead', 'all_home'));
    else if (away.length === 1) f.push(sentFact('masthead', 'person_away', { vars: { name: sentName(away[0]) }, entity: away[0].entity_id }));
    else f.push(sentFact('masthead', 'persons_away', { n: away.length }));
  }
  const tomorrow = addDays(now, 1);
  for (const cal of plan?.home?.calendars || []) {
    if (!cal.waste) continue;
    const a = sentState(hass, cal.entity)?.attributes;
    const start = a?.start_time ? new Date(String(a.start_time).replace(' ', 'T')) : null;
    const key = a?.message ? sentWasteKey(a.message) : null;
    if (start && !isNaN(start) && key && sameDay(start, tomorrow) && !f.some(x => x.vars?.kind === key)) {
      f.push(sentFact('masthead', 'waste_tomorrow', { vars: { kind: key }, entity: cal.entity }));
    }
  }
  return f;
}

function nightFacts(plan, hass, now) {
  const f = [];
  const checks = plan?.home?.night?.checks || [];
  const open = [];
  for (const id of checks) {
    const st = sentState(hass, id);
    const bad = ({ lock: ['unlocked', 'open', 'jammed'], cover: ['open', 'opening'] })[id.split('.')[0]] || ['on', 'open'];
    if (st && bad.includes(st.state) && !(id.startsWith('light.') && clsGroupDead(hass.states, st)) && !(typeof lightGroupDead === 'function' && lightGroupDead(hass, plan?.entities?.[id]?.group))) open.push(st);
  }
  const lights = open.filter(s => s.entity_id.startsWith('light.'));
  const rest = open.filter(s => !s.entity_id.startsWith('light.'));
  if (rest.length) f.push(sentFact('night', 'open', { vars: { names: rest.slice(0, 4).map(s => sentName(s)) } }));
  else if (checks.length) f.push(sentFact('night', 'all_closed'));
  if (lights.length) f.push(sentFact('night', 'lights_on', { n: lights.length }));
  // the next alarm is a timestamp sensor (companion app: sensor.<phone>_next_alarm), due within the next 24 h
  for (const [id, st] of Object.entries(hass?.states || {})) {
    if (!/^sensor\..*next_alarm/.test(id) || sentOff(st)) continue;
    const at = new Date(st.state);
    if (!isNaN(at) && at > now && at - now <= 86400000) { f.push(sentFact('night', 'alarm_at', { vars: { time: sentTime(at, hass) }, entity: id })); break; }
  }
  return f;
}

const sentence = (lng, kind, facts) => (SENT[lng]?.[kind] ? bindNum(SENT[lng][kind](facts)) : '');
