// German sentence builders for rooms, masthead, night and agenda (contracts §4). The facts come from 16-sentence.js.
// SENT.en has the same builders in 04-strings-en.js.
SENT.de = Object.assign(SENT.de || {}, {
  room(facts) { return sentClausesDe(facts, ROOM_CLAUSES_DE); },
  masthead(facts) { return sentClausesDe(facts, MASTHEAD_CLAUSES_DE); },
  night(facts) { return sentClausesDe(facts, NIGHT_CLAUSES_DE); },
  // Agenda facts name an agenda.* string, n picks the plural form.
  agenda(facts) {
    return sentClausesDe(facts, new Proxy({}, { get: (_, key) => f => {
      const k = `agenda.${String(key)}`;
      return typeof STRINGS.de[k] === 'object' ? plural(k, f.n, f.vars, 'de') : t(k, { n: f.n, ...f.vars }, 'de');
    } }));
  },
});

const cntDe = (n, key) => SENT.de.count(n, key);
const joinNamesDe = v => { const a = [].concat(v || []); return a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} und ${a[a.length - 1]}`; };
const ROOM_CLAUSES_DE = {
  lights_on: f => `${cntDe(f.n, 'light')} an`,
  light_one_on: f => `${f.vars.name} auf ${f.vars.pct} %`,
  cover_half: f => `${cntDe(f.n, 'cover')} halb zu`,
  covers_open: f => `${cntDe(f.n, 'cover')} offen`,
  window_open: f => `${f.vars.name} offen`,
  windows_open: f => `${cntDe(f.n, 'window')} offen`,
  door_open: f => `${f.vars.name} offen`,
  outlet_on: f => `${cntDe(f.n, 'outlet')} an`,
  fan_on: () => 'Ventilator an',
  media_playing: f => `Es läuft ${f.vars.title}`,
  climate_heating: f => `Heizt, ${f.vars.cur}° von ${f.vars.target}°`,
  air_bad: () => 'Die Luft ist schlecht',
  humidity: f => `Luftfeuchte ${f.vars.pct} %`,
  offline_n: f => `${cntDe(f.n, 'device')} offline`,
  robot_running: f => `${f.vars.name} ist unterwegs`,
};
const MASTHEAD_CLAUSES_DE = {
  all_home: () => 'Alle sind zu Hause',
  person_away: f => `${f.vars.name} ist unterwegs`,
  persons_away: f => `${cntDe(f.n, 'person')} unterwegs`,
  waste_tomorrow: f => t(String(f.vars.kind).includes('.') ? f.vars.kind : `agenda.waste_${f.vars.kind}`, undefined, 'de'),
};
const NIGHT_CLAUSES_DE = {
  all_closed: () => 'Alles zu',
  alarm_at: f => `Wecker ${f.vars.time}`,
  lights_on: f => `${cntDe(f.n, 'light')} noch an`,
  open: f => `${joinNamesDe(f.vars.names)} noch offen`,
};
// Clause builders per fact key: unknown keys are dropped, then rank order, three at most.
function sentClausesDe(facts, table) {
  const out = (facts || []).filter(f => table[f.key]).sort((a, b) => a.rank - b.rank).slice(0, 3).map(f => String(table[f.key](f)).replace(/\.$/, '')).filter(Boolean);
  return out.length ? `${out.join('. ')}.` : '';
}

// Namespace sent: single things named inside a room sentence, and the kind word used when a name is
// long or carries a model number. The patch of ROOM_CLAUSES_DE that uses them is in 16-sentence.js.
Object.assign(STRINGS.de, {
  'sent.light_one_on': '{name} auf {pct}\u00a0%',
  'sent.open': '{name} offen',
  'sent.media_bare': 'Medien laufen',
  'sent.a.light': 'Ein Licht',
  'sent.a.window': 'Ein Fenster',
  'sent.a.door': 'Eine Tür',
  'sent.a.robot': 'Ein Roboter',
  'sent.a.appliance': 'Ein Gerät',
});
