// ---------- data: calendars, weather, and the facts every view derives from them ----------

function parseEvent(raw, cal) {
  const allDay = !!raw.start.date;
  const start = allDay ? new Date(raw.start.date + 'T00:00:00') : new Date(raw.start.dateTime);
  const end = allDay ? new Date(raw.end.date + 'T00:00:00') : new Date(raw.end.dateTime);
  return { start, end, allDay, title: (raw.summary || '').trim(), sub: (raw.location || raw.description || '').split('\n')[0].trim(),
    desc: raw.description || '', loc: raw.location || '', src: cal.mark, srcName: cal.name, waste: !!cal.waste, holiday: !!cal.holiday };
}

// The events of one calendar, without the home's own address: a waste calendar never shows a place, a place that equals
// or starts with the home name (hass.config.location_name) or with the address most events of the calendar share is dropped.
function parseEvents(raws, cal, hass) {
  const list = raws.map(r => parseEvent(r, cal));
  const key = s => String(s || '').trim().toLowerCase();
  const starts = (k, p) => !!p && k.startsWith(p) && !/\p{L}/u.test(k.charAt(p.length));   // "haus, x" starts with "haus", "hausarzt" does not
  const name = key(hass && hass.config && hass.config.location_name);
  const locs = list.map(e => key(e.loc)).filter(Boolean), count = new Map();
  locs.forEach(k => count.set(k, (count.get(k) || 0) + 1));
  const top = [...count].sort((x, y) => y[1] - x[1])[0], same = top ? locs.filter(k => starts(k, top[0])).length : 0;
  const shared = same >= 2 && same * 2 > locs.length ? top[0] : '';   // shortcut: needs two events in the fetched window, a calendar with one home event shows it until a second appears
  list.forEach(e => {
    const k = key(e.loc);
    if (k && (cal.waste || starts(k, name) || starts(k, shared))) { e.loc = ''; e.sub = (e.desc || '').split('\n')[0].trim(); }
  });
  return list;
}

const Data = {
  async fetchCalendars() {
    const from = dayStart(addDays(new Date(), -1)), to = dayStart(addDays(new Date(), 9)); // a week ahead: an empty agenda shows what comes next
    const q = `?start=${encodeURIComponent(from.toISOString())}&end=${encodeURIComponent(to.toISOString())}`;
    const out = {}, gen = this._gen; // a result of another world (demo switched meanwhile) is dropped
    const cfg = cfgOf(this);
    // the holiday calendar is fetched with the others but never listed (event.holiday, see dayEvents)
    const cals = cfg.calendars.map(c => ({ id: c.id, mark: c.mark, name: this.nameOf(c.id, c.name), waste: c.waste }));
    if (cfg.holidayCal && !cals.some(c => c.id === cfg.holidayCal)) cals.push({ id: cfg.holidayCal, mark: 'outline', name: '', holiday: true });
    await Promise.all(cals.map(async c => {
      try { out[c.id] = parseEvents(await this.hass.callApi('GET', `calendars/${c.id}${q}`), c, this.hass); }
      catch (e) { out[c.id] = (this.cal && this.cal[c.id]) || []; }
    }));
    if (gen !== this._gen) return;
    this.cal = out;
    this.calAt = Date.now();
    this.invalidate();
  },

  subscribeWeather() {
    const wid = cfgOf(this).weather;
    if (!wid || this._wxUnsub || !this.hass.connection) return;
    this.fc = this.fc || { hourly: [], daily: [] };
    const gen = this._gen;
    const sub = type => this.hass.connection.subscribeMessage(m => { if (gen !== this._gen) return; this.fc[type] = m.forecast || []; this.invalidate(); },
      { type: 'weather/subscribe_forecast', entity_id: wid, forecast_type: type });
    this._wxUnsub = Promise.all([sub('hourly'), sub('daily')]).catch(() => { if (gen === this._gen) this._wxUnsub = null; });
  },

  // ----- facts -----
  st(id) { return this.hass.states[id]; },
  sv(id) { const s = this.hass.states[id]; return s ? s.state : undefined; },
  on(id) { return this.sv(id) === 'on'; },
  fnum(id) { const v = parseFloat(this.sv(id)); return Number.isFinite(v) ? v : null; },
  // a configured name, else the entity's friendly_name, else its object id
  nameOf(id, name) { const s = this.st(id); return name || (s && s.attributes && s.attributes.friendly_name) || String(id).split('.')[1]; },

  phase() { return phaseOf(cfgOf(this), this.hass.states, new Date()); },
  targetDay() { const n = new Date(); return n.getHours() < 5 ? dayStart(n) : dayStart(addDays(n, 1)); },

  // the events of one day; the holiday calendar only when asked (work days and the school holiday caption)
  dayEvents(day, withHoliday = false) {
    const a = dayStart(day), b = dayStart(addDays(day, 1));
    return Object.values(this.cal || {}).flat().filter(e => e.start < b && e.end > a && (withHoliday || !e.holiday));
  },
  holidayLike(day) { return this.dayEvents(day, true).some(e => e.allDay && LEX.de.schoolHoliday.test(e.title)); },
  // Monday to Friday, not a holiday calendar entry, not an all-day vacation entry in any calendar
  workDay(day) {
    const wd = day.getDay();
    return wd >= 1 && wd <= 5 && !this.dayEvents(day, true).some(e => e.allDay && (e.holiday || LEX.de.vacation.test(e.title)));
  },

  // Agenda for one day: calendar events, waste bins put out the evening before.
  agenda(day) {
    const a = dayStart(day), b = dayStart(addDays(day, 1));
    const out = [];
    for (const e of this.dayEvents(day)) {
      if (e.waste && e.allDay && LEX.de.waste.some(([re]) => re.test(e.title))) continue;
      out.push(e);
    }
    // waste collected tomorrow goes out tonight at 19:00
    const seen = new Set();
    for (const e of this.dayEvents(addDays(day, 1))) {
      if (!e.waste || !e.allDay) continue;
      const w = LEX.de.waste.find(([re]) => re.test(e.title));
      if (!w || seen.has(w[1])) continue;
      seen.add(w[1]);
      const st = new Date(a.getFullYear(), a.getMonth(), a.getDate(), 19, 0);
      out.push({ start: st, end: st, allDay: false, point: true, title: tv(this, w[1]), sub: tv(this, 'agenda.pickup_tomorrow'), src: e.src, srcName: e.srcName });
    }
    return out.filter(e => e.start < b && (e.end > a || e.point)).sort((x, y) => (y.allDay - x.allDay) || (x.start - y.start));
  },

  // ----- weather -----
  hourly(day) { const a = dayStart(day), b = dayStart(addDays(day, 1)); return (this.fc ? this.fc.hourly : []).map(h => ({ ...h, d: new Date(h.datetime) })).filter(h => h.d >= a && h.d < b); },
  daily(day) { return (this.fc ? this.fc.daily : []).find(d => sameDay(new Date(d.datetime), day)); },
  wet: h => (h.precipitation_probability ?? 0) >= 50 || (h.precipitation ?? 0) >= 0.3,
  // the hour now is dry and the next one wet: the start of that hour, so the header can say it before the first drop
  rainSoon(now) {
    const hs = (this.fc ? this.fc.hourly : []).map(h => ({ ...h, d: new Date(h.datetime) }));
    const cur = hs.find(h => h.d <= now && now - h.d < 36e5), next = hs.find(h => h.d > now && h.d - now <= 36e5);
    return cur && next && !this.wet(cur) && this.wet(next) ? next.d : null;
  },
  tempAt(day, hour) {
    const h = this.hourly(day).find(x => x.d.getHours() === hour);
    return h ? h.temperature : null;
  },
  // Sentence for a day; `from` limits it to the rest of today. Returns {text}. The numbers are computed here, the words are the SENT builders of the card language.
  weatherSentence(day, { from = null, tomorrow = false } = {}) {
    const hs = this.hourly(day).filter(h => h.d.getHours() >= 6 && h.d.getHours() <= 21 && (!from || h.d >= from));
    const dd = this.daily(day);
    const hi = dd ? Math.round(dd.temperature) : hs.length ? Math.round(Math.max(...hs.map(h => h.temperature))) : null;
    const early = this.tempAt(day, 7);
    const lo = early != null ? Math.round(early) : dd && dd.templow != null ? Math.round(dd.templow) : null;
    const rain = hs.find(h => this.wet(h));
    const ahead = !!rain && (!from || rain.d > from);
    return { text: bindNum(SENT[viewLng(this)].weather({ tomorrow, fromNow: !!from, rainHour: ahead ? rain.d.getHours() : null, rainNow: !!rain && !ahead, hi, lo, empty: !hs.length && hi == null }).replace(/(^|[\s(])(-\d+)/g, (_, pre, n) => pre + numText(n))) };   // the builders print the integers; a negative one gets the true minus
  },
  nowTemp() { const w = this.st(cfgOf(this).weather); return w && w.attributes.temperature != null ? Math.round(w.attributes.temperature) : null; },
  // median of the configured outside sensors, so one sensor in the sun or offline does not move it; the weather entity
  // only when none reports
  outTemp() {
    const v = cfgOf(this).tempOut.map(id => this.fnum(id)).filter(x => x != null).sort((a, b) => a - b);
    if (v.length) return v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
    const w = this.st(cfgOf(this).weather);
    return w && w.attributes.temperature != null ? w.attributes.temperature : null;
  },

  // ----- alarm for the target day -----
  wake(day) {
    const cfg = cfgOf(this), s = cfg.alarm && this.sv(cfg.alarm);
    if (s && !['unknown', 'unavailable', ''].includes(s)) {
      const d = new Date(s);
      if (!isNaN(d) && sameDay(d, day)) return { t: d, src: 'alarm' };
    }
    const w = cfg.wakeTime;
    if (w && this.workDay(day)) {
      const m = w.hm ? [0, ...w.hm] : String(this.sv(w.entity)).match(/^(\d{1,2}):(\d{2})/);
      if (m) return { t: new Date(day.getFullYear(), day.getMonth(), day.getDate(), +m[1], +m[2]), src: 'wecker' };
    }
    return null;
  },
};
