// German strings, sentence builders and word lists (the v1 wording moved out of the views). Data only, pure builders.
// Keys are <namespace>.<name>, {name} placeholders are filled by t(). Nothing here reads hass.
Object.assign(STRINGS.de, {
  // ----- common -----
  'common.cancel': 'Abbrechen',
  'common.close': 'Schließen',
  'common.error': 'Fehler: {message}',
  'common.go': 'Los',
  'common.stop': 'Stopp',

  // ----- state words -----
  'state.closed': 'zu',
  'state.off': 'Aus',
  'state.offline': 'Offline',
  'state.on': 'An',
  'state.running': 'Läuft',

  // ----- nav and the header status -----
  'nav.inside': 'Innen',
  'nav.music': 'Musik',
  'nav.now': 'Jetzt',
  'nav.outside': 'Außen',
  'nav.playing_in': 'Läuft in',
  'nav.rain': 'Regen',
  'nav.rain_from': 'ab {hour} Uhr',
  'nav.weather': 'Wetter',

  // ----- picker -----

  // ----- agenda -----
  'agenda.all_day': 'Ganztägig',
  'agenda.count': { one: '{n} Termin', other: '{n} Termine' },
  'agenda.day_all_day': '{day} · Ganztägig',
  'agenda.day_time_span': '{day} · {from} bis {to}',
  'agenda.event': 'Termin',
  'agenda.free': 'Frei',
  'agenda.free_today': 'Heute frei',
  'agenda.free_tomorrow': 'Morgen frei',
  'agenda.holiday_week': 'Ferien · {week}',
  'agenda.in_time': 'in {when}',
  'agenda.minutes': '{n}\u00A0Min',
  'agenda.next_hours': 'Nächste Stunden',
  'agenda.nothing_today': 'Heute steht nichts mehr an.',
  'agenda.nothing_tomorrow': 'Morgen steht nichts an.',
  'agenda.pickup_tomorrow': 'Abholung morgen früh',
  'agenda.running_now': 'Läuft gerade',
  'agenda.span': '{from} bis {to}',
  'agenda.this_evening': 'Heute Abend',
  'agenda.today': 'Heute',
  'agenda.tomorrow': 'Morgen',
  'agenda.upcoming': 'Demnächst',
  'agenda.waste_biological': 'Biotonne raus',
  'agenda.waste_paper': 'Papiertonne raus',
  'agenda.waste_residual': 'Restmüll raus',
  'agenda.waste_yellow': 'Gelber Sack raus',
  'agenda.week': 'KW {n}',

  // ----- home view: scenes, lights, cover -----
  'home.brightness': 'Helligkeit',
  'home.cover': 'Rollo',
  'home.cover_closing': 'fährt zu',
  'home.cover_down': 'Zu',
  'home.cover_opening': 'fährt auf',
  'home.cover_up': 'Auf',
  'home.door_name': 'Haustür',
  'home.lights': 'Licht',
  'home.stop': 'Stoppen',
  'home.stop_title': '{name} stoppen?',

  // ----- energy footer -----
  'energy.battery': 'Akku',
  'energy.charging': 'lädt',
  'energy.consumption_now': 'Verbrauch jetzt',
  'energy.discharging': 'liefert',
  'energy.grid': 'Netz',
  'energy.idle': 'ruht',
  'energy.no_solar': 'Kein Solar',
  'energy.solar': 'Solar',
  'energy.source': 'Erzeugung',
  'energy.to_grid': 'ins Netz',

  // ----- media -----
  'media.current': 'Gerade',
  'media.idle': 'Ruhe',
  'media.idle_hint': 'Sender oder Playlist antippen.',
  'media.live': 'Live',
  'media.louder': 'Lauter',
  'media.next': 'Nächster',
  'media.next_station': 'Nächster Sender',
  'media.now_playing': 'Wird gespielt',
  'media.pause': 'Pause',
  'media.paused': 'Pausiert',
  'media.per_step': 'je {step} %',
  'media.playing': 'Läuft',
  'media.playlists': 'Playlists',
  'media.plays': 'Spielt',
  'media.quieter': 'Leiser',
  'media.radio': 'Radio',
  'media.repeat': 'Wiederholen',
  'media.resume': 'Weiter',
  'media.shuffle': 'Zufall',
  'media.starting': 'Startet …',
  'media.stations': 'Sender',
  'media.step': 'Schritt',
  'media.stopping': 'Stoppt …',
  'media.volume': 'Lautstärke',

  // ----- night view -----
  'night.alarm_today': 'Wecker für heute.',
  'night.alarm_tomorrow': 'Wecker für morgen.',
  'night.all_closed': 'Alles ist zu',
  'night.close_hint': 'Nur wenn nichts im Weg steht.',
  'night.close_title': '{name} schließen?',
  'night.dark_from': 'Dunkel ab {time}',
  'night.done_at': 'Erledigt um {time}',
  'night.early': 'Früh',
  'night.first_event': 'Erster Termin',
  'night.good_night': 'Gute Nacht',
  'night.hours_span': '05–22 Uhr',
  'night.item_on': '{name} an',
  'night.item_open': '{name} offen',
  'night.item_still_on': '{name} noch an',
  'night.item_unlocked': '{name} nicht abgeschlossen',
  'night.kind_holiday': 'Ferien',
  'night.kind_weekend': 'Wochenende',
  'night.kind_workday': 'Arbeitstag',
  'night.light_from': 'Hell ab {time}',
  'night.lock': 'Abschließen',
  'night.lock_title': '{name} abschließen?',
  'night.n_open': '{n} offen',
  'night.no_alarm_today': 'Kein Wecker für heute.',
  'night.no_alarm_tomorrow': 'Kein Wecker für morgen.',
  'night.nothing_planned': 'Nichts geplant',
  'night.off': 'aus',
  'night.on': 'an',
  'night.sleep_hour': 'Noch {n} Stunde Schlaf.',
  'night.sleep_hours': 'Noch {n} Stunden Schlaf.',
  'night.sleep_in': 'Ausschlafen.',
  'night.sleep_minutes': 'Noch {n} Minuten.',
  'night.switch_off': 'Ausschalten',

  // ----- weather -----
  'wx.clock': '{clock} Uhr',
  'wx.cond_changeable': 'Wechselhaft',
  'wx.cond_clear_night': 'Klar',
  'wx.cond_cloudy': 'Bedeckt',
  'wx.cond_exceptional': 'Extremwetter',
  'wx.cond_fog': 'Nebel',
  'wx.cond_hail': 'Hagel',
  'wx.cond_lightning': 'Gewitter',
  'wx.cond_lightning_rainy': 'Gewitter mit Regen',
  'wx.cond_partlycloudy': 'Wolkig',
  'wx.cond_pouring': 'Starkregen',
  'wx.cond_rainy': 'Regen',
  'wx.cond_snowy': 'Schnee',
  'wx.cond_snowy_rainy': 'Schneeregen',
  'wx.cond_sunny': 'Sonnig',
  'wx.cond_windy': 'Windig',
  'wx.cond_windy_variant': 'Windig',
  'wx.continues': 'hält an',
  'wx.data_soon': 'Wetterdaten kommen gleich',
  'wx.day_title': '{cond}, bis {hi}, tief {lo}',
  'wx.dry': 'Trocken',
  'wx.dry_lc': 'trocken',
  'wx.dwd_level': 'DWD · Stufe {level} · {name}',
  'wx.dwd_unreachable': 'DWD nicht erreichbar',
  'wx.dwd_warnings': { one: 'DWD · {n} Warnung', other: 'DWD · {n} Warnungen' },
  'wx.feels_like': 'Gefühlt',
  'wx.forecast': 'Vorhersage',
  'wx.from_lc': 'ab',
  'wx.gusts': 'Böen',
  'wx.gusts_up_to': 'Böen bis {gust} km/h',
  'wx.hint_around': 'Gegen {clock} Uhr',
  'wx.hint_fog': 'Nebel',
  'wx.hint_fog_sub': 'Sicht unter 1 km',
  'wx.hint_from': 'Ab {clock} Uhr',
  'wx.hint_frost': 'Frost',
  'wx.hint_frost_night': 'Frost heute Nacht',
  'wx.hint_frost_sub': 'Bis {deg} · Autoscheiben kratzen',
  'wx.hint_ground_frost': 'Bodenfrost möglich',
  'wx.hint_gusts_sub': 'Böen bis {gust} km/h ab {clock} Uhr',
  'wx.hint_heat': 'Heißer Tag',
  'wx.hint_heat_sub': 'Bis {deg} · Rollos mittags runter',
  'wx.hint_laundry': 'Wäschewetter',
  'wx.hint_laundry_sub': 'Trocken bis {clock} Uhr',
  'wx.hint_laundry_tomorrow': 'Wäschewetter morgen',
  'wx.hint_rain_from': 'Regen ab {clock} Uhr',
  'wx.hint_secure': 'Lose Sachen sichern',
  'wx.hint_snow': 'Schnee',
  'wx.hint_storm': 'Gewitter möglich',
  'wx.hint_umbrella': 'Schirm mitnehmen',
  'wx.hint_up_to': 'Bis {deg}',
  'wx.hint_uv': 'Sonnenschutz',
  'wx.hint_uv_sub': 'UV {uv} gegen {clock} Uhr',
  'wx.humidity': 'Feuchte',
  'wx.level_1': 'Wetterwarnung',
  'wx.level_2': 'Markante Wetterwarnung',
  'wx.level_3': 'Unwetterwarnung',
  'wx.level_4': 'Extremes Unwetter',
  'wx.measured': 'Gemessen',
  'wx.model_prefix': 'Modell ',
  'wx.next_24h': 'Nächste 24 Stunden',
  'wx.next_days': 'Die nächsten Tage',
  'wx.no_warning': 'Keine Warnung',
  'wx.not_enough_hours': 'Für diesen Tag liegen noch nicht genug Stundenwerte vor.',
  'wx.notes': 'Hinweise',
  'wx.nothing_to_note': 'Nichts zu beachten',
  'wx.now': 'Jetzt',
  'wx.outside': 'Draußen',
  'wx.pressure': 'Luftdruck',
  'wx.rain': 'Regen',
  'wx.rain_pct': 'Regen {pct} %',
  'wx.rain_pct_nb': 'Regen {pct}&nbsp;%',
  'wx.span_days': '{day} {start} bis {endday} {end} Uhr',
  'wx.span_same_day': '{day} {start} bis {end} Uhr',
  'wx.sun': 'Sonne',
  'wx.to': 'bis',
  'wx.tomorrow_lc': 'morgen',
  'wx.tonight': 'Heute Nacht',
  'wx.tonight_span': 'Heute Nacht {start} bis {end} Uhr',
  'wx.trend_falling': 'fällt',
  'wx.trend_falling_fast': 'fällt stark',
  'wx.trend_rising': 'steigt',
  'wx.trend_steady': 'gleich',
  'wx.until_clock': 'Bis {end} Uhr',
  'wx.until_day_clock': 'Bis {day} {end} Uhr',
  'wx.until_lc': 'bis {end} Uhr',
  'wx.uv': 'UV',
  'wx.uv_extreme': 'extrem',
  'wx.uv_high': 'hoch',
  'wx.uv_low': 'niedrig',
  'wx.uv_max': 'UV max',
  'wx.uv_moderate': 'mäßig',
  'wx.uv_very_high': 'sehr hoch',
  'wx.value_about': 'um {value}',
  'wx.value_range': '{from} bis {to}',
  'wx.value_up_to': 'bis {value}',
  'wx.visibility': 'Sicht',
  'wx.wet_hail': 'Hagel',
  'wx.wet_rain': 'Regen',
  'wx.wet_sleet': 'Schneeregen',
  'wx.wet_snow': 'Schnee',
  'wx.wind': 'Wind',
  'wx.wind_from': 'Wind aus {dir}',
  // sentence parts of SENT.de.weather and SENT.de.weatherSummary
  'wx.s_dry': 'Trocken{hi}.',
  'wx.s_dry_cold_tomorrow': 'Morgen trocken, früh nur {lo}°.',
  'wx.s_dry_tomorrow': 'Morgen trocken{hi}.',
  'wx.s_rain_from': 'Ab {hour} Uhr Regen{hi}.',
  'wx.s_rain_from_tomorrow': 'Morgen ab {hour} Uhr Regen{hi}.',
  'wx.s_rain_now': 'Gerade Regen{hi}.',
  'wx.s_up_to': ', bis {hi}°',
  'wx.sum_ahead': 'Ab {first} Uhr {wet}{total}.',
  'wx.sum_ahead_total': ', zusammen {mm} mm',
  'wx.sum_dry_clock': 'Trocken bis morgen {last} Uhr.',
  'wx.sum_dry_evening': 'Trocken bis morgen Abend.',
  'wx.sum_now_continues': '{wet} hält an.',
  'wx.sum_now_until': '{wet} noch bis {end} Uhr.',
  'wx.sum_tomorrow': 'Morgen bis {hi}{lo}.',
  'wx.sum_tomorrow_early': ', früh {lo}',

  // ----- config errors (message names the path) -----
  'err.config_path': 'Die Konfiguration',
  'err.editor_checks': 'Grafit: „night.checks“ enthält Objekte. Das Formular kennt nur Entitäten, bitte in YAML bearbeiten.',
  'err.editor_object': 'Grafit: „{key}“ ist ein Objekt. Das Formular kennt nur eine Entität, bitte in YAML bearbeiten.',
  'err.not_bool': 'Grafit: „{path}“ muss wahr oder falsch sein.',
  'err.not_entity': 'Grafit: „{path}“ muss eine Entität (zum Beispiel light.stehlampe) sein.',
  'err.not_entity_or_object': 'Grafit: „{path}“ muss eine Entität oder ein Objekt sein.',
  'err.not_enum': 'Grafit: „{path}“ muss einer der Werte {list} sein.',
  'err.not_list': 'Grafit: „{path}“ muss eine Liste sein.',
  'err.not_number': 'Grafit: „{path}“ muss eine Zahl von {lo} bis {hi} sein.',
  'err.not_object': 'Grafit: „{path}“ muss ein Objekt sein.',
  'err.not_text': 'Grafit: „{path}“ muss ein Text sein.',
  'err.not_time': 'Grafit: „{path}“ muss eine Uhrzeit (HH:MM) sein.',
  'err.or': 'oder',
  'err.wrong_domain': 'Grafit: „{path}“ muss eine Entität aus {list} sein.',
});

// Sentence builders. The facts carry numbers and clock strings, the words come from the keys above.
// Count nouns for SENT.de.count. g is the German gender (m, f, n): it picks "ein" or "eine" for one.
Object.assign(STRINGS.de, {
  'noun.light': { one: 'Licht', other: 'Lichter', g: 'n' },
  'noun.cover': { one: 'Rollo', other: 'Rollos', g: 'n' },
  'noun.window': { one: 'Fenster', other: 'Fenster', g: 'n' },
  'noun.door': { one: 'Tür', other: 'Türen', g: 'f' },
  'noun.outlet': { one: 'Steckdose', other: 'Steckdosen', g: 'f' },
  'noun.fan': { one: 'Ventilator', other: 'Ventilatoren', g: 'm' },
  'noun.device': { one: 'Gerät', other: 'Geräte', g: 'n' },
  'noun.person': { one: 'Person', other: 'Personen', g: 'f' },
  'noun.event': { one: 'Termin', other: 'Termine', g: 'm' },
  'noun.task': { one: 'Aufgabe', other: 'Aufgaben', g: 'f' },
});

SENT.de = Object.assign(SENT.de || {}, {
  // the v1 weather sentence for one day: {tomorrow, fromNow, rainHour|null, rainNow, hi|null, lo|null, empty}
  weather(w) {
    if (w.empty) return '';
    const up = w.hi != null ? t('wx.s_up_to', { hi: w.hi }, 'de') : '';
    if (w.rainHour != null) return t(w.tomorrow ? 'wx.s_rain_from_tomorrow' : 'wx.s_rain_from', { hour: w.rainHour, hi: up }, 'de');
    if (w.rainNow) return t('wx.s_rain_now', { hi: up }, 'de');
    if (w.tomorrow && w.lo != null && w.lo < 6) return t('wx.s_dry_cold_tomorrow', { lo: w.lo }, 'de');
    return t(w.tomorrow ? 'wx.s_dry_tomorrow' : 'wx.s_dry', { hi: up }, 'de');
  },
  // the v1 summary of the weather block: the first two of warning, rain and tomorrow
  // {warn: {day, name, top}|null, rain: {kind: 'now'|'ahead'|'dry', ...}|null, tomorrow: {hi, lo|null}|null}
  weatherSummary(s) {
    const parts = [];
    if (s.warn) parts.push(`${s.warn.day} ${s.warn.name}${s.warn.top ? ` ${s.warn.top}` : ''}.`);
    const r = s.rain;
    if (r && r.kind === 'now') parts.push(r.end ? t('wx.sum_now_until', { wet: t(`wx.wet_${r.wet}`, undefined, 'de'), end: r.end }, 'de') : t('wx.sum_now_continues', { wet: t(`wx.wet_${r.wet}`, undefined, 'de') }, 'de'));
    else if (r && r.kind === 'ahead') parts.push(t('wx.sum_ahead', { first: r.first, wet: t(`wx.wet_${r.wet}`, undefined, 'de'), total: r.total ? t('wx.sum_ahead_total', { mm: r.total }, 'de') : '' }, 'de'));
    else if (r) parts.push(r.evening ? t('wx.sum_dry_evening', undefined, 'de') : t('wx.sum_dry_clock', { last: r.last }, 'de'));
    if (s.tomorrow) parts.push(t('wx.sum_tomorrow', { hi: s.tomorrow.hi, lo: s.tomorrow.lo ? t('wx.sum_tomorrow_early', { lo: s.tomorrow.lo }, 'de') : '' }, 'de'));
    return parts.slice(0, 2).join(' ');
  },
  // 1..12 as words ("Zwei Lichter"), figures above. g of the noun picks "ein" or "eine". cap false lowers the first letter.
  count(n, nounKey, opts = { cap: true }) {
    const noun = STRINGS.de[`noun.${nounKey}`];
    const words = ['null', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf'];
    let w = Number.isInteger(n) && n >= 1 && n <= 12 ? words[n] : String(n);
    if (n === 1 && noun && noun.g === 'f') w = 'eine';
    const text = `${w}\u00A0${noun ? (n === 1 ? noun.one : noun.other) : ''}`.trim();
    return !opts || opts.cap !== false ? text[0].toUpperCase() + text.slice(1) : text;
  },
  // items is the list to show from (the caller passes the shown items, normally two), more is the count of items NOT in
  // that list. Only the first two items get a clause, so the rest is more plus the list items beyond two (no double count).
  attention(items, more) {
    const shown = items.slice(0, 2).map(i => (ATTN_CLAUSES_DE[i.kind] || (() => ''))(i)).filter(Boolean);
    const rest = (more || 0) + Math.max(0, items.length - 2);
    if (!shown.length) return '';
    return `${shown.join('. ')}${rest > 0 ? ` und ${rest} weitere` : ''}.`;
  },
});
const ATTN_CLAUSES_DE = {
  alarm: i => `Alarm: ${i.vars.name}`,
  hazard: i => `Gefahr: ${i.vars.name}`,
  label: i => `${i.vars.name} braucht Aufmerksamkeit`,
  lock_jammed: i => `${i.vars.name} klemmt`,
  open_at_night: i => `${i.vars.name} ist offen`,
  window_rain: i => `Regen kommt, ${i.vars.name} ist offen`,
  robot_error: i => `${i.vars.name} hat ein Problem`,
  doorbell: i => `Klingel: ${i.vars.name}`,
  timer: i => `${i.vars.name} ist fertig`,
  appliance_done: i => `${i.vars.name} ist fertig`,
  battery_low: i => `Batterie schwach: ${i.vars.name}`,
  security_update: i => `Sicherheitsupdate für ${i.vars.name}`,
  todo_due: i => `${SENT.de.count(i.n || 1, 'task')} fällig`,
};

// Word lists: what the German calendars, DWD texts and entity names say. Matching data, not viewer text.
Object.assign(LEX.de, {
  days: ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'],
  daysShort: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
  months: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
  compass: ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'],
  holiday: /holiday|feiertag/i,
  vacation: /urlaub|ferien/i,
  schoolHoliday: /ferien/i,
  outdoor: /out|aussen|außen|garten|garden/i,
  // waste calendar titles and the agenda key of the reminder they produce
  waste: [[/rest/i, 'agenda.waste_residual'], [/gelb|wertstoff/i, 'agenda.waste_yellow'], [/bio/i, 'agenda.waste_biological'], [/papier|blau/i, 'agenda.waste_paper']],
  // wtNb: a number keeps its unit, a range with a unit stays together, a lead word stays with its number
  nbsp: {
    unit: /(\d) (Uhr|km\/h|mm|%|l\/m[²2])/g,
    range: /(\d) (bis) (\d+&nbsp;(?:km|mm|%|l))/g,
    lead: /\b(Ab|ab|Bis|bis|Um|um) (\d)/g,
  },
  // DWD warning texts
  dwd: {
    joiner: /\s+(?:Mit|Und)\s+/,
    skipParam: /^(Windrichtung|Exponierte)/,
    todoHead: /^Handlungsempfehlungen/i,
    noteHead: /^Hinweis/i,
    windWarn: /BÖEN|STURM|ORKAN|WIND/i,
  },
});
// v1 helpers (dateLong, the agenda) read these names until they move to fmt
const DAYS = LEX.de.days, MONTHS = LEX.de.months;
