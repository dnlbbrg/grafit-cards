// ---------- demo household 'flat' (contracts §12, spec §12.1): 4 areas, 9 lights, 2 covers, 1 thermostat, 1 player, weather, 2 calendars ----------
// Data only, invented names. Viewer-visible names are demo.flat.* keys (04-strings-*.js), read once at evaluation time.
// It proves tier small and is the default of `demo: true` in the v2 cards.
HOUSES.flat = (() => {
  const n = key => t(`demo.flat.${key}`, undefined, 'de');
  const area = (id, key) => ({ area_id: id, name: n(`area_${key}`), floor_id: null });
  const light = (id, key, areaId, on) => ({ id: `light.${id}`, area_id: areaId, state: on ? 'on' : 'off',
    attributes: { friendly_name: n(`light_${key}`), supported_color_modes: ['brightness'], ...(on ? { brightness: 180 } : {}) } });
  const cover = (id, key, areaId, deviceId, pos) => ({ id: `cover.${id}`, device_id: deviceId, area_id: areaId, state: pos > 0 ? 'open' : 'closed',
    attributes: { friendly_name: n(`cover_${key}`), device_class: 'blind', current_position: pos, supported_features: 15 } });
  const weather = (now) => {
    const h = demoForecast(now).hourly[0];
    return { state: h.condition, attributes: { friendly_name: n('weather'), temperature: h.temperature, humidity: h.humidity, pressure: h.pressure,
      wind_speed: h.wind_speed, wind_bearing: h.wind_bearing, temperature_unit: '°C', wind_speed_unit: 'km/h', pressure_unit: 'hPa', supported_features: 3 } };
  };
  return {
    id: 'flat', lang: 'de',
    floors: [],
    areas: [area('living', 'living'), area('kitchen', 'kitchen'), area('bedroom', 'bedroom'), area('bath', 'bath')],
    devices: [
      { id: 'dev_blinds_living', area_id: 'living', name: n('device_blinds_living') },
      { id: 'dev_blinds_bedroom', area_id: 'bedroom', name: n('device_blinds_bedroom') },
      { id: 'dev_thermostat', area_id: 'living', name: n('device_thermostat') },
      { id: 'dev_speaker', area_id: 'living', name: n('device_speaker') },
    ],
    entities: [
      light('living_ceiling', 'living_ceiling', 'living', true), light('living_floor', 'living_floor', 'living', true), light('living_shelf', 'living_shelf', 'living', false),
      light('kitchen_ceiling', 'kitchen_ceiling', 'kitchen', true), light('kitchen_counter', 'kitchen_counter', 'kitchen', false),
      light('bedroom_ceiling', 'bedroom_ceiling', 'bedroom', false), light('bedroom_bedside', 'bedroom_bedside', 'bedroom', false),
      light('bath_ceiling', 'bath_ceiling', 'bath', false), light('bath_mirror', 'bath_mirror', 'bath', false),
      cover('living_blinds', 'living', 'living', 'dev_blinds_living', 100), cover('bedroom_blinds', 'bedroom', 'bedroom', 'dev_blinds_bedroom', 0),
      { id: 'climate.living', device_id: 'dev_thermostat', area_id: 'living', state: 'heat', attributes: { friendly_name: n('climate_living'),
        hvac_modes: ['off', 'heat'], hvac_action: 'idle', current_temperature: 21.4, temperature: 21, min_temp: 5, max_temp: 30, target_temp_step: 0.5, supported_features: 1 } },
      { id: 'media_player.living_speaker', device_id: 'dev_speaker', area_id: 'living', state: 'paused', attributes: { friendly_name: n('player_living'),
        media_title: n('track_title'), media_artist: n('track_artist'), media_duration: 214, media_position: 62, volume_level: 0.3, supported_features: 21949 } },
      { id: 'weather.home', ...weather(new Date()) },
      { id: 'calendar.flat_private', state: 'off', attributes: { friendly_name: n('calendar_private') } },
      { id: 'calendar.flat_waste', state: 'off', attributes: { friendly_name: n('calendar_waste') } },
    ],
    labels: [], energy: null, todo: {},
    calendars: {
      'calendar.flat_private': now => [
        demoTimed(n('event_dinner'), demoAt(dayStart(now), 19, 30), demoAt(dayStart(now), 22)),
        demoTimed(n('event_dentist'), demoAt(addDays(dayStart(now), 1), 8, 30), demoAt(addDays(dayStart(now), 1), 9, 15)),
      ],
      'calendar.flat_waste': now => [demoAllDay(n('event_waste'), addDays(dayStart(now), 1))],
    },
    forecast: now => demoForecast(now),
    sim: (world, now) => { const w = weather(now); world.put('weather.home', w.state, w.attributes); },
  };
})();
