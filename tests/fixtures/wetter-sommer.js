// Layout fixture for the Wetter tab: 29 degrees, UV 7, no warning, heat and laundry hints (daytime sun faked)
// Run: node tools/shot.mjs out.png --bundle --view wetter --phase tag --fixture tests/fixtures/wetter-sommer.js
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

const real2 = card.st.bind(card);
setup(
  Array.from({ length: 168 }, (_, i) => { const h = hr(i), a = Math.max(0, Math.cos((h - 13) / 24 * 2 * Math.PI)); return H(i, { temperature: Math.round((21 + 8 * Math.cos((h - 15) / 24 * 2 * Math.PI)) * 10) / 10, condition: h >= 6 && h < 21 ? (h > 16 && h < 19 ? 'partlycloudy' : 'sunny') : 'clear-night',
    humidity: 48, uv_index: h >= 8 && h <= 18 ? Math.round(7 * a * 10) / 10 : 0, pressure: 1018 + i * 0.05, wind_gust_speed: 18, wind_speed: 9, wind_bearing: 90, precipitation_probability: 0 }); }),
  [D(0, { condition: 'sunny', temperature: 28, templow: 16 }), D(1, { condition: 'sunny', temperature: 29, templow: 17 }), D(2, { condition: 'partlycloudy', temperature: 27, templow: 16 }), D(3, { condition: 'sunny', temperature: 26, templow: 15 }),
    D(4, { condition: 'lightning-rainy', temperature: 24, templow: 15, precipitation: 9, precipitation_probability: 70 }), D(5, { condition: 'rainy', temperature: 20, templow: 14, precipitation: 4, precipitation_probability: 60 }), D(6, { condition: 'cloudy', temperature: 21, templow: 13 }), D(7, { condition: 'sunny', temperature: 24, templow: 13 })],
  { state: 'sunny', attrs: { temperature: 27.2, apparent_temperature: 28.4, humidity: 46, pressure: 1018.2, wind_speed: 9, wind_gust_speed: 18, wind_bearing: 90, visibility: 24, cloud_coverage: 10 } }, 27.2,
  dwd(0, []), dwd(0, []));
fake['sun.sun'] = { state: 'above_horizon', attributes: { next_rising: at(1, 5), next_setting: new Date(t0 + 2 * HOUR).toISOString() } };
card.st = id => fake[id] || real(id);
