// Layout fixture for the Wetter tab: storm night, a level 3 gust warning active now, a level 1 tomorrow, a 14 mm rain block
// Run: node tools/shot.mjs out.png --bundle --view wetter --phase tag --fixture tests/fixtures/wetter-sturm.js
const OUT = ['sensor.demo_aussen'];
const real = card.st.bind(card), HOUR = 36e5, t0 = Math.floor(Date.now() / HOUR) * HOUR, fake = {};
const H = (i, o) => ({ datetime: new Date(t0 + i * HOUR).toISOString(), condition: 'cloudy', temperature: 8, apparent_temperature: 6, dew_point: 5, humidity: 80, cloud_coverage: 90,
  precipitation: 0, precipitation_probability: 5, pressure: 1010, uv_index: 0, wind_bearing: 230, wind_speed: 15, wind_gust_speed: 25, ...o });
const hr = i => new Date(t0 + i * HOUR).getHours();
const day = k => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + k); };
const at = (k, h) => { const d = day(k); d.setHours(h); return d.toISOString(); };
const D = (k, o) => ({ datetime: day(k).toISOString(), condition: 'cloudy', temperature: 12, templow: 6, precipitation: 0, precipitation_probability: 10, wind_gust_speed: 30, ...o });
const dwd = (n, ws) => ({ state: String(ws.length), attributes: { warning_count: ws.length, ...Object.fromEntries(ws.flatMap((w, i) => Object.entries({ name: w.name, level: w.level, headline: `Amtliche WARNUNG vor ${w.name}`,
  description: w.text || '', instruction: w.todo ? `Hinweis auf: \n · ${w.note}\n\nHandlungsempfehlungen: \n · ${w.todo.join('\n · ')}` : '', start: w.start, end: w.end, parameters: w.params || {} }).map(([k, v]) => [`warning_${i + 1}_${k}`, v]))) } });
const setup = (hourly, daily, wx, temp, dwdCur, dwdPre) => {
  const ent = (state, attributes = {}) => ({ state: String(state), attributes });
  for (const id of OUT) fake[id] = ent(temp);
  fake['weather.demo_kueste'] = ent(wx.state, wx.attrs);
  fake['sensor.demo_warnung_aktuell'] = dwdCur;
  fake['sensor.demo_warnung_vorab'] = dwdPre;
  card.st = id => fake[id] || real(id);
  card.sv = id => { const s = card.st(id); return s ? s.state : undefined; };
  // the live forecast subscription must not overwrite the fixture
  card.fc = { get hourly() { return hourly; }, set hourly(v) {}, get daily() { return daily; }, set daily(v) {} };
};

const g = i => Math.round(32 + 45 * Math.exp(-(((i - 8) / 4) ** 2)));
setup(
  Array.from({ length: 168 }, (_, i) => H(i, { temperature: Math.round((10 - i * 0.12 + (i > 14 ? 1.5 : 0)) * 10) / 10, condition: i >= 5 && i <= 14 ? (i >= 7 && i <= 11 ? 'pouring' : 'rainy') : i < 5 ? 'windy' : 'cloudy',
    precipitation: i >= 5 && i <= 14 ? 1.55 : 0, precipitation_probability: i >= 5 && i <= 14 ? 90 : 15, pressure: 1003 - i * 0.35 + (i > 12 ? (i - 12) * 0.9 : 0), wind_speed: g(i) * 0.6, wind_gust_speed: g(i), wind_bearing: i < 10 ? 225 : 270 })),
  [D(0, { condition: 'rainy', temperature: 11, templow: 7, precipitation: 14, precipitation_probability: 90, wind_gust_speed: 75 }), D(1, { condition: 'windy', temperature: 12, templow: 6, precipitation: 3, precipitation_probability: 60, wind_gust_speed: 58 }),
    D(2, { condition: 'cloudy', temperature: 10, templow: 5 }), D(3, { condition: 'partlycloudy', temperature: 13, templow: 4 }), D(4, { condition: 'sunny', temperature: 14, templow: 3 }),
    D(5, { condition: 'rainy', temperature: 11, templow: 6, precipitation: 6, precipitation_probability: 80 }), D(6, { condition: 'cloudy', temperature: 9, templow: 5 }), D(7, { condition: 'fog', temperature: 8, templow: 2 })],
  { state: 'windy', attrs: { temperature: 9.8, apparent_temperature: 5.2, humidity: 88, pressure: 1003.4, wind_speed: 38, wind_gust_speed: 62, wind_bearing: 225, visibility: 8.2, cloud_coverage: 100 } }, 9.8,
  dwd(1, [{ name: 'STURMBÖEN', level: 3, start: new Date(t0 - 2 * HOUR).toISOString(), end: new Date(t0 + 9 * HOUR).toISOString(), params: { 'Böen': '75-95 [km/h]', Windrichtung: 'west', 'Exponierte Böen': '~110 [km/h]' },
    text: 'Es treten Sturmböen mit Geschwindigkeiten bis 95 km/h (26 m/s, 51 kn, Bft 10) aus westlicher Richtung auf. In Schauernähe sind schwere Sturmböen möglich.', note: 'umherfliegende Gegenstände', todo: ['Gegenstände im Freien sichern', 'Aufenthalt im Freien meiden'] }]),
  dwd(1, [{ name: 'WINDBÖEN', level: 1, start: at(1, 12), end: at(1, 23), params: { 'Böen': '<60 [km/h]', Windrichtung: 'west' }, text: 'Es treten Windböen bis 60 km/h aus westlicher Richtung auf.', note: 'lose Gegenstände', todo: ['lose Gegenstände sichern'] }]));
