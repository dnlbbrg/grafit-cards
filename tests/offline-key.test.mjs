// Offline keys: an unavailable entity and a light group with no live member get one treatment.
// Run: node --test tests/offline-key.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadSrc, stubContext } from './lib/load.mjs';
const HOUSES = ['empty', 'estate', 'family', 'flat', 'messy', 'noareas', 'sensors', 'studio', 'us', 'v1'];
const moreInfoCalls = [];
class FakeBase {}
FakeBase.prototype.actions = {};
const ctx = stubContext({ GrafitElement: FakeBase, moreInfo: (el, id) => moreInfoCalls.push(id), railHtml: m => `<div role="slider" data-rail="${m.id}"></div>`, wordRowHtml: m => `<div data-words="${m.label}"></div>` });
const K = loadSrc(['00-util', '02-config', '03-i18n', '06-glyphs', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`), '11-registry', '12-classify', '13-household', '17-reorder', '15-attention', '15b-battery', '15c-people', '16-sentence', '40-key', '43-kind-light'],
  ['KEY_KINDS', 'commonAffix', 'keyStateHtml', 'keyFigure', 'entityName', 'entityState', 'actionOf', 'keyModel', 'keyHtml', 'runAction', 'HouseWorld', 'buildPlan', 'planCfgOf', 'STRINGS', 'missingKeys', 't', 'roomFacts'], ctx);
const { KEY_KINDS, commonAffix, keyStateHtml, keyFigure, entityName, entityState, actionOf, keyModel, keyHtml, runAction, HouseWorld, buildPlan, planCfgOf, STRINGS, roomFacts } = K;

const st = (id, state, attributes = {}) => ({ entity_id: id, state, attributes });
const hassOf = (states, extra = {}) => ({ states: Object.fromEntries(states.map(s => [s.entity_id, s])), entities: {}, ...extra });
const mkCtx = (lng, hass, extra = {}) => ({ hass, plan: null, lng, t: (k, v) => K.t(k, v, lng), plural: () => '', fmt: null, now: new Date(),
  size: { w: 'm' }, waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true, ...extra });

// the messy demo house: light.galley_bulb and cover.loft_shutter are unavailable, light.lounge_all is a group of three lights
const messy = () => new HouseWorld('messy', { now: new Date('2026-11-24T12:00:00') }).hass;
const withStates = (hass, patch) => ({ ...hass, states: { ...hass.states, ...patch } });
const down = (hass, ids) => withStates(hass, Object.fromEntries(ids.map(id => [id, { ...hass.states[id], state: 'unavailable' }])));
const MEMBERS = ['light.lounge_bulb', 'light.reading_lamp', 'light.spot_table'];

test('offline treatment on the messy demo house: unavailable entities and a light group with no live member get the dashed class and the word Offline', () => {
  const hass = messy(), dead = down(hass, MEMBERS);
  for (const [h, id] of [[hass, 'light.galley_bulb'], [hass, 'cover.loft_shutter'], [dead, 'light.lounge_all']]) {
    const m = keyModel(mkCtx('en', h), id);
    assert.equal(m.offline, true, id);
    assert.equal(m.state, 'Offline', id);
    assert.equal(m.on, false, id);
    assert.equal(m.tap.type, 'none', id);
    assert.equal('dead' in m, false, 'the contract field is offline, no extra field');
    assert.match(keyHtml(m), /class="key k-\w+ off-line /, id);
  }
  assert.equal(keyModel(mkCtx('de', dead), 'light.lounge_all').state, K.t('state.offline', null, 'de'));
});

test('a light group with a live member is not offline on the messy demo house', () => {
  const hass = messy();
  assert.equal(hass.states['light.lounge_all'].state, 'on');
  for (const h of [hass, down(hass, MEMBERS.slice(0, 2))]) {
    const m = keyModel(mkCtx('en', h), 'light.lounge_all');
    assert.equal(m.offline, false);
    assert.doesNotMatch(keyHtml(m), /off-line/);
  }
});

test('the room sentence and the key agree: a light group with no live member is offline in both, also when the group itself reports off', () => {
  const hass = messy(), dead = down(hass, MEMBERS), id = 'light.lounge_all';
  for (const state of ['on', 'off']) {
    const h = withStates(dead, { [id]: { ...dead.states[id], state } });
    const room = { keys: [id], contacts: [], air: [] }, plan = { entities: { [id]: { id, kind: 'light', secondaryOf: null } } };
    const said = roomFacts(plan, room, h, new Date('2026-11-24T12:00:00')).some(f => f.key === 'offline_n');
    const m = keyModel(mkCtx('en', h), id);
    assert.equal(said, true, `${state}: the sentence counts the group offline`);
    assert.equal(m.offline, true, `${state}: the key shows it offline, so the reader finds the device the sentence counts`);
    assert.equal(m.state, 'Offline', state);
  }
});
