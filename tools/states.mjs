// The one catalogue of card states in demo mode. tools/gallery.mjs renders each, tests/layout.mjs measures each.
// `setup` is a JS function body run in the page with `card` bound (async allowed, like --eval of tools/shot.mjs).
// Before it the card is back in the demo world as loaded (tools/demo-lib.mjs applyState), the world is paused, and
// phase and view are set; after it the card renders from scratch. A new place that shows free text needs a stress
// state here, so the layout guard sees it.
const J = JSON.stringify

// ----- long strings: a sentence that has to wrap or end in an ellipsis, and one word that cannot break -----
const TITLE = 'Jahreshauptversammlung des Fördervereins mit anschließendem Grillfest und Mitgliederehrung'
const PLACE = 'Gemeindezentrum an der Hauptstraße 103, Hinterhaus, dritter Stock, Raum Siebzehn bei Familie Mustermann'
const DESC = 'Bitte Kuchen, Geschirr und Stühle mitbringen. Die Einladung mit allen Tagesordnungspunkten, der Anfahrtsskizze und der Liste der Helfer liegt im Briefkasten. Wer nicht kommen kann, sagt bitte bis Freitag Bescheid, damit die Sitzordnung geplant werden kann und niemand ohne Platz bleibt.'
const WORD = 'Donaudampfschifffahrtsgesellschaftskapitänsmützenverleihung'
const SENTENCE = 'Eine Person in dunkler Jacke geht mit einer Taschenlampe langsam am Gartenzaun entlang, bleibt zweimal stehen und schaut in Richtung der Terrasse und der Einfahrt.'

const VIEWS = ['jetzt', 'musik', 'wetter']
const PHASES = ['morgen', 'tag', 'abend', 'nacht']

// ----- building blocks of setups -----
// a fake for card.st (and sv): entries is an object literal as code, `real` reads the world's own entity
const fake = entries => `{ const real = card.st.bind(card), fk = ${entries}; card.st = id => fk[id] || real(id); card.sv = id => { const s = card.st(id); return s ? s.state : undefined } }`
const ent = (state, attrs = {}) => `{ state: ${J(state)}, attributes: ${J(attrs)} }`

// calendar helpers as code; `list` is an array literal built with ev / allDay
const CAL_PRE = `
const today = new Date(); today.setHours(0, 0, 0, 0)
const tmr = new Date(today); tmr.setDate(tmr.getDate() + 1)
const after = new Date(tmr); after.setDate(after.getDate() + 1)
const day = k => { const d = new Date(today); d.setDate(d.getDate() + k); return d }
const at = (d, h, m = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m)
const soon = min => new Date(Date.now() + min * 60000)
const ev = (title, s, e, sub, desc = '') => ({ start: s, end: e, allDay: false, title, sub, desc, loc: sub, src: 'filled', srcName: 'Familie' })
const allDay = (title, d0, d1, sub) => ({ start: d0, end: d1, allDay: true, title, sub, desc: '', loc: sub, src: 'filled', srcName: 'Familie' })
`
const cal = list => `${CAL_PRE}\ncard.cal = { 'calendar.demo_familie': ${list}, 'calendar.demo_ben': [], 'calendar.demo_haus': [] }; card.calAt = Date.now()`

// events today and tomorrow with long titles and places; t is the title, p the place
const busyList = (t, p) => `[
  ev(${t}, soon(2), soon(40), ${p}, ${J(DESC)}),
  ev(${t} + ' II', soon(60), soon(80), ${p}),
  ev(${t} + ' III', soon(90), soon(100), ${p}),
  ev(${t} + ' IV', soon(110), soon(120), ${p}),
  allDay(${t}, tmr, after, ${p}),
  ev(${t} + ' morgen früh', at(tmr, 8), at(tmr, 9), ${p}),
  ev(${t} + ' morgen Mittag', at(tmr, 12), at(tmr, 13), ${p}),
  ev(${t} + ' morgen Abend', at(tmr, 18), at(tmr, 19), ${p}),
]`
const busy = (t = J(TITLE), p = J(PLACE)) => cal(busyList(t, p))

const media = (attrs, state = 'playing') =>
  fake(`{ 'media_player.demo_kueche': { ...real('media_player.demo_kueche'), state: ${J(state)}, attributes: { ...real('media_player.demo_kueche').attributes, ...${J(attrs)} } } }`)



// three DWD warnings with long names, headlines, texts and hints, one active now
const warnings = `{
  const H = 36e5, t0 = Date.now()
  const long = ${J(WORD)}
  const ws = [
    { name: 'EXTREMES UNWETTER MIT ORKANARTIGEN BÖEN UND STARKREGEN', level: 4, start: t0 - 2 * H, end: t0 + 9 * H, params: { 'Böen': '110-140 [km/h]', Windrichtung: 'Südwest', 'Exponierte Böen': '~150 [km/h]' } },
    { name: 'STARKREGEN', level: 2, start: t0 + 3 * H, end: t0 + 12 * H, params: { Niederschlag: '15-25 [l/m²]' } },
    { name: long.toUpperCase(), level: 1, start: t0 + 26 * H, end: t0 + 40 * H, params: {} },
  ]
  const a = { warning_count: ws.length }
  ws.forEach((w, i) => {
    const n = i + 1
    Object.assign(a, { ['warning_' + n + '_name']: w.name, ['warning_' + n + '_level']: w.level, ['warning_' + n + '_start']: new Date(w.start).toISOString(), ['warning_' + n + '_end']: new Date(w.end).toISOString(),
      ['warning_' + n + '_headline']: 'Amtliche WARNUNG vor ' + w.name, ['warning_' + n + '_description']: ${J(DESC + ' ' + DESC)}, ['warning_' + n + '_parameters']: w.params,
      ['warning_' + n + '_instruction']: 'Hinweis auf:\\n · ' + ${J(PLACE)} + '\\n · ' + long + '\\n\\nHandlungsempfehlungen:\\n · ' + ${J(SENTENCE)} + '\\n · ' + long })
  })
  const real = card.st.bind(card), fk = { 'sensor.demo_warnung_aktuell': { state: String(ws.length), attributes: a }, 'sensor.demo_warnung_vorab': { state: '0', attributes: { warning_count: 0 } } }
  card.st = id => fk[id] || real(id)
  card.sv = id => { const s = card.st(id); return s ? s.state : undefined }
}`


// the first agenda entry of today as the tap on it would address it
const openFirstEvent = `{
  const d0 = new Date(); d0.setHours(0, 0, 0, 0)
  const e = card.agenda(d0)[0]
  card.evOpen(e.src + '|' + e.title + '|' + e.start.getTime())
}`

const wait = ms => `await new Promise(r => setTimeout(r, ${ms}))`

// ----- the catalogue -----
export const ASPECTS = ['16:10', '16:9', '4:3']
export const STATES = []
// Every state runs in each aspect (`aspects` narrows it). `patch` is a partial config merged into the demo household
// (card._demoPatch, applied by tools/demo-lib.mjs applyState, which also resets it, so a patch never leaks into the next state);
// `setup` may still set its own patch. A state is told apart by id plus aspect.
const add = (id, variant, view, phase, desc, setup = '', patch = undefined, aspects = ASPECTS) => {
  for (const aspect of aspects) STATES.push({ id: `${variant}-${id}`, variant, view, phase, desc, setup, patch, aspect })
}

// every view in every phase. The night view is Jetzt resting in the night phase; Jetzt in the night phase is the
// awake screen with the full controls. The night view exists only in the night phase.
for (const view of VIEWS) {
  for (const phase of PHASES) {
    if (view === 'jetzt' && phase === 'nacht') add('jetzt-nacht-wach', 'plain', 'jetzt', 'nacht', 'Jetzt at night, touched awake: full controls in the night theme', 'card._nightAwake = true')
    else add(`${view}-${phase}`, 'plain', view, phase, `${view} view, ${phase} phase`)
  }
}
add('nacht-ruht', 'plain', 'nacht', 'nacht', 'Night view at rest: the morning at a glance')

const P = (id, desc, setup, view = 'jetzt', phase = 'tag') => add(id, 'plain', view, phase, desc, setup)

// ----- overlays -----
P('ov-event', 'agenda event overlay', openFirstEvent)
P('ov-wetter-tag', 'weather day overlay (tomorrow)', `card.wtDayOpen(card.week(new Date()).cols[1].ts)`, 'wetter')
P('ov-wetter-tag-spaet', 'weather day overlay (four days ahead)', `card.wtDayOpen(card.week(new Date()).cols[4].ts)`, 'wetter')
P('ov-wetter-warnung', 'weather warning overlay', `card.wtOpen(card.warnings(new Date())[0].id)`, 'wetter')
P('ov-weg', 'confirm: leaving the house', `card.actions['scene'].call(card, '2')`)
P('ov-garage', 'confirm: close the garage', `card.actions.house.call(card, '2')`, 'jetzt', 'nacht')
P('toast', 'toast over Jetzt', `card.toast('Guten Morgen läuft', 6e5)`)
P('toast-musik', 'toast over Musik', `card.toast('Foto geht an Telegram', 6e5)`, 'musik')
P('toast-nacht', 'toast over the night view', `card.toast('Foto geht an Telegram', 6e5)`, 'nacht', 'nacht')
P('toast-lang', 'long toast', `card.toast(${J('Fehler: ' + SENTENCE)}, 6e5)`)
P('toast-wetter', 'toast over the weather view', `card.toast('Foto geht an Telegram', 6e5)`, 'wetter')
P('toast-lang-wetter', 'long toast over the weather view', `card.toast(${J('Fehler: ' + SENTENCE)}, 6e5)`, 'wetter')

// ----- stress: long text in every place that shows free text -----
// agenda: titles and places of events, today and tomorrow, in every phase and in the empty agenda
for (const phase of ['morgen', 'tag', 'abend']) P(`stress-termine-${phase}`, `long event titles and places, ${phase}`, busy(), 'jetzt', phase)
P('stress-termine-wort', 'unbreakable word as title and place', busy(J(WORD), J(WORD)))
P('stress-termine-abend-wort', 'unbreakable word as title and place, evening', busy(J(WORD), J(WORD)), 'jetzt', 'abend')
P('stress-termine-demnaechst', 'empty today and tomorrow, long events later in the week',
  `${cal(`[ev(${J(TITLE)}, at(day(3), 10), at(day(3), 11), ${J(PLACE)}), ev(${J(TITLE)} + ' II', at(day(4), 10), at(day(4), 11), ${J(PLACE)}), allDay(${J(TITLE)}, day(5), day(6), ${J(PLACE)}), ev(${J(WORD)}, at(day(6), 9), at(day(6), 10), ${J(PLACE)})]`)}`)
P('stress-termine-ganztags', 'today free, tomorrow one timed event over long all-day rows (no empty time column)',
  `${cal(`[ev(${J(TITLE)}, at(tmr, 9), at(tmr, 10), ${J(PLACE)}), allDay(${J(TITLE)}, tmr, after, ${J(PLACE)}), allDay(${J(WORD)}, tmr, day(5), ${J(PLACE)})]`)}`)
P('stress-termine-ganztags-abend', 'evening, nothing left tonight: tomorrow block with long all-day rows',
  `${cal(`[ev(${J(TITLE)}, at(tmr, 9), at(tmr, 10), ${J(PLACE)}), allDay(${J(TITLE)}, tmr, after, ${J(PLACE)}), allDay(${J(WORD)}, tmr, day(5), ${J(PLACE)})]`)}`, 'jetzt', 'abend')
P('stress-termine-nacht', 'night view with long first appointment and many long ruler labels',
  cal(`(() => { const d = card.targetDay(); return [ev(${J(TITLE)}, at(d, 7, 30), at(d, 8, 30), ${J(PLACE)}), ev(${J(TITLE)} + ' II', at(d, 9), at(d, 9, 30), ${J(PLACE)}), ev(${J(WORD)}, at(d, 11), at(d, 12), ${J(PLACE)}), ev(${J(TITLE)} + ' III', at(d, 12, 20), at(d, 13), ${J(PLACE)}), ev(${J(TITLE)} + ' IV', at(d, 15), at(d, 16), ${J(PLACE)}), ev('Gelber Sack raus', at(d, 19), at(d, 19), 'Abholung morgen früh'), ev(${J(TITLE)} + ' V', at(d, 19, 10), at(d, 20), ${J(PLACE)})] })()`),
  'nacht', 'nacht')
P('stress-nacht-plus', 'night ruler with crowded late events: slots a and b are full at the ruler end, the +n marker takes slot c',
  cal(`(() => { const d = card.targetDay(); return [ev('Frühstück mit Oma', at(d, 7, 30), at(d, 8, 30), 'Bäckerei'), ev('Elternabend der Grundschule', at(d, 18), at(d, 19), 'Aula'), ev('Chorprobe im Gemeindehaus', at(d, 18), at(d, 19), 'Gemeindehaus'), ev('Sportverein Jahresabschluss', at(d, 18, 1), at(d, 19), 'Halle'), ev('Nachtschicht Übergabe', at(d, 21, 30), at(d, 22), 'Werk')] })()`),
  'nacht', 'nacht')
P('stress-nacht-wecker-plus', 'night ruler: the alarm at 21:40 sits near the ruler end while the +n marker takes slot c',
  cal(`(() => { const d = card.targetDay(); return [ev('Frühstück mit Oma', at(d, 7, 30), at(d, 8, 30), 'Bäckerei'), ev('Elternabend der Grundschule', at(d, 18), at(d, 19), 'Aula'), ev('Chorprobe im Gemeindehaus', at(d, 18), at(d, 19), 'Gemeindehaus'), ev('Sportverein Jahresabschluss', at(d, 18, 1), at(d, 19), 'Halle'), ev('Nachtschicht Übergabe', at(d, 21, 30), at(d, 22), 'Werk')] })()`) + `\ncard.wake = day => ({ t: at(day, 21, 40), src: 'alarm' })`,
  'nacht', 'nacht')
P('stress-nacht-kalender', 'night ruler caption with long calendar names', `card._demoPatch = { calendars: ['Familie', 'Ben', 'Haus'].map((n, i) => ({ entity: ['calendar.demo_familie', 'calendar.demo_ben', 'calendar.demo_haus'][i], name: n + ' ' + ${J(PLACE)}, mark: ['filled', 'accent', 'outline'][i] })) }`, 'nacht', 'nacht')
P('stress-termine-nacht-wach', 'awake night screen with long events', `${busy()}\ncard._nightAwake = true`, 'jetzt', 'nacht')
P('stress-ov-termin', 'event overlay with long title, place and description', `${busy()}\n${openFirstEvent}`)
P('stress-ov-scroll', 'event overlay whose long description and long list make the body scroll, keys stay in view', `card.confirm({ cap: 'Termin', title: ${J(TITLE)}, sub: ${J(PLACE)}, text: ${J(DESC + ' ' + DESC)}, list: Array.from({ length: 14 }, (_, i) => (8 + i) + ':00 bis ' + (8 + i) + ':45 · Unterrichtsfach mit langem Namen ' + i), keys: [['ov-close', 'Schließen', '']] })`)
P('stress-ov-termin-wort', 'event overlay with unbreakable words', `${busy(J(WORD), J(WORD))}\n${openFirstEvent}`)
// dinner and tomorrow line
// media: title, artist, album, station
P('stress-medien-titel', 'long track title, artist and album on Jetzt', media({ source: 'Gute Musik', media_title: TITLE, media_artist: 'Die Kapelle der Freiwilligen Feuerwehr Sankt Peter-Ording', media_album_name: PLACE }))
P('stress-medien-titel-musik', 'long track title, artist and album on Musik', media({ source: 'Gute Musik', media_title: TITLE, media_artist: 'Die Kapelle der Freiwilligen Feuerwehr Sankt Peter-Ording', media_album_name: PLACE }), 'musik')
P('stress-medien-wort', 'unbreakable track title and artist on Jetzt', media({ source: 'Gute Musik', media_title: WORD, media_artist: WORD, media_album_name: WORD }))
P('stress-medien-wort-musik', 'unbreakable track title and artist on Musik', media({ source: 'Gute Musik', media_title: WORD, media_artist: WORD, media_album_name: WORD }), 'musik')
P('stress-medien-sender', 'unknown station with a very long name on Jetzt', media({ source: 'Radio Nordseewelle Nachrichten Wetter und Verkehr rund um die Uhr', media_channel: 'Radio Nordseewelle Nachrichten Wetter und Verkehr rund um die Uhr' }))
P('stress-medien-sender-musik', 'unknown station with a very long name on Musik', media({ source: 'Radio Nordseewelle Nachrichten Wetter und Verkehr rund um die Uhr', media_channel: 'Radio Nordseewelle Nachrichten Wetter und Verkehr rund um die Uhr' }), 'musik')
// transparent like a real broadcaster logo: neutral grey marks that read on a light and a dark ground, the frame touches all four edges
const WIDE_LOGO = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect x="4" y="4" width="392" height="192" rx="24" fill="none" stroke="#8a9099" stroke-width="8"/><rect x="28" y="28" width="344" height="144" rx="12" fill="#5c6068"/><text x="200" y="118" font-size="64" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#e4e6e9">NDR 2</text></svg>')
P('musik-sender-logo', 'station with a wide logo on Musik, nothing may be cut', media({ source: 'NDR 2', media_channel: 'NDR 2', entity_picture: WIDE_LOGO }), 'musik')
for (const phase of ['abend', 'nacht']) P(`musik-sender-logo-${phase}`, `station with a wide logo on Musik, ${phase} phase`, media({ source: 'NDR 2', media_channel: 'NDR 2', entity_picture: WIDE_LOGO }), 'musik', phase)
// the demo favourites with long names and metas (a patch of the raw config, the card normalises it)
const longStations = `card._demoPatch = { favorites: ['Küstenwelle', 'Radio Leuchtturm', 'Hafenfunk'].map((n, i) => ({ name: ${J('Radio Nordseewelle Nachrichten')} + i, meta: ${J('Norddeutschland und Schleswig-Holstein')}, source: n }))
  .concat(['Gute Musik', 'Lieblinge', 'Familienmix'].map(n => ({ name: ${J('Die allerschönsten Lieder')} + ' ' + n, kind: 'playlist', source: n }))) }`
P('stress-medien-listen', 'long station and playlist names on Musik', `${longStations}\n${media({ source: 'NDR 2' })}`, 'musik')
P('stress-medien-sender-tasten', 'long station names on the dial keys of Jetzt', `${longStations}\n${media({ source: 'NDR 2' })}`)
// radio on air: the demo stations, each as the player reports it (one without a source, its show after a bullet)
const ON_AIR = {
  kuestenwelle: { source: 'Küstenwelle', media_channel: 'Küstenwelle', media_title: 'Küstenlicht', media_artist: 'Nordlicht Collective' },
  leuchtturm: { source: null, media_channel: 'Radio Leuchtturm', media_title: 'Morgenrot', media_artist: 'Die Möwen' },
  hafenfunk: { source: null, media_channel: 'Hafenfunk • Jazz am Abend mit Jonas', media_title: 'Blue Harbor', media_artist: 'Trio Nordwind' },
}
for (const [k, a] of Object.entries(ON_AIR)) {
  P(`radio-${k}`, `${k} on air on Jetzt: word mark, song, Stopp and the next station`, `${media({ ...a, entity_picture: null, volume_level: 0.16 })}`)
  P(`radio-${k}-musik`, `${k} on air on Musik`, `${media({ ...a, entity_picture: null, volume_level: 0.16 })}`, 'musik')
}
for (const phase of ['morgen', 'abend', 'nacht']) P(`radio-hafenfunk-${phase}`, `Hafenfunk on air on Jetzt, ${phase} phase`, `${media({ ...ON_AIR.hafenfunk, entity_picture: null })}`, 'jetzt', phase)
P('stress-radio-titel', 'a station on air with a long song, artist and show', `${media({ source: null, media_channel: `Hafenfunk • ${TITLE}`, media_title: TITLE, media_artist: 'Die Kapelle der Freiwilligen Feuerwehr Sankt Peter-Ording' })}`)
P('stress-radio-wort', 'a station on air with an unbreakable song and artist', `${media({ source: null, media_channel: 'Hafenfunk', media_title: WORD, media_artist: WORD })}`)
P('stress-radio-wortmarke', 'a station without a logo: its long name as the word mark', `${longStations}\n${media({ source: 'NDR 2', media_channel: 'NDR 2', media_title: 'Küstenlicht', media_artist: 'Nordlicht Collective', entity_picture: null })}`)
P('stress-radio-wortmarke-musik', 'a station without a logo on Musik: its long name as the word mark', `${longStations}\n${media({ source: 'NDR 2', media_channel: 'NDR 2', media_title: 'Küstenlicht', media_artist: 'Nordlicht Collective', entity_picture: null })}`, 'musik')
// energy: all four sources at once (three plants and the grid) used to run into each other in one line
const sources = (dach, balkon, zaun, grid, batt, home) => fake(`{ 'sensor.demo_solar_dach': ${ent(dach)}, 'sensor.demo_solar_balkon': ${ent(balkon)}, 'sensor.demo_solar_zaun': ${ent(zaun)},
  'sensor.demo_netz': ${ent(grid)}, 'sensor.demo_akku_leistung': ${ent(batt)}, 'sensor.demo_verbrauch': ${ent(home)} }`)
const fourSources = sources('3600', '519', '241', '611', '-216', '4700')
P('energie-vier-quellen', 'energy legend with three plants and the grid', fourSources)
P('energie-vier-quellen-gross', 'energy legend with four sources in the kW range', sources('9870', '1820', '1110', '11900', '-216', '24700'))
P('energie-fuenf-quellen', 'energy legend with all five sources: three plants, the battery and the grid delivering', sources('2100', '519', '241', '1611', '1830', '6300'))
P('energie-vier-quellen-abend', 'energy legend with four sources, evening', fourSources, 'jetzt', 'abend')
// weather warnings
P('stress-warnungen', 'three warnings with long names on Wetter', warnings, 'wetter')
P('stress-warnungen-nacht', 'three warnings with long names on Wetter at night', warnings, 'wetter', 'nacht')
P('stress-ov-warnung', 'warning overlay with long texts', `${warnings}\ncard.wtOpen(card.warnings(new Date())[0].id)`, 'wetter')
P('stress-ov-warnung-wort', 'warning overlay of the unbreakable name', `${warnings}\ncard.wtOpen(card.warnings(new Date())[2].id)`, 'wetter')
P('stress-ov-wetter-tag', 'weather day overlay with the long warnings', `${warnings}\ncard.wtDayOpen(card.week(new Date()).cols[0].ts)`, 'wetter')
// night house rows: the light that is still on carries its own long name
P('stress-nacht-haus', 'long name of the light still on, other checks done',
  `card._demoPatch = { night: { scene: 'script.demo_gute_nacht', checks: [{ entity: 'cover.demo_terrasse' }, { entity: 'light.demo_erdgeschoss', name: ${J(PLACE)} }, { entity: 'cover.demo_garage' }, { entity: 'switch.demo_lichterkette' }] } }\n` +
  fake(`{ 'input_boolean.demo_nacht': { state: 'on', last_changed: new Date().toISOString(), attributes: {} }, 'cover.demo_terrasse': ${ent('closed', { current_position: 0, friendly_name: 'Terrasse' })}, 'cover.demo_garage': ${ent('closed', { device_class: 'garage', friendly_name: 'Garage' })}, 'switch.demo_lichterkette': ${ent('off', { friendly_name: 'Lichterkette' })}, 'light.demo_erdgeschoss': ${ent('on', { friendly_name: 'Erdgeschoss' })} }`),
  'nacht', 'nacht')

// ----- layout combinations (plan 7.3): which sections exist changes the grid, the main band and the footer -----
const MIN = { weather: null, calendars: [], scenes: [], lights: [], cover: null, media_player: null, energy: null, night: {} }
const SOLAR = [{ entity: 'sensor.demo_solar_dach', name: 'Dach' }, { entity: 'sensor.demo_solar_balkon', name: 'Balkon' }, { entity: 'sensor.demo_solar_zaun', name: 'Zaun' }]
const N = (id, desc, patch, { night = false, phases = ['morgen', 'tag', 'abend', 'nacht'], aspects = ASPECTS } = {}) => {
  for (const phase of phases) {
    if (phase === 'nacht' && night) add(`${id}-nacht-ruht`, 'plain', 'nacht', 'nacht', `${desc}, night view at rest`, '', patch, aspects)
    else if (phase === 'nacht') add(`${id}-nacht-wach`, 'plain', 'jetzt', 'nacht', `${desc}, Jetzt at night, touched awake`, 'card._nightAwake = true', patch, aspects)
    else if (!night) add(`${id}-${phase}`, 'plain', 'jetzt', phase, `${desc}, ${phase}`, '', patch, aspects)
  }
}
N('min-clock', 'nothing configured but the clock', MIN)
N('min-clock', 'nothing configured but the clock', MIN, { night: true, phases: ['nacht'] })
N('only-weather', 'only the weather configured', { ...MIN, weather: 'weather.demo_kueste' })
N('only-weather', 'only the weather configured', { ...MIN, weather: 'weather.demo_kueste' }, { night: true, phases: ['nacht'] })
N('no-energy', 'no energy footer', { energy: null })
N('no-controls', 'no controls band', { media_player: null, lights: [], cover: null })
N('no-scenes', 'no scenes', { scenes: [] })
N('no-calendars', 'no calendars: the next hours of the weather in the agenda column', { calendars: [] })
N('no-calendars', 'no calendars', { calendars: [] }, { night: true, phases: ['nacht'] })
N('no-calendars-no-weather', 'neither calendars nor weather', { calendars: [], weather: null })
N('no-calendars-no-weather', 'neither calendars nor weather', { calendars: [], weather: null }, { night: true, phases: ['nacht'] })
N('music-only-controls', 'controls band with music only', { lights: [], cover: null })
N('lights-only-controls', 'controls band with lights and cover only', { media_player: null })
N('six-lights', 'six lights: the canvas shows its own number', { lights: ['light.demo_esstisch', 'light.demo_wohnzimmer', 'light.demo_stehlampe', 'light.demo_extra_1', 'light.demo_extra_2', 'light.demo_extra_3'].map(entity => ({ entity })) })
N('four-scenes', 'four scenes in every phase', { scenes: ['Morgen', 'Abend', 'Weg', 'Kino'].map((name, i) => ({ entity: `script.demo_s${i}`, name, sub: 'Demo', icon: ['morgen', 'abend', 'weg', 'abend'][i], phases: ['morning', 'day', 'evening'] })) }, { aspects: ['4:3', '16:10'] })
N('no-house', 'night view without the house column', { night: {} }, { night: true, phases: ['nacht'] })
N('energy-no-batteries', 'energy footer without batteries', { energy: { home: 'sensor.demo_verbrauch', grid: 'sensor.demo_netz', solar: SOLAR, battery: 'sensor.demo_akku_leistung' } }, { phases: ['tag', 'abend'] })
N('energy-solar-only', 'energy footer with the solar mix only', { energy: { solar: SOLAR } }, { phases: ['tag', 'abend'] })

const ids = new Set()
for (const s of STATES) { const k = `${s.id}@${s.aspect}`; if (ids.has(k)) throw new Error(`duplicate state ${k}`); ids.add(k) }
export default STATES
