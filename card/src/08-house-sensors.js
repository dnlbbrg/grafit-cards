// ---------- demo household 'sensors' (contracts §12): readings only, nothing a viewer could switch ----------
// 3 areas, temperature, humidity, CO2, contacts, 2 persons, energy prefs with solar, 15 updates. No light, cover,
// climate, switch or player: this house proves the no-controllable rule (spec G7). Data only, invented names.
HOUSES['sensors'] = (() => {
  const T = (key, vars = {}) => STRINGS.de[key].replace(/\{(\w+)\}/g, (_, k) => vars[k]);
  const rooms = [
    { id: 'living', temp: '21.4', hum: '48' },
    { id: 'office', temp: '22.1', hum: '44' },
    { id: 'cellar', temp: '14.8', hum: '63' },
  ];
  const entities = [], devices = [];
  const reading = (id, state, name, deviceClass, unit, extra = {}) => ({ id, state, attributes: {
    friendly_name: name, device_class: deviceClass, unit_of_measurement: unit, state_class: 'measurement', ...extra } });
  for (const r of rooms) {
    const area = T(`demo.sensors.area.${r.id}`), device_id = `dev_sensors_${r.id}`;
    devices.push({ id: device_id, area_id: r.id, name: T('demo.sensors.device', { area }) });
    entities.push(
      { ...reading(`sensor.${r.id}_temperature`, r.temp, T('demo.sensors.temperature', { area }), 'temperature', '°C'), device_id },
      { ...reading(`sensor.${r.id}_humidity`, r.hum, T('demo.sensors.humidity', { area }), 'humidity', '%'), device_id },
    );
  }
  entities.push(
    { ...reading('sensor.living_co2', '812', T('demo.sensors.co2', { area: T('demo.sensors.area.living') }), 'carbon_dioxide', 'ppm'), area_id: 'living' },
    { ...reading('sensor.cellar_window_battery', '12', T('demo.sensors.battery', { area: T('demo.sensors.area.cellar') }), 'battery', '%'), area_id: 'cellar' },
    { id: 'binary_sensor.front_door', state: 'off', attributes: { friendly_name: T('demo.sensors.door'), device_class: 'door' } },
    { id: 'binary_sensor.living_window', state: 'on', attributes: { friendly_name: T('demo.sensors.window', { area: T('demo.sensors.area.living') }), device_class: 'window' }, area_id: 'living' },
    { id: 'binary_sensor.office_window', state: 'off', attributes: { friendly_name: T('demo.sensors.window', { area: T('demo.sensors.area.office') }), device_class: 'window' }, area_id: 'office' },
    { id: 'person.mia', state: 'home', attributes: { friendly_name: T('demo.sensors.person.one') } },
    { id: 'person.jonas', state: 'not_home', attributes: { friendly_name: T('demo.sensors.person.two') } },
    { id: 'sensor.grid_import', state: '3120.4', attributes: { friendly_name: T('demo.sensors.grid'), device_class: 'energy', unit_of_measurement: 'kWh', state_class: 'total_increasing' } },
    { id: 'sensor.solar_yield', state: '2874.9', attributes: { friendly_name: T('demo.sensors.solar'), device_class: 'energy', unit_of_measurement: 'kWh', state_class: 'total_increasing' } },
  );
  for (let n = 1; n <= 15; n++) {
    entities.push({ id: `update.sensor_firmware_${n}`, state: n <= 4 ? 'on' : 'off', attributes: {
      friendly_name: T('demo.sensors.update', { n }), installed_version: '1.0', latest_version: n <= 4 ? '1.1' : '1.0', supported_features: 0 } });
  }
  return {
    id: 'sensors', lang: 'de', units: 'metric',
    floors: [{ floor_id: 'main', name: T('demo.sensors.floor.main'), level: 0 }],
    areas: rooms.map(r => ({ area_id: r.id, name: T(`demo.sensors.area.${r.id}`), floor_id: 'main' })),
    devices, entities, labels: [],
    energy: {
      energy_sources: [
        { type: 'grid', flow_from: [{ stat_energy_from: 'sensor.grid_import' }], flow_to: [], cost_adjustment_day: 0 },
        { type: 'solar', stat_energy_from: 'sensor.solar_yield' },
      ],
      device_consumption: [],
    },
    calendars: {}, forecast: () => ({ hourly: [], daily: [] }), todo: {},
  };
})();
