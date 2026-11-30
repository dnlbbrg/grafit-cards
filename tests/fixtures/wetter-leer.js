// Layout fixture for the Wetter tab: no forecast, DWD unavailable, nothing measured
// Run: node tools/shot.mjs out.png --bundle --view wetter --phase tag --fixture tests/fixtures/wetter-leer.js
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

const gone = { state: 'unavailable', attributes: {} };
for (const id of OUT) fake[id] = gone;
fake['weather.demo_kueste'] = gone;
fake['sensor.demo_warnung_aktuell'] = gone;
fake['sensor.demo_warnung_vorab'] = gone;
card.st = id => fake[id] || real(id);
card.sv = id => { const s = card.st(id); return s ? s.state : undefined; };
card.fc = { get hourly() { return []; }, set hourly(v) {}, get daily() { return []; }, set daily(v) {} };
