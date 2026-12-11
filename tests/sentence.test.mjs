// Sentence facts and the sentence rules in both languages.
// Run: node --test tests/sentence.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc } from './lib/load.mjs';

const { roomFacts, mastheadFacts, nightFacts, sentence: sentenceBound, classify } = loadSrc(['12-classify', '15-attention', '15b-battery', '15c-people', '16-sentence', '40-key'],
  ['roomFacts', 'mastheadFacts', 'nightFacts', 'sentence', 'classify']);

// the older tests read plain spaces before words (the binding of a percentage was already pinned); the binding test below reads the raw text
const sentence = (...a) => sentenceBound(...a).replace(/\u00A0(?!%)/g, ' ');
const js = v => JSON.parse(JSON.stringify(v));
const st = (id, state, attributes = {}) => ({ entity_id: id, state, attributes: { friendly_name: id.split('.')[1], ...attributes } });
const now = new Date(2026, 10, 24, 22, 30);

// a plan reduced to what the fact collection reads, kinds from the real classify
function world(states, room = {}, home = {}) {
  const hass = { states: Object.fromEntries(states.map(s => [s.entity_id, s])), locale: { language: 'en' }, config: {} };
  const entities = {};
  for (const s of states) { const c = classify(s.entity_id, undefined, s); if (c) entities[s.entity_id] = { id: s.entity_id, kind: c.kind, secondaryOf: null }; }
  const keys = room.keys || states.filter(s => !/^(person|calendar|sensor)\./.test(s.entity_id) && !/^binary_sensor\./.test(s.entity_id)).map(s => s.entity_id);
  return { hass, plan: { entities, home }, room: { keys, contacts: [], air: [], humidity: null, ...room } };
}
const facts = (states, room) => { const w = world(states, room); return js(roomFacts(w.plan, w.room, w.hass, now)); };
const keys = f => f.map(x => x.key);

test('room: lights, one light with its percentage, covers half and open', () => {
  assert.deepEqual(keys(facts([st('light.a', 'on'), st('light.b', 'on'), st('light.c', 'off')])), ['lights_on']);
  assert.equal(facts([st('light.a', 'on'), st('light.b', 'on')])[0].n, 2);
  const one = facts([st('light.lamp', 'on', { brightness: 128 })]);
  assert.deepEqual(one[0].vars, { name: 'lamp', pct: 50 });
  assert.equal(one[0].key, 'light_one_on');
  assert.deepEqual(keys(facts([st('light.lamp', 'on')])), ['lights_on']);
  assert.deepEqual(keys(facts([st('cover.a', 'open', { current_position: 50 }), st('cover.b', 'open', { current_position: 40 })])), ['cover_half']);
  assert.deepEqual(js(facts([st('cover.a', 'open', { current_position: 100 }), st('cover.b', 'closed', { current_position: 0 })])).map(f => [f.key, f.n]), [['covers_open', 1]]);
});

test('room: an unlocked lock and an open gate say open like a door, a locked lock and a closed gate say nothing', () => {
  const f = facts([st('lock.front', 'unlocked')]);
  assert.deepEqual(keys(f), ['door_open']);
  assert.deepEqual(f[0].vars, { name: 'front' });
  assert.deepEqual(keys(facts([st('lock.front', 'locked')])), []);
  assert.deepEqual(keys(facts([st('cover.garage_door', 'open', { device_class: 'garage' })])).length, 1);
  assert.deepEqual(keys(facts([st('cover.garage_door', 'closed', { device_class: 'garage' })])), []);
});

test('room: contacts, outlets, fan, media, heating, robot, offline, humidity, air', () => {
  const states = [
    st('binary_sensor.w1', 'on', { device_class: 'window' }), st('binary_sensor.w2', 'on', { device_class: 'window' }),
    st('binary_sensor.d1', 'on', { device_class: 'door' }), st('binary_sensor.w3', 'off', { device_class: 'window' }),
    st('switch.plug', 'on', { device_class: 'outlet' }), st('fan.f', 'on'),
    st('media_player.tv', 'playing', { media_title: 'Song' }),
    st('climate.c', 'heat', { hvac_action: 'heating', current_temperature: 19.5, temperature: 21 }),
    st('vacuum.v', 'cleaning'), st('light.gone', 'unavailable'),
    st('sensor.h', '70', { device_class: 'humidity' }), st('sensor.co2', '1400', { device_class: 'carbon_dioxide' }),
  ];
  const w = world(states, { keys: states.filter(s => !s.entity_id.startsWith('binary_sensor') && !/^sensor\./.test(s.entity_id)).map(s => s.entity_id),
    contacts: ['binary_sensor.w1', 'binary_sensor.w2', 'binary_sensor.d1', 'binary_sensor.w3'], air: ['sensor.co2'], humidity: { entity: 'sensor.h', attr: null } });
  const f = js(roomFacts(w.plan, w.room, w.hass, now));
  const by = k => f.find(x => x.key === k);
  assert.equal(by('windows_open').n, 2);
  assert.equal(by('door_open').vars.name, '');   // "d1" is a model token: the kind word speaks
  assert.equal(by('media_playing').vars.title, 'Song');
  assert.ok(by('air_bad'));
  assert.equal(by('offline_n').n, 1);
  // what a key or the header shows is not a fact: one socket, fan, heater, robot, humidity
  for (const k of ['outlet_on', 'fan_on', 'climate_heating', 'robot_running', 'humidity']) assert.equal(by(k), undefined, k);
  const text = sentence('en', 'room', f);
  assert.equal(text, 'A door open. Two windows open. Air quality is poor.');
});

test('room: a fact the key or the header already shows is not in the sentence', () => {
  assert.deepEqual(keys(facts([st('switch.plug', 'on', { device_class: 'outlet' })])), []);
  assert.deepEqual(keys(facts([st('switch.p1', 'on', { device_class: 'outlet' }), st('switch.p2', 'on', { device_class: 'outlet' })])), ['outlet_on']);
  const w = world([st('sensor.h', '99', { device_class: 'humidity' })], { keys: [], humidity: { entity: 'sensor.h', attr: null } });
  assert.deepEqual(js(roomFacts(w.plan, w.room, w.hass, now)), []);
});

test('room: one thing is named by its cleaned name, or by its kind word when long or a model number', () => {
  const named = (name, id = 'binary_sensor.d', attrs = { device_class: 'door' }) => {
    const w = world([st(id, 'on', { friendly_name: name, ...attrs })], { name: 'Garage', keys: [], contacts: [id] });
    return sentence('de', 'room', roomFacts(w.plan, w.room, w.hass, now));
  };
  assert.equal(named('Garage Seitentür'), 'Seitentür offen.');
  assert.equal(named('Multi-State Sensor X200 Tür'), 'Eine Tür offen.');
  assert.equal(named('Seitentür am Gartenhaus hinten links'), 'Eine Tür offen.');
  const light = (name, brightness = 145) => {
    const w = world([st('light.a', 'on', { friendly_name: name, brightness })], { name: 'Garage' });
    const f = roomFacts(w.plan, w.room, w.hass, now);
    return [sentence('de', 'room', f), sentence('en', 'room', f)];
  };
  assert.deepEqual(light('Garage Lampe'), ['Lampe auf 57\u00a0%.', 'Lampe at 57%.']);
  assert.deepEqual(light('Starlight Projector Pro Laser'), ['Ein Licht auf 57\u00a0%.', 'A light at 57%.']);
});

test('room: with kinds set only facts of those kinds, with null all', () => {
  const states = [st('light.a', 'on'), st('light.b', 'on'), st('cover.r', 'open', { current_position: 100 }), st('media_player.tv', 'playing', { media_title: 'Song' })];
  const w = world(states);
  const k = opts => keys(js(roomFacts(w.plan, w.room, w.hass, now, opts)));
  assert.deepEqual(k(undefined), ['lights_on', 'covers_open', 'media_playing']);
  assert.deepEqual(k({ kinds: null }), ['lights_on', 'covers_open', 'media_playing']);
  assert.deepEqual(k({ kinds: ['light'] }), ['lights_on']);
  assert.deepEqual(k({ kinds: ['cover', 'player'] }), ['covers_open', 'media_playing']);
  assert.deepEqual(k({ kinds: [] }), []);
});

test('room: group members and unremarkable rooms add nothing', () => {
  const w = world([st('light.a', 'on'), st('light.b', 'on')]);
  w.plan.entities['light.b'].secondaryOf = 'light.a';
  assert.equal(js(roomFacts(w.plan, w.room, w.hass, now))[0].key, 'lights_on');
  assert.equal(js(roomFacts(w.plan, w.room, w.hass, now))[0].n, 1);
  assert.deepEqual(facts([st('light.a', 'off'), st('sensor.t', '20')]), []);
  assert.equal(sentence('en', 'room', []), '');
  assert.equal(sentence('de', 'room', []), '');
});

test('masthead: persons need two, waste tomorrow in either language', () => {
  const cal = (id, message, start) => st(id, 'off', { message, start_time: start });
  const m = (states, home) => { const w = world(states, {}, home); return js(mastheadFacts(w.plan, w.hass, now, 'evening')); };
  const persons = ['person.a', 'person.b'];
  assert.deepEqual(keys(m([st('person.a', 'home'), st('person.b', 'home')], { persons })), ['all_home']);
  assert.deepEqual(m([st('person.a', 'home'), st('person.b', 'not_home')], { persons })[0].vars, { name: 'b' });
  const away = m([st('person.a', 'not_home'), st('person.b', 'work'), st('person.c', 'home')], { persons: [...persons, 'person.c'] });
  assert.deepEqual([away[0].key, away[0].n], ['persons_away', 2]);
  assert.deepEqual(m([st('person.a', 'home')], { persons: ['person.a'] }), []);
  assert.deepEqual(m([], {}), []);
  const home = { persons: [], calendars: [{ entity: 'calendar.w', waste: true }, { entity: 'calendar.x', waste: true }, { entity: 'calendar.y', waste: false }] };
  const f = m([cal('calendar.w', 'Papiertonne', '2026-11-25 00:00:00'), cal('calendar.x', 'Paper pickup', '2026-11-26 06:00:00'), cal('calendar.y', 'Papier', '2026-11-25 00:00:00')], home);
  assert.deepEqual(js(f.map(x => [x.key, x.vars.kind])), [['waste_tomorrow', 'agenda.waste_paper']]);
  assert.equal(sentence('de', 'masthead', f), 'Papiertonne raus.');
  assert.equal(sentence('en', 'masthead', f), 'Put out the paper bin.');
});

test('night: open items, all closed, lights, next alarm', () => {
  const home = { night: { checks: ['lock.front', 'binary_sensor.win', 'cover.roller', 'light.hall'] } };
  const n = states => { const w = world(states, {}, home); w.hass.locale.time_format = '24'; return js(nightFacts(w.plan, w.hass, now)); };
  const base = [st('lock.front', 'locked'), st('binary_sensor.win', 'off'), st('cover.roller', 'closed'), st('light.hall', 'off')];
  assert.deepEqual(keys(n(base)), ['all_closed']);
  assert.equal(sentence('de', 'night', n(base)), 'Alles zu.');
  const alarm = st('sensor.phone_next_alarm', new Date(2026, 10, 25, 6, 45).toISOString(), { device_class: 'timestamp' });
  const f = n([...base, alarm]);
  assert.deepEqual(keys(f), ['all_closed', 'alarm_at']);
  assert.equal(sentence('en', 'night', f), 'Everything is closed. Alarm at 06:45.');
  assert.equal(sentence('de', 'night', f), 'Alles zu. Wecker 06:45.');
  const far = st('sensor.phone_next_alarm', new Date(2026, 10, 27, 6, 45).toISOString());
  assert.deepEqual(keys(n([...base, far])), ['all_closed']);
  const open = n([st('lock.front', 'unlocked'), st('binary_sensor.win', 'on'), st('cover.roller', 'closed'), st('light.hall', 'on')]);
  assert.deepEqual(keys(open), ['open', 'lights_on']);
  assert.deepEqual(open[0].vars.names, ['front', 'win']);
  assert.equal(sentence('en', 'night', open), 'front and win still open. One light still on.');
  assert.equal(sentence('de', 'night', open), 'front und win noch offen. Ein Licht noch an.');
  assert.deepEqual(js(nightFacts({ entities: {}, home: {} }, { states: {} }, now)), []);
  // a light group whose members are all unavailable is not a light left on (HA keeps the group's last state)
  const deadGroup = st('light.hall', 'on', { entity_id: ['light.h1', 'light.h2'] });
  assert.deepEqual(keys(n([base[0], base[1], base[2], deadGroup, st('light.h1', 'unavailable'), st('light.h2', 'unavailable')])), ['all_closed']);
});

test('agenda builder: key and plural in both languages', () => {
  const f = [{ key: 'count', n: 3, rank: 1 }, { key: 'free_today', rank: 2 }];
  assert.equal(sentence('de', 'agenda', f), '3 Termine. Heute frei.');
  assert.equal(sentence('en', 'agenda', f), '3 events. Free today.');
});

// ---- sentence rules (spec 11a) on every builder output ----
const BAD = {
  de: [/undefined/, /null/, /\{/, /  /, /[–—]/, /, und/, /und,/],
  en: [/undefined/, /null/, /\{/, /  /, /[–—]/, /, and\b(?! )/, /[äöüß]/i, /\b(und|der|die|das|ist|noch|auf)\b/],
};
const ALL_ROOM = [
  ['lights_on', { n: 2 }], ['light_one_on', { vars: { name: 'Lamp', pct: 40 } }], ['cover_half', {}], ['covers_open', { n: 4 }],
  ['window_open', { vars: { name: 'Window' } }], ['windows_open', { n: 13 }], ['door_open', { vars: { name: 'Door' } }],
  ['outlet_on', { n: 1 }], ['fan_on', {}], ['media_playing', { vars: { title: 'Song' } }], ['climate_heating', { vars: { cur: '19', target: '21' } }],
  ['air_bad', {}], ['humidity', { vars: { pct: 70 } }], ['offline_n', { n: 2 }], ['robot_running', { vars: { name: 'Robo' } }],
];
for (const lng of ['de', 'en']) {
  test(`sentence rules in ${lng}: every fact alone, at most three clauses, ranked, clean text`, () => {
    for (const [key, extra] of ALL_ROOM) {
      const text = sentence(lng, 'room', [{ key, rank: 1, ...extra }]);
      assert.ok(text.endsWith('.') && text.length > 3, `${lng} ${key}: ${text}`);
      for (const re of BAD[lng]) assert.ok(!re.test(text), `${lng} ${key}: ${text} matches ${re}`);
    }
    const all = ALL_ROOM.map(([key, extra], i) => ({ key, rank: 15 - i, ...extra }));
    const text = sentence(lng, 'room', all);
    assert.equal(text.split('. ').length, 3);
    assert.ok(text.startsWith(sentence(lng, 'room', [all[14]]).slice(0, -1)), 'lowest rank first');
    for (const re of BAD[lng]) assert.ok(!re.test(text), text);
    for (const [kind, list] of [
      ['masthead', [['all_home', {}], ['person_away', { vars: { name: 'Mia' } }], ['persons_away', { n: 2 }], ['waste_tomorrow', { vars: { kind: 'agenda.waste_yellow' } }]]],
      ['night', [['all_closed', {}], ['alarm_at', { vars: { time: '6:45' } }], ['lights_on', { n: 3 }], ['open', { vars: { names: ['A', 'B', 'C'] } }]]],
    ]) {
      for (const [key, extra] of list) {
        const out = sentence(lng, kind, [{ key, rank: 1, ...extra }]);
        assert.ok(out.endsWith('.') && out.length > 3, `${lng} ${kind} ${key}`);
        for (const re of BAD[lng]) assert.ok(!re.test(out), `${lng} ${kind} ${key}: ${out}`);
      }
    }
    assert.equal(sentence(lng, 'room', [{ key: 'unknown', rank: 1 }]), '');
  });
}

test('counts: words to twelve in both languages', () => {
  assert.equal(sentence('en', 'room', [{ key: 'lights_on', n: 2, rank: 1 }]), 'Two lights on.');
  assert.equal(sentence('de', 'room', [{ key: 'lights_on', n: 2, rank: 1 }]), 'Zwei Lichter an.');
  assert.equal(sentence('de', 'room', [{ key: 'lights_on', n: 13, rank: 1 }]), '13 Lichter an.');
  assert.equal(sentence('de', 'masthead', [{ key: 'persons_away', n: 1, rank: 1 }]), 'Eine Person unterwegs.');
});

test('room: a light named like its room says the kind word with its percentage, never the room name alone', () => {
  const w = world([st('light.stube', 'on', { friendly_name: 'Stube', brightness: 255 })]);
  w.room.name = 'Stube';
  const f = js(roomFacts(w.plan, w.room, w.hass, now));
  assert.equal(f[0].vars.name, '');
  assert.equal(sentence('en', 'room', f), 'A light at 100%.');
  assert.equal(sentence('de', 'room', f), 'Ein Licht auf 100\u00a0%.');
  const named = world([st('light.lamp', 'on', { friendly_name: 'Stube Stehlampe', brightness: 255 })]);
  named.room.name = 'Stube';
  assert.equal(js(roomFacts(named.plan, named.room, named.hass, now))[0].vars.name, 'Stehlampe', 'a real name stays');
});

test('room: opts.shown limits the keys that count, so a hidden light is no "light on" over tiles that are all off', () => {
  const states = [st('light.shown', 'off'), st('light.hidden', 'on', { brightness: 255 }), st('cover.c', 'open', { current_position: 100 })];
  const w = world(states);
  assert.deepEqual(keys(js(roomFacts(w.plan, w.room, w.hass, now))), ['light_one_on', 'covers_open']);
  const f = js(roomFacts(w.plan, w.room, w.hass, now, { shown: ['light.shown', 'cover.c'] }));
  assert.deepEqual(keys(f), ['covers_open']);
  // a key that a show list adds from elsewhere counts too, an offline hidden key does not
  const w2 = world([...states, st('light.gone', 'unavailable')], { keys: ['light.shown'] });
  assert.deepEqual(keys(js(roomFacts(w2.plan, w2.room, w2.hass, now, { shown: ['light.shown', 'light.hidden'] }))), ['light_one_on']);
  assert.deepEqual(keys(js(roomFacts(w2.plan, w2.room, w2.hass, now, { shown: ['light.shown', 'light.gone'] }))), ['offline_n']);
});

test('room: a light group whose every member is unavailable is not on, a group with a live member still is', () => {
  const group = (members, state = 'on') => st('light.terrace_group', state, { brightness: 255, entity_id: members });
  const dead = facts([group(['light.lamp_a', 'light.lamp_b']), st('light.lamp_a', 'unavailable'), st('light.lamp_b', 'unavailable')]);
  assert.deepEqual(keys(dead).filter(k => /^light/.test(k)), []);
  const gone = facts([group(['light.lamp_a', 'light.lamp_missing']), st('light.lamp_a', 'unavailable')]);
  assert.deepEqual(keys(gone).filter(k => /^light/.test(k)), []);
  const live = facts([group(['light.lamp_a', 'light.lamp_b']), st('light.lamp_a', 'unavailable'), st('light.lamp_b', 'off')]);
  assert.deepEqual(keys(live).filter(k => /^light/.test(k)), ['light_one_on']);
});

test('text binding: a number and the word after it are joined by a no-break space, the noun stays breakable', () => {
  const offline = n => Array.from({ length: n }, (_, i) => st(`light.o${i}`, 'unavailable'));
  const w = world(offline(14));
  w.hass.locale.language = 'de';
  assert.equal(sentenceBound('de', 'room', roomFacts(w.plan, w.room, w.hass, now)), '14 Geräte offline.');
  assert.equal(sentenceBound('en', 'room', roomFacts(w.plan, w.room, w.hass, now)), '14 devices offline.');
  const f = [{ key: 'outlet_on', n: 7, rank: 50 }, { key: 'lights_on', n: 3, rank: 40 }];
  assert.equal(sentenceBound('de', 'room', f), 'Drei Lichter an. Sieben Steckdosen an.');
  assert.equal(sentenceBound('en', 'room', f), 'Three lights on. Seven outlets on.');
  assert.equal(sentenceBound('de', 'room', [{ key: 'light_one_on', vars: { name: 'Lampe', pct: 50 } }]), 'Lampe auf 50\u00A0%.');
});

test('cover_half counts the half-closed blinds like covers_open, in de and en', () => {
  const half = n => [{ key: 'cover_half', rank: 1, n }];
  assert.equal(sentence('de', 'room', half(1)), 'Ein Rollo halb zu.');
  assert.equal(sentence('de', 'room', half(2)), 'Zwei Rollos halb zu.');
  assert.equal(sentence('en', 'room', half(1)), 'One blind half closed.');
  assert.equal(sentence('en', 'room', half(3)), 'Three blinds half closed.');
  const one = facts([st('cover.a', 'open', { current_position: 50 })]);
  assert.deepEqual(one.map(f => [f.key, f.n]), [['cover_half', 1]]);
});
