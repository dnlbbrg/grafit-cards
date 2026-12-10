// Entity classification (contracts section 6, spec section 5): domain, device class, attributes and
// supported_features become one kind plus capabilities. Pure functions, no I/O, nothing but state attributes read.
const KINDS = ['light', 'outlet', 'switch', 'flag', 'fan', 'cover', 'gate', 'valve', 'climate', 'water',
  'humidifier', 'lock', 'alarm', 'robot', 'player', 'tv', 'scene', 'automation', 'press', 'value', 'choice',
  'temp', 'humidity', 'air', 'power', 'meter', 'battery', 'when', 'measure', 'contact', 'presence',
  'alarm-sensor', 'appliance', 'person', 'weather', 'calendar', 'todo', 'timer', 'plant', 'update', 'doorbell',
  'camera', 'siren', 'generic'];
// infrastructure domains (contracts 5.5): counted in plan.counts.never, never classified
const NEVER_DOMAINS = new Set(['sun', 'zone', 'conversation', 'tts', 'stt', 'notify', 'ai_task', 'assist_satellite',
  'tag', 'wake_word', 'persistent_notification', 'device_tracker', 'update', 'remote', 'saver']);
// unknown integration domains are not listed here: they classify as generic (spec D11, more-info on tap)

const CLS_DOMAIN_KIND = {
  light: 'light', input_boolean: 'flag', fan: 'fan', valve: 'valve', climate: 'climate', water_heater: 'water',
  humidifier: 'humidifier', lock: 'lock', alarm_control_panel: 'alarm', vacuum: 'robot', lawn_mower: 'robot',
  scene: 'scene', script: 'scene', automation: 'automation', button: 'press', input_button: 'press',
  number: 'value', input_number: 'value', input_datetime: 'value', time: 'value', date: 'value', datetime: 'value',
  input_text: 'value', text: 'value', counter: 'value', select: 'choice', input_select: 'choice',
  person: 'person', weather: 'weather', calendar: 'calendar', todo: 'todo', timer: 'timer', plant: 'plant',
  camera: 'camera', image: 'camera', siren: 'siren',
};
const CLS_SENSOR_DC = {
  temperature: 'temp', humidity: 'humidity', carbon_dioxide: 'air', co2: 'air', pm25: 'air', pm10: 'air', pm1: 'air',
  volatile_organic_compounds: 'air', voc: 'air', aqi: 'air', power: 'power', energy: 'meter', gas: 'meter',
  water: 'meter', battery: 'battery', timestamp: 'when',
};
const CLS_BINARY_DC = {
  door: 'contact', garage_door: 'contact', opening: 'contact', window: 'contact',
  motion: 'presence', occupancy: 'presence', presence: 'presence',
  smoke: 'alarm-sensor', gas: 'alarm-sensor', moisture: 'alarm-sensor', carbon_monoxide: 'alarm-sensor',
  co: 'alarm-sensor', safety: 'alarm-sensor', problem: 'alarm-sensor', running: 'appliance',
};
const CLS_GATE_DC = ['garage', 'gate', 'door'];
// domains whose kind depends on device_class: only these can be provisional
const CLS_DC_DOMAINS = ['sensor', 'binary_sensor', 'cover', 'switch', 'media_player', 'event'];
// where each kind shows (spec section 5, last column); everything not listed is 'yes'
const CLS_AUTO = {
  switch: 'label', flag: 'label', water: 'view', alarm: 'view', scene: 'label', automation: 'sub', press: 'label',
  value: 'label', choice: 'label', temp: 'room', humidity: 'room', air: 'sub', power: 'view', meter: 'view',
  battery: 'view', when: 'view', measure: 'sub', contact: 'view', presence: 'room', 'alarm-sensor': 'view',
  appliance: 'view', person: 'view', todo: 'view', timer: 'view', plant: 'view', update: 'view', doorbell: 'view',
  camera: 'view', siren: 'view', generic: 'sub',
};
const CLS_NOT_CONTROLLABLE = new Set(['temp', 'humidity', 'air', 'power', 'meter', 'battery', 'when', 'measure',
  'contact', 'presence', 'alarm-sensor', 'appliance', 'person', 'weather', 'calendar', 'plant', 'update',
  'doorbell', 'camera', 'generic']);
const CLS_RANK = { light: 2, cover: 3, climate: 4, player: 5, tv: 5, fan: 6, outlet: 6, lock: 7, robot: 8, gate: 9 };

const kindRank = kind => CLS_RANK[kind] ?? 10;

const CLS_RAIN = /^(?!.*(?:leak|leck|flood|wasser|\xfcberflut|\xfcberschwemm)).*\b(?:rain(?:ing)?|regen(?:sensor|melder|messer)?|niederschlag)\b/is;
function clsKind(domain, dc) {
  if (domain === 'switch') return dc === 'outlet' ? 'outlet' : 'switch';
  if (domain === 'cover') return CLS_GATE_DC.includes(dc) ? 'gate' : 'cover';
  if (domain === 'media_player') return dc === 'tv' ? 'tv' : 'player';
  if (domain === 'sensor') return CLS_SENSOR_DC[dc] || 'measure';
  if (domain === 'binary_sensor') return CLS_BINARY_DC[dc] || 'measure';
  if (domain === 'event') return dc === 'doorbell' ? 'doorbell' : 'generic';
  return CLS_DOMAIN_KIND[domain] || 'generic';
}

// any bit of the list on
const clsAny = (state, ...bits) => bits.some(b => featureOn(state, b));
const clsList = v => (Array.isArray(v) ? v : []);
// A group (members in attributes.entity_id) whose every member is unavailable or missing is not on, whatever the group itself reports (HA keeps a
// light group at its last state while its members are gone). A single entity, or a group without a member list, is never dead.
const clsGroupDead = (states, state) => {
  const m = clsList(state && state.attributes && state.attributes.entity_id);
  return m.length > 0 && m.every(id => { const s = states && states[id]; return !s || s.state === 'unavailable'; });
};

function clsCaps(domain, state) {
  const on = b => featureOn(state, b);
  const c = {
    brightness: false, colorTemp: false, color: false, effect: false,
    position: false, tilt: false, stop: false, open: false, close: false,
    speed: false, oscillate: false, direction: false, preset: false,
    targetTemp: false, targetRange: false, hvacModes: false, presets: false, fanModes: false, targetHumidity: false,
    openLock: false, code: false, armModes: [],
    pause: false, returnHome: false, locate: false, fanSpeed: false, segments: false,
    playPause: false, volume: false, mute: false, source: false, shuffle: false, repeat: false, join: false, next: false,
    todoAdd: false, todoUpdate: false,
  };
  if (domain === 'light') {
    const modes = clsList(attr(state, 'supported_color_modes'));
    c.brightness = modes.some(m => m !== 'onoff');
    c.colorTemp = modes.includes('color_temp');
    c.color = modes.some(m => ['hs', 'xy', 'rgb', 'rgbw', 'rgbww'].includes(m));
    c.effect = on(4) || clsList(attr(state, 'effect_list')).length > 0;
  } else if (domain === 'cover') {
    Object.assign(c, { open: on(1), close: on(2), position: on(4), stop: on(8), tilt: clsAny(state, 16, 32, 128) });
  } else if (domain === 'valve') {
    Object.assign(c, { open: on(1), close: on(2), position: on(4), stop: on(8) });
  } else if (domain === 'fan') {
    Object.assign(c, { speed: on(1), oscillate: on(2), direction: on(4), preset: on(8) });
  } else if (domain === 'climate') {
    Object.assign(c, {
      targetTemp: on(1), targetRange: on(2), targetHumidity: on(4), fanModes: on(8), presets: on(16),
      hvacModes: clsList(attr(state, 'hvac_modes')).length > 0,
    });
  } else if (domain === 'water_heater') {
    Object.assign(c, { targetTemp: on(1), hvacModes: clsList(attr(state, 'operation_list')).length > 0 });
  } else if (domain === 'humidifier') {
    Object.assign(c, { targetHumidity: ['min_humidity', 'max_humidity', 'target_humidity', 'humidity'].some(k => attr(state, k) != null), presets: on(1) });
  } else if (domain === 'lock') {
    Object.assign(c, { openLock: on(1), code: !!attr(state, 'code_format') });
  } else if (domain === 'alarm_control_panel') {
    c.armModes = [[1, 'home'], [2, 'away'], [4, 'night'], [16, 'custom_bypass'], [32, 'vacation']].filter(([b]) => on(b)).map(([, m]) => m);
  } else if (domain === 'vacuum') {
    Object.assign(c, { pause: on(4), returnHome: on(16), fanSpeed: on(32), locate: on(512), segments: on(16384) });
  } else if (domain === 'lawn_mower') {
    Object.assign(c, { pause: on(2), returnHome: on(4) });
  } else if (domain === 'media_player') {
    Object.assign(c, {
      playPause: clsAny(state, 1, 16384), volume: clsAny(state, 4, 1024), mute: on(8), source: on(2048),
      shuffle: on(32768), repeat: on(262144), join: on(524288), next: on(32),
    });
  } else if (domain === 'todo') {
    Object.assign(c, { todoAdd: on(1), todoUpdate: on(4) });
  }
  return c;
}

function clsGlyph(kind, dc) {
  if (kind === 'gate') return `cover-${dc}`;
  if (kind === 'contact') return `contact-${dc}`;
  return kind;
}

// regEntry is accepted for the contract signature; no registry field decides a kind (only state does); the entity id and friendly name only decide rain against leak
function classify(entityId, regEntry, state) {
  const domain = String(entityId || '').split('.')[0];
  if (!domain || NEVER_DOMAINS.has(domain)) return null;
  const dc = attr(state, 'device_class') || null;
  let kind = clsKind(domain, dc);
  if (kind === 'alarm-sensor' && dc === 'moisture' && CLS_RAIN.test(entityId.replace(/_/g, ' ') + ' ' + attr(state, 'friendly_name'))) kind = 'measure';
  const s = state?.state;
  const group = (domain === 'light' || domain === 'switch') && clsList(attr(state, 'entity_id')).length ? clsList(attr(state, 'entity_id')).slice() : null;
  return {
    kind, domain, dc,
    caps: clsCaps(domain, state),
    auto: CLS_AUTO[kind] || 'yes',
    rank: group && kind === 'light' ? 1 : kindRank(kind),
    primary: kind === 'light' || kind === 'cover' || kind === 'climate',
    controllable: !CLS_NOT_CONTROLLABLE.has(kind),
    group,
    provisional: CLS_DC_DOMAINS.includes(domain) && dc === null && (s === undefined || s === 'unavailable' || s === 'unknown'),
    glyph: clsGlyph(kind, dc),
  };
}

// ---------- behaviour per kind (contracts 6.1) ----------
const clsSvc = (domain, service, state, extra) => ({ type: 'service', domain, service, data: { entity_id: state.entity_id, ...extra } });
const clsToggle = (domain) => (cls, state) => clsSvc(domain, 'toggle', state);
const clsSheet = () => ({ type: 'sheet' });
const clsMore = () => ({ type: 'more-info' });
const clsNone = () => ({ type: 'none' });

const CLS_TAP = {
  light: clsToggle('light'), outlet: clsToggle('switch'), switch: clsToggle('switch'), flag: clsToggle('input_boolean'),
  fan: clsToggle('fan'), humidifier: clsToggle('humidifier'), siren: clsToggle('siren'), automation: clsToggle('automation'),
  valve: clsToggle('valve'), gate: clsToggle('cover'),
  cover: (cls, state) => {
    if (state.state === 'opening' || state.state === 'closing') return cls.caps.stop ? clsSvc('cover', 'stop_cover', state) : clsSheet();
    const pos = numOf(attr(state, 'current_position'));
    if (state.state === 'closed' || (pos !== null && pos < 50)) return cls.caps.open ? clsSvc('cover', 'open_cover', state) : clsSheet();
    return cls.caps.close ? clsSvc('cover', 'close_cover', state) : clsSheet();
  },
  lock: (cls, state) => {
    if (state.state === 'locked') return clsSvc('lock', 'unlock', state);
    if (state.state === 'unlocked' || state.state === 'open') return clsSvc('lock', 'lock', state);
    return clsSheet();
  },
  robot: (cls, state) => {
    const running = state.state === 'cleaning' || state.state === 'mowing';
    if (!running) return clsSvc(cls.domain, cls.domain === 'vacuum' ? 'start' : 'start_mowing', state);
    return cls.caps.pause ? clsSvc(cls.domain, 'pause', state) : clsSheet();
  },
  player: (cls, state) => (cls.caps.playPause ? clsSvc('media_player', 'media_play_pause', state) : clsSheet()),
  tv: (cls, state) => clsSvc('media_player', 'toggle', state),
  scene: (cls, state) => (cls.domain === 'script' && state.state === 'on' ? clsSvc('script', 'turn_off', state) : clsSvc(cls.domain, 'turn_on', state)),
  press: (cls, state) => clsSvc(cls.domain, 'press', state),
  value: (cls, state) => (cls.domain === 'counter' ? clsSvc('counter', 'increment', state) : clsSheet()),
  timer: (cls, state) => (state.state === 'active' ? clsSvc('timer', 'pause', state) : clsSvc('timer', 'start', state)),
  climate: clsSheet, water: clsSheet, alarm: clsSheet, choice: clsSheet, calendar: clsSheet, todo: clsSheet,
  // shortcut: relative view path 'weather', upgrade when the strategy fixes the dashboard path of the weather view
  weather: () => ({ type: 'navigate', path: 'weather' }),
  presence: clsNone, doorbell: clsNone,
};
const CLS_CONFIRM = {
  lock: (cls, state) => (state.state === 'locked' ? 'kind.lock.unlock' : null),
  alarm: (cls, state) => (state.state && state.state !== 'disarmed' ? 'kind.alarm.disarm' : null),
  gate: (cls, state) => (state.state === 'closed' ? 'kind.gate.open' : 'kind.gate.close'),
  valve: (cls, state) => (state.state === 'closed' ? 'kind.valve.open' : 'kind.valve.close'),
  siren: () => 'kind.siren.toggle',
  automation: (cls, state) => (state.state === 'on' ? 'kind.automation.turn_off' : 'kind.automation.turn_on'),
  scene: (cls, state) => (cls.domain === 'script' && state.state === 'on' ? 'kind.script.stop' : null),
  robot: (cls, state, ctx) => (ctx && ctx.anyoneHome === false && state.state !== 'cleaning' && state.state !== 'mowing' ? 'kind.robot.start' : null),
};
const CLS_FACT = {
  light: 'lights_on', outlet: 'outlet_on', fan: 'fan_on', cover: 'covers_open', gate: 'door_open', lock: 'door_open',
  climate: 'climate_heating', humidifier: 'humidity', humidity: 'humidity', air: 'air_bad', player: 'media_playing',
  tv: 'media_playing', robot: 'robot_running', contact: 'window_open',
};
// unavailable or missing state: no tap and no confirm (spec section 5); hold opens more-info in the key model
const KIND_SPEC = {};
for (const kind of KINDS) {
  const tap = CLS_TAP[kind] || clsMore;
  const confirm = CLS_CONFIRM[kind];
  KIND_SPEC[kind] = {
    tap: (cls, state) => (!state || state.state === 'unavailable' ? clsNone() : tap(cls, state)),
    confirm: (cls, state, ctx) => (!state || state.state === 'unavailable' || !confirm ? null : confirm(cls, state, ctx)),
    fact: CLS_FACT[kind] || null,
    offlineControl: false,
  };
}
