// ---------- demo household 'family': 2 floors, 12 areas, 40 lights, 10 covers, every kind (spec §12.1, contracts §12) ----------
// Data only, invented names. Viewer-visible German names are demo.family.* keys, resolved here in the house language.

HOUSES.family = (() => {
  const n = (key, vars) => t(`demo.family.${key}`, vars, 'de');
  const floors = [{ floor_id: 'ground', name: n('floor.ground'), level: 0 }, { floor_id: 'upper', name: n('floor.upper'), level: 1 }];
  // area id -> [floor, lights, covers]
  const plan = {
    living: ['ground', 6, 2], kitchen: ['ground', 5, 1], dining: ['ground', 3, 1], hall: ['ground', 3, 0], office: ['ground', 3, 1], garage: ['ground', 2, 0],
    bedroom: ['upper', 4, 1], nursery: ['upper', 3, 1], kids: ['upper', 4, 2], bath: ['upper', 3, 0], landing: ['upper', 2, 0], studio: ['upper', 2, 0],
  };
  // the office has no sensor of its own: its area setting in HA points at two hidden readings (issue #8)
  const SET = { office: ['sensor.office_air_temperature', 'sensor.office_air_humidity'] };
  const areas = Object.entries(plan).map(([area_id, [floor_id]]) => ({ area_id, name: n(`area.${area_id}`), floor_id,
    temperature_entity_id: SET[area_id] ? SET[area_id][0] : null, humidity_entity_id: SET[area_id] ? SET[area_id][1] : null }));
  const devices = [], entities = [];
  const dev = (id, area_id, name) => { devices.push({ id, area_id, name }); return id; };
  const add = (id, state, attributes, extra = {}) => entities.push({ id, state, attributes, ...extra });

  // lights: the device carries the area on the even ones, the entity on the odd ones (both paths of the area rule)
  const LIGHT_NOUNS = ['ceiling', 'lamp', 'spots', 'strip', 'floor', 'pendant'];
  let li = 0;
  for (const [area_id, [, lights]] of Object.entries(plan)) {
    for (let i = 0; i < lights; i++, li++) {
      const name = `${n(`area.${area_id}`)} ${n(`light.${LIGHT_NOUNS[i]}`)}`, id = `light.${area_id}_${LIGHT_NOUNS[i]}`;
      const d = dev(`dev_${id.slice(6)}`, area_id, name), on = li % 3 === 0;
      add(id, on ? 'on' : 'off', { friendly_name: name, supported_color_modes: i % 2 ? ['brightness'] : ['color_temp', 'xy'], ...(on ? { brightness: 120 + (li % 5) * 25 } : {}), supported_features: 0 },
        i % 2 ? { device_id: d, area_id } : { device_id: d });
    }
  }
  // covers: 4 = open | close | stop | position
  let ci = 0;
  for (const [area_id, [, , covers]] of Object.entries(plan)) {
    for (let i = 0; i < covers; i++, ci++) {
      const noun = area_id === 'kids' ? 'shutter' : 'blind', id = `cover.${area_id}_${noun}${covers > 1 ? `_${i + 1}` : ''}`;
      const name = `${n(`area.${area_id}`)} ${n(`cover.${noun}`)}${covers > 1 ? ` ${i + 1}` : ''}`;
      const pos = [0, 100, 35, 70][ci % 4];
      add(id, pos === 0 ? 'closed' : 'open', { friendly_name: name, device_class: noun === 'shutter' ? 'shutter' : 'blind', current_position: pos, supported_features: 15 }, { device_id: dev(`dev_${id.slice(6)}`, area_id, name) });
    }
  }
  add('cover.garage_door', 'closed', { friendly_name: n('cover.garage'), device_class: 'garage', supported_features: 3 }, { device_id: dev('dev_garage_door', 'garage', n('cover.garage')) });

  const climate = (area_id, temp, target, action) => {
    const name = `${n('climate.heating')} ${n(`area.${area_id}`)}`;
    add(`climate.${area_id}`, 'heat', { friendly_name: name, current_temperature: temp, temperature: target, hvac_modes: ['off', 'heat', 'auto'], hvac_action: action, min_temp: 5, max_temp: 30, target_temp_step: 0.5, supported_features: 1 },
      { device_id: dev(`dev_climate_${area_id}`, area_id, name) });
  };
  climate('living', 21.5, 22, 'idle');
  climate('bedroom', 18.5, 18, 'idle');
  climate('kids', 20, 21, 'heating');

  add('lock.front_door', 'locked', { friendly_name: n('lock.front'), supported_features: 1 }, { device_id: dev('dev_lock_front', 'hall', n('lock.front')) });
  add('lock.garden_door', 'locked', { friendly_name: n('lock.garden'), supported_features: 0 }, { device_id: dev('dev_lock_garden', 'kitchen', n('lock.garden')) });
  add('alarm_control_panel.house', 'disarmed', { friendly_name: n('alarm.house'), supported_features: 7, code_arm_required: false, code_format: null }, { area_id: 'hall' });
  add('vacuum.robot', 'docked', { friendly_name: n('robot.vacuum'), battery_level: 94, fan_speed: 'standard', fan_speed_list: ['quiet', 'standard', 'strong'], supported_features: 8764 }, { device_id: dev('dev_vacuum', 'living', n('robot.vacuum')) });
  add('lawn_mower.garden', 'docked', { friendly_name: n('robot.mower'), supported_features: 7 }, { device_id: dev('dev_mower', 'garage', n('robot.mower')) });

  const player = (area_id, state, extra = {}) => add(`media_player.${area_id}`, state, { friendly_name: `${n('player.speaker')} ${n(`area.${area_id}`)}`, volume_level: 0.3, is_volume_muted: false, source_list: ['Radio', 'Line'], supported_features: 152461, ...extra },
    { device_id: dev(`dev_player_${area_id}`, area_id, `${n('player.speaker')} ${n(`area.${area_id}`)}`) });
  // media_position_updated_at follows the clock in sim below, so a frozen or late clock shows 1:20 and not a negative time
  player('living', 'playing', { media_title: n('player.track'), media_artist: n('player.artist'), media_duration: 215, media_position: 80 });
  player('kitchen', 'idle');
  player('bedroom', 'off');
  player('office', 'paused', { media_title: n('player.track'), media_artist: n('player.artist') });

  add('todo.shopping', '3', { friendly_name: n('todo.shopping'), supported_features: 5 });
  add('timer.oven', 'idle', { friendly_name: n('timer.oven'), duration: '0:30:00' }, { area_id: 'kitchen' });
  // the laundry timer always has 25 minutes to go: sim below sets finishes_at from the clock, so no frozen or late clock meets a stale absolute time
  const laundry = { friendly_name: n('timer.laundry'), duration: '1:00:00', remaining: '0:25:00' };
  add('timer.laundry', 'active', laundry, { area_id: 'bath' });
  for (const [id, state, area_id] of [['fern', 'ok', 'living'], ['basil', 'problem', 'kitchen'], ['orchid', 'ok', 'bedroom']]) {
    add(`plant.${id}`, state, { friendly_name: n(`plant.${id}`), moisture: state === 'ok' ? 42 : 9, problem: state === 'ok' ? 'none' : 'moisture low' }, { area_id });
  }
  for (const [id, state] of [['lena', 'home'], ['tom', 'work'], ['mika', 'home']]) add(`person.${id}`, state, { friendly_name: n(`person.${id}`) });
  // the zone Tom is in, so the people sheet reads its name and not the raw state
  add('zone.work', '0', { friendly_name: n('zone.work'), latitude: 54.31, longitude: 8.62, radius: 100, passive: false, icon: 'mdi:briefcase' });

  // the rest of a lived-in house: weather, sun, readings, outlets, scenes, a fan, a doorbell
  add('weather.home', 'partlycloudy', { friendly_name: n('weather.home'), temperature: 8, humidity: 81, pressure: 1011, wind_speed: 22, wind_bearing: 250, supported_features: 3 });
  add('sun.sun', 'above_horizon', { friendly_name: 'Sun', next_rising: '2026-11-25T06:45:00+00:00', next_setting: '2026-11-24T15:20:00+00:00' });
  for (const [area_id, temp, hum] of [['living', 21.4, 47], ['bedroom', 18.6, 52], ['bath', 22.1, 66]]) {
    add(`sensor.${area_id}_temperature`, String(temp), { friendly_name: `${n(`area.${area_id}`)} ${n('sensor.temperature')}`, device_class: 'temperature', unit_of_measurement: '°C' }, { area_id });
    add(`sensor.${area_id}_humidity`, String(hum), { friendly_name: `${n(`area.${area_id}`)} ${n('sensor.humidity')}`, device_class: 'humidity', unit_of_measurement: '%' }, { area_id });
  }
  add('sensor.office_air_temperature', '20.8', { friendly_name: `${n('area.office')} ${n('sensor.temperature')}`, device_class: 'temperature', unit_of_measurement: '°C' }, { hidden: true });
  add('sensor.office_air_humidity', '44', { friendly_name: `${n('area.office')} ${n('sensor.humidity')}`, device_class: 'humidity', unit_of_measurement: '%' }, { hidden: true });
  add('sensor.front_door_battery', '88', { friendly_name: n('sensor.lock_battery'), device_class: 'battery', unit_of_measurement: '%' }, { area_id: 'hall', entity_category: 'diagnostic' });
  add('binary_sensor.kitchen_window', 'off', { friendly_name: n('sensor.window'), device_class: 'window' }, { area_id: 'kitchen' });
  add('binary_sensor.front_doorbell', 'off', { friendly_name: n('sensor.doorbell'), device_class: 'occupancy' }, { area_id: 'hall' });
  for (const [id, area_id, on] of [['living_media', 'living', 'on'], ['office_desk', 'office', 'off'], ['kitchen_coffee', 'kitchen', 'off']]) {
    add(`switch.${id}`, on, { friendly_name: n(`outlet.${id}`), device_class: 'outlet' }, { area_id });
  }
  for (const id of ['morning', 'evening', 'away']) add(`scene.${id}`, 'unknown', { friendly_name: n(`scene.${id}`) });
  add('fan.bath', 'off', { friendly_name: n('fan.bath'), percentage: 0, supported_features: 1 }, { area_id: 'bath' });
  add('update.core', 'off', { friendly_name: n('update.core'), installed_version: '2026.11.0', latest_version: '2026.11.0' }, { entity_category: 'diagnostic' });
  for (const id of ['grid_import', 'grid_export', 'solar_yield']) {
    add(`sensor.${id}`, id === 'grid_import' ? '4210.5' : id === 'grid_export' ? '1822.3' : '3305.8', { friendly_name: n(`energy.${id}`), device_class: 'energy', state_class: 'total_increasing', unit_of_measurement: 'kWh' });
  }
  add('calendar.waste', 'off', { friendly_name: n('calendar.waste') });
  add('calendar.family', 'off', { friendly_name: n('calendar.family') });

  const allDay = (summary, day) => ({ summary, start: { date: isoDay(day) }, end: { date: isoDay(addDays(day, 1)) } });
  const timed = (summary, start, end) => ({ summary, start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() } });
  return {
    id: 'family', lang: 'de', floors, areas, devices, entities,
    labels: [],
    energy: { energy_sources: [
      { type: 'grid', flow_from: [{ stat_energy_from: 'sensor.grid_import' }], flow_to: [{ stat_energy_to: 'sensor.grid_export' }] },
      { type: 'solar', stat_energy_from: 'sensor.solar_yield' },
    ], device_consumption: [] },
    calendars: {
      'calendar.waste': now => [allDay(n('waste.yellow'), addDays(dayStart(now), 1)), allDay(n('waste.organic'), addDays(dayStart(now), 4)), allDay(n('waste.residual'), addDays(dayStart(now), 9))],
      'calendar.family': now => [timed(n('event.parents_evening'), demoAt(dayStart(now), 19), demoAt(dayStart(now), 21)), allDay(n('event.visit'), addDays(dayStart(now), 2))],
    },
    sim: (world, now) => {
      const minute = Math.floor(now.getTime() / 60000) * 60000;
      const timer = world.states['timer.laundry'], living = world.states['media_player.living'];
      if (timer) world.put('timer.laundry', 'active', { ...timer.attributes, finishes_at: new Date(minute + 25 * 60000).toISOString() });
      if (living) world.put('media_player.living', living.state, { ...living.attributes, media_position_updated_at: new Date(minute).toISOString() });
    },
    forecast: now => demoForecast(now),
    todo: { 'todo.shopping': ['milk', 'bread', 'apples'].map((k, i) => ({ uid: `s${i}`, summary: n(`todo.${k}`), status: 'needs_action' })) },
  };
})();
