// Attention items (contracts 7.3, spec 4.3). Pure: reads only the plan, hass.states, now and ctx.
// Eligible entities come from plan.entities (kind, labels, cfg); batteries and security updates also from plan.system,
// because they are eligible for this rule only.

// Order on the line: alarm, hazards, open entrance, robot, doorbell, low battery, finished appliance, updates, todos,
// timers last (a countdown never outranks something that is done). Timers rank sixth in the attention order.
const ATTN_PRIO = { alarm: 1, hazard: 2, label: 2, lock_jammed: 3, open_at_night: 3, window_rain: 3, robot_error: 4,
  doorbell: 5, battery_low: 6, appliance_done: 7, security_update: 8, todo_due: 9, timer: 10 };
// the kind word a vague name falls back to (strings sent.a.<word>)
const ATTN_ONE = { lock_jammed: 'door', open_at_night: 'door', window_rain: 'window', robot_error: 'robot', appliance_done: 'appliance' };
const ATTN_VIEW = { alarm: 'security', hazard: 'security', label: 'home', lock_jammed: 'security', open_at_night: 'security',
  window_rain: 'security', robot_error: 'home', doorbell: 'security', timer: 'home', appliance_done: 'home',
  battery_low: 'system', security_update: 'system', todo_due: 'agenda' };
const ATTN_HAZARD_DC = ['smoke', 'gas', 'moisture', 'carbon_monoxide', 'co', 'safety'];
const ATTN_DONE_STATES = ['finished', 'fertig', 'complete'];
const ATTN_BATTERY_PCT = 15;
const ATTN_DOORBELL_MS = 2 * 60 * 1000;
const ATTN_APPLIANCE_MS = 30 * 60 * 1000;

// whole minutes left (at least 1) until finishes_at, or null when it is missing or unparsable
function timerMinLeft(finishesAt, at) {
  const f = Date.parse(finishesAt);
  return Number.isNaN(f) ? null : Math.max(1, Math.ceil((f - at) / 60000));
}

function attentionItems(plan, hass, now, ctx) {
  const states = (hass && hass.states) || {};
  const ents = (plan && plan.entities) || {};
  const c = ctx || {};
  const at = now instanceof Date ? now.getTime() : Number(now) || Date.now();
  const out = [], seen = new Set();
  // a configured name is the user's choice; a friendly name loses its area word ("Garage Lampe" in Garage is "Lampe")
  const nameOf = id => {
    const st = states[id], e = ents[id];
    if (e && e.cfg && e.cfg.name) return e.cfg.name;
    const friendly = st && st.attributes && st.attributes.friendly_name;
    const area = e && e.area_id && plan.rooms && plan.rooms[e.area_id];
    return friendly ? keyClean(String(friendly), area && area.name) : id;
  };
  const add = (kind, id, extra) => {
    if (id) seen.add(id);
    const name = id ? nameOf(id) : '';
    const configured = id && ents[id] && ents[id].cfg && ents[id].cfg.name;
    const one = !configured && ATTN_ONE[kind] && sentVague(name) ? ATTN_ONE[kind] : null;
    out.push({ prio: ATTN_PRIO[kind], kind, entity: id, vars: { name, ...(one && { one }) }, view: ATTN_VIEW[kind], ...extra });
  };
  const away = c.phase === 'night' || !!c.nobodyHome;
  const since = st => Date.parse(st.last_changed);
  const lows = [];
  for (const id of Object.keys(ents).sort()) {
    const st = states[id];
    if (!st) continue;
    const kind = ents[id].kind, s = st.state, dc = (st.attributes && st.attributes.device_class) || null;
    const domain = id.split('.')[0];
    if (kind === 'alarm' && s === 'triggered') add('alarm', id);
    else if (kind === 'alarm-sensor' && s === 'on' && ATTN_HAZARD_DC.includes(dc)) add('hazard', id);
    else if (kind === 'lock' && s === 'jammed') add('lock_jammed', id);
    else if (kind === 'lock' && s === 'unlocked' && away) add('open_at_night', id);
    else if (kind === 'contact' || kind === 'gate' || (kind === 'cover' && dc === 'window')) {
      const open = kind === 'contact' ? s === 'on' : s === 'open' || s === 'opening';
      if (open && dc === 'window' && c.rainWithin1h) add('window_rain', id);
      else if (open && away) add('open_at_night', id);
    } else if (kind === 'robot' && s === 'error') add('robot_error', id);
    else if (kind === 'doorbell') {
      const t = Date.parse(s);
      if (t <= at && at - t <= ATTN_DOORBELL_MS) add('doorbell', id);
    } else if (kind === 'timer' && s === 'active') add('timer', id, { vars: { name: nameOf(id), finishesAt: (st.attributes || {}).finishes_at || null, minLeft: timerMinLeft((st.attributes || {}).finishes_at, at) } });
    else if (kind === 'appliance' && s === 'off' && at - since(st) <= ATTN_APPLIANCE_MS && at >= since(st)) add('appliance_done', id);
    else if (domain === 'sensor' && ATTN_DONE_STATES.includes(String(s).toLowerCase()) && dc === 'enum') add('appliance_done', id);
  }
  const sys = (plan && plan.system) || {};
  for (const id of new Set([...Object.keys(ents).filter(i => ents[i].kind === 'battery'), ...(sys.lowBattery || [])])) {
    const v = parseFloat(states[id] && states[id].state);
    if (v < ATTN_BATTERY_PCT) lows.push(id);
  }
  lows.sort();
  if (lows.length) add('battery_low', lows[0], { n: lows.length });
  if (c.phase !== 'night' && c.screen !== 'eink') {
    for (const id of [...(sys.securityUpdates || [])].sort()) if (states[id] && states[id].state === 'on') add('security_update', id);
  }
  for (const id of Object.keys(c.todoDue || {}).sort()) if (c.todoDue[id] > 0) add('todo_due', id, { n: c.todoDue[id] });
  for (const id of Object.keys(ents).sort()) {
    const st = states[id];
    if (!st || seen.has(id) || !(ents[id].labels || []).includes('grafit_attention')) continue;
    if (st.state === 'on' || st.state === 'problem') add('label', id);
  }
  return out.sort((a, b) => a.prio - b.prio || (a.entity || '').localeCompare(b.entity || '') || 0);
}

// text: the most important clause, then " · +N more notices" for the rest (the count is part of the line, never cut);
// band is only for prio 1 (the one full-width signal)
function attentionLine(lng, items) {
  const clause = i => {
    const v = i.vars.one ? { ...i.vars, name: t(`sent.a.${i.vars.one}`, undefined, lng) } : i.vars;
    return i.kind === 'battery_low' && i.n > 1 ? plural('attn.batteries_low', i.n, undefined, lng)
      : i.kind === 'timer' ? t(v.minLeft == null ? 'attn.timer_running' : 'attn.timer_left', { name: v.name, n: v.minLeft }, lng)
      : SENT[lng].attention([{ ...i, vars: v }], 0).replace(/\.$/, '');
  };
  const list = (items || []).filter(i => clause(i));
  if (!list.length) return { text: '', band: false, more: 0 };
  const more = list.length - 1, first = clause(list[0]);
  return { text: bindNum(more > 0 ? `${first} \u00b7 ${plural('attn.more_notices', more, undefined, lng)}` : /\.$/.test(first) ? first : `${first}.`), band: list[0].prio === 1, more };   // a number never parts from its noun
}

// "Alles zu." at night: at least one lock or opening exists, every one is proven closed (unknown counts as not closed)
function nightAllClosed(plan, hass) {
  const states = (hass && hass.states) || {};
  const ents = (plan && plan.entities) || {};
  let seen = 0;
  for (const id of Object.keys(ents)) {
    const kind = ents[id].kind, st = states[id];
    if (kind !== 'lock' && kind !== 'gate' && kind !== 'contact') continue;
    if (!st) continue;
    seen++;
    const closed = kind === 'lock' ? 'locked' : kind === 'gate' ? 'closed' : 'off';
    if (st.state !== closed) return false;
  }
  return seen > 0;
}
