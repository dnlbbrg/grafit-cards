// Dashboard strategy (contracts §16, spec §4.2, §8): valid view stubs per household and user variant, never throws.
// Run: node --test tests/strategy.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

// manual timers: a hanging command (wshang) is cut by the shared store timeout, which the test fires
const timers = [];
const HOUSES = ['empty', 'studio', 'flat', 'family', 'estate', 'noareas', 'messy', 'us', 'v1', 'sensors'];
const { GrafitDashboardStrategy: Strat, strategyRegister, demoWorld, Shared, missingKeys } = loadSrc(
  ['00-util', '02-config', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`), '11-registry', '12-classify', '13-household', '17-reorder',
    '14-shared', '18-base', '80-strategy'],
  ['GrafitDashboardStrategy', 'strategyRegister', 'demoWorld', 'Shared', 'missingKeys'], stubContext({ setTimeout: (fn) => { timers.push(fn); return timers.length; } }));

const js = v => JSON.parse(JSON.stringify(v));
const NOW = new Date('2026-11-24T10:00:00Z');
const hassOf = (house, user = 'admin') => demoWorld(house, { user, now: NOW }).hass;
beforeEach(() => Shared._reset());

function assertValid(out, hass) {
  assert.ok(out && Array.isArray(out.views) && out.views.length >= 1);
  const paths = new Set();
  for (const v of out.views) {
    assert.match(v.path, /^[a-z0-9_-]+$/);
    assert.ok(!paths.has(v.path), `duplicate path ${v.path}`);
    paths.add(v.path);
    assert.ok(typeof v.title === 'string' && v.title);
    assert.ok(v.type === 'sections' || v.type === 'panel');
    assert.equal(v.strategy.type, 'custom:grafit');
    assert.ok(v.strategy.view === v.path || v.strategy.view === 'wall');
    assert.ok(v.strategy.extras && Array.isArray(v.strategy.extras.degraded));
    assert.ok(!('type' in v.strategy.options));
  }
  assert.equal(out.views[0].path, 'home');
  assert.ok(!out.views[0].subview);
  assert.ok(out.views.filter(v => !v.subview).length <= 7, 'R1: at most 7 tabs');
  assert.equal(out.title, 'Grafit');
  void hass;
}

for (const house of HOUSES) {
  for (const user of ['admin', 'nonadmin', 'wsfail', 'wshang']) {
    test(`generate: ${house} as ${user} is a valid dashboard`, async () => {
      const hass = hassOf(house, user);
      let done = false;
      const p = Strat.generate({ type: 'custom:grafit' }, hass).then(o => { done = true; return o; });
      // a command that never answers is cut by the shared store timeout: fire the pending timers
      for (let i = 0; i < 200 && !done; i++) { await new Promise(r => setImmediate(r)); timers.splice(0).forEach(f => f()); }
      assert.ok(done, 'generate settled');
      const out = await p;
      assertValid(out, hass);
      const admin = user !== 'nonadmin';
      const system = out.views.find(v => v.path === 'system');
      if (!admin) assert.equal(system, undefined);
      if (system) assert.deepEqual(js(system.visible), [{ user: 'demo-user' }]);
      if (house !== 'v1' && (user === 'nonadmin' || user === 'wsfail')) assert.ok(out.views[0].strategy.extras.degraded.length > 0);
    });
  }
}

test('tiers: tiny has only Home as a tab and no room sub-views, house has tabs and room sub-views', async () => {
  const tiny = await Strat.generate({}, hassOf('studio'));
  assert.deepEqual(js(tiny.views.filter(v => !v.subview).map(v => v.path)), ['home']);
  assert.ok(!tiny.views.some(v => v.path.startsWith('room-')));
  const big = await Strat.generate({}, hassOf('estate'));
  assert.ok(big.views.length > 5);
  const rooms = big.views.filter(v => v.path.startsWith('room-'));
  assert.ok(rooms.length > 5);
  assert.ok(rooms.every(v => v.subview === true && v.strategy.view === v.path));
  const off = await Strat.generate({ room_views: false }, hassOf('estate'));
  assert.equal(off.views.filter(v => v.path.startsWith('room-')).length, 0);
});

test('take control: every stub names its view id, wall is a hidden panel on path wand', async () => {
  const out = await Strat.generate({}, hassOf('family'));
  const wall = out.views.find(v => v.path === 'wand');
  assert.ok(wall && wall.subview && wall.type === 'panel' && wall.strategy.view === 'wall');
  const ids = out.views.map(v => v.strategy.view);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(!(await Strat.generate({ wall: { view: false } }, hassOf('family'))).views.some(v => v.path === 'wand'));
});

test('options carry the raw config without the type key', async () => {
  const out = await Strat.generate({ type: 'custom:grafit', switches: 'all', views: { hide: ['energy'] } }, hassOf('family'));
  assert.deepEqual(js(out.views[0].strategy.options), { switches: 'all', views: { hide: ['energy'] } });
  assert.ok(!out.views.some(v => v.path === 'energy'));
});

test('demo: a household id swaps the hass, an unknown id keeps the real one', async () => {
  const real = hassOf('studio');
  const demo = await Strat.generate({ demo: 'estate' }, real);
  assert.ok(demo.views.length > 5);
  const bad = await Strat.generate({ demo: true }, real);
  assertValid(bad, real);
});

test('never throws: broken config, broken hass, rejecting callWS', async () => {
  for (const [cfg, hass] of [[null, null], [undefined, {}], ['x', { states: 5 }], [{ views: 'x' }, hassOf('flat')],
    [{}, { ...hassOf('flat'), callWS: () => { throw new Error('boom'); } }], [{}, { ...hassOf('flat'), callWS: () => Promise.reject(new Error('no')) }]]) {
    const out = await Strat.generate(cfg, hass);
    assert.ok(out.views.length >= 1 && out.views[0].path === 'home');
    assert.equal(out.views[0].strategy.type, 'custom:grafit');
  }
});

test('static members: configRequired, create suggestion in both languages', () => {
  assert.equal(Strat.configRequired, true);
  assert.deepEqual(js(Strat.getCreateSuggestions({ language: 'de' })), { title: 'Grafit', icon: 'mdi:view-dashboard-variant' });
  assert.deepEqual(js(Strat.getCreateSuggestions(null)), { title: 'Grafit', icon: 'mdi:view-dashboard-variant' });
  assert.doesNotThrow(() => Strat.getConfigElement());
});

test('customStrategies: feature detected, never assumed to be an array', () => {
  const absent = {};
  assert.equal(strategyRegister(absent), true);
  assert.equal(strategyRegister(absent), true);
  assert.equal(absent.customStrategies.length, 1);
  assert.equal(strategyRegister({ customStrategies: {} }), false);
  assert.equal(strategyRegister(undefined), false);
  const w = { customStrategies: [] };
  assert.equal(strategyRegister(w), true);
  assert.equal(strategyRegister(w), true);
  assert.equal(w.customStrategies.length, 1);
  assert.equal(w.customStrategies[0].type, 'grafit');
});

test('strings: dash namespace complete in both languages', () => {
  assert.deepEqual(js(missingKeys('de')), []);
  assert.deepEqual(js(missingKeys('en')), []);
});
