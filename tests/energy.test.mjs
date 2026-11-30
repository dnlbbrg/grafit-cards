// Energy footer on Jetzt: live figures from the configured sensors only, no taps into a statistics popup.
// Run: node --test tests/energy.test.mjs
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import { stringsFiles } from './lib/load.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = ['00-util', '02-config', '03-migrate', '03-i18n', ...stringsFiles('de'), '05-motion', '10-data', '20-jetzt'].map(n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8')).join('\n');
const api = vm.runInNewContext(`${src}\n({ Data, Jetzt, normalizeConfig })`, { document: {}, window: {}, console, setTimeout: () => 0, clearTimeout: () => {} });

// the demo household's energy ids
const E = { home: 'sensor.demo_verbrauch', grid: 'sensor.demo_netz', dach: 'sensor.demo_solar_dach', balkon: 'sensor.demo_solar_balkon', zaun: 'sensor.demo_solar_zaun',
  batt: 'sensor.demo_akku_leistung', soc: 'sensor.demo_akku_soc', b1: 'sensor.demo_akku_1', b2: 'sensor.demo_akku_2', b3: 'sensor.demo_akku_3' };
const FULL = { home: E.home, grid: E.grid, solar: [E.dach, E.balkon, E.zaun], battery: E.batt, battery_soc: E.soc, batteries: [E.b1, E.b2, E.b3] };

const card = (states, energy = FULL) => Object.assign(Object.create(null), api.Data, api.Jetzt, {
  _cfg: api.normalizeConfig({ energy }),
  hass: { states: Object.fromEntries(Object.entries(states).map(([id, v]) => [id, typeof v === 'object' ? v : { state: String(v), attributes: {} }])) },
  st(id) { return this.hass.states[id]; }, fnum(id) { const v = parseFloat(this.sv(id)); return Number.isFinite(v) ? v : null; },
  sv(id) { const s = this.hass.states[id]; return s ? s.state : undefined; },
});

test('the footer shows consumption, battery state and the supply mix', () => {
  const h = card({ [E.dach]: 2000, [E.balkon]: 700, [E.zaun]: 300, [E.home]: 1500, [E.grid]: -1500, [E.batt]: 0, [E.soc]: 87.4, [E.b1]: 80 }).energyBlock();
  assert.match(h, /<footer class="energy">/);
  assert.match(h, /Verbrauch jetzt/);
  assert.match(h, /1,5<\/b><u>kW/);
  assert.match(h, /Akku <b data-tw>87 %/);
  assert.match(h, /Solar<\/span><b data-tw>3,0 kW/);
  assert.match(h, /1,5 kW<\/b> ins Netz/);
});

test('the footer has no tap targets: the statistics popups are gone', () => {
  const h = card({ [E.dach]: 100, [E.home]: 400, [E.grid]: 300 }).energyBlock();
  assert.doesNotMatch(h, /data-a=/);
  assert.doesNotMatch(h, /en-open/);
});

test('a battery without a value shows an empty gauge and a dash, never 0 %', () => {
  const h = card({ [E.home]: 400, [E.grid]: 400 }).energyBlock();
  assert.match(h, /<div class="bt off">/);
  assert.match(h, /<i class="gauge"><i style="width:0%"><\/i><\/i><b data-tw>–<\/b>/);
});

test('consumption is balanced from the sources when the home sensor reports 0 W', () => {
  const h = card({ [E.dach]: 1000, [E.home]: 0, [E.grid]: 200, [E.batt]: 100 }).energyBlock();
  assert.match(h, /1,3<\/b><u>kW/);
});

test('kW sensors are read as watts, an inverted grid flips its sign', () => {
  const h = card({ [E.home]: { state: '2.5', attributes: { unit_of_measurement: 'kW' } }, [E.grid]: 400 }, { home: E.home, grid: E.grid, invert_grid: true }).energyBlock();
  assert.match(h, /2,5<\/b><u>kW/);
  assert.match(h, /Netz<\/span><b data-tw>0 W/, 'an import of 400 W, inverted, is no supply from the grid');
  const plain = card({ [E.home]: 2000, [E.grid]: 400 }, { home: E.home, grid: E.grid }).energyBlock();
  assert.match(plain, /Netz<\/span><b data-tw>400 W/);
});

test('a column without a source is not rendered: no battery, no Akku column', () => {
  const h = card({ [E.home]: 600, [E.grid]: 600 }, { home: E.home, grid: E.grid }).energyBlock();
  assert.doesNotMatch(h, /class="batts"/);
  assert.match(h, /Verbrauch jetzt/);
  assert.equal(card({}, null).energyBlock(), '', 'no energy config, no footer');
});

test('plant names come from the config', () => {
  const h = card({ [E.dach]: 2000, [E.home]: 1000 }, { home: E.home, solar: [{ entity: E.dach, name: 'Garage' }] }).energyBlock();
  assert.match(h, /<span class="cap">Garage<\/span>/);
});

test('one value per source, a plain heading, the export only in the heading, 280 px heading wraps', () => {
  const h = card({ [E.dach]: 3900, [E.home]: 2600, [E.grid]: -1300 }).energyBlock();
  assert.match(h, /<span class="cap">Erzeugung<\/span>/);
  assert.doesNotMatch(h, /Woher/);
  assert.equal((h.match(/3,9 kW/g) || []).length, 1);
  assert.equal((h.match(/1,3 kW/g) || []).length, 1);
  assert.match(h, /1,3 kW<\/b> ins Netz/);
  const dark = card({ [E.home]: 400, [E.grid]: 400 }).energyBlock();
  assert.match(dark, /<span class="cap">Herkunft<\/span>/);
  const css = readFileSync(new URL('../card/base.css', import.meta.url), 'utf8');
  assert.match(css, /\.energy \.mh\{[^}]*flex-wrap:wrap/);
  assert.doesNotMatch(css, /\.energy \.mh\{[^}]*white-space:nowrap/);
});
