// Layout fixture: today and tomorrow free, three appointments later in the week ("Demnächst").
// Run: node tools/shot.mjs out.png --view jetzt --phase tag --fixture tests/fixtures/agenda-soon.js
const day = (n, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, m, 0, 0); return d; };
const at = (n, h, title, src, srcName, sub = '') => ({ start: day(n, h), end: day(n, h + 1), allDay: false, title, sub, src, srcName, desc: '', loc: '' });
card.fetchCalendars = async () => {};
card.cal = { demo: [
  at(3, 16, 'Zahnarzt', 'filled', 'Familie', 'Praxis am Markt'),
  { start: day(4, 0), end: day(6, 0), allDay: true, title: 'Herbstferien', sub: '', src: 'haus', srcName: 'Haus', desc: '', loc: '' },
  at(5, 10, 'Flohmarkt', 'filled', 'Familie'),
] };
