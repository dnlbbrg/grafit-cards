// Layout fixture: a busy day, music playing, a light chain still on.
// Run: node tools/shot.mjs out.png --phase nacht --fixture tests/fixtures/busy-day.js
const day = new Date(); day.setHours(0, 0, 0, 0);
while (day.getDay() !== 2) day.setDate(day.getDate() + 1); // next Tuesday
const at = (h, m = 0, d = day) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);
const ev = (src, srcName, title, s, e, sub = '') => ({ start: s, end: e, allDay: false, title, sub, desc: '', loc: '', src, srcName });
const allDay = (src, srcName, title, d0, d1) => ({ start: d0, end: d1, allDay: true, title, sub: '', desc: '', loc: '', src, srcName });
const today = new Date(); today.setHours(0, 0, 0, 0);
const prev = new Date(day); prev.setDate(prev.getDate() - 1);
const next = new Date(day); next.setDate(next.getDate() + 1);
card.cal = {
  'calendar.demo_ben': [
    ev('accent', 'Ben', 'Schwimmen', at(17), at(18, 30), 'Hallenbad, Tasche packen'),
  ],
  'calendar.demo_familie': [ev('filled', 'Familie', 'Zahnarzt', at(15, 30), at(16, 15), 'Praxis am Markt'),
    ev('filled', 'Familie', 'Elternabend', at(19, 30), at(21), 'Schule, Raum 12')],
  'calendar.demo_haus': [allDay('outline', 'Haus', 'Gelber Sack', next, new Date(next.getTime() + 864e5))],
};
card.targetDay = () => new Date(day);
const fake = {
  'switch.demo_lichterkette': { state: 'on', attributes: {} },
  'sensor.demo_wecker': { state: at(6, 30).toISOString(), attributes: {} },
  'media_player.demo_kueche': { state: 'playing', attributes: { source: 'Gute Musik', media_title: 'Time (You and I)', media_artist: 'Khruangbin', media_album_name: 'Mordechai',
    volume_level: 0.18, media_duration: 268, media_position: 102, media_position_updated_at: new Date().toISOString(), shuffle: true, repeat: 'off' } },
};
const real = card.st.bind(card);
card.st = id => fake[id] || real(id);
card.sv = id => { const s = card.st(id); return s ? s.state : undefined; };
