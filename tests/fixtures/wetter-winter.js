// Layout fixture for the Wetter tab: minus 4 degrees, snow, fog with 0.6 km visibility, frost, no warning
// Run: node tools/shot.mjs out.png --bundle --view wetter --phase tag --fixture tests/fixtures/wetter-winter.js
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

setup(
  Array.from({ length: 168 }, (_, i) => { const h = hr(i); return H(i, { temperature: Math.round((-1 + 3 * Math.cos((h - 14) / 24 * 2 * Math.PI)) * 10) / 10 - (i < 12 ? 1 : 0), condition: i < 6 ? 'fog' : i >= 8 && i <= 16 ? 'snowy' : 'cloudy',
    precipitation: i >= 8 && i <= 16 ? 0.6 : 0, precipitation_probability: i >= 8 && i <= 16 ? 80 : 10, humidity: 92, pressure: 1022 - i * 0.1, wind_gust_speed: 14, wind_speed: 6, wind_bearing: 45 }); }),
  [D(0, { condition: 'fog', temperature: 0, templow: -4 }), D(1, { condition: 'snowy', temperature: 1, templow: -3, precipitation: 5, precipitation_probability: 80 }), D(2, { condition: 'snowy-rainy', temperature: 2, templow: -1, precipitation: 3, precipitation_probability: 60 }),
    D(3, { condition: 'cloudy', temperature: 3, templow: 0 }), D(4, { condition: 'hail', temperature: 3, templow: 1, precipitation: 2, precipitation_probability: 55 }), D(5, { condition: 'fog', temperature: 1, templow: -2 }), D(6, { condition: 'partlycloudy', temperature: 4, templow: -1 }), D(7, { condition: 'sunny', temperature: 5, templow: -2 })],
  { state: 'fog', attrs: { temperature: -3.6, apparent_temperature: -7.1, humidity: 94, pressure: 1022.3, wind_speed: 6, wind_gust_speed: 14, wind_bearing: 45, visibility: 0.6, cloud_coverage: 100 } }, -3.6,
  dwd(0, []), dwd(0, []));
