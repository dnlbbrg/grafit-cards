// Energy detection of the household plan and the footer it feeds: a watt sensor is never a percentage, one gauge per
// real battery, at most three gauges then '+N', short one-line labels.
// Run: node --test tests/energy-detect.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';
import { stringsFiles } from './lib/load.mjs';

const { HouseWorld, buildPlan, Data, Jetzt, normalizeConfig } = loadSrc(
  ['00-util', '02-config', '03-migrate', '03-i18n', ...stringsFiles('de'), '05-motion', '07-demo-config', '08-demo', '08-demo-world', '08-house-longnames', '10-data', '11-registry', '12-classify', '13-household', '17-reorder', '20-jetzt'],
  ['HouseWorld', 'buildPlan', 'Data', 'Jetzt', 'normalizeConfig'], stubContext());

const NOW = new Date('2026-11-24T10:00:00Z');
const js = v => JSON.parse(JSON.stringify(v));
const world = new HouseWorld('longnames', { now: NOW });
const planOf = async (energy = world.hass && undefined) => {
  const extras = { labels: [], degraded: [], energy: energy === undefined ? await world.hass.callWS({ type: 'energy/get_prefs' }) : energy, display: null };
  return js(buildPlan(world.hass, extras, {}, NOW));
};

// the footer as the card renders it, for a plan's energy and a state map
const footer = (energy, states) => {
  const card = Object.assign(Object.create(null), Data, Jetzt, { _cfg: normalizeConfig({}), plan: { home: { energy } }, hass: { states },
    st(id) { return this.hass.states[id]; }, sv(id) { const s = this.hass.states[id]; return s ? s.state : undefined; },
    fnum(id) { const v = parseFloat(this.sv(id)); return Number.isFinite(v) ? v : null; } });
  return card.energyBlock();
};
const S = (state, unit, dc, name) => ({ state: String(state), attributes: { unit_of_measurement: unit, device_class: dc, friendly_name: name } });

test('longnames prefs: every solar rate is a plant, batteries pick stat_soc or a device SoC, the decoy never', async () => {
  const e = (await planOf()).home.energy;
  assert.equal(e.src, 'prefs');
  assert.deepEqual(e.solar.map(s => s.id), ['sensor.power_solar', 'sensor.power_solar_east', 'sensor.power_solar_roof']);
  assert.equal(e.solar[0].name, 'Roof', 'the prefs name wins');
  // stat_soc of the cellar battery, the SoC sensor on the garage battery's device; the annex battery has neither, the decoy stays out
  assert.deepEqual(e.batteries.map(b => b.id), ['sensor.battery_cellar_soc', 'sensor.battery_garage_soc']);
  assert.equal(e.batteries[1].name, 'Garage', 'the device name, shortened');
  assert.ok(!e.batteries.some(b => b.id === 'sensor.battery_annex_soc'));
  assert.deepEqual(e.batteryParts, [{ id: 'sensor.battery_cellar_power', sign: 1 }, { id: 'sensor.battery_garage_discharge', sign: 1 },
    { id: 'sensor.battery_garage_charge', sign: -1 }, { id: 'sensor.battery_annex_power', sign: 1 }]);
  assert.equal(e.battery, 'sensor.battery_cellar_power');
  assert.deepEqual([e.grid, e.gridParts], ['sensor.power_grid', [{ id: 'sensor.power_grid', sign: 1 }]]);
  for (const b of e.batteries) assert.equal(world.hass.states[b.id].attributes.unit_of_measurement, '%');
});

test('the footer sums the battery rates and shows three plants as one Solar entry', async () => {
  const e = (await planOf()).home.energy;
  const h = footer(e, world.hass.states);
  assert.equal((h.match(/class="sq [dbz]"/g) || []).length, 1, 'one plant entry');
  assert.doesNotMatch(h, /Roof|east roof/);
  // 849 + 300 - 0 + 24 W discharge in total
  assert.match(h, /liefert <span data-tw>1,2 kW/);
});

test('words fallback: a W battery sensor is the battery power, its SoC sensor the gauge, a W sensor never becomes %', async () => {
  const e = (await planOf(null)).home.energy;
  assert.equal(e.src, 'words');
  assert.ok(e.battery && world.hass.states[e.battery].attributes.unit_of_measurement === 'W');
  for (const b of e.batteries) assert.equal(world.hass.states[b.id].attributes.unit_of_measurement, '%');
  assert.ok(e.batteries.some(b => b.id === 'sensor.battery_cellar_soc'));
  assert.ok(!e.batteries.some(b => b.id === 'sensor.battery_annex_soc'), 'a % sensor without the battery class is no gauge, also by words');
});

test('words fallback: a sensor that also says battery or house is no solar plant', async () => {
  const e = (await planOf(null)).home.energy;
  assert.deepEqual(e.solar.map(s => s.id), ['sensor.power_solar', 'sensor.power_solar_east', 'sensor.power_solar_roof']);
  const W = n => ({ state: '500', attributes: { unit_of_measurement: 'W', device_class: 'power', friendly_name: n } });
  const h = Object.assign({}, world.hass, { states: { ...world.hass.states, 'sensor.x1': W('Solar house consumption'), 'sensor.x2': W('Solar Haus Verbrauch') } });
  const p = js(buildPlan(h, { labels: [], degraded: [], energy: null, display: null }, {}, NOW)).home.energy;
  assert.ok(!p.solar.some(s => /x1|x2/.test(s.id)));
});

test('energy statistics in kWh stay readings sources but the footer never shows them as power', async () => {
  const prefs = { energy_sources: [{ type: 'grid', flow_from: [{ stat_energy_from: 'sensor.energy_grid' }] }] };
  const e = (await planOf(prefs)).home.energy;
  assert.equal(e.grid, 'sensor.energy_grid');
  assert.equal(e.src, 'prefs');
  const h = footer({ home: null, grid: 'sensor.energy_grid', solar: [], battery: null, soc: null, batteries: [] }, { 'sensor.energy_grid': S(1234, 'kWh', 'energy') });
  assert.doesNotMatch(h, /1234|1[.,]2 kW/);
});

test('a SoC outside 0..100 is no gauge', async () => {
  const hass = world.hass, id = 'sensor.battery_garage_soc', old = hass.states[id].state;
  hass.states[id].state = '849';
  try { assert.ok(!(await planOf()).home.energy.batteries.some(b => b.id === id)); } finally { hass.states[id].state = old; }
});

test('the footer reads no watts as percent, caps the gauges at three and counts the rest', () => {
  const states = { 'sensor.w': S(849, 'W', 'power'), 'sensor.a': S(30, '%', 'battery'), 'sensor.b': S(40, '%', 'battery'), 'sensor.c': S(50, '%', 'battery'), 'sensor.d': S(60, '%', 'battery') };
  const bat = id => ({ id, name: id.split('.')[1] });
  const h = footer({ home: null, grid: null, solar: [], battery: 'sensor.w', soc: null, batteries: ['sensor.a', 'sensor.b', 'sensor.c', 'sensor.d'].map(bat) }, states);
  assert.equal((h.match(/class="bt[ "]/g) || []).length, 4, 'three gauges and the counter');
  assert.match(h, /class="bt more"><span class="cap">\+1</);
  assert.doesNotMatch(h, /849 %/);
  const bad = footer({ home: null, grid: null, solar: [], battery: null, soc: null, batteries: [bat('sensor.w')] }, states);
  assert.doesNotMatch(bad, /849 %/);
  assert.match(bad, /bt off/);
});
