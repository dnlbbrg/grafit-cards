// ---------- demo households (contracts §12): a household spec in, a hass out ----------
// The engine only. The data of each household lives in 08-house-<id>.js and registers itself in HOUSES at evaluation
// time. Registries are published in the short form Home Assistant sends (the fields of contracts §5.1, nothing more).

const HOUSES = {};
const HOUSE_USERS = ['admin', 'nonadmin', 'wsfail', 'wshang'];
// the commands a non-admin user is refused (the list may narrow later)
const HOUSE_ADMIN_ONLY = ['config/label_registry/list', 'energy/get_prefs', 'config/entity_registry/list_for_display'];
const houseError = (code, message) => ({ code, message });

class HouseWorld {
  constructor(id, { user = 'admin', now = null } = {}) {
    const spec = HOUSES[id];
    if (!spec) throw new Error(`unknown demo house: ${id}`);
    this.id = id;
    this.spec = spec;
    this.user = HOUSE_USERS.includes(user) ? user : 'admin';
    this.fixedNow = now;
    this.onChange = null;
    this._timer = null;
    this.dirty = false;
    this.states = {};
    this.sig = {};
    this.subs = [];   // forecast subscribers {type, entityId, cb}
    this.todo = Object.fromEntries(Object.entries(spec.todo || {}).map(([k, v]) => [k, v.map(x => ({ ...x }))]));
    this.api = this.buildHass();
    const t0 = this.clock();
    for (const e of spec.entities) this.put(e.id, e.state, e.attributes);
    if (spec.sim) spec.sim(this, t0);
    this.snapshot();
  }

  clock() { return this.fixedNow || new Date(); }

  buildHass() {
    const spec = this.spec, us = spec.units === 'us';
    const lang = spec.lang;
    return {
      states: {},
      entities: Object.fromEntries(spec.entities.map(e => [e.id, {
        entity_id: e.id, device_id: e.device_id ?? null, area_id: e.area_id ?? null, labels: e.labels ? [...e.labels] : [],
        hidden: !!e.hidden, entity_category: e.entity_category ?? null, name: e.name ?? null, icon: e.icon ?? null, platform: e.platform || 'demo',
      }])),
      devices: Object.fromEntries(spec.devices.map(d => [d.id, { id: d.id, area_id: d.area_id ?? null, name: d.name, name_by_user: d.name_by_user ?? null, labels: [] }])),
      areas: Object.fromEntries(spec.areas.map(a => [a.area_id, { area_id: a.area_id, name: a.name, floor_id: a.floor_id ?? null, icon: null, labels: [],
        temperature_entity_id: a.temperature_entity_id ?? null, humidity_entity_id: a.humidity_entity_id ?? null }])),
      floors: Object.fromEntries(spec.floors.map(f => [f.floor_id, { floor_id: f.floor_id, name: f.name, level: f.level }])),
      language: lang,
      locale: spec.locale || { language: lang, number_format: 'language', time_format: 'language', date_format: 'language', first_weekday: 'language', time_zone: 'local' },
      config: { latitude: DEMO_POS.lat, longitude: DEMO_POS.lon, time_zone: us ? 'America/Chicago' : 'Europe/Berlin', location_name: 'Demo',
        unit_system: us ? { temperature: '°F', length: 'mi', wind_speed: 'mph', pressure: 'psi' } : { temperature: '°C', length: 'km', wind_speed: 'km/h', pressure: 'hPa' } },
      user: { id: 'demo-user', name: 'Demo', is_admin: this.user !== 'nonadmin' },
      themes: { darkMode: false },
      callService: (domain, service, data) => this.callService(domain, service, data),
      callApi: (method, path) => this.callApi(method, path),
      callWS: msg => this.callWS(msg),
      connection: { subscribeMessage: (cb, msg) => this.subscribe(cb, msg) },
    };
  }
  get hass() { return this.api; }

  // a state object keeps its identity until state or attributes change; sim hooks use this to move states
  put(id, state, attributes = {}) {
    const s = String(state), sig = `${s}|${JSON.stringify(attributes)}`;
    if (this.sig[id] === sig) return;
    const old = this.states[id], iso = this.clock().toISOString();
    this.sig[id] = sig;
    this.states[id] = { entity_id: id, state: s, attributes, last_changed: old && old.state === s ? old.last_changed : iso, last_updated: iso };
    this.dirty = true;
  }

  // the theme comes from the last real hass, so a demo card follows the host's dark mode whenever it switches
  snapshot() {
    const t = this.real && this.real.themes;
    this.api = { ...this.api, states: { ...this.states }, themes: t ? { ...t, darkMode: !!t.darkMode } : { darkMode: false } };
    return this.api;
  }
  emit() { this.snapshot(); if (this.onChange) this.onChange(this.api); }

  // ----- the DemoWorld interface -----
  sync(real, now = this.clock()) {
    this.real = real;
    this.refresh(now);
    return this.snapshot();
  }
  start(onChange) {
    if (onChange) this.onChange = onChange;
    if (this._timer) return;
    this._timer = setInterval(() => this.tick(), 1000);
  }
  stop() { clearInterval(this._timer); this._timer = null; this.onChange = null; }
  tick(now = this.clock()) {
    this.dirty = false;
    this.refresh(now);
    if (this.dirty) this.emit();
  }
  refresh(now) { if (this.spec.sim) this.spec.sim(this, now); }

  // ----- the data paths -----
  async callApi(method, path) {
    const [p, q = ''] = String(path).split('?'), params = new URLSearchParams(q), id = p.replace(/^calendars\//, '');
    const from = new Date(params.get('start')), to = new Date(params.get('end'));
    const make = (this.spec.calendars || {})[id];
    const bounds = e => [new Date(e.start.date ? `${e.start.date}T00:00:00` : e.start.dateTime), new Date(e.end.date ? `${e.end.date}T00:00:00` : e.end.dateTime)];
    return (make ? make(this.clock()) : []).filter(e => { const [s, en] = bounds(e); return s < to && en > from; });
  }

  callWS(msg) {
    const type = msg && msg.type, spec = this.spec;
    if (this.user === 'wshang') return new Promise(() => {});
    if (this.user === 'wsfail') return Promise.reject(houseError('connection_lost', 'Connection lost'));
    if (this.user === 'nonadmin' && HOUSE_ADMIN_ONLY.includes(type)) return Promise.reject(houseError('unauthorized', 'Unauthorized'));
    if (type === 'config/label_registry/list') return Promise.resolve(spec.labels.map(l => ({ ...l })));
    if (type === 'energy/get_prefs') return spec.energy ? Promise.resolve(spec.energy) : Promise.reject(houseError('not_found', 'No prefs'));
    if (type === 'config/entity_registry/list_for_display') {
      const cats = { config: 0, diagnostic: 1 };
      return Promise.resolve({ entity_categories: { 0: 'config', 1: 'diagnostic' }, entities: spec.entities.map(e => {
        const r = { ei: e.id, pl: e.platform || 'demo' };
        if (e.device_id) r.di = e.device_id;
        if (e.area_id) r.ai = e.area_id;
        if (e.labels && e.labels.length) r.lb = [...e.labels];
        if (e.hidden) r.hb = true;
        if (e.entity_category) r.ec = cats[e.entity_category];
        if (e.name) r.en = e.name;
        if (e.icon) r.ic = e.icon;
        return r;
      }) });
    }
    if (type === 'todo/item/list') return Promise.resolve({ items: (this.todo[msg.entity_id] || []).map(x => ({ ...x })) });
    return Promise.reject(houseError('unknown_command', `Unknown command: ${type}`));
  }

  subscribe(cb, msg) {
    const sub = { type: msg && msg.forecast_type === 'daily' ? 'daily' : 'hourly', cb };
    this.subs.push(sub);
    const fc = this.spec.forecast(this.clock());
    Promise.resolve().then(() => cb({ forecast: fc[sub.type] }));
    return Promise.resolve(() => { this.subs = this.subs.filter(s => s !== sub); });
  }

  // the generic on/off and cover services on the ids given; anything else changes nothing
  async callService(domain, service, data = {}) {
    for (const id of [].concat(data && data.entity_id ? data.entity_id : [])) {
      const s = this.states[id];
      if (!s) continue;
      if (domain === 'cover') {
        if (service === 'open_cover' || service === 'close_cover') this.put(id, service === 'open_cover' ? 'open' : 'closed', s.attributes);
      } else if (service === 'turn_on' || service === 'turn_off' || service === 'toggle') {
        this.put(id, service === 'toggle' ? (s.state === 'on' ? 'off' : 'on') : service === 'turn_on' ? 'on' : 'off', s.attributes);
      }
    }
    if (this.dirty) { this.dirty = false; this.emit(); }
  }
}

// v1 card: demo true or 'v1' keeps the v1 DemoWorld; every other id is a HouseWorld (an unknown id throws)
function demoWorld(id, opts = {}) {
  if (id !== true && id !== 'v1') return new HouseWorld(id, opts);
  // the v1 DemoWorld (08-demo.js) has no themes of its own: its snapshot takes them from the last real hass like HouseWorld
  const w = new DemoWorld('plain', opts), snap = w.snapshot.bind(w);
  w.snapshot = () => {
    const t = w.real && w.real.themes;
    w.api = { ...snap(), themes: t ? { ...t, darkMode: !!t.darkMode } : { darkMode: false } };
    return w.api;
  };
  return w;
}
