// Section strategy grafit-room (contracts §16, spec §2.1, §7.4): one room card per area, never throws.
// Run: node --test tests/section-strategy.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const HOUSES = ['empty', 'studio', 'flat', 'family', 'estate', 'noareas', 'messy', 'us', 'v1', 'sensors'];
const { GrafitRoomSectionStrategy: Sec, demoWorld, Shared, missingKeys } = loadSrc(
  ['00-util', '02-config', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`), '11-registry', '12-classify', '13-household', '17-reorder',
    '14-shared', '18-base', '82-section-strategy'],
  ['GrafitRoomSectionStrategy', 'demoWorld', 'Shared', 'missingKeys'], stubContext());

const js = v => JSON.parse(JSON.stringify(v));
const hassOf = (house, user = 'admin', language = 'en') => {
  const hass = demoWorld(house, { user, now: new Date('2026-11-24T10:00:00Z') }).hass;
  hass.locale = { language };
  return hass;
};
beforeEach(() => Shared._reset());

test('strings: both languages complete', () => {
  assert.deepEqual(js(missingKeys('de')).filter(k => k.startsWith('section.')), []);
});

test('stub config picks a real area, generate emits one room card for it', async () => {
  const hass = hassOf('flat');
  const stub = Sec.getStubConfig(hass);
  assert.ok(stub.area);
  const out = js(await Sec.generate(stub, hass));
  assert.equal(out.type, 'grid');
  assert.deepEqual(out.cards, [{ type: 'custom:grafit-room', area: stub.area, _grafit_origin: 'section' }]);
});

test('area name resolves to the area id; show and kinds pass through', async () => {
  const hass = hassOf('flat');
  const plan = Shared.plan(hass, {});
  const id = plan.roomOrder.find(r => plan.rooms[r].name);
  const out = js(await Sec.generate({ area: plan.rooms[id].name.toUpperCase(), show: ['light.x', 3], kinds: ['light'] }, hass));
  assert.equal(out.cards[0].area, id);
  assert.deepEqual(out.cards[0].show, ['light.x']);
  assert.deepEqual(out.cards[0].kinds, ['light']);
});

test('no area, bad config or null hass never throw and give a hint section', async () => {
  for (const [cfg, hass] of [[{}, hassOf('flat')], [null, hassOf('empty')], [{ area: 7 }, {}], [{ area: 'x' }, null]]) {
    const out = js(await Sec.generate(cfg, hass));
    assert.equal(out.type, 'grid');
    assert.ok(out.cards.length === 1);
    if (!(cfg && cfg.area === 'x')) assert.deepEqual(out.cards[0], { type: 'heading', heading: 'Choose an area for this section' });
  }
});

test('german viewer gets the German hint', async () => {
  const hass = hassOf('flat', 'admin', 'de');
  const out = js(await Sec.generate({}, hass));
  assert.equal(out.cards[0].heading, 'Wähle einen Bereich für diesen Abschnitt');
});

test('every demo house: stub config generates a valid section', async () => {
  for (const h of HOUSES) {
    const hass = hassOf(h);
    const out = js(await Sec.generate(Sec.getStubConfig(hass), hass));
    assert.equal(out.type, 'grid', h);
    assert.equal(out.cards.length, 1, h);
  }
});

test('getConfigElement creates the shared strategy editor and defines nothing', () => {
  const made = [], defined = [];
  const ctx = stubContext({ document: { createElement: tag => { made.push(tag); return {}; } },
    customElements: { get: () => undefined, define: n => defined.push(n) } });
  const S = loadSrc(['00-util', '18-base', '82-section-strategy'], ['GrafitRoomSectionStrategy'], ctx).GrafitRoomSectionStrategy;
  S.getConfigElement();
  assert.deepEqual(made, ['grafit-strategy-editor']);
  assert.deepEqual(defined, []);
});
