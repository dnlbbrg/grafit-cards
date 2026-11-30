// The 'scripts' household: Home keys with area-less scripts (D1) and cameras off by default (D2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const { HouseWorld, HOUSES, buildPlan, missingKeys } = loadSrc(
  ['00-util', '02-config', '07-demo-config', '08-demo', '08-demo-world', '08-house-scripts', '11-registry', '12-classify', '13-household', '17-reorder'],
  ['HouseWorld', 'HOUSES', 'buildPlan', 'missingKeys'], stubContext());

const NOW = new Date('2026-11-24T10:00:00Z');
const NOEXTRAS = { labels: null, energy: null, display: null, degraded: [] };
const js = v => JSON.parse(JSON.stringify(v));
const hass = new HouseWorld('scripts', { now: NOW }).hass;
const plan = (cfg = {}, h = hass) => js(buildPlan(h, NOEXTRAS, cfg, NOW));
const homeKeys = p => p.home.keys.map(k => k.entity);
const script = n => `script.demo_${String(n).padStart(2, '0')}`;

test('scripts: shape of the household', () => {
  assert.equal(HOUSES.scripts.id, 'scripts');
  assert.equal(Object.keys(hass.floors).length, 2);
  assert.equal(Object.keys(hass.areas).length, 5);
  const ids = Object.keys(hass.states);
  assert.equal(ids.filter(i => i.startsWith('scene.')).length, 4);
  assert.equal(ids.filter(i => i.startsWith('script.')).length, 26);
  assert.equal(ids.filter(i => /^(camera|image)\./.test(i)).length, 12);
  assert.ok(hass.states['camera.doorbell'] && hass.states['lock.front_door']);
  assert.deepEqual(js(missingKeys('de')), []);
  assert.deepEqual(js(missingKeys('en')), []);
});

test('scripts: Home keys are the house scenes, the phase scripts, then the recent scene (6 keys, no plain script pushes in)', () => {
  const keys = homeKeys(plan());
  assert.deepEqual(keys.slice(0, 3).sort(), ['scene.evening', 'scene.good_night', 'scene.morning']);
  assert.deepEqual(keys.slice(3), ['script.demo_25', 'script.demo_26', 'scene.cinema']);
});

test('scripts: the free places go to the most recently run area-less scripts, scenes stay first', () => {
  const pick = (o, drop) => Object.fromEntries(Object.entries(o).filter(([id]) => !drop(id)));
  const without = (h, drop) => ({ ...h, states: pick(h.states, drop), entities: pick(h.entities, drop) });
  
  const noExtra = without(hass, id => id === 'scene.cinema' || id === script(25) || id === script(26));
  assert.deepEqual(homeKeys(plan({}, noExtra)).slice(3), [1, 2, 3].map(script));
  assert.equal(homeKeys(plan({}, noExtra)).length, 6);
  const noScenes = without(noExtra, id => id.startsWith('scene.'));
  assert.deepEqual(homeKeys(plan({}, noScenes)), [1, 2, 3, 4, 5, 6].map(script));
});

test('scripts: favourites come first, then the scenes', () => {
  const p = plan({ favorites: [{ id: script(20) }, { id: 'light.kitchen' }] });
  const keys = homeKeys(p);
  assert.deepEqual(keys.slice(0, 2), [script(20), 'light.kitchen']);
  assert.ok(keys.slice(2, 5).every(k => k.startsWith('scene.')));
});

test('scripts: no camera is a key anywhere by default, cameras: true shows them', () => {
  const isCam = id => /^(camera|image)\./.test(id);
  const off = plan();
  for (const r of Object.values(off.rooms)) for (const id of [...r.keys, ...r.attention]) assert.ok(!isCam(id), id);
  assert.deepEqual(Object.keys(off.entities).filter(isCam), []);
  assert.equal(off.views.some(v => v.id === 'security'), true);   // the lock keeps the security view
  const on = plan({ cameras: true });
  assert.equal(Object.keys(on.entities).filter(isCam).length, 12);
  const named = plan({ include: { ids: ['camera.doorbell'], areas: [], labels: [] } });
  assert.ok(named.entities['camera.doorbell']);
});
