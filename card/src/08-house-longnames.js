// ---------- demo household 'longnames': realistic long German smart-home names (spec 12 guards, guard 17) ----------
// Narrow room cards, keys and a media card get names of the length a real household has ("Rollladen Wohnzimmer rechts",
// "Spülmaschine Steckdose Spülmaschine"). Besides the three long areas it has the data shapes of a real house: ten rooms with
// temperature and humidity, 15 media players (two groups, duplicate room names), three home batteries (some report W next to
// a SoC sensor), a solar plant, grid, W power sensors with long names and a lock with a long state. Invented data. Viewer-visible names are demo.longnames.* keys, read once at evaluation time.
HOUSES.longnames = (() => {
  const n = key => t(`demo.longnames.${key}`, undefined, 'de');
  const area = (id, key) => ({ area_id: id, name: n(`area_${key}`), floor_id: null });
  const light = (id, areaId, on, brightness) => ({ id: `light.${id}`, area_id: areaId, state: on ? 'on' : 'off',
    attributes: { friendly_name: n(`light_${id}`), supported_color_modes: ['brightness'], ...(on ? { brightness } : {}) } });
  const cover = (id, areaId, pos, deviceClass) => ({ id: `cover.${id}`, area_id: areaId, state: pos > 0 ? 'open' : 'closed',
    attributes: { friendly_name: n(`cover_${id}`), device_class: deviceClass, current_position: pos, supported_features: 15 } });
  const outlet = (id, areaId, on) => ({ id: `switch.${id}`, area_id: areaId, state: on ? 'on' : 'off',
    attributes: { friendly_name: n(`outlet_${id}`), device_class: 'outlet' } });
  const EXTRA_AREAS = ['kitchen', 'office', 'hall', 'garden', 'bedroom', 'kids', 'bath'];
  const ROOM_AREAS = ['living', 'guest', 'utility', ...EXTRA_AREAS];
  // temperature and humidity of every room (the utility room keeps its own temperature sensor)
  const climate = ROOM_AREAS.flatMap((a, i) => [
    ...(a === 'utility' ? [] : [{ id: `sensor.${a}_temperature`, area_id: a, state: String(18.5 + (i % 5) * 0.7), attributes: { friendly_name: `${n('climate_temperature')} ${n(`area_${a}`)}`, device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement' } }]),
    { id: `sensor.${a}_humidity`, area_id: a, state: String(36 + i * 3), attributes: { friendly_name: `${n('climate_humidity')} ${n(`area_${a}`)}`, device_class: 'humidity', unit_of_measurement: '%', state_class: 'measurement' } },
  ]);
  // 15 players with the living room one: two groups, two pairs of the same room name
  const player = (id, areaId, state, volume, extra = {}) => ({ id: `media_player.${id}`, area_id: areaId, state, attributes: { friendly_name: n(`player_${id}`),
    ...(state === 'playing' || state === 'paused' ? { media_title: n('track_title'), media_artist: n('track_artist'), media_duration: 214, media_position: 62 } : {}),
    ...(state === 'off' ? {} : { volume_level: volume }), supported_features: 21949, ...extra } });
  const players = [
    player('kitchen_speaker', 'kitchen', 'idle', 0.08), player('kitchen_display', 'kitchen', 'off'), player('office_speaker', 'office', 'idle', 0.25), player('office_tv', 'office', 'off'),
    player('living_tv', 'living', 'idle', 0.2), player('bedroom', 'bedroom', 'idle', 0.2), player('kids', 'kids', 'idle', 0.16), player('bath', 'bath', 'idle', 0.88),
    player('terrace', 'garden', 'idle', 0.44), player('studio', 'office', 'idle', 0.52), player('cellar', 'utility', 'idle', 0.27), player('hall', 'hall', 'idle', 0.44),
    player('group_ground', null, 'idle', 0.27, { group_members: ['media_player.kitchen_speaker', 'media_player.living_assistant', 'media_player.hall'] }),
    player('group_upper', null, 'idle', 0.16, { group_members: ['media_player.bedroom', 'media_player.kids', 'media_player.bath'] }),
  ];
  // plain power and SoC sensors; the battery ones come in the three shapes of a real setup
  const sensor = (id, state, name, deviceClass, unit, extra = {}) => ({ id: `sensor.${id}`, area_id: null, state: String(state),
    attributes: { friendly_name: n(name), device_class: deviceClass, unit_of_measurement: unit, state_class: 'measurement', ...extra } });
  const watt = (id, state, name) => sensor(id, state, name, 'power', 'W');
  const lit = (e, friendly) => ({ ...e, attributes: { ...e.attributes, friendly_name: friendly } });
  const soc = (id, state, name) => sensor(id, state, name, 'battery', '%');
  const power = [
    watt('power_home', 921, 'power_home'), watt('power_grid', 35, 'power_grid'), watt('power_solar', 89, 'power_solar'),
    watt('battery_cellar_power', 849, 'battery_cellar_power'), soc('battery_cellar_soc', 30, 'battery_cellar_soc'),
    { ...watt('battery_annex_power', 24, 'battery_annex_power'), device_id: 'dev_annex_battery' },
    // energy prefs shape of a real house: more solar plants, a battery with from and to rates whose SoC sits on its device,
    // and a % statistics sensor named like a battery SoC that belongs to no battery (the decoy)
    // (invented English friendly names: user data, not viewer strings)
    lit(watt('power_solar_east', 40, 'power_solar'), 'Solar east roof power'), lit(watt('power_solar_roof', 120, 'power_solar'), 'Solar roof power'),
    { ...lit(watt('battery_garage_discharge', 300, 'power_solar'), 'Solar storage discharge power'), device_id: 'dev_garage_battery' },
    { ...lit(watt('battery_garage_charge', 0, 'power_solar'), 'Solar storage charge power'), device_id: 'dev_garage_battery' },
    { ...soc('battery_garage_soc', 74, 'battery_garage_soc'), device_id: 'dev_garage_battery' },
    { ...lit(sensor('battery_annex_soc', 61, 'battery_annex_soc', undefined, '%'), 'Annex storage statistics'), device_id: 'dev_annex_battery' },
    watt('power_heat_pump', 1450, 'power_heat_pump'), watt('power_wallbox', 0, 'power_wallbox'),
    watt('power_phase_one', 310, 'power_phase_one'), watt('power_phase_two', 276, 'power_phase_two'),
    // device_consumption shapes: a power sensor on the same device, an energy sensor alone, a zero entry, an English suffix
    { ...lit(sensor('tv_socket_energy', 83, 'tv_socket_energy', 'energy', 'Wh', { state_class: 'total_increasing' }), 'TV socket'), device_id: 'dev_tv_socket' },
    { ...lit(watt('tv_socket_power', 120, 'tv_socket_power'), 'TV socket power'), device_id: 'dev_tv_socket' },
    { ...lit(sensor('fridge_energy', 8, 'fridge_energy', 'energy', 'Wh', { state_class: 'total_increasing' }), 'Fridge Consumption'), device_id: 'dev_fridge' }, { ...lit(watt('fridge_rate', 55, 'fridge_rate'), 'Fridge rate'), device_id: 'dev_fridge' },
    { ...lit(sensor('lamp_energy', 0, 'lamp_energy', 'energy', 'Wh', { state_class: 'total_increasing' }), 'Floor lamp'), device_id: 'dev_lamp' }, { ...lit(watt('lamp_rate', 0, 'lamp_rate'), 'Floor lamp rate'), device_id: 'dev_lamp' },
    lit(sensor('oven_energy', 9, 'oven_energy', 'energy', 'Wh', { state_class: 'total_increasing' }), 'Oven Consumption'),
    lit(sensor('pump_energy', 0, 'pump_energy', 'energy', 'Wh', { state_class: 'total_increasing' }), 'Pump'),
    sensor('energy_grid', 4210.5, 'energy_grid', 'energy', 'kWh', { state_class: 'total_increasing' }),
  ];
  return {
    id: 'longnames', lang: 'de',
    floors: [],
    areas: [area('living', 'living'), area('guest', 'guest'), area('utility', 'utility'), ...EXTRA_AREAS.map(a => area(a, a))],
    devices: [{ id: 'dev_garage_battery', name: 'Garage battery', area_id: null }, { id: 'dev_annex_battery', name: 'Annex battery', area_id: null }, { id: 'dev_tv_socket', name: 'TV socket', area_id: null }, { id: 'dev_fridge', name: 'Fridge', area_id: null }, { id: 'dev_lamp', name: 'Floor lamp', area_id: null }],
    entities: [
      light('dining_left', 'living', true, 255), light('dining_right', 'living', false), light('sofa_reading', 'living', true, 128),
      light('guest_bedside', 'guest', true, 90), light('guest_ceiling', 'guest', false),
      light('utility_ceiling', 'utility', true, 255),
      // two siblings that differ only in their last word (invented English friendly names: user data, not viewer strings)
      lit(light('kids_projector_laser', 'kids', true, 200), 'Nordlicht Smart Star Projector Laser'), lit(light('kids_projector_background', 'kids', false), 'Nordlicht Smart Star Projector Background'),
      cover('living_right', 'living', 100, 'blind'), cover('living_left', 'living', 45, 'blind'), cover('guest_window', 'guest', 0, 'blind'),
      cover('garage_drive', 'utility', 100, 'garage'),
      outlet('dishwasher', 'utility', true), outlet('washer', 'utility', false), outlet('dryer', 'utility', false),
      { id: 'lock.front_door', area_id: 'living', state: 'locked', attributes: { friendly_name: n('lock_front_door'), supported_features: 1 } },
      { id: 'climate.guest_floor', area_id: 'guest', state: 'heat', attributes: { friendly_name: n('climate_guest_floor'),
        hvac_modes: ['off', 'heat'], hvac_action: 'heating', current_temperature: 20.5, temperature: 22, min_temp: 5, max_temp: 30, target_temp_step: 0.5, supported_features: 1 } },
      { id: 'media_player.living_assistant', area_id: 'living', state: 'paused', attributes: { friendly_name: n('player_living'),
        media_title: n('track_title'), media_artist: n('track_artist'), media_duration: 214, media_position: 62, volume_level: 0.3, supported_features: 21949 } },
      { id: 'lock.cellar_door', area_id: 'utility', state: 'unlocked', attributes: { friendly_name: n('lock_cellar_door'), supported_features: 1 } },
      { id: 'lawn_mower.garden', area_id: 'garden', state: 'docked', attributes: { friendly_name: n('mower_garden'), supported_features: 7 } },
      ...players, ...climate, ...power,
      { id: 'sensor.utility_temperature', area_id: 'utility', state: '18.5', attributes: { friendly_name: n('sensor_utility_temperature'), device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement' } },
    ],
    labels: [],
    // battery 1 and 3 report W (stat_rate) next to a SoC sensor, battery 2 is the SoC sensor itself
    energy: { energy_sources: [
      { type: 'grid', flow_from: [{ stat_energy_from: 'sensor.energy_grid' }], flow_to: [], power_config: { stat_rate: 'sensor.power_grid' } },
      { type: 'solar', stat_energy_from: 'sensor.energy_grid', stat_rate: 'sensor.power_solar', name: 'Roof' },
      { type: 'solar', stat_energy_from: 'sensor.energy_grid', stat_rate: 'sensor.power_solar_east' },
      { type: 'solar', stat_energy_from: 'sensor.energy_grid', stat_rate: 'sensor.power_solar_roof' },
      { type: 'battery', stat_energy_from: 'sensor.energy_grid', stat_energy_to: 'sensor.energy_grid', stat_rate: 'sensor.battery_cellar_power', stat_soc: 'sensor.battery_cellar_soc' },
      { type: 'battery', stat_energy_from: 'sensor.energy_grid', stat_energy_to: 'sensor.energy_grid', power_config: { stat_rate_from: 'sensor.battery_garage_discharge', stat_rate_to: 'sensor.battery_garage_charge' } },
      { type: 'battery', stat_energy_from: 'sensor.energy_grid', stat_energy_to: 'sensor.energy_grid', stat_rate: 'sensor.battery_annex_power' },
    ], device_consumption: [
      { stat_consumption: 'sensor.tv_socket_energy' }, { stat_consumption: 'sensor.fridge_energy' },
      { stat_consumption: 'sensor.lamp_energy' }, { stat_consumption: 'sensor.oven_energy' }, { stat_consumption: 'sensor.pump_energy' },
    ] },
    todo: {}, calendars: {},
    forecast: () => ({ hourly: [], daily: [] }),
    // the garage door has been open for an hour ("Offen · vor 1 Std"), the cellar lock for 32 minutes ("Offen · vor 32 Min.")
    sim: (world, now) => {
      for (const [id, ms] of [['cover.garage_drive', 3600e3], ['lock.cellar_door', 32 * 60e3]]) { const s = world.states[id]; if (s) s.last_changed = new Date(now.getTime() - ms).toISOString(); }
    },
  };
})();
