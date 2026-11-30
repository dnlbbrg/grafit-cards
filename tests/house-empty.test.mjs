// The 'empty' household (spec §12.1): no areas, no entities, and a valid hass around that nothing.
// Run: node --test tests/house-empty.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const { HouseWorld, HOUSES } = loadSrc(['08-demo', '08-demo-world', '08-house-empty'], ['HouseWorld', 'HOUSES'], stubContext());

// values built inside the vm context have another Array prototype: compare as JSON
const plain = v => JSON.parse(JSON.stringify(v));

test('empty is registered with its id and language', () => {
  assert.equal(HOUSES.empty.id, 'empty');
  assert.equal(HOUSES.empty.lang, 'de');
});

test('empty has no floors, areas, devices, entities or states', () => {
  const h = new HouseWorld('empty').hass;
  for (const k of ['states', 'entities', 'devices', 'areas', 'floors']) assert.deepEqual(Object.keys(h[k]), [], k);
});

test('empty hass is valid: language, config, user, callables', () => {
  const h = new HouseWorld('empty').hass;
  assert.equal(h.language, 'de');
  assert.equal(h.user.is_admin, true);
  assert.equal(typeof h.config.time_zone, 'string');
  for (const f of ['callService', 'callApi', 'callWS']) assert.equal(typeof h[f], 'function', f);
});

test('empty registry commands answer with empty lists, no energy prefs', async () => {
  const h = new HouseWorld('empty').hass;
  assert.deepEqual(plain(await h.callWS({ type: 'config/label_registry/list' })), []);
  assert.deepEqual(plain((await h.callWS({ type: 'config/entity_registry/list_for_display' })).entities), []);
  await assert.rejects(h.callWS({ type: 'energy/get_prefs' }), { code: 'not_found' });
});

test('empty has no calendar events and an empty forecast', async () => {
  const w = new HouseWorld('empty');
  assert.deepEqual(plain(await w.hass.callApi('GET', 'calendars/calendar.none?start=2026-11-24T00:00:00Z&end=2026-11-25T00:00:00Z')), []);
  const got = await new Promise(res => w.hass.connection.subscribeMessage(res, { forecast_type: 'daily' }));
  assert.deepEqual(plain(got.forecast), []);
});
