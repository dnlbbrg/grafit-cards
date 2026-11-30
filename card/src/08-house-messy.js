// ---------- demo household 'messy' (contracts §12): odd data on purpose, names invented ----------
// Groups with members, relay plus bulb devices, unavailable and unknown entities, diagnostic and hidden entities,
// a grafit_hide label, long names, an emoji, English names in a German house, 40 switches in one area, odd units.
// Names are plain English literals (contracts §12), so this house adds no strings.
(() => {
  const name40 = 'Reading lamp beside the tall bookshelf..'; // exactly 40 characters
  const name60 = 'Spotlight above the long oak table by the garden door corner'; // exactly 60 characters
  const dev = (id, area_id, name) => ({ id, area_id, name });
  const ent = (id, state, attributes, extra = {}) => ({ id, state, attributes, ...extra });
  const workshop = Array.from({ length: 40 }, (_, i) => {
    const n = String(i + 1).padStart(2, '0');
    return ent(`switch.workshop_socket_${n}`, i % 3 === 0 ? 'on' : 'off',
      { friendly_name: `Workshop socket ${n}`, ...(i < 10 ? { device_class: 'outlet' } : {}) },
      { device_id: 'dev_workshop_strip', area_id: 'workshop' });
  });

  HOUSES['messy'] = {
    id: 'messy', lang: 'de', units: 'metric',
    floors: [{ floor_id: 'ground', name: 'Ground', level: 0 }, { floor_id: 'upper', name: 'Upper', level: 1 }],
    areas: [
      { area_id: 'lounge', name: 'Lounge', floor_id: 'ground' },
      { area_id: 'galley', name: 'Galley', floor_id: 'ground' },
      { area_id: 'workshop', name: 'Workshop', floor_id: 'ground' },
      { area_id: 'loft', name: 'Loft', floor_id: 'upper' },
    ],
    devices: [
      dev('dev_lounge_relay', 'lounge', 'Lounge relay'), dev('dev_lounge_bulb', 'lounge', 'Lounge bulb'),
      dev('dev_galley_relay', 'galley', 'Galley relay'), dev('dev_galley_bulb', 'galley', 'Galley bulb'),
      dev('dev_workshop_strip', 'workshop', 'Workshop power strip'), dev('dev_loft_sensor', 'loft', 'Loft multi sensor'),
      dev('dev_galley_plug', 'galley', 'Galley plug'),
    ],
    entities: [
      // relay plus bulb: the relay switches the mains, the bulb is its own device behind it
      ent('switch.lounge_relay', 'on', { friendly_name: 'Lounge relay' }, { device_id: 'dev_lounge_relay', area_id: 'lounge' }),
      ent('light.lounge_bulb', 'on', { friendly_name: 'Lounge bulb', supported_color_modes: ['color_temp'], color_mode: 'color_temp', brightness: 180 }, { device_id: 'dev_lounge_bulb', area_id: 'lounge' }),
      ent('switch.galley_relay', 'off', { friendly_name: 'Galley relay' }, { device_id: 'dev_galley_relay', area_id: 'galley' }),
      ent('light.galley_bulb', 'unavailable', { friendly_name: 'Galley bulb' }, { device_id: 'dev_galley_bulb', area_id: 'galley' }),
      // groups with members (a light group and a legacy group)
      ent('light.lounge_all', 'on', { friendly_name: 'Lounge all lights', entity_id: ['light.lounge_bulb', 'light.reading_lamp', 'light.spot_table'], supported_color_modes: ['brightness'], color_mode: 'brightness', brightness: 120 }, { area_id: 'lounge' }),
      ent('group.downstairs_lights', 'on', { friendly_name: 'Downstairs lights', entity_id: ['light.lounge_all', 'light.galley_bulb', 'light.strip_test'], order: 1 }),
      ent('light.reading_lamp', 'on', { friendly_name: name40, supported_color_modes: ['brightness'], color_mode: 'brightness', brightness: 90 }, { area_id: 'lounge' }),
      ent('light.spot_table', 'off', { friendly_name: name60, supported_color_modes: ['onoff'], color_mode: 'onoff' }, { area_id: 'galley' }),
      ent('light.counter_glow', 'on', { friendly_name: 'Galley \u{1F4A1} counter glow', supported_color_modes: ['onoff'], color_mode: 'onoff' }, { area_id: 'galley' }),
      ent('light.strip_test', 'off', { friendly_name: 'Test strip', supported_color_modes: ['onoff'], color_mode: 'onoff' }, { area_id: 'loft', labels: ['grafit_hide'] }),
      ent('cover.loft_shutter', 'unavailable', { friendly_name: 'Loft shutter', supported_features: 15 }, { area_id: 'loft' }),
      // unknown, hidden, diagnostic and config entities
      ent('sensor.loft_temperature', 'unknown', { friendly_name: 'Loft temperature', device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement' }, { device_id: 'dev_loft_sensor', area_id: 'loft' }),
      ent('sensor.loft_probe_raw', '412', { friendly_name: 'Loft probe raw' }, { device_id: 'dev_loft_sensor', area_id: 'loft', hidden: true }),
      ent('sensor.loft_sensor_signal', '-71', { friendly_name: 'Loft sensor signal', device_class: 'signal_strength', unit_of_measurement: 'dBm' }, { device_id: 'dev_loft_sensor', area_id: 'loft', entity_category: 'diagnostic' }),
      ent('sensor.lounge_relay_uptime', '86400', { friendly_name: 'Lounge relay uptime', device_class: 'duration', unit_of_measurement: 's' }, { device_id: 'dev_lounge_relay', area_id: 'lounge', entity_category: 'diagnostic' }),
      ent('number.lounge_relay_delay', '5', { friendly_name: 'Lounge relay delay', min: 0, max: 60, step: 1, mode: 'box' }, { device_id: 'dev_lounge_relay', area_id: 'lounge', entity_category: 'config' }),
      // odd units
      ent('sensor.galley_humidity', '48.5', { friendly_name: 'Galley humidity', device_class: 'humidity', unit_of_measurement: '%', state_class: 'measurement' }, { area_id: 'galley' }),
      ent('sensor.lounge_co2', '1180', { friendly_name: 'Lounge CO2', device_class: 'carbon_dioxide', unit_of_measurement: 'ppm', state_class: 'measurement' }, { area_id: 'lounge' }),
      ent('sensor.loft_dust', '7.25', { friendly_name: 'Loft fine dust', unit_of_measurement: 'µg/m³', state_class: 'measurement' }, { area_id: 'loft' }),
      ent('sensor.loft_irradiance', '312', { friendly_name: 'Loft irradiance', unit_of_measurement: 'W/m²', state_class: 'measurement' }, { area_id: 'loft' }),
      ent('sensor.workshop_noise', '71', { friendly_name: 'Workshop noise', device_class: 'sound_pressure', unit_of_measurement: 'dB' }, { area_id: 'workshop' }),
      ent('sensor.workshop_flow', '0.8', { friendly_name: 'Workshop flow', unit_of_measurement: 'l/min' }, { area_id: 'workshop' }),
      ent('sensor.galley_mood', 'calm', { friendly_name: 'Galley mood' }, { area_id: 'galley' }),
      // state words of the key kinds: a group of switches, a standby outlet, a lock and a gate open for hours, a probe fault
      ent('switch.patio_string_a', 'off', { friendly_name: 'Patio string A' }, { area_id: 'loft' }),
      ent('switch.patio_string_b', 'off', { friendly_name: 'Patio string B' }, { area_id: 'loft' }),
      ent('light.garden_string', 'on', { friendly_name: 'Garden string', supported_color_modes: ['brightness'], brightness: 255, entity_id: ['switch.patio_string_a', 'switch.patio_string_b'] }, { area_id: 'loft' }),
      ent('switch.galley_plug', 'on', { friendly_name: 'Galley plug', device_class: 'outlet' }, { device_id: 'dev_galley_plug', area_id: 'galley' }),
      ent('sensor.galley_plug_power', '2', { friendly_name: 'Galley plug power', device_class: 'power', unit_of_measurement: 'W', state_class: 'measurement' }, { device_id: 'dev_galley_plug', area_id: 'galley' }),
      ent('lock.loft_door', 'unlocked', { friendly_name: 'Loft door' }, { area_id: 'loft' }),
      ent('cover.loft_gate', 'closed', { friendly_name: 'Loft gate', device_class: 'gate', supported_features: 3 }, { area_id: 'loft' }),
      ent('binary_sensor.galley_leak_probe', 'on', { friendly_name: 'Galley leak probe', device_class: 'problem' }, { area_id: 'galley' }),
      ...workshop,
    ],
    labels: [{ label_id: 'grafit_hide', name: 'grafit_hide' }],
    energy: null,
    calendars: {},
    forecast: () => ({ hourly: [], daily: [] }),
    todo: {},
  };
})();
