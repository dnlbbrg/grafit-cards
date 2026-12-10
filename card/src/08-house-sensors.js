// ---------- demo household 'sensors' (contracts §12): readings only, nothing a viewer could switch ----------
// 3 areas, temperature, humidity, CO2, contacts, 5 low battery devices (one binary, two with Battery Notes twins and a battery type), one at the threshold, power stations and a template storage gauge that are no batteries to change, a rain sensor that is no hazard, 2 persons, energy prefs with solar, 15 updates. No light, cover,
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
  const office = T('demo.sensors.area.office'), living = T('demo.sensors.area.living');
  devices.push({ id: 'dev_sensors_office_motion', area_id: 'office', name: T('demo.sensors.motion', { area: office }) });
  entities.push(
    { ...reading('sensor.office_motion_battery', '6', T('demo.sensors.motion_battery', { area: office }), 'battery', '%'), device_id: 'dev_sensors_office_motion', entity_category: 'diagnostic' },
    { id: 'binary_sensor.living_smoke_battery', state: 'on', attributes: { friendly_name: T('demo.sensors.smoke_battery', { area: living }), device_class: 'battery' }, area_id: 'living', entity_category: 'diagnostic' },
    { ...reading('sensor.office_door_battery', '15', T('demo.sensors.door_battery', { area: office }), 'battery', '%'), area_id: 'office', entity_category: 'diagnostic' },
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
  // a button pusher (own sensor, Battery Notes sensor and low binary), a cellar sensor box with a Battery Notes twin, two power stations
  // (one reports power, one says SoC), a template storage gauge: no batteries to change. A rain sensor that is on.
  const pusher = T('demo.sensors.pusher'), box = T('demo.sensors.device', { area: T('demo.sensors.area.cellar') }), station = n => T('demo.sensors.station', { n });
  const nt = (type, device_id) => ({ battery_type: type, battery_quantity: 1, battery_type_and_quantity: type, device_id });
  const diag = (id, state, key, device, platform, extra, dc = 'battery', unit = '%') => ({ ...reading(id, state, T(`demo.sensors.${key}`, { device, n: device }), dc, unit, extra),
    device_id: `dev_sensors_${id.split('.')[1].split('_')[0]}`, platform, entity_category: 'diagnostic' });
  const pn = nt('CR2', 'dev_sensors_pusher');
  devices.push({ id: 'dev_sensors_pusher', area_id: 'office', name: pusher }, { id: 'dev_sensors_station1', area_id: 'cellar', name: station(1) }, { id: 'dev_sensors_station2', area_id: 'living', name: station(2) });
  entities.push(
    diag('sensor.pusher_battery', '3', 'dev_battery', pusher, 'switchbot'),
    diag('sensor.pusher_battery_plus', '3', 'dev_battery', pusher, 'battery_notes', pn),
    { id: 'binary_sensor.pusher_battery_plus_low', state: 'on', device_id: 'dev_sensors_pusher', platform: 'battery_notes', entity_category: 'diagnostic',
      attributes: { friendly_name: T('demo.sensors.dev_battery', { device: pusher }), device_class: 'battery', ...pn } },
    diag('sensor.cellar_battery', '8', 'dev_battery', box, 'zha'),
    diag('sensor.cellar_battery_plus', '8', 'dev_battery', box, 'battery_notes', nt('CR2032', 'dev_sensors_cellar')),
    diag('sensor.station1_battery', '5', 'dev_battery', station(1)),
    diag('sensor.station1_power', '0', 'station', 1, undefined, undefined, 'power', 'W'),
    diag('sensor.station2_average_soc', '9', 'dev_battery', station(2)),
    { ...reading('sensor.battery_total_soc', '7.1', T('demo.sensors.soc_total'), 'battery', '%'), platform: 'template' },
    { id: 'binary_sensor.pool_weather_raining', state: 'on', attributes: { friendly_name: T('demo.sensors.rain'), device_class: 'moisture' } },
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
