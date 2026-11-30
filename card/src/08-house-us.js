// ---------- demo household 'us': the 'family' house in en-US, °F, 12 h, MDY, Sunday first (spec §12.1, contracts §12) ----------
// Data only, no new strings: the names are the English demo.family.* values. HOUSES.family is read lazily, on first
// access of HOUSES.us, never at evaluation time (file order must not matter).

(() => {
  const c2f = c => Math.round((c * 9 / 5 + 32) * 10) / 10;
  const kmh2mph = v => Math.round(v / 1.609344 * 10) / 10;
  const hpa2psi = v => Math.round(v / 68.9476 * 100) / 100;
  const num = (a, k, f) => (typeof a[k] === 'number' ? { [k]: f(a[k]) } : {});

  const build = () => {
    const fam = HOUSES.family;
    // German family names to English, longest first so composed names ("<area> <noun>") translate piece by piece
    const pairs = Object.keys(STRINGS.de).filter(k => k.startsWith('demo.family.') && STRINGS.en[k] !== undefined && STRINGS.en[k] !== STRINGS.de[k]).map(k => [STRINGS.de[k], STRINGS.en[k]]);
    const map = new Map(pairs), esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(pairs.map(p => esc(p[0])).sort((a, b) => b.length - a.length).join('|'), 'g');
    const en = s => (typeof s === 'string' ? s.replace(re, m => map.get(m)) : s);

    const entity = e => {
      const a = { ...e.attributes };
      if (a.friendly_name) a.friendly_name = en(a.friendly_name);
      let state = e.state;
      if (a.unit_of_measurement === '°C') { a.unit_of_measurement = '°F'; state = String(c2f(Number(state))); }
      if (e.id.startsWith('climate.')) {
        Object.assign(a, num(a, 'current_temperature', c2f), num(a, 'temperature', c2f), num(a, 'min_temp', c2f), num(a, 'max_temp', c2f));
        a.target_temp_step = 1;
      }
      if (e.id.startsWith('weather.')) Object.assign(a, num(a, 'temperature', c2f), num(a, 'wind_speed', kmh2mph), num(a, 'pressure', hpa2psi), { temperature_unit: '°F', wind_speed_unit: 'mph', pressure_unit: 'psi' });
      return { ...e, state, attributes: a, ...(e.name ? { name: en(e.name) } : {}) };
    };
    const fc = now => {
      const f = fam.forecast(now), conv = x => ({ ...x, ...num(x, 'temperature', c2f), ...num(x, 'templow', c2f), ...num(x, 'apparent_temperature', c2f),
        ...num(x, 'wind_speed', kmh2mph), ...num(x, 'wind_gust_speed', kmh2mph) });
      return { hourly: f.hourly.map(conv), daily: f.daily.map(conv) };
    };
    const wrapEvents = make => now => make(now).map(ev => ({ ...ev, summary: en(ev.summary) }));
    return {
      ...fam, id: 'us', lang: 'en', units: 'us',
      locale: { language: 'en', number_format: 'comma_decimal', time_format: '12', date_format: 'MDY', first_weekday: 'sunday', time_zone: 'local' },
      floors: fam.floors.map(f => ({ ...f, name: en(f.name) })),
      areas: fam.areas.map(a => ({ ...a, name: en(a.name) })),
      devices: fam.devices.map(d => ({ ...d, name: en(d.name) })),
      entities: fam.entities.map(entity),
      calendars: Object.fromEntries(Object.entries(fam.calendars).map(([k, make]) => [k, wrapEvents(make)])),
      forecast: fc,
      todo: Object.fromEntries(Object.entries(fam.todo).map(([k, items]) => [k, items.map(x => ({ ...x, summary: en(x.summary) }))])),
    };
  };
  let cached = null;
  Object.defineProperty(HOUSES, 'us', { enumerable: true, configurable: true, get: () => cached || (cached = build()) });
})();
