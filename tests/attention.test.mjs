// Attention items, order, line and night answer (contracts 7.3). The plan is a stub built with classify:
// the household plan is tested separately, attention reads only plan.entities and plan.system.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const S = loadSrc(['08-demo-world', '08-demo', '08-house-family', '08-house-messy', '08-house-sensors', '08-house-estate',
  '12-classify', '40-key', '15-attention', '15b-battery', '15c-people', '16-sentence'], ['demoWorld', 'classify', 'attentionItems', 'attentionLine', 'nightAllClosed', 'missingKeys', 't'], stubContext());
const now = new Date(2026, 10, 24, 22, 30);
const clone = o => JSON.parse(JSON.stringify(o));
const world = id => clone(S.demoWorld(id, { now }).hass);

function planOf(hass, extra = {}) {
  const entities = {};
  for (const id of Object.keys(hass.states)) {
    const c = S.classify(id, null, hass.states[id]);
    if (!c) continue;
    const reg = hass.entities && hass.entities[id];
    entities[id] = { id, kind: c.kind, labels: (reg && reg.labels) || [], cfg: null };
  }
  return { entities, system: { lowBattery: [], securityUpdates: [] }, ...extra };
}
const put = (hass, id, state, attributes = {}) => { hass.states[id] = { entity_id: id, state, attributes, last_changed: now.toISOString() }; };
const ctx = (o = {}) => ({ phase: 'day', nobodyHome: false, rainWithin1h: false, screen: 'ha', todoDue: {}, ...o });
const run = (hass, c, plan) => Array.from(S.attentionItems(plan || planOf(hass), hass, now, ctx(c)));
const kinds = items => items.map(i => i.kind);

test('every demo household yields sorted, well formed items and a boolean night answer', () => {
  for (const id of ['family', 'messy', 'sensors', 'estate']) {
    const h = world(id), plan = planOf(h);
    for (const phase of ['day', 'night']) {
      const items = Array.from(S.attentionItems(plan, h, now, ctx({ phase })));
      for (const i of items) {
        assert.ok(i.prio >= 1 && i.prio <= 10 && i.view && i.vars, id);
        assert.ok(i.entity === null || h.states[i.entity], `${id} ${i.entity}`);
      }
      const keys = items.map(i => [i.prio, i.entity || '']);
      assert.equal(JSON.stringify(keys), JSON.stringify([...keys].sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]))), id);
      for (const lng of ['de', 'en']) {
        const line = S.attentionLine(lng, items);
        assert.equal(line.text === '', items.length === 0, id);
        assert.ok(!/undefined|\{|  /.test(line.text), line.text);
      }
    }
    assert.equal(typeof S.nightAllClosed(plan, h), 'boolean', id);
  }
});

test('empty state: nothing raised gives an empty line, never a reassurance', () => {
  const h = world('sensors');
  const items = run(h);
  assert.equal(items.filter(i => i.prio <= 5).length, 0);
  const line = S.attentionLine('de', []);
  assert.equal(JSON.stringify(line), JSON.stringify({ text: '', band: false, more: 0 }));
});

test('priority order across kinds, then entity id', () => {
  const h = world('family');
  put(h, 'alarm_control_panel.house', 'triggered', { friendly_name: 'House alarm' });
  put(h, 'lock.back_door', 'jammed', { friendly_name: 'Back door' });
  put(h, 'lock.front_door', 'jammed', { friendly_name: 'Front door' });
  put(h, 'vacuum.sweeper', 'error', { friendly_name: 'Sweeper' });
  put(h, 'timer.eggs', 'active', { friendly_name: 'Egg timer' });
  put(h, 'binary_sensor.kitchen_smoke', 'on', { friendly_name: 'Kitchen smoke', device_class: 'smoke' });
  const plan = planOf(h);
  const items = run(h, {}, plan);
  const mine = items.filter(i => ['alarm_control_panel.house', 'lock.back_door', 'lock.front_door', 'vacuum.sweeper', 'timer.eggs', 'binary_sensor.kitchen_smoke'].includes(i.entity));
  assert.equal(mine.map(i => `${i.prio}:${i.entity}`).join(), '1:alarm_control_panel.house,2:binary_sensor.kitchen_smoke,3:lock.back_door,3:lock.front_door,4:vacuum.sweeper,10:timer.eggs');
  assert.equal(mine[0].view, 'security');
  const line = S.attentionLine('en', items);
  assert.equal(line.band, true);
  assert.equal(line.text, `Alarm: House alarm \u00b7 +${items.length - 1}\u00a0more notices`);
  assert.equal(line.more, items.length - 1);
  assert.equal(S.attentionLine('de', items.slice(1)).band, false);
});

test('open doors raise only at night or when nobody is home; rain raises a window any time', () => {
  const h = world('family');
  put(h, 'lock.front_door', 'unlocked', { friendly_name: 'Front door' });
  put(h, 'cover.garage_door', 'open', { friendly_name: 'Garage', device_class: 'garage' });
  put(h, 'binary_sensor.window_hall', 'on', { friendly_name: 'Hall window', device_class: 'window' });
  const plan = planOf(h);
  const open = c => kinds(run(h, c, plan)).filter(k => k === 'open_at_night' || k === 'window_rain');
  assert.equal(open({ phase: 'day' }).length, 0);
  assert.equal(open({ phase: 'night' }).length >= 3, true);
  assert.equal(open({ phase: 'day', nobodyHome: true }).length >= 3, true);
  const rain = run(h, { phase: 'day', rainWithin1h: true }, plan);
  const w = rain.find(i => i.entity === 'binary_sensor.window_hall');
  assert.equal(w.kind, 'window_rain');
  assert.equal(rain.filter(i => i.entity === 'binary_sensor.window_hall').length, 1);
});

test('doorbell within 2 minutes, appliance done within 30 minutes, enum finished', () => {
  const h = world('messy');
  const ago = ms => new Date(now.getTime() - ms).toISOString();
  put(h, 'event.door_bell', ago(60000), { friendly_name: 'Door bell', device_class: 'doorbell' });
  put(h, 'event.old_bell', ago(300000), { friendly_name: 'Old bell', device_class: 'doorbell' });
  put(h, 'binary_sensor.washer_running', 'off', { friendly_name: 'Washer', device_class: 'running' });
  h.states['binary_sensor.washer_running'].last_changed = ago(10 * 60000);
  put(h, 'binary_sensor.dryer_running', 'off', { friendly_name: 'Dryer', device_class: 'running' });
  h.states['binary_sensor.dryer_running'].last_changed = ago(50 * 60000);
  put(h, 'sensor.oven_program', 'Fertig', { friendly_name: 'Oven', device_class: 'enum' });
  const got = run(h).filter(i => ['doorbell', 'appliance_done'].includes(i.kind)).map(i => i.entity);
  assert.equal(got.join(), 'event.door_bell,binary_sensor.washer_running,sensor.oven_program');
});

test('batteries collapse into one clause; security updates skip night and e-ink; todos and labels', () => {
  const h = world('sensors');
  for (const st of Object.values(h.states)) if (st.attributes.device_class === 'battery') st.state = '80';
  put(h, 'sensor.a_battery', '9', { friendly_name: 'Door sensor', device_class: 'battery' });
  put(h, 'sensor.b_battery', '14', { friendly_name: 'Window sensor', device_class: 'battery' });
  put(h, 'sensor.c_battery', '80', { friendly_name: 'Fine', device_class: 'battery' });
  put(h, 'update.core', 'on', { friendly_name: 'Core' });
  put(h, 'todo.shopping', '2', { friendly_name: 'Shopping' });
  put(h, 'switch.pump', 'on', { friendly_name: 'Pump' });
  const plan = planOf(h, { system: { lowBattery: ['sensor.a_battery'], securityUpdates: ['update.core'] } });
  plan.entities['switch.pump'] = { id: 'switch.pump', kind: 'switch', labels: ['grafit_attention'], cfg: null };
  const day = run(h, { todoDue: { 'todo.shopping': 3 } }, plan);
  const bat = day.filter(i => i.kind === 'battery_low');
  assert.equal(bat.length, 1);
  assert.equal(bat[0].n, 2);
  assert.equal(S.attentionLine('de', bat).text, '2\u00A0Batterien schwach.');
  assert.equal(S.attentionLine('en', [{ ...bat[0], n: 1 }]).text, 'Battery low: Door sensor.');
  assert.ok(kinds(day).includes('security_update'));
  assert.ok(!kinds(run(h, { phase: 'night' }, plan)).includes('security_update'));
  assert.ok(!kinds(run(h, { screen: 'eink' }, plan)).includes('security_update'));
  assert.equal(day.find(i => i.kind === 'todo_due').n, 3);
  assert.equal(day.find(i => i.kind === 'label').entity, 'switch.pump');
  assert.equal(kinds(day).filter(k => ['label', 'battery_low', 'security_update', 'todo_due'].includes(k)).join(), 'label,battery_low,security_update,todo_due');
});

test('the named battery is the weakest one, not the first id', () => {
  const h = world('sensors');
  for (const st of Object.values(h.states)) if (st.attributes.device_class === 'battery') st.state = '80';
  put(h, 'sensor.a_battery', '9', { friendly_name: 'Door sensor Batterie', device_class: 'battery' });
  put(h, 'sensor.z_battery', '3', { friendly_name: 'Zeta sensor', device_class: 'battery' });
  const plan = planOf(h);
  const [bat] = run(h, {}, plan).filter(i => i.kind === 'battery_low');
  assert.equal(bat.entity, 'sensor.z_battery');
  assert.equal(bat.vars.name, 'Zeta sensor');
  assert.equal(S.attentionLine('en', [{ ...bat, n: 1 }]).text, 'Battery low: Zeta sensor.');
});

test('night "Alles zu." needs every lock and opening closed and at least one present', () => {
  const h = world('family');
  const plan = planOf(h);
  for (const id of Object.keys(plan.entities)) {
    const k = plan.entities[id].kind;
    if (k === 'lock') h.states[id].state = 'locked';
    if (k === 'gate') h.states[id].state = 'closed';
    if (k === 'contact') h.states[id].state = 'off';
  }
  assert.equal(S.nightAllClosed(plan, h), true);
  const lock = Object.keys(plan.entities).find(i => plan.entities[i].kind === 'lock');
  h.states[lock].state = 'unlocked';
  assert.equal(S.nightAllClosed(plan, h), false);
  h.states[lock].state = 'unavailable';
  assert.equal(S.nightAllClosed(plan, h), false);
  assert.equal(S.nightAllClosed({ entities: {} }, h), false);
  assert.equal(S.t('attn.all_closed', undefined, 'de'), 'Alles zu.');
  assert.equal(S.t('attn.all_closed', undefined, 'en'), 'All closed.');
});

test('attention strings are complete in both languages', () => {
  assert.equal(S.missingKeys('de').length, 0);
  assert.equal(S.missingKeys('en').length, 0);
});

test('a running timer states the remaining minutes, not that it is done', () => {
  const h = world('family');
  put(h, 'timer.eggs', 'active', { friendly_name: 'Egg timer', finishes_at: new Date(now.getTime() + 3.2 * 60000).toISOString() });
  const items = run(h).filter(i => i.entity === 'timer.eggs');
  assert.equal(items[0].vars.minLeft, 4);
  assert.equal(S.attentionLine('en', items).text, 'Egg timer, 4\u00a0min left.');
  assert.equal(S.attentionLine('de', items).text, 'Egg timer noch 4\u00a0Min.');
  put(h, 'timer.eggs', 'active', { friendly_name: 'Egg timer' });
  const bare = run(h).filter(i => i.entity === 'timer.eggs');
  assert.equal(S.attentionLine('en', bare).text, 'Egg timer is running.');
  assert.equal(S.attentionLine('de', bare).text, 'Egg timer läuft.');
});

test('the line holds the top item, then " \u00b7 +N", and the count is never cut', () => {
  const h = world('family');
  put(h, 'timer.lava', 'active', { friendly_name: 'Lava lamp runtime', finishes_at: new Date(now.getTime() + 107.5 * 60000).toISOString() });
  put(h, 'binary_sensor.washer_running', 'off', { friendly_name: 'Washer', device_class: 'running' });
  h.states['binary_sensor.washer_running'].last_changed = new Date(now.getTime() - 5 * 60000).toISOString();
  const items = run(h).filter(i => ['timer.lava', 'binary_sensor.washer_running'].includes(i.entity));
  assert.deepEqual(kinds(items), ['appliance_done', 'timer']);
  const text = S.attentionLine('en', items).text;
  assert.equal(text, 'Washer is done \u00b7 +1\u00a0more notice');
  assert.equal(S.attentionLine('en', items.slice(1)).text, 'Lava lamp runtime, 108\u00a0min left.');
  assert.equal(S.attentionLine('de', items.slice(1)).text, 'Lava lamp runtime noch 108\u00a0Min.');
  assert.equal(S.attentionLine('de', items).more, 1);
});

test('a countdown never outranks a finished appliance or a low battery', () => {
  const h = world('family');
  put(h, 'timer.eggs', 'active', { friendly_name: 'Egg timer' });
  put(h, 'sensor.hall_battery', '8', { friendly_name: 'Hall sensor', device_class: 'battery', unit_of_measurement: '%' });
  const mine = run(h).filter(i => ['timer.eggs', 'sensor.hall_battery'].includes(i.entity));
  assert.deepEqual(kinds(mine), ['battery_low', 'timer']);
});

test('names lose the area word; a long or model-number name falls back to the kind word', () => {
  const h = world('family');
  put(h, 'lock.garage_door', 'jammed', { friendly_name: 'Garage Door' });
  put(h, 'lock.x200', 'jammed', { friendly_name: 'Multi-State Sensor X200 Door' });
  const plan = planOf(h);
  plan.rooms = { garage: { name: 'Garage' } };
  plan.entities['lock.garage_door'].area_id = 'garage';
  plan.entities['lock.x200'].area_id = 'garage';
  const items = run(h, {}, plan).filter(i => i.kind === 'lock_jammed');
  const by = id => items.find(i => i.entity === id);
  assert.equal(by('lock.garage_door').vars.name, 'Door');
  assert.equal(by('lock.garage_door').vars.one, undefined);
  assert.equal(by('lock.x200').vars.one, 'door');
  assert.equal(S.attentionLine('de', [by('lock.x200')]).text, 'Eine Tür klemmt.');
  assert.equal(S.attentionLine('en', [by('lock.x200')]).text, 'A door is jammed.');
  assert.equal(S.attentionLine('de', [by('lock.garage_door')]).text, 'Door klemmt.');
});

test('rain sensor is no hazard, a leak sensor still is', () => {
  const h = world('sensors');
  assert.equal(h.states['binary_sensor.pool_weather_raining'].state, 'on');
  put(h, 'binary_sensor.cellar_leak', 'on', { device_class: 'moisture', friendly_name: 'Wassermelder Keller' });
  const items = run(h), hazards = items.filter(i => i.kind === 'hazard');
  assert.equal(hazards.length, 1);
  assert.ok(S.attentionLine('de', items).text.startsWith('Gefahr: Wassermelder'));
  assert.ok(!JSON.stringify(items).includes('pool_weather'));
});
