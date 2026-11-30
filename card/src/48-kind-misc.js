// ---------- Misc kinds (contracts 10.1, spec 5): robot, todo, timer, value (number, text, date, counter), choice, press,
// measure, appliance, plant, person, generic. Only KEY_KINDS registrations and private helpers (prefix misc).
// Needs at call time: KEY_KINDS (40-key), entityName, keyFigure, Shared, Sheet, SHEET_NOW, GrafitElement, classify, attr, numOf, esc.
const MISC_UNDO_MS = 3000;      // a completed todo item stays in the list with an undo button
const MISC_PRESSED_MS = 1200;   // a press shows "Pressed" this long
const MISC_TODO = { items: {}, subs: {}, undo: {}, kctx: null };
// shortcut: the todo key shows its items from the next render after the subscription answers, upgrade with a render request from the element
// shortcut: Enter in the add field does not submit (the owner's key handler only clicks buttons), upgrade with a submit handler on the element

const miscNum = (kctx, v) => (kctx.fmt && typeof kctx.fmt.num === 'function' ? kctx.fmt.num(v) : String(v));
const miscPct = (kctx, v) => (kctx.fmt && typeof kctx.fmt.pct === 'function' ? kctx.fmt.pct(v) : `${miscNum(kctx, v)} %`);
const miscFormatted = kctx => !!kctx.hass && typeof kctx.hass.formatEntityState === 'function';
// the formatter of Home Assistant wins for a state word; else the own word of the key, else the raw state (base.state)
const miscWord = (kctx, base, key) => (miscFormatted(kctx) ? base.state : kctx.t(key) || base.state);
// a model for a key without a state is only the base (the generic part already says Offline)
const miscModel = fn => (kctx, base, cls, st) => (st ? fn(kctx, base, cls, st) : {});
const miscTitle = (kctx, id) => entityName(kctx.hass, id, null, null);

// the service of a word row option: the action `misc-call` reads it back, the entity travels as data-e
const miscCall = (service, data) => JSON.stringify({ s: service, d: data || {} });
const miscOpt = (text, service, data, on = false) => ({ value: miscCall(service, data), text, on });
const miscWords = (id, label, options) => ({ id, label, options, action: 'misc-call' });

// "H:MM:SS" to seconds, null when it is not that
function miscSecs(s) {
  const p = String(s == null ? '' : s).split(':').map(Number);
  return p.length === 3 && p.every(Number.isFinite) ? p[0] * 3600 + p[1] * 60 + p[2] : null;
}

// a sheet of rows plus the more-info line; extras: rails, words, html
// (an unavailable entity gets the one clear state line instead, no rows and no controls)
const miscSheet = (kctx, id, rows, extra) => (kindIsDown(kctx.hass.states[id]) ? kindDownSheet(kctx, id, miscTitle(kctx, id), kctx.hass.states[id])
  : { id, title: miscTitle(kctx, id), rows, ...extra, moreInfo: id });
const miscStateRow = (kctx, id, label) => ({ fig: entityState(kctx.hass, id, kctx), text: label });

// ----- robot -----
KEY_KINDS.robot = {
  model: miscModel((kctx, base, cls, st) => {
    const bat = numOf(attr(st, 'battery_level')), room = attr(st, 'current_room') || attr(st, 'room');
    const parts = [miscWord(kctx, base, `kind.robot.${st.state}`), bat != null && miscPct(kctx, bat), typeof room === 'string' && room];
    return { state: parts.filter(Boolean).join(' · ') };
  }),
  sheet(kctx, id, cls, st) {
    const tt = kctx.t, dom = cls.domain, running = st.state === 'cleaning' || st.state === 'mowing', c = cls.caps;
    const bat = numOf(attr(st, 'battery_level'));
    const cmds = [];
    if (running) { if (c.pause) cmds.push(miscOpt(tt('kind.robot.pause'), `${dom}.pause`)); }
    else cmds.push(miscOpt(tt('kind.robot.start'), `${dom}.${dom === 'vacuum' ? 'start' : 'start_mowing'}`));
    if (dom === 'vacuum' && c.returnHome) cmds.push(miscOpt(tt('kind.robot.return'), 'vacuum.return_to_base'));
    if (dom === 'lawn_mower' && c.returnHome) cmds.push(miscOpt(tt('kind.robot.return'), 'lawn_mower.dock'));
    if (dom === 'vacuum' && c.locate) cmds.push(miscOpt(tt('kind.robot.locate'), 'vacuum.locate'));
    const speeds = c.fanSpeed && Array.isArray(attr(st, 'fan_speed_list')) ? attr(st, 'fan_speed_list') : [];
    const words = [miscWords(id, tt('kind.robot.commands'), cmds)];
    if (speeds.length) words.push(miscWords(id, tt('kind.robot.fan_speed'), speeds.map(s => miscOpt(String(s), 'vacuum.set_fan_speed', { fan_speed: s }, s === attr(st, 'fan_speed')))));
    return miscSheet(kctx, id, [miscStateRow(kctx, id, tt('kind.generic.state')), ...(bat != null ? [{ fig: miscPct(kctx, bat), text: tt('kind.robot.battery') }] : [])], { words });
  },
};

// ----- todo -----
const miscTodoOpen = st => numOf(st && st.state) || 0;

KEY_KINDS.todo = {
  model: miscModel((kctx, base, cls, st) => {
    const n = miscTodoOpen(st);
    if (!n) return { state: kctx.t('kind.todo.empty'), led: null };
    const id = st.entity_id;
    miscTodoWatch(kctx, id);
    const first = (MISC_TODO.items[id] || []).filter(i => i.status === 'needs_action').slice(0, 2).map(i => i.summary).filter(Boolean);
    return { state: [kctx.plural('kind.todo.open', n), ...(first.length ? [first.join(', ')] : [])].join(' · '), led: null };
  }),
  sheet(kctx, id, cls, st) {
    miscTodoWatch(kctx, id);
    const tt = kctx.t, now = Date.now(), c = cls.caps;
    const items = (MISC_TODO.items[id] || []).filter(i => i.status === 'needs_action' || (i.status === 'completed' && (MISC_TODO.undo[`${id}|${i.uid}`] || 0) > now));
    const li = i => {
      const done = i.status === 'completed', text = esc(i.summary);
      if (!c.todoUpdate) return `<li>${text}</li>`;
      return `<li class="${done ? 'done' : ''}"><button type="button" class="word${done ? ' on' : ''}" data-a="misc-todo" data-p="${esc(i.uid)}" data-e="${esc(id)}" ` +
        `data-s="${done ? 'needs_action' : 'completed'}">${text}${done ? ` · ${esc(tt('kind.todo.undo'))}` : ''}</button></li>`;
    };
    const add = c.todoAdd ? `<div class="misc-add"><input type="text" aria-label="${esc(tt('kind.todo.add_label'))}" placeholder="${esc(tt('kind.todo.add_label'))}">` +
      `<button type="button" class="word" data-a="misc-todo-add" data-e="${esc(id)}">${esc(tt('kind.todo.add'))}</button></div>` : '';
    return miscSheet(kctx, id, [], { html: `<ul class="misc-todo">${items.map(li).join('')}</ul>${add}` });
  },
};

// one subscription per list for the page lifetime, the latest context is kept to rebuild the open sheet
function miscTodoWatch(kctx, id) {
  MISC_TODO.kctx = kctx;
  if (MISC_TODO.subs[id] || typeof Shared === 'undefined') return;
  MISC_TODO.subs[id] = true;
  Shared.todo(kctx.hass, id, items => { MISC_TODO.items[id] = Array.isArray(items) ? items : []; miscRefresh(id); });
}

function miscRefresh(id) {
  const k = MISC_TODO.kctx, hass = k && k.hass, st = hass && hass.states[id];
  if (!st || !Sheet.isOpen() || !SHEET_NOW.model || SHEET_NOW.model.id !== id) return;
  const cls = classify(id, hass.entities && hass.entities[id], st);
  if (cls) Sheet.update(SHEET_NOW.owner, KEY_KINDS[cls.kind].sheet(k, id, cls, st));
}

// ----- timer -----
function miscTimerLeft(kctx, st) {
  if (st.state === 'active') {
    const end = Date.parse(attr(st, 'finishes_at'));
    if (Number.isFinite(end)) return Math.max(0, Math.round((end - kctx.now.getTime()) / 1000));
  }
  return miscSecs(attr(st, st.state === 'idle' ? 'duration' : 'remaining'));
}
const miscTimerText = (kctx, secs) => (secs == null ? '' : secs < 60 ? kctx.t('kind.timer.under_min') : kctx.t('kind.timer.min', { n: miscNum(kctx, Math.ceil(secs / 60)) }));

KEY_KINDS.timer = {
  model: miscModel((kctx, base, cls, st) => {
    const left = miscTimerText(kctx, miscTimerLeft(kctx, st));
    if (st.state === 'active') return { state: left || kctx.t('kind.timer.active'), on: true };
    if (st.state === 'paused') return { state: [kctx.t('kind.timer.paused'), left].filter(Boolean).join(' · '), on: false };
    return { state: kctx.t('kind.timer.idle'), on: false };
  }),
  sheet(kctx, id, cls, st) {
    const tt = kctx.t, words = [], dur = miscTimerText(kctx, miscSecs(attr(st, 'duration')));
    if (st.state === 'active') words.push(miscOpt(tt('kind.timer.add_minute'), `${cls.domain}.change`, { duration: '00:01:00' }));
    if (st.state !== 'idle') words.push(miscOpt(tt('common.cancel'), `${cls.domain}.cancel`));
    return miscSheet(kctx, id, [{ fig: miscTimerText(kctx, miscTimerLeft(kctx, st)) || '', text: tt(`kind.timer.${st.state}`) }, ...(dur ? [{ fig: dur, text: tt('kind.timer.duration') }] : [])],
      words.length ? { words: [miscWords(id, miscTitle(kctx, id), words)] } : {});
  },
};

// ----- value: number, input_number, text, date and time entities, counter -----
// [service, field, input type] of the box that sets a value; null where the key only reads (shortcut: datetime entities carry a UTC ISO string, upgrade with a local conversion)
function miscSetSpec(domain, st) {
  if (domain === 'number' || domain === 'input_number') return ['set_value', 'value', 'number'];
  if (domain === 'input_text' || domain === 'text') return ['set_value', 'value', 'text'];
  if (domain === 'time') return ['set_value', 'time', 'time'];
  if (domain === 'date') return ['set_value', 'date', 'date'];
  if (domain === 'input_datetime') {
    const d = attr(st, 'has_date') !== false, tm = attr(st, 'has_time') !== false;
    return d && tm ? ['set_datetime', 'datetime', 'datetime-local'] : d ? ['set_datetime', 'date', 'date'] : ['set_datetime', 'time', 'time'];
  }
  return null;
}
// the browser input value from the state, and the service value from the input
const miscToInput = (type, s) => (type === 'datetime-local' ? String(s).replace(' ', 'T').slice(0, 16) : type === 'time' ? String(s).slice(0, 5) : String(s));
function miscFromInput(type, v) {
  if (type === 'datetime-local') return v.length === 16 ? `${v.replace('T', ' ')}:00` : v.replace('T', ' ');
  if (type === 'time') return v.length === 5 ? `${v}:00` : v;
  return type === 'number' ? Number(v) : v;
}

KEY_KINDS.value = {
  model: miscModel((kctx, base, cls, st) => {
    const out = { led: null };
    // shortcut: ISO text without the locale's order when HA has no formatter, upgrade when fmt gains a date-only formatter
    if (!miscFormatted(kctx) && ['input_datetime', 'time', 'date'].includes(cls.domain) && /^\d/.test(st.state)) out.state = cls.domain === 'date' ? st.state : miscToInput(cls.domain === 'time' ? 'time' : 'datetime-local', st.state).replace('T', ' ');
    return out;
  }),
  sheet(kctx, id, cls, st) {
    const tt = kctx.t;
    if (cls.domain === 'counter') {
      return miscSheet(kctx, id, [{ fig: miscNum(kctx, numOf(st.state) ?? 0), text: tt('kind.counter.count') }],
        { words: [miscWords(id, miscTitle(kctx, id), [miscOpt(tt('kind.counter.minus'), 'counter.decrement'), miscOpt(tt('kind.counter.plus'), 'counter.increment'), miscOpt(tt('kind.counter.reset'), 'counter.reset')])] });
    }
    const spec = miscSetSpec(cls.domain, st), title = miscTitle(kctx, id);
    if (!spec) return miscSheet(kctx, id, [miscStateRow(kctx, id, tt('kind.generic.state'))], {});
    const min = numOf(attr(st, 'min')), max = numOf(attr(st, 'max')), step = numOf(attr(st, 'step')) || 1, v = numOf(st.state);
    if (spec[2] === 'number' && attr(st, 'mode') === 'slider' && min != null && max != null && v != null) {
      return miscSheet(kctx, id, [], { rails: [{ id, attr: 'value', min, max, step, value: v, text: keyFigure(st, kctx), label: title,
        call: { domain: cls.domain, service: 'set_value', field: 'value' } }] });
    }
    const range = spec[2] === 'number' ? `${min != null ? ` min="${esc(min)}"` : ''}${max != null ? ` max="${esc(max)}"` : ''} step="${esc(step)}"` : '';
    const cur = st.state === 'unknown' || st.state === 'unavailable' ? '' : miscToInput(spec[2], st.state);
    return miscSheet(kctx, id, [], { html: `<div class="misc-add"><input type="${spec[2]}" value="${esc(cur)}"${range} aria-label="${esc(title)}">` +
      `<button type="button" class="word" data-a="misc-set" data-e="${esc(id)}">${esc(tt('kind.value.set'))}</button></div>` });
  },
};

// ----- choice -----
KEY_KINDS.choice = {
  model: miscModel(() => ({ led: null })),
  sheet(kctx, id, cls, st) {
    const opts = Array.isArray(attr(st, 'options')) ? attr(st, 'options') : [];
    return miscSheet(kctx, id, [], { words: [miscWords(id, miscTitle(kctx, id), opts.map(o => miscOpt(String(o), `${cls.domain}.select_option`, { option: o }, o === st.state)))] });
  },
};

// ----- scene and script: a script says "Running" while it runs, a scene and an idle script have no state word -----
KEY_KINDS.scene = {
  model: miscModel((kctx, base, cls, st) => ({ state: cls.domain === 'script' && st.state === 'on' ? kctx.t('state.running') : '', unknown: false })),
  // the members of a scene: a leading glyph, the full name (it wraps, never cut) and what the member is set to in words
  sheet(kctx, id, cls, st) {
    const members = (Array.isArray(attr(st, 'entity_id')) ? attr(st, 'entity_id') : []).filter(m => kctx.hass.states[m]);
    const rows = members.map(m => { const k = keyModel(kctx, m); return { fig: miscMemberWord(kctx, m, k), text: k.name, glyph: sheetKeyIcon(k), at: miscWhere(kctx, m) }; });
    // equal names are told apart by the area, else the device ("Shutter · Office"), as HA does
    const same = rows.map(r => rows.filter(o => o.text === r.text).length > 1);
    rows.forEach((r, i) => { if (r.at && same[i]) r.text = `${r.text} · ${r.at}`; delete r.at; });
    // the primary key above the member rows: a scene is activated, a script is run
    const run = cls.domain === 'script';
    // shortcut: the caption is the entity name and the key is filled through `on` (no pressed state, so `actions` drops aria-pressed), upgrade with a primary flag on word rows
    // the caption would repeat the sheet title, so it stays out of sight (the group keeps it as its accessible name)
    const lead = [{ ...miscWords(id, miscTitle(kctx, id), [miscOpt(kctx.t(run ? 'kind.scene.run' : 'kind.scene.activate'), `${cls.domain}.turn_on`, null, true)]), actions: true, hideLabel: true }];
    // a scene's HA state is its last activation time; anything else (unknown, a script's on/off) says nothing
    const last = cls.domain === 'scene' ? miscLast(kctx, st.state) : '';
    return miscSheet(kctx, id, rows, { lead, cap: last, rowsHead: rows.length ? kctx.t('kind.scene.sets') : '' });
  },
};

// "Last activated 5 min ago" for an ISO time; from 7 days on the date ("Last activated on March 3, 2024", the year only
// when it is not this one); '' when the time does not parse
function miscLast(kctx, iso) {
  const then = Date.parse(iso), now = kctx.now ? +kctx.now : Date.now();
  if (!Number.isFinite(then)) return '';
  const min = Math.max(0, Math.floor((now - then) / 60000)), tt = kctx.t;
  if (min >= 7 * 1440) {
    const year = new Date(then).getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' };
    return tt('kind.scene.last_on', { date: new Date(then).toLocaleDateString(kctx.lng, { day: 'numeric', month: 'long', ...year }) });
  }
  const ago = min < 1 ? tt('kind.scene.ago_now') : min < 60 ? tt('kind.scene.ago_min', { n: min }) : min < 1440 ? tt('kind.scene.ago_hour', { n: Math.floor(min / 60) })
    : min < 2880 ? tt('kind.scene.ago_yesterday') : tt('kind.scene.ago_day', { n: Math.floor(min / 1440) });
  return tt('kind.scene.last', { ago });
}

// where an entity lives: its area name from the plan, else its device name; '' when neither is known
function miscWhere(kctx, id) {
  const pe = kctx.plan && kctx.plan.entities && kctx.plan.entities[id], room = pe && pe.area_id && kctx.plan.rooms && kctx.plan.rooms[pe.area_id];
  if (room && room.name) return String(room.name);
  const reg = kctx.hass.entities && kctx.hass.entities[id], dev = reg && reg.device_id && kctx.hass.devices && kctx.hass.devices[reg.device_id];
  return dev ? String(dev.name_by_user || dev.name || '') : '';
}

// a member in words: a cover 100 % "Open", 0 % "Closed", else "At 50 %"; a light "On, 80 %"; anything else its state word
function miscMemberWord(kctx, id, k) {
  const st = kctx.hass.states[id], dom = id.split('.')[0];
  if (dom === 'cover') {
    const pos = numOf(attr(st, 'current_position'));
    if (pos != null) return pos >= 100 ? kctx.t('kind.scene.open') : pos <= 0 ? kctx.t('kind.scene.closed') : kctx.t('kind.scene.at', { n: miscNum(kctx, Math.round(pos)) });
  }
  if (dom === 'light' && st.state === 'on') {
    const b = numOf(attr(st, 'brightness'));
    if (b != null) return kctx.t('kind.scene.light_on', { n: miscNum(kctx, Math.round(b / 2.55)) });
  }
  return k.state || miscStateRow(kctx, id, '').fig;
}

// ----- press -----
// shortcut: "Pressed" lasts until the next render after 1.2 s (no timer of its own), upgrade when the element schedules a render at the end
KEY_KINDS.press = {
  model: miscModel((kctx, base, cls, st) => {
    const ago = kctx.now.getTime() - Date.parse(st.state);
    return { state: ago >= -2000 && ago < MISC_PRESSED_MS ? kctx.t('state.pressed') : kctx.t('kind.press.ready'), unknown: false, led: null };
  }),
  sheet: (kctx, id, cls, st) => miscSheet(kctx, id, [], { words: [miscWords(id, miscTitle(kctx, id), [miscOpt(kctx.t('kind.press.ready'), `${cls.domain}.press`)])] }),
};

// ----- readings: measure, appliance, plant, person, generic -----
const miscReading = { sheet: (kctx, id) => miscSheet(kctx, id, [miscStateRow(kctx, id, kctx.t('kind.generic.state'))], {}) };
KEY_KINDS.measure = { ...miscReading, model: miscModel(() => ({ led: null })) };
KEY_KINDS.generic = { ...miscReading, model: miscModel(() => ({ led: null })) };

KEY_KINDS.appliance = {
  ...miscReading,
  model: miscModel((kctx, base, cls, st) => ({ state: kctx.t(st.state === 'on' ? 'state.running' : 'state.off'), on: st.state === 'on', led: null })),
};

const MISC_PLANT = [['moisture', '%'], ['temperature', '°C'], ['conductivity', ' µS/cm'], ['brightness', ' lx'], ['battery', '%']];
KEY_KINDS.plant = {
  model: miscModel((kctx, base, cls, st) => {
    const thirsty = st.state === 'problem' && /moisture/i.test(String(attr(st, 'problem')));
    return { state: kctx.t(st.state === 'problem' ? (thirsty ? 'kind.plant.thirsty' : 'kind.plant.problem') : 'kind.plant.good'), on: false, led: null };
  }),
  sheet(kctx, id, cls, st) {
    const rows = MISC_PLANT.filter(([k]) => numOf(attr(st, k)) != null).map(([k, u]) => ({ fig: `${miscNum(kctx, numOf(attr(st, k)))}${u}`, text: kctx.t(`kind.plant.${k}`) }));
    return miscSheet(kctx, id, [miscStateRow(kctx, id, kctx.t('kind.generic.state')), ...rows], {});
  },
};

// the avatar is a ready svg: the picture when there is one (local path or https), else a ring with the initial
function miscAvatar(name, pic) {
  if (typeof pic === 'string' && /^(\/|https?:)/.test(pic)) {
    return `<svg viewBox="0 0 24 24" style="border-radius:50%"><image href="${esc(pic)}" width="24" height="24" preserveAspectRatio="xMidYMid slice"/></svg>`;
  }
  const initial = String(name || '?').trim().charAt(0).toUpperCase() || '?';
  return `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><text x="12" y="16.5" text-anchor="middle" font-size="12" fill="currentColor" stroke="none">${esc(initial)}</text></svg>`;
}

KEY_KINDS.person = {
  ...miscReading,
  model: miscModel((kctx, base, cls, st) => {
    let state = base.state;
    if (!miscFormatted(kctx)) {
      const zone = kctx.hass.states[`zone.${st.state}`];
      state = st.state === 'home' ? kctx.t('kind.person.home') : st.state === 'not_home' ? kctx.t('kind.person.away') : attr(zone, 'friendly_name') || st.state;
    }
    return { state, on: st.state === 'home', led: null, glyph: miscAvatar(base.name, attr(st, 'entity_picture')) };
  }),
};

// ----- actions of the sheets (word rows, todo list, value box) -----
if (typeof GrafitElement !== 'undefined') {
  const acts = GrafitElement.prototype.actions;
  // a service of the entity's own domain, from a word row option (miscCall)
  acts['misc-call'] = function (p, el) {
    let c;
    try { c = JSON.parse(p); } catch (e) { return; }
    const id = el.dataset.e, [domain, service] = String((c && c.s) || '').split('.');
    if (!id || !domain || !service || domain !== id.split('.')[0]) return;
    this.call(domain, service, { ...(c.d || {}), entity_id: id });
  };
  acts['misc-todo'] = function (p, el) {
    const id = el.dataset.e, status = el.dataset.s, k = `${id}|${p}`;
    if (!id || (status !== 'completed' && status !== 'needs_action')) return;
    if (status === 'completed') { MISC_TODO.undo[k] = Date.now() + MISC_UNDO_MS; this._later(MISC_UNDO_MS, () => miscRefresh(id)); } else delete MISC_TODO.undo[k];
    this.call('todo', 'update_item', { entity_id: id, item: p, status });
  };
  acts['misc-todo-add'] = function (p, el) {
    const input = el.parentElement && el.parentElement.querySelector('input'), text = input && input.value.trim(), id = el.dataset.e;
    if (!id || !text) return;
    input.value = '';
    this.call('todo', 'add_item', { entity_id: id, item: text });
  };
  acts['misc-set'] = function (p, el) {
    const id = el.dataset.e, input = el.parentElement && el.parentElement.querySelector('input'), st = this._hass.states[id];
    const spec = id && miscSetSpec(id.split('.')[0], st);
    if (!spec || !input || input.value === '') return;
    this.call(id.split('.')[0], spec[0], { entity_id: id, [spec[1]]: miscFromInput(spec[2], input.value) });
  };
}
