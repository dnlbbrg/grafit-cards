// Layout fixture: appointments with titles and places far too long for their column, today and tomorrow.
// Run: node tools/shot.mjs out.png --view jetzt --phase tag --fixture tests/fixtures/long-text.js
const today = new Date(); today.setHours(0, 0, 0, 0);
const tmr = new Date(today); tmr.setDate(tmr.getDate() + 1);
const after = new Date(tmr); after.setDate(after.getDate() + 1);
const at = (d, h, m = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);
// later today when there is room before midnight, else it lands tomorrow: both blocks get long text either way
const soon = min => new Date(Date.now() + min * 60000);
const long = 'Gemeindezentrum an der Hauptstraße 103, Hinterhaus, dritter Stock, Raum Siebzehn bei Familie Mustermann';
const ev = (title, s, e, sub = long) => ({ start: s, end: e, allDay: false, title, sub, desc: '', loc: '', src: 'filled', srcName: 'Familie' });
const allDay = (title, d0, d1) => ({ start: d0, end: d1, allDay: true, title, sub: long, desc: '', loc: '', src: 'filled', srcName: 'Familie' });
card.cal = {
  'calendar.filled': [
    ev('Jahreshauptversammlung des Fördervereins mit anschließendem Grillfest', soon(120), soon(150)),
    ev('Probe für das Weihnachtskonzert in der Aula', soon(160), soon(170)),
    allDay('Herbstferien: Kirchenkreis-Freizeit im Sauerland mit Übernachtung', tmr, after),
    ev('Abholung vom Bahnhof mit dem großen Auto und Gepäck', at(tmr, 9), at(tmr, 10)),
  ],
};
card.calAt = Date.now();
card.invalidate();
