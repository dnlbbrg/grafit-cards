// ---------- demo mode: a synthetic household behind the same five data paths the card reads ----------
// The card keeps the real hass in `_real` and is handed the world's hass
// instead; nothing the card does in demo reaches Home Assistant. Everything below is invented: the persona is Anna,
// Jonas, Mia and Ben in Sankt Peter-Ording (no street, no real person).

const DEMO_POS = { lat: 54.30, lon: 8.64 }; // Sankt Peter-Ording, town centre
const DEMO_CAL = { ben: 'calendar.demo_ben', familie: 'calendar.demo_familie', haus: 'calendar.demo_haus', feiertage: 'calendar.demo_feiertage' };

// Which demo switch is on: cfg.demo (true or a household id), the URL (?grafit-demo[=<id>], ?grafit-demo-user=<user>)
// or localStorage grafit_demo; any one of them is enough. `true` and an empty value mean the household `flat`.
// Returns null (off) or { variant, house, user }; variant is 'plain' for flat as admin, else 'house/user'.
// `real` is the real hass, not read any more (no helper entities).
function demoSwitch(real, cfg) {
  let on = !!(cfg && cfg.demo), house = cfg && typeof cfg.demo === 'string' ? cfg.demo : '', user = '';
  try {
    const q = new URLSearchParams(location.search);
    if (q.has('grafit-demo')) { on = true; house = q.get('grafit-demo') || house; }
    user = q.get('grafit-demo-user') || '';
  } catch (e) { /* no location */ }
  try { if (localStorage.getItem('grafit_demo')) on = true; } catch (e) { /* no storage */ }
  if (!on) return null;
  house = house || 'flat';
  if (!HOUSE_USERS.includes(user)) user = 'admin';
  return { variant: house === 'flat' && user === 'admin' ? 'plain' : `${house}/${user}`, house, user };
}

// small deterministic noise in [-1, 1] per minute and channel, so numbers live without a random source
const demoNoise = (minute, k) => { const x = Math.sin(minute * 12.9898 + k * 78.233) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
const demoLerp = (pts, x) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
  return pts[pts.length - 1][1];
};
const demoAt = (day, h, m = 0) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);

// ---------- weather: coastal, windy, a rain spell this afternoon (or tomorrow once today's is over) ----------
const DEMO_MONTH_T = [2.5, 3, 5.5, 9, 13, 16, 18, 18, 15, 11, 6.5, 3.5]; // mean temperature per month on the North Sea coast
const DEMO_RAIN_MM = [0.4, 1.2, 2.0, 1.4, 0.6]; // mm per hour from 14:00

// the hours [from, to] it rains on a day, null when dry; `rd` is the day of the spell relative to today
function demoRainWindow(dayIdx, rd) {
  if (dayIdx === rd) return [14, 18];
  if (dayIdx >= rd + 2 && demoNoise(dayIdx, 5) > 0.3) return [9, 13];
  return null;
}

// one hourly forecast entry; `now` is the real clock, `t` the full hour asked for
function demoHourly(t, now) {
  const dayIdx = Math.round((dayStart(t) - dayStart(now)) / 864e5), rd = now.getHours() >= 18 ? 1 : 0;
  const h = t.getHours(), dn = Math.floor(t.getTime() / 864e5), hn = Math.floor(t.getTime() / 36e5);
  const mean = DEMO_MONTH_T[t.getMonth()] + 1.2 * demoNoise(dn, 1);
  const sun = sunTimes(dayStart(t), DEMO_POS.lat, DEMO_POS.lon), x = sun ? (hours(t) - hours(sun.rise)) / (hours(sun.set) - hours(sun.rise)) : 0.5;
  const day = x > 0 && x < 1;
  const rain = demoRainWindow(dayIdx, rd), inRain = !!rain && h >= rain[0] && h <= rain[1];
  const mm = inRain ? (DEMO_RAIN_MM[h - rain[0]] ?? 0.4) : 0;
  const edge = !!rain && (h === rain[0] - 1 || h === rain[1] + 1);
  const wind = clamp(Math.round(25 + 12 * (0.5 + 0.5 * Math.sin(2 * Math.PI * (h - 11) / 24)) + (inRain ? 6 : 0) + 3 * demoNoise(hn, 2)), 25, 45);
  const gust = clamp(Math.round(wind * 1.35 + (inRain ? 8 : 0) + 3 * demoNoise(hn, 3)), wind + 8, 60);
  const cloudy = demoNoise(hn, 4) > 0.2;
  const condition = inRain ? (mm >= 2 ? 'pouring' : 'rainy') : day ? (cloudy ? 'partlycloudy' : 'sunny') : (cloudy ? 'cloudy' : 'clear-night');
  return {
    datetime: t.toISOString(), condition,
    temperature: Math.round((mean + 2.6 * Math.sin(2 * Math.PI * (h - 9) / 24) - (inRain ? 0.8 : 0)) * 10) / 10,
    precipitation: mm, precipitation_probability: inRain ? 90 : edge ? 40 : Math.round(8 + 6 * (1 + demoNoise(hn, 6))),
    wind_speed: wind, wind_gust_speed: gust, wind_bearing: Math.round(250 + 15 * demoNoise(hn, 7)),
    humidity: Math.round(clamp(76 - 9 * Math.sin(2 * Math.PI * (h - 9) / 24) + (inRain ? 12 : 0), 40, 98)),
    pressure: Math.round((1012 - Math.max(0, (t - now) / 36e5) * 0.5) * 10) / 10,
    uv_index: day ? Math.round(2.5 * Math.sin(Math.PI * x) * (inRain ? 0.3 : 1) * 2) / 2 : 0,
  };
}

function demoForecast(now) {
  const h0 = new Date(now); h0.setMinutes(0, 0, 0);
  const hourly = Array.from({ length: 48 }, (_, i) => demoHourly(new Date(h0.getTime() + i * 36e5), now));
  const today = dayStart(now), rd = now.getHours() >= 18 ? 1 : 0;
  const daily = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(today, i), hs = Array.from({ length: 24 }, (_, k) => demoHourly(demoAt(day, k), now));
    const t = hs.map(x => x.temperature), mm = hs.reduce((a, x) => a + x.precipitation, 0), wet = demoRainWindow(i, rd);
    return { datetime: day.toISOString(), condition: wet ? 'rainy' : i % 3 === 1 ? 'sunny' : 'partlycloudy', temperature: Math.round(Math.max(...t)), templow: Math.round(Math.min(...t)),
      precipitation: Math.round(mm * 10) / 10, precipitation_probability: wet ? 80 : 10 + Math.round(10 * (1 + demoNoise(i, 8))),
      wind_speed: Math.max(...hs.map(x => x.wind_speed)), wind_gust_speed: Math.max(...hs.map(x => x.wind_gust_speed)), wind_bearing: 250 };
  });
  return { hourly, daily };
}

// sun.sun for the world's position: the next rising and setting after `now`
function demoSun(now) {
  const ev = [];
  for (let k = -1; k <= 2; k++) { const s = sunTimes(addDays(dayStart(now), k), DEMO_POS.lat, DEMO_POS.lon); if (s) ev.push(['r', s.rise], ['s', s.set]); }
  const nextR = ev.find(([k, d]) => k === 'r' && d > now)[1], nextS = ev.find(([k, d]) => k === 's' && d > now)[1];
  return { state: nextR < nextS ? 'below_horizon' : 'above_horizon', attributes: { next_rising: nextR.toISOString(), next_setting: nextS.toISOString(), elevation: 0 } };
}

// two DWD warnings in the world's warning sensors; the one for the rain spell moves with it
function demoWarnings(now) {
  const rd = now.getHours() >= 18 ? 1 : 0, d0 = dayStart(now);
  // fixed clock times, never `now` plus an offset: start and end are part of the warning's id, a moving start made
  // a new warning every second, and the hint row and the bar on the curve slid out and in again each time
  const w0 = demoAt(now.getHours() >= 6 ? d0 : addDays(d0, -1), 6);
  const wind = { name: 'WINDBÖEN', level: 1, start: w0, end: new Date(w0.getTime() + 24 * 36e5), main: { Böen: '55-65 [km/h]', Windrichtung: 'West' },
    head: 'Amtliche WARNUNG vor WINDBÖEN', desc: 'Es treten Windböen mit Geschwindigkeiten um 60 km/h (17 m/s, 33 kn, Bft 7) aus westlichen Richtungen auf. Gebiet: Kreis Nordfriesland.',
    todo: 'Hinweis auf:\n · Einzelne Windböen\n\nHandlungsempfehlungen:\n · Lose Gegenstände draußen sichern.' };
  const rain = { name: 'STARKREGEN', level: 2, start: demoAt(addDays(d0, rd), 14), end: demoAt(addDays(d0, rd), 19), main: { Niederschlag: '15-25 [l/m²]' },
    head: 'Amtliche WARNUNG vor STARKREGEN', desc: 'Es tritt Starkregen auf. Niederschlagsmengen um 20 l/m² in 6 Stunden. Gebiet: Kreis Nordfriesland.',
    todo: 'Hinweis auf:\n · Starkregen\n\nHandlungsempfehlungen:\n · Keller und tief liegende Bereiche im Blick behalten.' };
  const attrs = ws => {
    const a = { warning_count: ws.length };
    ws.forEach((w, i) => {
      const n = i + 1;
      Object.assign(a, { [`warning_${n}_name`]: w.name, [`warning_${n}_level`]: w.level, [`warning_${n}_start`]: w.start.toISOString(), [`warning_${n}_end`]: w.end.toISOString(),
        [`warning_${n}_headline`]: w.head, [`warning_${n}_description`]: w.desc, [`warning_${n}_instruction`]: w.todo, [`warning_${n}_parameters`]: w.main });
    });
    return a;
  };
  return { cur: { state: '2', attributes: attrs([wind, rain]) }, pre: { state: '0', attributes: { warning_count: 0 } } };
}

// ---------- energy: a sunny day, PV as a bell between sunrise and sunset, batteries, grid as the balance ----------
const DEMO_PEAK_W = 7000;
const DEMO_SPLIT = [0.7, 0.2, 0.1]; // Dach, Balkon, Zaun
const DEMO_BATT_KWH = [9.8, 12.6, 5.04];
const DEMO_BATT_OFF = [2.5, -1.5, -3]; // each battery sits a little off the total
const demoBump = (h, c, w, a) => a * Math.exp(-(((h - c) / w) ** 2));

// everything electrical at one moment (W, evcc signs: grid + import, battery + discharging)
function demoEnergyAt(t) {
  const s = sunTimes(dayStart(t), DEMO_POS.lat, DEMO_POS.lon), h = hours(t), r = hours(s.rise), z = hours(s.set), L = z - r, m = Math.floor(t.getTime() / 6e4);
  const x = (h - r) / L;
  const wob = 0.94 + 0.06 * Math.sin(h * 1.7);
  const pv = x > 0 && x < 1 ? DEMO_PEAK_W * Math.pow(Math.sin(Math.PI * x), 1.25) * wob * (1 + 0.015 * demoNoise(m, 1)) : 0;
  const parts = DEMO_SPLIT.map(f => pv * f);
  const home = Math.max(400, 480 + 90 * Math.sin(h * 0.7 + 1) + demoBump(h, 7.25, 0.5, 600) + demoBump(h, 12.5, 0.4, 450) + demoBump(h, 18.5, 0.6, 800) + demoBump(h, 20.5, 0.5, 300) + 40 * demoNoise(m, 2));
  // state of charge of the whole stack: slow night discharge, charging until the early afternoon, evening discharge
  const pts = [[0, 82], [r, 68], [r + 0.6 * L, 100], [z, 100], [24, 82]].filter((p, i, a) => i === 0 || p[0] > a[i - 1][0]);
  const soc = h2 => demoLerp(pts, clamp(h2, 0, 24));
  const total = DEMO_BATT_KWH.reduce((a, b) => a + b, 0), kwhPct = total * 10; // W per (% per hour)
  const batt = clamp(-(soc(h + 0.05) - soc(h - 0.05)) / 0.1 * kwhPct + 30 * demoNoise(m, 3), -4000, 2500);
  const grid = home - pv - batt;
  const socs = DEMO_BATT_OFF.map(o => clamp(soc(h) + o, 0, 100));
  const share = DEMO_BATT_KWH.map(k => k / total);
  return { pv, parts, home, batt, battParts: share.map(f => batt * f), grid, soc: soc(h), socs };
}

// ---------- calendars, generated from today ----------
// a raw calendar event as the HA calendar API answers it
const demoTimed = (title, start, end, extra = {}) => ({ summary: title, start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() }, ...extra });
const demoAllDay = (title, day, days = 1, extra = {}) => ({ summary: title, start: { date: isoDay(day) }, end: { date: isoDay(addDays(day, days)) }, ...extra });

function demoCalendars(now) {
  const today = dayStart(now), cal = { [DEMO_CAL.ben]: [], [DEMO_CAL.familie]: [], [DEMO_CAL.haus]: [], [DEMO_CAL.feiertage]: [] };
  const hhmm = (d, h, m = 0) => demoAt(d, h, m);
  for (let i = -1; i <= 9; i++) {
    const d = addDays(today, i), wd = d.getDay();
    if (wd === 1 || wd === 4) cal[DEMO_CAL.familie].push(demoTimed('Fußball Mia', hhmm(d, 17), hhmm(d, 18, 30), { location: 'Sportplatz, Dorfstraße', description: 'Training, Trinkflasche mitgeben.' }));
    if (wd === 2 || wd === 5) cal[DEMO_CAL.familie].push(demoAllDay('Anna im Büro', d, 1, { description: 'Mit dem Auto, zurück gegen 17 Uhr.' }));
    if (wd === 3) cal[DEMO_CAL.ben].push(demoTimed('Schwimmkurs', hhmm(d, 15, 30), hhmm(d, 16, 15), { location: 'Schwimmbad, Strandweg', description: 'Badesachen und Handtuch.' }));
  }
  // today: something that is about to start (so the countdown shows), the parents' evening, and one all-day entry
  const soon = new Date(Math.ceil((now.getTime() + 50 * 6e4) / 9e5) * 9e5);
  if (soon < hhmm(today, 21, 30)) cal[DEMO_CAL.familie].push(demoTimed('Paketabholung', soon, new Date(soon.getTime() + 15 * 6e4), { location: 'Packstation, Hafenstraße', description: 'Paket für Mia, Abholschein in der App.' }));
  cal[DEMO_CAL.familie].push(demoTimed('Elternabend', hhmm(today, 19), hhmm(today, 20, 30), { location: 'Grundschule, Kirchenweg', description: 'Klasse 3b, Thema Klassenfahrt.' }));
  cal[DEMO_CAL.familie].push(demoAllDay([2, 5].includes(today.getDay()) ? 'Anna im Büro' : 'Familientag', today, 1, { location: [2, 5].includes(today.getDay()) ? '' : 'Strand', description: [2, 5].includes(today.getDay()) ? '' : 'Spaziergang am Deich.' }));
  // tomorrow
  const tmr = addDays(today, 1);
  cal[DEMO_CAL.familie].push(demoTimed('Zahnarzt', hhmm(tmr, 8, 15), hhmm(tmr, 9), { location: 'Zahnarztpraxis, Dorfstraße', description: 'Kontrolle für Ben.' }));
  cal[DEMO_CAL.familie].push(demoTimed('Wocheneinkauf', hhmm(tmr, 10, 30), hhmm(tmr, 11, 30), { location: 'Supermarkt, Am Markt', description: 'Einkaufszettel liegt in der Küche.' }));
  // a holiday in the near future, so the holiday calendar is never empty
  cal[DEMO_CAL.feiertage].push(demoAllDay('Nordseetag', addDays(today, 4), 1));
  // waste reminder (the card turns an all-day "Gelbe Tonne" of a waste calendar into "Gelber Sack raus" at 19:00 the evening before)
  cal[DEMO_CAL.haus].push(demoAllDay('Gelbe Tonne', tmr, 1, { description: 'Abholung am Morgen.' }), demoAllDay('Biotonne', addDays(today, 8), 1, { description: 'Abholung am Morgen.' }));
  return cal;
}

// ---------- album covers: generated SVG data URIs, no image file anywhere ----------
// the hex values of the card's palette tokens (base.css): accent, outline, signal, sun-2, sun-3, graphite
const DEMO_HUES = ['#2A5BD7', '#1D8A56', '#E5531A', '#4FAE78', '#94CDA8', '#4A4A4A'];
// two gradients and one shape per track, deterministic per index, about 700 bytes
function demoCover(i) {
  const k = Math.abs(i | 0), c = n => DEMO_HUES[(k + n) % DEMO_HUES.length];
  const shape = [`<circle cx="70" cy="64" r="34" fill="url(#b)"/>`, `<rect x="34" y="34" width="68" height="68" rx="10" fill="url(#b)"/>`,
    `<path d="M20 100 L70 30 L120 100 Z" fill="url(#b)"/>`][k % 3];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 140"><defs>` +
    `<linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c(0)}"/><stop offset="1" stop-color="${c(2)}"/></linearGradient>` +
    `<linearGradient id="b" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="${c(3)}"/><stop offset="1" stop-color="${c(5)}"/></linearGradient></defs>` +
    `<rect width="140" height="140" fill="url(#a)"/>${shape}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// ---------- the world ----------
const DEMO_TRACKS = [
  { title: 'Küstenlicht', artist: 'Nordlicht Collective', album: 'Salzwiese', dur: 214 },
  { title: 'Gezeiten', artist: 'Hanna Brandt', album: 'Wattenmeer', dur: 187 },
  { title: 'Leuchtfeuer', artist: 'Die Sandbänke', album: 'Nordwärts', dur: 242 },
];
// what the demo stations air, a new song every three minutes. Published the way many players do it: no source, the
// station in media_channel, and one station adds its show after a bullet
const DEMO_RADIO = [
  { title: 'Möwenflug', artist: 'Die Sandbänke' }, { title: 'Ebbe und Flut', artist: 'Hanna Brandt' },
  { title: 'Deichlicht', artist: 'Nordlicht Collective' }, { title: 'Sturmflut', artist: 'Kapelle Westerhever' },
];
const DEMO_SHOW = { Hafenfunk: 'Hafenfunk am Abend' };
// the ids of the demo household (DEMO_CONFIG names the same ones)
const DEMO_LIGHTS = [['light.demo_esstisch', 'Esstisch'], ['light.demo_wohnzimmer', 'Wohnzimmer'], ['light.demo_stehlampe', 'Stehlampe'], ['light.demo_erdgeschoss', 'Erdgeschoss']];
const DEMO_SWITCHES = [['switch.demo_lichterkette', 'Lichterkette']];
const DEMO_COVERS = [['cover.demo_terrasse', 'Terrasse', ''], ['cover.demo_garage', 'Garage', 'garage']];
const DEMO_PLAYER = 'media_player.demo_kueche';
const DEMO_SCRIPTS = { morgen: 'script.demo_guten_morgen', weg: 'script.demo_ich_bin_weg', nacht: 'script.demo_gute_nacht' };
const DEMO_SCENE = 'scene.demo_abend';
const DEMO_NIGHT = 'input_boolean.demo_nacht';
const demoIds = d => [].concat(d && d.entity_id ? d.entity_id : []);

class DemoWorld {
  constructor(variant = 'plain', opts = {}) {
    this.variant = variant;
    this.onChange = opts.onChange || null;
    this.favs = normalizeConfig(DEMO_CONFIG).favorites;
    this.states = {};
    this.sig = {};
    this.real = null;
    this.later = [];     // [{at, fn}] run by tick(): cover stops, timers, light timeouts
    this.subs = [];      // forecast subscribers {type, cb}
    this.fcKey = '';
    this.started = Date.now();
    this.sim = {
      lights: Object.fromEntries(DEMO_LIGHTS.map(([id]) => [id, { on: id === DEMO_LIGHTS[0][0] || id === DEMO_LIGHTS[2][0], bri: id === DEMO_LIGHTS[0][0] ? 153 : 204 }])),
      covers: Object.fromEntries(DEMO_COVERS.map(([id]) => [id, { pos: id === DEMO_COVERS[1][0] ? 0 : 100, from: 0, target: id === DEMO_COVERS[1][0] ? 0 : 100, t0: 0, t1: 0 }])),
      sw: Object.fromEntries(DEMO_SWITCHES.map(([id]) => [id, false])),
      locks: {},
      player: { state: 'playing', source: 'Gute Musik', track: 0, since: this.started - 70e3, vol: 0.24, channel: '', shuffle: false, repeat: 'off' },
      nacht: { on: false, at: 0 }, scripts: {},
    };
    this.api = this.buildHass();
  }

  // ----- the hass the card gets -----
  buildHass() {
    return {
      states: {}, config: { latitude: DEMO_POS.lat, longitude: DEMO_POS.lon, time_zone: 'Europe/Berlin', location_name: 'Zuhause' }, language: 'de',
      callService: (domain, service, data) => this.callService(domain, service, data),
      callApi: (method, path) => this.callApi(method, path),
      callWS: msg => this.callWS(msg),
      connection: { subscribeMessage: (cb, msg) => this.subscribe(cb, msg) },
    };
  }
  get hass() { return this.api; }

  // a state object keeps its identity until state or attributes change, so the card's change test stays cheap
  put(id, state, attributes = {}, lastChanged = null) {
    const s = String(state), sig = `${s}|${JSON.stringify(attributes)}|${lastChanged || ''}`;
    if (this.sig[id] === sig) return;
    const old = this.states[id], iso = new Date().toISOString();
    this.sig[id] = sig;
    this.states[id] = { entity_id: id, state: s, attributes, last_changed: lastChanged || (old && old.state === s ? old.last_changed : iso), last_updated: iso };
    this.dirty = true;
  }

  sync(real, now = new Date()) {
    this.real = real;
    this.refresh(now);
    return this.snapshot();
  }

  // ----- clock -----
  start(onChange) {
    if (onChange) this.onChange = onChange;
    if (this._timer) return;
    this._timer = setInterval(() => this.tick(), 1000);
  }
  stop() { clearInterval(this._timer); this._timer = null; this.onChange = null; }
  tick(now = new Date()) {
    this.dirty = false;
    this.refresh(now);
    if (this.dirty) this.emit();
  }
  snapshot() { this.api = { ...this.api, states: { ...this.states } }; return this.api; }
  emit() { this.snapshot(); if (this.onChange) this.onChange(this.api); }

  // ----- the data paths -----
  async callApi(method, path) {
    const [p, q = ''] = String(path).split('?'), params = new URLSearchParams(q), id = p.replace(/^calendars\//, '');
    const from = new Date(params.get('start')), to = new Date(params.get('end')), now = new Date();
    const evs = demoCalendars(now)[id] || [];
    const bounds = e => [new Date(e.start.date ? `${e.start.date}T00:00:00` : e.start.dateTime), new Date(e.end.date ? `${e.end.date}T00:00:00` : e.end.dateTime)];
    return evs.filter(e => { const [s, en] = bounds(e); return s < to && en > from; });
  }

  async callWS() { return {}; }

  subscribe(cb, msg) {
    const sub = { type: msg && msg.forecast_type === 'daily' ? 'daily' : 'hourly', cb };
    this.subs.push(sub);
    const fc = demoForecast(new Date());
    Promise.resolve().then(() => cb({ forecast: fc[sub.type] }));
    return Promise.resolve(() => { this.subs = this.subs.filter(s => s !== sub); });
  }

  // ----- actions: they change the world and nothing else -----
  // the generic services of a real Home Assistant, on the demo ids
  async callService(domain, service, data = {}) {
    const now = new Date(), ids = demoIds(data), sim = this.sim;
    const flip = (id, mode) => { // 'toggle' | 'turn_on' | 'turn_off' on whatever kind of entity the id is
      const d = id.split('.')[0], l = sim.lights[id];
      if (d === 'light' && l) {
        l.on = mode === 'toggle' ? !l.on : mode === 'turn_on';
        if (l.on && data.brightness_pct != null) l.bri = Math.round(data.brightness_pct * 2.55);
      } else if (d === 'switch' && id in sim.sw) sim.sw[id] = mode === 'toggle' ? !sim.sw[id] : mode === 'turn_on';
      else if (id === DEMO_NIGHT) sim.nacht = { on: mode === 'toggle' ? !sim.nacht.on : mode === 'turn_on', at: now.getTime() };
    };
    if (domain === 'light' || domain === 'switch' || domain === 'homeassistant' || domain === 'input_boolean') {
      for (const id of ids) flip(id, service);
    } else if (domain === 'cover') {
      for (const id of ids) this.moveCover(id, service, now);
    } else if (domain === 'lock') {
      for (const id of ids) sim.locks[id] = service === 'lock';
    } else if (domain === 'media_player') this.media(service, ids, data, now);
    else if (domain === 'script') this.script(service, ids, now);
    else if (domain === 'scene' && service === 'turn_on') this.scene(ids);
    this.refresh(now);
    this.emit();
  }

  moveCover(id, service, now) {
    const c = this.sim.covers[id];
    if (!c) return;
    const pos = this.coverPos(c, now.getTime());
    if (service === 'stop_cover') { c.pos = pos; c.t1 = 0; c.target = pos; return; }
    const target = service === 'open_cover' ? 100 : 0;
    c.pos = pos; c.from = pos; c.target = target; c.t0 = now.getTime();
    c.t1 = pos === target ? 0 : now.getTime() + Math.max(2000, Math.abs(target - pos) / 100 * 5000); // a few seconds, then it stops
  }
  coverPos(c, t) {
    if (!c.t1) return c.pos;
    if (t >= c.t1) { c.pos = c.target; c.t1 = 0; return c.pos; }
    return c.from + (c.target - c.from) * (t - c.t0) / (c.t1 - c.t0);
  }

  media(service, ids, data, now) {
    if (!ids.includes(DEMO_PLAYER)) return;
    const p = this.sim.player, t = now.getTime();
    if (service === 'volume_set') p.vol = clamp(data.volume_level, 0, 1);
    else if (service === 'media_pause') { p.pos = this.trackPos(t); p.state = 'paused'; }
    else if (service === 'media_play') { p.state = 'playing'; p.since = t - (p.pos || 0) * 1000; }
    else if (service === 'media_next_track') { p.track = (p.track + 1) % DEMO_TRACKS.length; p.since = t; p.pos = 0; }
    else if (service === 'media_stop') this.stopMusic();
    else if (service === 'shuffle_set') p.shuffle = !!data.shuffle;
    else if (service === 'repeat_set') p.repeat = data.repeat;
    else if (service === 'select_source') this.play(this.favs.find(f => f.source === data.source) || { name: data.source, source: data.source, kind: 'playlist' }, t);
    else if (service === 'play_media') this.play(this.favs.find(f => f.contentId === data.media_content_id) || this.favs.find(f => f.kind === 'playlist') || this.favs[0], t);
  }
  trackPos(t) { const tr = DEMO_TRACKS[this.sim.player.track]; return ((t - this.sim.player.since) / 1000) % tr.dur; }
  play(f, t) {
    const i = Math.max(0, this.favs.findIndex(x => x.name === f.name));
    this.sim.player = { ...this.sim.player, state: 'playing', source: f.source || f.name, channel: f.kind === 'radio' ? f.name : '', track: i % DEMO_TRACKS.length, since: t, pos: 0 };
  }
  stopMusic() { this.sim.player = { ...this.sim.player, state: 'idle', source: '', channel: '' }; }
  isRadio(source) { return this.favs.some(f => f.kind === 'radio' && (f.source || f.name) === source); }

  // a script runs for a while (state on) and then ends; Gute Nacht is over at once
  script(service, ids, now) {
    const sim = this.sim, t = now.getTime();
    for (const id of ids) {
      if (service === 'turn_off') { delete sim.scripts[id]; continue; }
      if (id === DEMO_SCRIPTS.morgen) {
        sim.scripts[id] = t + 30 * 6e4;
        this.play(this.favs.find(f => f.kind === 'radio') || this.favs[0], t);
        this.moveCover(DEMO_COVERS[0][0], 'open_cover', now);
      } else if (id === DEMO_SCRIPTS.weg) sim.scripts[id] = t + 10 * 6e4;
      else if (id === DEMO_SCRIPTS.nacht) {
        sim.nacht = { on: true, at: t };
        for (const l of Object.values(sim.lights)) l.on = false;
        for (const k of Object.keys(sim.sw)) sim.sw[k] = false;
        for (const [cid] of DEMO_COVERS) this.moveCover(cid, 'close_cover', now);
        this.stopMusic();
      }
    }
  }
  scene(ids) {
    if (!ids.includes(DEMO_SCENE)) return;
    const sim = this.sim;
    sim.sw[DEMO_SWITCHES[0][0]] = true; sim.lights[DEMO_LIGHTS[2][0]].on = true; sim.lights[DEMO_LIGHTS[0][0]].bri = 110;
  }
}

// every entity the card reads, published from the simulation and the real clock
DemoWorld.prototype.refresh = function refresh(now = new Date()) {
  const sim = this.sim, t = now.getTime(), P = (id, s, a, lc) => this.put(id, s, a, lc);
  const m = Math.floor(t / 6e4);
  // due timers, and scripts that ran out
  const due = this.later.filter(x => x.at <= t);
  if (due.length) { this.later = this.later.filter(x => x.at > t); due.forEach(x => x.fn()); }
  for (const [id, end] of Object.entries(sim.scripts)) {
    if (t < end) continue;
    delete sim.scripts[id];
    if (id === DEMO_SCRIPTS.weg) { // the house closes after the lead time
      for (const l of Object.values(sim.lights)) l.on = false;
      for (const k of Object.keys(sim.sw)) sim.sw[k] = false;
      this.moveCover(DEMO_COVERS[1][0], 'close_cover', now);
      this.stopMusic();
    }
  }

  // night flag, the alarm, scripts and the scene
  P(DEMO_NIGHT, sim.nacht.on ? 'on' : 'off', {}, sim.nacht.on ? new Date(sim.nacht.at).toISOString() : null);
  const wake = demoAt(now, 6, 45); if (wake <= now) wake.setDate(wake.getDate() + 1);
  P('sensor.demo_wecker', wake.toISOString(), { device_class: 'timestamp', friendly_name: 'Wecker' });
  for (const id of Object.values(DEMO_SCRIPTS)) P(id, sim.scripts[id] ? 'on' : 'off', sim.scripts[id] ? { last_triggered: new Date(sim.scripts[id] - (id === DEMO_SCRIPTS.weg ? 10 : 30) * 6e4).toISOString() } : {});
  P(DEMO_SCENE, 'unknown', { friendly_name: 'Abend' });

  // weather, sun, warnings, measured temperatures (the forecast is rebuilt once a minute)
  if (this.fcMinute !== m) {
    this.fcMinute = m;
    this.fc = demoForecast(now);
    const key = `${this.fc.hourly[0].datetime}|${now.getHours() >= 18}`;
    if (key !== this.fcKey) { this.fcKey = key; for (const s of this.subs) s.cb({ forecast: this.fc[s.type] }); }
  }
  const h0 = this.fc.hourly[0], temp = h0.temperature + 0.6 * demoNoise(m, 20);
  P('weather.demo_kueste', h0.condition, { temperature: Math.round(temp * 10) / 10, apparent_temperature: Math.round((temp - 3.5) * 10) / 10, humidity: h0.humidity, pressure: h0.pressure,
    wind_speed: h0.wind_speed, wind_gust_speed: h0.wind_gust_speed, wind_bearing: h0.wind_bearing, visibility: 24, friendly_name: 'Wetter' });
  const sun = demoSun(now); P('sun.sun', sun.state, sun.attributes);
  const w = demoWarnings(now); P('sensor.demo_warnung_aktuell', w.cur.state, w.cur.attributes); P('sensor.demo_warnung_vorab', w.pre.state, w.pre.attributes);
  P('sensor.demo_aussen', (temp + 0.2).toFixed(1), { unit_of_measurement: '°C' });
  P('sensor.demo_innen', (21.2 + 0.3 * demoNoise(m, 21)).toFixed(1), { unit_of_measurement: '°C' });
  P('binary_sensor.demo_haustuer', 'off', { device_class: 'door', friendly_name: 'Haustür' });

  // energy
  const en = demoEnergyAt(now), r = v => String(Math.round(v)), u = { unit_of_measurement: 'W' };
  P('sensor.demo_solar_dach', r(en.parts[0]), u); P('sensor.demo_solar_balkon', r(en.parts[1]), u); P('sensor.demo_solar_zaun', r(en.parts[2]), u);
  P('sensor.demo_verbrauch', r(en.home), u); P('sensor.demo_akku_leistung', r(en.batt), u); P('sensor.demo_netz', r(en.grid), u);
  P('sensor.demo_akku_soc', en.soc.toFixed(1), { unit_of_measurement: '%' });
  en.socs.forEach((v, i) => P(`sensor.demo_akku_${i + 1}`, v.toFixed(1), { unit_of_measurement: '%' }));

  // lights (with a brightness scale), switches, covers, locks
  for (const [id, name] of DEMO_LIGHTS) {
    const s = sim.lights[id], a = { friendly_name: name, supported_color_modes: ['brightness'] };
    if (s.on) a.brightness = s.bri;
    P(id, s.on ? 'on' : 'off', a);
  }
  for (const [id, name] of DEMO_SWITCHES) P(id, sim.sw[id] ? 'on' : 'off', { friendly_name: name });
  for (const [id, name, dc] of DEMO_COVERS) {
    const c = sim.covers[id], pos = Math.round(this.coverPos(c, t));
    P(id, c.t1 ? (c.target > c.from ? 'opening' : 'closing') : pos === 0 ? 'closed' : 'open', { current_position: pos, friendly_name: name, ...(dc ? { device_class: dc } : {}) });
  }
  for (const [id, locked] of Object.entries(sim.locks)) P(id, locked ? 'locked' : 'unlocked');

  // sound: the one player
  const so = sim.player, tr = DEMO_TRACKS[so.track % DEMO_TRACKS.length], radio = this.isRadio(so.source);
  const pos = so.state === 'playing' ? ((t - so.since) / 1000) % tr.dur : (so.pos || 0);
  if (!radio && so.state === 'playing' && (t - so.since) / 1000 >= tr.dur) { so.track = (so.track + 1) % DEMO_TRACKS.length; so.since = t; }
  const sa = { friendly_name: 'Küche', volume_level: so.vol, source: so.source, shuffle: so.shuffle, repeat: so.repeat };
  if (so.state !== 'idle') {
    if (radio) {
      const song = DEMO_RADIO[(Math.floor((t - so.since) / 18e4) + so.track) % DEMO_RADIO.length], show = DEMO_SHOW[so.channel];
      Object.assign(sa, { source: undefined, media_channel: show ? `${so.channel} • ${show}` : so.channel, media_title: song.title, media_artist: song.artist });
    }
    else Object.assign(sa, { media_title: tr.title, media_artist: tr.artist, media_album_name: tr.album, entity_picture: demoCover(so.track % DEMO_TRACKS.length), media_duration: tr.dur, media_position: Math.floor(pos),
      media_position_updated_at: new Date(Math.floor(t / 1000) * 1000).toISOString() });
  }
  P(DEMO_PLAYER, so.state, sa);
};
