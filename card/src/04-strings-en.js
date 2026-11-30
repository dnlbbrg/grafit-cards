// English strings, sentence builders and word lists. Same keys as 04-strings-de.js, natural English rather than literal.
// Keys are <namespace>.<name>, {name} placeholders are filled by t(). Nothing here reads hass.
Object.assign(STRINGS.en, {
  // ----- common -----
  'common.cancel': 'Cancel',
  'common.close': 'Close',
  'common.error': 'Error: {message}',
  'common.go': 'Go',
  'common.stop': 'Stop',

  // ----- state words -----
  'state.closed': 'Closed',
  'state.off': 'Off',
  'state.offline': 'Offline',
  'state.on': 'On',
  'state.running': 'Running',

  // ----- nav and the header status -----
  'nav.inside': 'Inside',
  'nav.music': 'Music',
  'nav.now': 'Now',
  'nav.outside': 'Outside',
  'nav.playing_in': 'Playing in',
  'nav.rain': 'Rain',
  'nav.rain_from': 'from {hour}:00',
  'nav.weather': 'Weather',

  // ----- picker -----

  // ----- agenda -----
  'agenda.all_day': 'All day',
  'agenda.count': { one: '{n} event', other: '{n} events' },
  'agenda.day_all_day': '{day} · All day',
  'agenda.day_time_span': '{day} · {from} to {to}',
  'agenda.event': 'Event',
  'agenda.free': 'Free',
  'agenda.free_today': 'Free today',
  'agenda.free_tomorrow': 'Free tomorrow',
  'agenda.holiday_week': 'Holiday · {week}',
  'agenda.in_time': 'in {when}',
  'agenda.minutes': '{n}\u00A0min',
  'agenda.next_hours': 'Next few hours',
  'agenda.nothing_today': 'Nothing else on today.',
  'agenda.nothing_tomorrow': 'Nothing on tomorrow.',
  'agenda.pickup_tomorrow': 'Collection tomorrow morning',
  'agenda.running_now': 'On now',
  'agenda.span': '{from} to {to}',
  'agenda.this_evening': 'This evening',
  'agenda.today': 'Today',
  'agenda.tomorrow': 'Tomorrow',
  'agenda.upcoming': 'Coming up',
  'agenda.waste_biological': 'Put out the organic bin',
  'agenda.waste_paper': 'Put out the paper bin',
  'agenda.waste_residual': 'Put out the general waste bin',
  'agenda.waste_yellow': 'Put out the recycling',
  'agenda.week': 'Week {n}',

  // ----- home view: scenes, lights, cover -----
  'home.brightness': 'Brightness',
  'home.cover': 'Blinds',
  'home.cover_closing': 'Closing',
  'home.cover_down': 'Close',
  'home.cover_opening': 'Opening',
  'home.cover_up': 'Open',
  'home.door_name': 'Front door',
  'home.lights': 'Lights',
  'home.stop': 'Stop',
  'home.stop_title': 'Stop {name}?',

  // ----- energy footer -----
  'energy.battery': 'Battery',
  'energy.charging': 'charging',
  'energy.consumption_now': 'Usage now',
  'energy.discharging': 'supplying',
  'energy.grid': 'Grid',
  'energy.idle': 'idle',
  'energy.no_solar': 'No solar',
  'energy.solar': 'Solar',
  'energy.source': 'Sources',
  'energy.to_grid': 'to grid',

  // ----- media -----
  'media.current': 'Current',
  'media.idle': 'Quiet',
  'media.idle_hint': 'Tap a station or playlist.',
  'media.live': 'Live',
  'media.louder': 'Louder',
  'media.next': 'Next',
  'media.next_station': 'Next station',
  'media.now_playing': 'Now playing',
  'media.pause': 'Pause',
  'media.paused': 'Paused',
  'media.per_step': '{step} % per step',
  'media.playing': 'Playing',
  'media.playlists': 'Playlists',
  'media.plays': 'Playing',
  'media.quieter': 'Quieter',
  'media.radio': 'Radio',
  'media.repeat': 'Repeat',
  'media.resume': 'Resume',
  'media.shuffle': 'Shuffle',
  'media.starting': 'Starting …',
  'media.stations': 'Stations',
  'media.step': 'Step',
  'media.stopping': 'Stopping …',
  'media.volume': 'Volume',

  // ----- night view -----
  'night.alarm_today': 'Alarm set for today.',
  'night.alarm_tomorrow': 'Alarm set for tomorrow.',
  'night.all_closed': 'Everything is closed',
  'night.close_hint': 'Only if nothing is in the way.',
  'night.close_title': 'Close {name}?',
  'night.dark_from': 'Dark from {time}',
  'night.done_at': 'Done at {time}',
  'night.early': 'Early',
  'night.first_event': 'First event',
  'night.good_night': 'Good night',
  'night.hours_span': '5 am to 10 pm',
  'night.item_on': '{name} on',
  'night.item_open': '{name} open',
  'night.item_still_on': '{name} still on',
  'night.item_unlocked': '{name} unlocked',
  'night.kind_holiday': 'Holiday',
  'night.kind_weekend': 'Weekend',
  'night.kind_workday': 'Workday',
  'night.light_from': 'Light from {time}',
  'night.lock': 'Lock',
  'night.lock_title': 'Lock {name}?',
  'night.n_open': '{n} open',
  'night.no_alarm_today': 'No alarm for today.',
  'night.no_alarm_tomorrow': 'No alarm for tomorrow.',
  'night.nothing_planned': 'Nothing planned',
  'night.off': 'off',
  'night.on': 'on',
  'night.sleep_hour': '{n} hour of sleep left.',
  'night.sleep_hours': '{n} hours of sleep left.',
  'night.sleep_in': 'Sleep in.',
  'night.sleep_minutes': '{n} minutes left.',
  'night.switch_off': 'Switch off',

  // ----- weather -----
  'wx.clock': '{clock}:00',
  'wx.cond_changeable': 'Changeable',
  'wx.cond_clear_night': 'Clear',
  'wx.cond_cloudy': 'Cloudy',
  'wx.cond_exceptional': 'Extreme weather',
  'wx.cond_fog': 'Fog',
  'wx.cond_hail': 'Hail',
  'wx.cond_lightning': 'Thunderstorm',
  'wx.cond_lightning_rainy': 'Thunderstorm with rain',
  'wx.cond_partlycloudy': 'Partly cloudy',
  'wx.cond_pouring': 'Heavy rain',
  'wx.cond_rainy': 'Rain',
  'wx.cond_snowy': 'Snow',
  'wx.cond_snowy_rainy': 'Sleet',
  'wx.cond_sunny': 'Sunny',
  'wx.cond_windy': 'Windy',
  'wx.cond_windy_variant': 'Windy',
  'wx.continues': 'continues',
  'wx.data_soon': 'Weather data coming shortly',
  'wx.day_title': '{cond}, up to {hi}, low {lo}',
  'wx.dry': 'Dry',
  'wx.dry_lc': 'dry',
  'wx.dwd_level': 'DWD · Level {level} · {name}',
  'wx.dwd_unreachable': 'DWD unreachable',
  'wx.dwd_warnings': { one: 'DWD · {n} warning', other: 'DWD · {n} warnings' },
  'wx.feels_like': 'Feels like',
  'wx.forecast': 'Forecast',
  'wx.from_lc': 'from',
  'wx.gusts': 'Gusts',
  'wx.gusts_up_to': 'Gusts up to {gust} km/h',
  'wx.hint_around': 'Around {clock}',
  'wx.hint_fog': 'Fog',
  'wx.hint_fog_sub': 'Visibility under 1 km',
  'wx.hint_from': 'From {clock}',
  'wx.hint_frost': 'Frost',
  'wx.hint_frost_night': 'Frost tonight',
  'wx.hint_frost_sub': 'Down to {deg} · Scrape the car windows',
  'wx.hint_ground_frost': 'Ground frost possible',
  'wx.hint_gusts_sub': 'Gusts up to {gust} km/h from {clock}',
  'wx.hint_heat': 'Hot day',
  'wx.hint_heat_sub': 'Up to {deg} · Close the blinds at midday',
  'wx.hint_laundry': 'Good drying weather',
  'wx.hint_laundry_sub': 'Dry until {clock}',
  'wx.hint_laundry_tomorrow': 'Good drying weather tomorrow',
  'wx.hint_rain_from': 'Rain from {clock}',
  'wx.hint_secure': 'Secure loose items',
  'wx.hint_snow': 'Snow',
  'wx.hint_storm': 'Thunderstorm possible',
  'wx.hint_umbrella': 'Take an umbrella',
  'wx.hint_up_to': 'Up to {deg}',
  'wx.hint_uv': 'Sun protection',
  'wx.hint_uv_sub': 'UV {uv} around {clock}',
  'wx.humidity': 'Humidity',
  'wx.level_1': 'Weather warning',
  'wx.level_2': 'Significant weather warning',
  'wx.level_3': 'Severe weather warning',
  'wx.level_4': 'Extreme weather warning',
  'wx.measured': 'Measured',
  'wx.model_prefix': 'Model ',
  'wx.next_24h': 'Next 24 hours',
  'wx.next_days': 'The next few days',
  'wx.no_warning': 'No warning',
  'wx.not_enough_hours': 'There are not enough hourly values for this day yet.',
  'wx.notes': 'Notes',
  'wx.nothing_to_note': 'Nothing to note',
  'wx.now': 'Now',
  'wx.outside': 'Outside',
  'wx.pressure': 'Pressure',
  'wx.rain': 'Rain',
  'wx.rain_pct': 'Rain {pct} %',
  'wx.rain_pct_nb': 'Rain {pct}&nbsp;%',
  'wx.span_days': '{day} {start} to {endday} {end}',
  'wx.span_same_day': '{day} {start} to {end}',
  'wx.sun': 'Sun',
  'wx.to': 'to',
  'wx.tomorrow_lc': 'tomorrow',
  'wx.tonight': 'Tonight',
  'wx.tonight_span': 'Tonight {start} to {end}',
  'wx.trend_falling': 'falling',
  'wx.trend_falling_fast': 'falling fast',
  'wx.trend_rising': 'rising',
  'wx.trend_steady': 'steady',
  'wx.until_clock': 'Until {end}',
  'wx.until_day_clock': 'Until {day} {end}',
  'wx.until_lc': 'until {end}',
  'wx.uv': 'UV',
  'wx.uv_extreme': 'extreme',
  'wx.uv_high': 'high',
  'wx.uv_low': 'low',
  'wx.uv_max': 'UV max',
  'wx.uv_moderate': 'moderate',
  'wx.uv_very_high': 'very high',
  'wx.value_about': 'about {value}',
  'wx.value_range': '{from} to {to}',
  'wx.value_up_to': 'up to {value}',
  'wx.visibility': 'Visibility',
  'wx.wet_hail': 'Hail',
  'wx.wet_rain': 'Rain',
  'wx.wet_sleet': 'Sleet',
  'wx.wet_snow': 'Snow',
  'wx.wind': 'Wind',
  'wx.wind_from': 'Wind from {dir}',
  // sentence parts of SENT.en.weather and SENT.en.weatherSummary
  'wx.s_dry': 'Dry{hi}.',
  'wx.s_dry_cold_tomorrow': 'Dry tomorrow, only {lo}° early.',
  'wx.s_dry_tomorrow': 'Dry tomorrow{hi}.',
  'wx.s_rain_from': 'Rain from {hour}:00{hi}.',
  'wx.s_rain_from_tomorrow': 'Rain tomorrow from {hour}:00{hi}.',
  'wx.s_rain_now': 'Raining now{hi}.',
  'wx.s_up_to': ', up to {hi}°',
  'wx.sum_ahead': '{wet} from {first}:00{total}.',
  'wx.sum_ahead_total': ', {mm} mm in total',
  'wx.sum_dry_clock': 'Dry until {last}:00 tomorrow.',
  'wx.sum_dry_evening': 'Dry until tomorrow evening.',
  'wx.sum_now_continues': '{wet} continues.',
  'wx.sum_now_until': '{wet} until {end}:00.',
  'wx.sum_tomorrow': 'Tomorrow up to {hi}{lo}.',
  'wx.sum_tomorrow_early': ', {lo} early',

  // ----- config errors (message names the path) -----
  'err.config_path': 'The configuration',
  'err.editor_checks': 'Grafit: "night.checks" contains objects. The form only knows entities, please edit it in YAML.',
  'err.editor_object': 'Grafit: "{key}" is an object. The form only knows a single entity, please edit it in YAML.',
  'err.not_bool': 'Grafit: "{path}" must be true or false.',
  'err.not_entity': 'Grafit: "{path}" must be an entity (for example light.floor_lamp).',
  'err.not_entity_or_object': 'Grafit: "{path}" must be an entity or an object.',
  'err.not_enum': 'Grafit: "{path}" must be one of the values {list}.',
  'err.not_list': 'Grafit: "{path}" must be a list.',
  'err.not_number': 'Grafit: "{path}" must be a number from {lo} to {hi}.',
  'err.not_object': 'Grafit: "{path}" must be an object.',
  'err.not_text': 'Grafit: "{path}" must be text.',
  'err.not_time': 'Grafit: "{path}" must be a time (HH:MM).',
  'err.or': 'or',
  'err.wrong_domain': 'Grafit: "{path}" must be an entity from {list}.',
});

// Count nouns for SENT.en.count. English ignores the German gender g, it is kept so both tables have one shape.
Object.assign(STRINGS.en, {
  'noun.light': { one: 'light', other: 'lights', g: 'n' },
  'noun.cover': { one: 'blind', other: 'blinds', g: 'n' },
  'noun.window': { one: 'window', other: 'windows', g: 'n' },
  'noun.door': { one: 'door', other: 'doors', g: 'f' },
  'noun.outlet': { one: 'outlet', other: 'outlets', g: 'f' },
  'noun.fan': { one: 'fan', other: 'fans', g: 'm' },
  'noun.device': { one: 'device', other: 'devices', g: 'n' },
  'noun.person': { one: 'person', other: 'people', g: 'f' },
  'noun.event': { one: 'event', other: 'events', g: 'm' },
  'noun.task': { one: 'task', other: 'tasks', g: 'f' },
});

// Sentence builders, same inputs as SENT.de. The facts carry numbers and clock strings, the words come from the keys above.
SENT.en = Object.assign(SENT.en || {}, {
  weather(w) {
    if (w.empty) return '';
    const up = w.hi != null ? t('wx.s_up_to', { hi: w.hi }, 'en') : '';
    if (w.rainHour != null) return t(w.tomorrow ? 'wx.s_rain_from_tomorrow' : 'wx.s_rain_from', { hour: w.rainHour, hi: up }, 'en');
    if (w.rainNow) return t('wx.s_rain_now', { hi: up }, 'en');
    if (w.tomorrow && w.lo != null && w.lo < 6) return t('wx.s_dry_cold_tomorrow', { lo: w.lo }, 'en');
    return t(w.tomorrow ? 'wx.s_dry_tomorrow' : 'wx.s_dry', { hi: up }, 'en');
  },
  // {warn: {day, name, top}|null, rain: {kind: 'now'|'ahead'|'dry', ...}|null, tomorrow: {hi, lo|null}|null}
  weatherSummary(s) {
    const parts = [];
    if (s.warn) parts.push(`${s.warn.day} ${s.warn.name}${s.warn.top ? ` ${s.warn.top}` : ''}.`);
    const r = s.rain;
    if (r && r.kind === 'now') parts.push(r.end ? t('wx.sum_now_until', { wet: t(`wx.wet_${r.wet}`, undefined, 'en'), end: r.end }, 'en') : t('wx.sum_now_continues', { wet: t(`wx.wet_${r.wet}`, undefined, 'en') }, 'en'));
    else if (r && r.kind === 'ahead') parts.push(t('wx.sum_ahead', { first: r.first, wet: t(`wx.wet_${r.wet}`, undefined, 'en'), total: r.total ? t('wx.sum_ahead_total', { mm: r.total }, 'en') : '' }, 'en'));
    else if (r) parts.push(r.evening ? t('wx.sum_dry_evening', undefined, 'en') : t('wx.sum_dry_clock', { last: r.last }, 'en'));
    if (s.tomorrow) parts.push(t('wx.sum_tomorrow', { hi: s.tomorrow.hi, lo: s.tomorrow.lo ? t('wx.sum_tomorrow_early', { lo: s.tomorrow.lo }, 'en') : '' }, 'en'));
    return parts.slice(0, 2).join(' ');
  },
  // 1..12 as words, figures above. The first letter is upper case unless opts.cap is false.
  count(n, nounKey, opts = { cap: true }) {
    const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
    const w = Number.isInteger(n) && n >= 1 && n <= 12 ? words[n] : String(n);
    const noun = STRINGS.en[`noun.${nounKey}`];
    const text = `${w}\u00A0${noun ? (n === 1 ? noun.one : noun.other) : ''}`.trim();
    return !opts || opts.cap !== false ? text[0].toUpperCase() + text.slice(1) : text;
  },
  // Fact lists: clauses by rank (lower first), at most three, joined by periods, '' if none.
  room(facts) { return clauses(facts, ROOM_CLAUSES); },
  masthead(facts) { return clauses(facts, MASTHEAD_CLAUSES); },
  night(facts) { return clauses(facts, NIGHT_CLAUSES); },
  // Agenda facts name an agenda.* string, n picks the plural form.
  agenda(facts) {
    return clauses(facts, new Proxy({}, { get: (_, key) => f => {
      const v = STRINGS.en[`agenda.${String(key)}`];
      return typeof v === 'object' ? plural(`agenda.${String(key)}`, f.n, f.vars, 'en') : t(`agenda.${String(key)}`, { n: f.n, ...f.vars }, 'en');
    } }));
  },
  // items is the list to show from (the caller passes the shown items, normally two), more is the count of items NOT in
  // that list. Only the first two items get a clause, so the rest is more plus the list items beyond two (no double count).
  attention(items, more) {
    const shown = items.slice(0, 2).map(i => (ATTN_CLAUSES[i.kind] || (() => ''))(i)).filter(Boolean);
    const rest = (more || 0) + Math.max(0, items.length - 2);
    if (!shown.length) return '';
    return `${shown.join('. ')}${rest > 0 ? ` and ${rest} more` : ''}.`;
  },
});

const cnt = (n, key) => SENT.en.count(n, key);
const joinNames = v => { const a = [].concat(v || []); return a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`; };
const ROOM_CLAUSES = {
  lights_on: f => `${cnt(f.n, 'light')} on`,
  light_one_on: f => `${f.vars.name} at ${f.vars.pct}%`,
  cover_half: f => `${cnt(f.n, 'cover')} half closed`,
  covers_open: f => `${cnt(f.n, 'cover')} open`,
  window_open: f => `${f.vars.name} open`,
  windows_open: f => `${cnt(f.n, 'window')} open`,
  door_open: f => `${f.vars.name} open`,
  outlet_on: f => `${cnt(f.n, 'outlet')} on`,
  fan_on: () => 'Fan on',
  media_playing: f => `Playing ${f.vars.title}`,
  climate_heating: f => `Heating, ${f.vars.cur}° of ${f.vars.target}°`,
  air_bad: () => 'Air quality is poor',
  humidity: f => `Humidity ${f.vars.pct}%`,
  offline_n: f => `${cnt(f.n, 'device')} offline`,
  robot_running: f => `${f.vars.name} is cleaning`,
};
const MASTHEAD_CLAUSES = {
  all_home: () => 'Everyone is home',
  person_away: f => `${f.vars.name} is away`,
  persons_away: f => `${cnt(f.n, 'person')} away`,
  waste_tomorrow: f => t(String(f.vars.kind).includes('.') ? f.vars.kind : `agenda.waste_${f.vars.kind}`, undefined, 'en'),
};
const NIGHT_CLAUSES = {
  all_closed: () => 'Everything is closed',
  alarm_at: f => `Alarm at ${f.vars.time}`,
  lights_on: f => `${cnt(f.n, 'light')} still on`,
  open: f => `${joinNames(f.vars.names)} still open`,
};
const ATTN_CLAUSES = {
  alarm: i => `Alarm: ${i.vars.name}`,
  hazard: i => `Hazard: ${i.vars.name}`,
  label: i => `${i.vars.name} needs attention`,
  lock_jammed: i => `${i.vars.name} is jammed`,
  open_at_night: i => `${i.vars.name} is open`,
  window_rain: i => `Rain is coming, ${i.vars.name} is open`,
  robot_error: i => `${i.vars.name} has a problem`,
  doorbell: i => `Doorbell: ${i.vars.name}`,
  timer: i => `${i.vars.name} is done`,
  appliance_done: i => `${i.vars.name} is done`,
  battery_low: i => `Battery low: ${i.vars.name}`,
  security_update: i => `Security update for ${i.vars.name}`,
  todo_due: i => `${cnt(i.n || 1, 'task')} due`,
};
// Clause builders per fact key: unknown keys are dropped, then rank order, three at most.
function clauses(facts, table) {
  const out = (facts || []).filter(f => table[f.key]).sort((a, b) => a.rank - b.rank).slice(0, 3).map(f => String(table[f.key](f)).replace(/\.$/, '')).filter(Boolean);
  return out.length ? `${out.join('. ')}.` : '';
}

// Word lists: what English calendars and entity names say. Matching data, not viewer text.
// The DWD feed itself is German, so its patterns accept both languages.
Object.assign(LEX.en, {
  days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  daysShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  compass: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
  holiday: /holiday|bank holiday|public holiday|feiertag/i,
  vacation: /vacation|time off|leave|urlaub/i,
  schoolHoliday: /school holiday|half[- ]term|term break|ferien/i,
  outdoor: /\b(?:out|outdoor|outside)\b|garden|patio|terrace|yard|aussen|außen/i,
  waste: [[/residual|general|rubbish|trash|refuse|black/i, 'agenda.waste_residual'], [/yellow|packaging|recycl/i, 'agenda.waste_yellow'], [/bio|organic|compost|green/i, 'agenda.waste_biological'], [/paper|cardboard|blue/i, 'agenda.waste_paper']],
  birthday: /birthday|bday|geburtstag/i,
  bedroom: /bed ?room|sleeping|master|guest room|schlafzimmer/i,
  wholeHouse: /whole house|entire house|all lights|everywhere|house|home|überall|ueberall/i,
  tempExclude: /outdoor|outside|garden|fridge|freezer|boiler|water|pool|cpu|soil|außen|aussen/i,
  phaseWords: {
    morning: /morning|sunrise|wake|breakfast|morgen/i,
    day: /\bday\b|daytime|noon|afternoon|tag/i,
    evening: /evening|sunset|dusk|abend/i,
    night: /night|bedtime|sleep|nacht/i,
    away: /\baway\b|leaving|vacation|abwesend/i,
  },
  appliances: /washer|washing machine|dryer|tumble|dishwasher|waschmaschine|trockner|spülmaschine/i,
  labels: {
    grafit_hide: 'Grafit hide', grafit_favorite: 'Grafit favorite', grafit_scene: 'Grafit scene', grafit_morning: 'Grafit morning',
    grafit_day: 'Grafit day', grafit_evening: 'Grafit evening', grafit_night: 'Grafit night', grafit_main: 'Grafit main',
    grafit_night_check: 'Grafit night check', grafit_attention: 'Grafit attention', grafit_wall: 'Grafit wall',
  },
  nbsp: {
    unit: /(\d) (km\/h|mm|%|l\/m[²2]|am|pm)/g,
    range: /(\d) (to) (\d+&nbsp;(?:km|mm|%|l))/g,
    lead: /\b(From|from|Until|until|To|to|At|at|About|about) (\d)/g,
  },
  dwd: {
    joiner: /\s+(?:with|and|Mit|Und)\s+/i,
    skipParam: /^(Windrichtung|Exponierte|Wind direction|Exposed)/i,
    todoHead: /^(?:Handlungsempfehlungen|Recommended actions)/i,
    noteHead: /^(?:Hinweis|Note)/i,
    windWarn: /BÖEN|STURM|ORKAN|WIND|GUST|STORM|HURRICANE/i,
  },
});
